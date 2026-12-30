import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { after, before, describe, test } from "node:test";
import {
  apply,
  buildFixInstructions,
  createVideoReviewRuntime,
  guardDshRouteHandler,
  isBlockedSensitivePath,
} from "./index.js";
import { createDirectMediaStreamServer, parseRangeHeader } from "./stream-server.js";

function makeTinyPngDataUrl() {
  const b64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  return `data:image/png;base64,${b64}`;
}

function makeMinimalWavBuffer(dataBytes = 16) {
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(16000, 24);
  buf.writeUInt32LE(32000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

function createMockRes() {
  const res = new EventEmitter();
  const chunks = [];
  let statusCode = 0;
  let headers = {};
  let ended = false;
  let resolveDone;
  const done = new Promise((r) => {
    resolveDone = r;
  });

  Object.defineProperties(res, {
    statusCode: { get: () => statusCode },
    headers: { get: () => headers },
    writableEnded: { get: () => ended },
  });
  res.destroyed = false;
  res.headersSent = false;
  res.writeHead = (code, hdrs = {}) => {
    statusCode = code;
    headers = { ...hdrs };
    res.headersSent = true;
    return res;
  };
  res.write = (chunk) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return true;
  };
  res.end = (chunk) => {
    if (chunk !== undefined) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    ended = true;
    res.emit("close");
    resolveDone();
    return res;
  };
  res.bodyBuffer = () => Buffer.concat(chunks);
  res.bodyText = () => Buffer.concat(chunks).toString("utf8");
  res.bodyJson = () => JSON.parse(res.bodyText());
  res.done = done;
  return res;
}

function createMockReq({ method = "GET", url = "/", headers = {}, body = null } = {}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = headers;
  req.destroy = () => {
    req.emit("close");
  };
  if (body !== null) {
    queueMicrotask(() => {
      const payload = typeof body === "string" ? body : JSON.stringify(body);
      req.emit("data", Buffer.from(payload, "utf8"));
      req.emit("end");
    });
  } else if (method === "POST") {
    queueMicrotask(() => {
      req.emit("end");
    });
  }
  return req;
}

function httpRequest(urlStr, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("stream-server.js RFC 7233 Range & security", () => {
  let tmpDir;
  let videoPath;
  let envPath;
  let sampleBytes;
  let streamServer;
  let info;

  before(async () => {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-vr-stream-"));
    videoPath = path.join(tmpDir, "sample.mp4");
    envPath = path.join(tmpDir, ".env");
    sampleBytes = Buffer.alloc(1024);
    for (let i = 0; i < sampleBytes.length; i += 1) sampleBytes[i] = i % 256;
    await fsp.writeFile(videoPath, sampleBytes);
    await fsp.writeFile(envPath, "SECRET=1\n");

    streamServer = createDirectMediaStreamServer({
      isPathAllowed: (realPath) => !isBlockedSensitivePath(realPath),
    });
    info = await streamServer.start();
  });

  after(async () => {
    await streamServer.close();
    await fsp.rm(tmpDir, { recursive: true, force: true });
  });

  test("parseRangeHeader handles standard, open-ended, suffix, and invalid ranges", () => {
    assert.equal(parseRangeHeader(undefined, 100), null);
    assert.deepEqual(parseRangeHeader("bytes=0-9", 100), { ok: true, start: 0, end: 9 });
    assert.deepEqual(parseRangeHeader("bytes=80-", 100), { ok: true, start: 80, end: 99 });
    assert.deepEqual(parseRangeHeader("bytes=-10", 100), { ok: true, start: 90, end: 99 });
    assert.deepEqual(parseRangeHeader("bytes=-500", 100), { ok: true, start: 0, end: 99 });
    assert.deepEqual(parseRangeHeader("bytes=100-120", 100), { ok: false });
    assert.deepEqual(parseRangeHeader("bytes=50-10", 100), { ok: false });
    assert.deepEqual(parseRangeHeader("bytes=-0", 100), { ok: false });
  });

  test("GET full 200 returns exact Content-Length and Accept-Ranges", async () => {
    const url = `${info.baseUrl}/stream?token=${info.token}&path=${encodeURIComponent(videoPath)}`;
    const res = await httpRequest(url);
    assert.equal(res.status, 200);
    assert.equal(res.headers["content-length"], String(sampleBytes.length));
    assert.equal(res.headers["accept-ranges"], "bytes");
    assert.equal(res.headers["content-type"], "video/mp4");
    assert.equal(res.headers["cache-control"], "private, max-age=60");
    assert.deepEqual(res.body, sampleBytes);
  });

  test("Forward seek and backward seek both return 206 with exact bytes", async () => {
    const url = `${info.baseUrl}/stream?token=${info.token}&path=${encodeURIComponent(videoPath)}`;
    const fwd = await httpRequest(url, { headers: { Range: "bytes=600-755" } });
    assert.equal(fwd.status, 206);
    assert.equal(fwd.headers["content-range"], "bytes 600-755/1024");
    assert.equal(fwd.headers["content-length"], "156");
    assert.deepEqual(fwd.body, sampleBytes.subarray(600, 756));

    const bwd = await httpRequest(url, { headers: { Range: "bytes=100-199" } });
    assert.equal(bwd.status, 206);
    assert.equal(bwd.headers["content-range"], "bytes 100-199/1024");
    assert.equal(bwd.headers["content-length"], "100");
    assert.deepEqual(bwd.body, sampleBytes.subarray(100, 200));

    const suffix = await httpRequest(url, { headers: { Range: "bytes=-64" } });
    assert.equal(suffix.status, 206);
    assert.equal(suffix.headers["content-range"], "bytes 960-1023/1024");
    assert.equal(suffix.headers["content-length"], "64");
    assert.deepEqual(suffix.body, sampleBytes.subarray(960, 1024));
  });

  test("Out-of-bounds range returns 416 with Content-Range bytes */total", async () => {
    const url = `${info.baseUrl}/stream?token=${info.token}&path=${encodeURIComponent(videoPath)}`;
    const res = await httpRequest(url, { headers: { Range: "bytes=2048-3000" } });
    assert.equal(res.status, 416);
    assert.equal(res.headers["content-range"], "bytes */1024");
  });

  test("HEAD returns complete headers and Content-Length with empty body", async () => {
    const url = `${info.baseUrl}/stream?token=${info.token}&path=${encodeURIComponent(videoPath)}`;
    const res = await httpRequest(url, { method: "HEAD" });
    assert.equal(res.status, 200);
    assert.equal(res.headers["content-length"], "1024");
    assert.equal(res.headers["accept-ranges"], "bytes");
    assert.equal(res.body.length, 0);
  });

  test("OPTIONS returns 204 with CORS headers for dsh-app://app and loopback origins", async () => {
    const url = `${info.baseUrl}/stream?token=${info.token}&path=${encodeURIComponent(videoPath)}`;
    const resApp = await httpRequest(url, {
      method: "OPTIONS",
      headers: { Origin: "dsh-app://app" },
    });
    assert.equal(resApp.status, 204);
    assert.equal(resApp.headers["access-control-allow-origin"], "dsh-app://app");
    assert.match(resApp.headers["access-control-expose-headers"], /Content-Length/);
    assert.equal(resApp.headers["cross-origin-resource-policy"], "cross-origin");

    const resLocal = await httpRequest(url, {
      method: "OPTIONS",
      headers: { Origin: "http://127.0.0.1:5173" },
    });
    assert.equal(resLocal.status, 204);
    assert.equal(resLocal.headers["access-control-allow-origin"], "http://127.0.0.1:5173");
  });

  test("Invalid token and sensitive path both return 403", async () => {
    const badTokenUrl = `${info.baseUrl}/stream?token=deadbeef&path=${encodeURIComponent(videoPath)}`;
    const badTokenRes = await httpRequest(badTokenUrl);
    assert.equal(badTokenRes.status, 403);

    const envUrl = `${info.baseUrl}/stream?token=${info.token}&path=${encodeURIComponent(envPath)}`;
    const envRes = await httpRequest(envUrl);
    assert.equal(envRes.status, 403);
  });
});

describe("index.js runtime, routes, speech, SSE & native AI tools", () => {
  let tmpDir;
  let videoPath;
  let comparePath;
  let runtime;
  let mockSpeech;

  before(async () => {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-vr-idx-"));
    videoPath = path.join(tmpDir, "demo.mp4");
    comparePath = path.join(tmpDir, "demo_v2.mp4");
    await fsp.writeFile(videoPath, Buffer.alloc(2048, 0x11));
    await fsp.writeFile(comparePath, Buffer.alloc(2048, 0x22));

    mockSpeech = {
      listProviders: () => [{ id: "mock-whisper", name: "Mock Whisper" }],
      getSelection: () => ({ providerId: "mock-whisper" }),
      resolve: async ({ language }) => ({ providerId: "mock-whisper", language }),
      transcribe: async (spec) => ({ text: `第3秒logo有点偏(${spec.language})` }),
    };

    const mockCtx = {
      get(key) {
        if (key === "speechToText") return mockSpeech;
        return null;
      },
    };

    runtime = createVideoReviewRuntime({
      ctx: mockCtx,
      videoBaseRoot: path.join(tmpDir, "nonexistent-video-base"),
      fallbackExportsRoot: path.join(tmpDir, "exports"),
    });
  });

  after(async () => {
    await runtime.dispose();
    await fsp.rm(tmpDir, { recursive: true, force: true });
  });

  test("guardDshRouteHandler enforces connection admission rejection", () => {
    const conn = { requestRejection: () => 401 };
    const wrapped = guardDshRouteHandler(conn, (req, res) => {
      res.writeHead(200);
      res.end("ok");
    });
    const req = createMockReq({ url: "/plugins/video-review/health" });
    const res = createMockRes();
    wrapped(req, res);
    assert.equal(res.statusCode, 401);
    assert.equal(res.bodyText(), "unauthorized");
  });

  test("Cross-site origin is rejected with 403", async () => {
    const req = createMockReq({
      method: "GET",
      url: "/plugins/video-review/health",
      headers: { origin: "https://evil.example.com" },
    });
    const res = createMockRes();
    await runtime.handlers.health(req, res);
    assert.equal(res.statusCode, 403);
  });

  test("health and stream-info return loopback stream coordinates", async () => {
    const req = createMockReq({ url: "/plugins/video-review/health" });
    const res = createMockRes();
    await runtime.handlers.health(req, res);
    assert.equal(res.statusCode, 200);
    const body = res.bodyJson();
    assert.equal(body.ok, true);
    assert.match(body.streamBaseUrl, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal(body.streamToken.length, 64);
    assert.equal(body.videoBaseAvailable, false);
    assert.equal(body.speechAvailable, true);
    assert.equal(typeof body.capabilities.ffmpeg, "boolean");

    const req2 = createMockReq({ url: "/plugins/video-review/stream-info" });
    const res2 = createMockRes();
    await runtime.handlers.streamInfo(req2, res2);
    assert.equal(res2.statusCode, 200);
    const info = res2.bodyJson();
    assert.equal(info.baseUrl, body.streamBaseUrl);
    assert.equal(info.token, body.streamToken);
  });

  test("videos returns empty arrays cleanly when videoBaseRoot does not exist", async () => {
    const req = createMockReq({ url: "/plugins/video-review/videos" });
    const res = createMockRes();
    await runtime.handlers.videos(req, res);
    assert.equal(res.statusCode, 200);
    const data = res.bodyJson();
    assert.equal(data.ok, true);
    assert.deepEqual(data.tracks, []);
    assert.deepEqual(data.videos, []);
  });

  test("annotations CRUD persists raw/annotated frames and deletes them cleanly", async () => {
    const postReq = createMockReq({
      method: "POST",
      url: "/plugins/video-review/annotations",
      body: {
        video: videoPath,
        time: 3.25,
        inTime: 2.0,
        outTime: 5.5,
        category: "typography",
        comment: "右上角标题文字偏左，需要对齐",
        box: { x: 0.1, y: 0.1, w: 0.3, h: 0.2 },
        rawDataUrl: makeTinyPngDataUrl(),
        annotatedDataUrl: makeTinyPngDataUrl(),
      },
    });
    const postRes = createMockRes();
    await runtime.handlers.annotations(postReq, postRes);
    assert.equal(postRes.statusCode, 201);
    const created = postRes.bodyJson();
    assert.equal(created.ok, true);
    assert.equal(created.total, 1);
    assert.ok(fs.existsSync(created.annotation.framePath));
    assert.ok(fs.existsSync(created.annotation.annotatedPath));

    const getReq = createMockReq({
      method: "GET",
      url: `/plugins/video-review/annotations?video=${encodeURIComponent(videoPath)}`,
    });
    const getRes = createMockRes();
    await runtime.handlers.annotations(getReq, getRes);
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.bodyJson().annotations.length, 1);

    const exportReq = createMockReq({
      method: "POST",
      url: "/plugins/video-review/export",
      body: { video: videoPath },
    });
    const exportRes = createMockRes();
    await runtime.handlers.exportFix(exportReq, exportRes);
    assert.equal(exportRes.statusCode, 200);
    const exported = exportRes.bodyJson();
    assert.equal(exported.ok, true);
    assert.equal(exported.annotationCount, 1);
    assert.ok(fs.existsSync(exported.mdPath));
    assert.ok(fs.existsSync(exported.jsonPath));
    assert.ok(exported.imagePaths.includes(created.annotation.annotatedPath));
    assert.doesNotMatch(exported.markdown, /Lyria\s*3\.5|Ming-3\.0|Omni\s*1\.2/i);
    assert.doesNotMatch(exported.promptText, /Lyria\s*3\.5|Ming-3\.0|Omni\s*1\.2/i);

    const delReq = createMockReq({
      method: "DELETE",
      url: `/plugins/video-review/annotations?video=${encodeURIComponent(videoPath)}&id=${encodeURIComponent(created.annotation.id)}`,
    });
    const delRes = createMockRes();
    await runtime.handlers.annotations(delReq, delRes);
    assert.equal(delRes.statusCode, 200);
    assert.equal(delRes.bodyJson().remaining, 0);
    assert.equal(fs.existsSync(created.annotation.framePath), false);
    assert.equal(fs.existsSync(created.annotation.annotatedPath), false);
  });

  test("frame-save persists PNG and rejects sensitive paths", async () => {
    const req = createMockReq({
      method: "POST",
      url: "/plugins/video-review/frame-save",
      body: { video: videoPath, time: 1.5, kind: "canvas", dataUrl: makeTinyPngDataUrl() },
    });
    const res = createMockRes();
    await runtime.handlers.frameSave(req, res);
    assert.equal(res.statusCode, 200);
    const body = res.bodyJson();
    assert.equal(body.ok, true);
    assert.ok(fs.existsSync(body.path));

    const badReq = createMockReq({
      method: "POST",
      url: "/plugins/video-review/frame-save",
      body: { video: "/etc/passwd", time: 0, dataUrl: makeTinyPngDataUrl() },
    });
    const badRes = createMockRes();
    await runtime.handlers.frameSave(badReq, badRes);
    assert.equal(badRes.statusCode, 403);
  });

  test("speech-status and transcribe validate WAV/base64 and use speechToText", async () => {
    const statusReq = createMockReq({ url: "/plugins/video-review/speech-status" });
    const statusRes = createMockRes();
    await runtime.handlers.speechStatus(statusReq, statusRes);
    assert.equal(statusRes.statusCode, 200);
    assert.equal(statusRes.bodyJson().available, true);

    const wav = makeMinimalWavBuffer(32);
    const okReq = createMockReq({
      method: "POST",
      url: "/plugins/video-review/transcribe",
      body: { audioBase64: wav.toString("base64"), language: "zh" },
    });
    const okRes = createMockRes();
    await runtime.handlers.transcribe(okReq, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.bodyJson().ok, true);
    assert.equal(okRes.bodyJson().text, "第3秒logo有点偏(zh)");
    assert.equal(okRes.bodyJson().providerId, "mock-whisper");

    const badWavReq = createMockReq({
      method: "POST",
      url: "/plugins/video-review/transcribe",
      body: { audioBase64: Buffer.from("not-a-wav-file-at-all-padding-padding-padding-1234").toString("base64") },
    });
    const badWavRes = createMockRes();
    await runtime.handlers.transcribe(badWavReq, badWavRes);
    assert.equal(badWavRes.statusCode, 400);
    assert.equal(badWavRes.bodyJson().code, "invalid_wav");

    const badB64Req = createMockReq({
      method: "POST",
      url: "/plugins/video-review/transcribe",
      body: { audioBase64: "!!!invalid!!!" },
    });
    const badB64Res = createMockRes();
    await runtime.handlers.transcribe(badB64Req, badB64Res);
    assert.equal(badB64Res.statusCode, 400);
    assert.equal(badB64Res.bodyJson().code, "invalid_base64");
  });

  test("SSE events receive video_review_open and video_review_state reads live state", async () => {
    const sseReq = createMockReq({ url: "/plugins/video-review/events" });
    const sseRes = createMockRes();
    await runtime.handlers.events(sseReq, sseRes);
    assert.equal(sseRes.statusCode, 200);
    assert.equal(runtime.getSseClientCount(), 1);

    const openResult = await runtime.toolOpenVideo({
      path: videoPath,
      comparePath,
      time: 4.5,
      inTime: 2.0,
      outTime: 8.0,
      note: "检查结尾节奏",
    });
    assert.equal(openResult.ok, true);
    assert.equal(openResult.connectedClients, 1);

    const ssePayload = sseRes.bodyText();
    assert.match(ssePayload, /event: command/);
    assert.match(ssePayload, /"type":"open"/);
    assert.match(ssePayload, /检查结尾节奏/);

    const state = await runtime.toolGetReviewState({});
    assert.equal(state.ok, true);
    assert.equal(state.open, true);
    assert.equal(state.videoPath, fs.realpathSync(videoPath));
    assert.equal(state.comparePath, fs.realpathSync(comparePath));
    assert.equal(state.currentTime, 4.5);
    assert.equal(state.inTime, 2.0);
    assert.equal(state.outTime, 8.0);

    sseReq.emit("close");
    assert.equal(runtime.getSseClientCount(), 0);
  });

  test("apply(ctx) registers 15 routes and 2 native AI tools and cleans up on dispose", async () => {
    const registeredRoutes = [];
    const registeredTools = [];
    const cleanups = [];
    const fakeCtx = {
      effect(fn) {
        const off = fn();
        if (typeof off === "function") cleanups.push(off);
      },
      get(key) {
        if (key === "webServer") {
          return {
            register(def) {
              registeredRoutes.push(def.path);
              return () => {};
            },
          };
        }
        if (key === "connection") {
          return { requestRejection: () => undefined };
        }
        if (key === "tools") {
          return {
            register(def) {
              registeredTools.push(def.name);
              return () => {};
            },
          };
        }
        return null;
      },
    };

    const rt = apply(fakeCtx, { videoBaseRoot: path.join(tmpDir, "missing") });
    assert.ok(rt);
    assert.equal(registeredRoutes.length, 15);
    assert.deepEqual(registeredTools.sort(), ["video_review_open", "video_review_state"]);

    for (const off of cleanups) off();
    await rt.dispose();
  });

  test("buildFixInstructions never contains hardcoded legacy model names", () => {
    const { markdown, promptText } = buildFixInstructions(
      videoPath,
      { duration: 10, video: { resolution: "1920x1080", fps: 30, codec: "h264" }, loudness: { input_i: -16.2, input_tp: -0.5 }, status: "warn", checks: [] },
      [{ time: 2.0, category: "audio_music", comment: "背景音乐偏响" }],
    );
    assert.doesNotMatch(markdown, /Lyria\s*3\.5|Ming-3\.0|Omni\s*1\.2/i);
    assert.doesNotMatch(promptText, /Lyria\s*3\.5|Ming-3\.0|Omni\s*1\.2/i);
  });
});
