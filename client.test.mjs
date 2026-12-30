import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientSrc = fs.readFileSync(path.join(__dirname, "client.js"), "utf8");

function loadClientExports() {
  let loaded = null;
  const sandbox = {
    console,
    Date,
    Math,
    Buffer,
    ArrayBuffer,
    DataView,
    Float32Array,
    Uint8Array,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    window: {
      __ModuleLoader__: {
        load(spec) {
          loaded = spec.factory(() => ({}));
        },
      },
      location: { origin: "http://127.0.0.1:4100", protocol: "http:", hostname: "127.0.0.1" },
    },
    globalThis: null,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(clientSrc, sandbox, { filename: "client.js" });
  assert.ok(loaded, "client.js should register via window.__ModuleLoader__.load");
  return loaded;
}

const mod = loadClientExports();

test("encodeWav16kMono produces valid 44-byte RIFF/WAVE 16kHz mono 16-bit PCM header", () => {
  // Simulate 48kHz input sine wave (0.1s = 4800 samples -> 1600 samples at 16kHz)
  const srcRate = 48000;
  const input = new Float32Array(4800);
  for (let i = 0; i < input.length; i++) {
    input[i] = Math.sin((2 * Math.PI * 440 * i) / srcRate) * 0.5;
  }
  const wav = mod.encodeWav16kMono(input, srcRate);
  assert.ok(wav instanceof Uint8Array);

  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const ascii = (start, len) => String.fromCharCode(...wav.slice(start, start + len));

  // Header fields matching DSH validateWave
  assert.equal(ascii(0, 4), "RIFF");
  assert.equal(view.getUint32(4, true), wav.byteLength - 8);
  assert.equal(ascii(8, 4), "WAVE");
  assert.equal(ascii(12, 4), "fmt ");
  assert.equal(view.getUint32(16, true), 16); // PCM chunk size
  assert.equal(view.getUint16(20, true), 1); // PCM format
  assert.equal(view.getUint16(22, true), 1); // mono
  assert.equal(view.getUint32(24, true), 16000); // 16kHz
  assert.equal(view.getUint32(28, true), 32000); // byteRate = 16000 * 1 * 2
  assert.equal(view.getUint16(32, true), 2); // blockAlign = 2
  assert.equal(view.getUint16(34, true), 16); // bitsPerSample = 16
  assert.equal(ascii(36, 4), "data");
  const dataSize = view.getUint32(40, true);
  assert.equal(dataSize, wav.byteLength - 44);
  assert.equal(dataSize, 1600 * 2);
});

test("formatTimecode and formatTimecodeWithFrame format millisecond precision and frame numbers", () => {
  assert.equal(mod.formatTimecode(0), "00:00.000");
  assert.equal(mod.formatTimecode(4.25), "00:04.250");
  assert.equal(mod.formatTimecode(65.123), "01:05.123");
  assert.equal(mod.formatTimecode(-3), "00:00.000");
  assert.equal(mod.formatTimecodeWithFrame(4.25, 24), "00:04.250 · F102");
});

test("getSafeZoneRects matches exact 9:16, 3:4, and 16:9 safe-zone specs", () => {
  assert.equal(mod.getSafeZoneRects("off", { x: 0, y: 0, width: 1000, height: 1000 }), null);

  const z916 = mod.getSafeZoneRects("9:16", { x: 0, y: 0, width: 1000, height: 2000 });
  assert.equal(z916.zones.top.height, 180); // 9%
  assert.equal(z916.zones.right.width, 145); // 14.5%
  assert.equal(z916.zones.bottom.height, 380); // 19%
  assert.equal(z916.zones.left.width, 70); // 7%
  assert.equal(z916.inner.x, 70);
  assert.equal(z916.inner.y, 180);
  assert.equal(z916.inner.width, 785);
  assert.equal(z916.inner.height, 1440);

  const z34 = mod.getSafeZoneRects("3:4", { x: 10, y: 20, width: 300, height: 400 });
  assert.equal(z34.inner.x, 40);
  assert.equal(z34.inner.y, 60);
  assert.equal(z34.inner.width, 240);
  assert.equal(z34.inner.height, 320);

  const z169 = mod.getSafeZoneRects("16:9", { x: 0, y: 0, width: 1600, height: 900 });
  assert.equal(z169.inner.width, 1280);
  assert.equal(z169.inner.height, 720);
});

test("computeContainedRect and computeNormalizedBox handle letterboxing and bounding boxes", () => {
  const fit = mod.computeContainedRect(1000, 1000, 1920, 1080);
  assert.equal(fit.x, 0);
  assert.equal(fit.width, 1000);
  assert.ok(Math.abs(fit.height - 562.5) < 0.01);
  assert.ok(Math.abs(fit.y - 218.75) < 0.01);

  const box = mod.computeNormalizedBox([
    { type: "rect", x1: 0.2, y1: 0.3, x2: 0.6, y2: 0.7 },
    { type: "number", x: 0.8, y: 0.5 },
  ]);
  assert.equal(box.x, 0.2);
  assert.equal(box.y, 0.3);
  assert.ok(box.w > 0.6 && box.w < 0.65);
  assert.equal(box.h, 0.4);
});

test("resolveStreamUrlFromInfo uses direct Range stream locally and falls back remotely", () => {
  const info = { ok: true, baseUrl: "http://127.0.0.1:49999", token: "tok_abc" };
  const filePath = "/Users/demo/Movies/测试 视频.mp4";

  const dshAppUrl = mod.resolveStreamUrlFromInfo(filePath, info, "http://127.0.0.1:4100", {
    protocol: "dsh-app:",
    hostname: "",
  });
  assert.equal(
    dshAppUrl,
    `http://127.0.0.1:49999/stream?token=tok_abc&path=${encodeURIComponent(filePath)}`,
  );

  const localUrl = mod.resolveStreamUrlFromInfo(filePath, info, "http://127.0.0.1:4100", {
    protocol: "http:",
    hostname: "127.0.0.1",
  });
  assert.equal(localUrl, dshAppUrl);

  const remoteUrl = mod.resolveStreamUrlFromInfo(filePath, info, "https://example.com", {
    protocol: "https:",
    hostname: "example.com",
  });
  assert.equal(
    remoteUrl,
    `https://example.com/plugins/video-review/media?path=${encodeURIComponent(filePath)}`,
  );

  const fallbackNoInfo = mod.resolveStreamUrlFromInfo(filePath, null, "http://127.0.0.1:4100", {
    protocol: "dsh-app:",
    hostname: "",
  });
  assert.equal(
    fallbackNoInfo,
    `http://127.0.0.1:4100/plugins/video-review/media?path=${encodeURIComponent(filePath)}`,
  );

  // Non-local URLs and plugin routes must return null so callers fall back safely
  assert.equal(mod.resolveStreamUrlFromInfo("https://cdn.example.com/a.mp4", info, "http://127.0.0.1:4100", { protocol: "dsh-app:", hostname: "" }), null);
  assert.equal(mod.resolveStreamUrlFromInfo("/plugins/banana-canvas/file?path=/tmp/a.mp4", info, "http://127.0.0.1:4100", { protocol: "dsh-app:", hostname: "" }), null);
  assert.equal(mod.resolveStreamUrlFromInfo("blob:http://127.0.0.1/abc", info, "http://127.0.0.1:4100", { protocol: "dsh-app:", hostname: "" }), null);
});

test("apply(ctx) mounts header button and overlay via DSH slots.inject + slots.register", () => {
  let loadedMod = null;
  const events = new Map();
  const win = {
    __ModuleLoader__: {
      load(spec) {
        loadedMod = spec.factory((id) => (id === "react" ? { createElement() {}, useState() {}, useEffect() {}, useRef() {}, useCallback() {}, Fragment: "f" } : {}));
      },
    },
    location: { origin: "http://127.0.0.1:4100", protocol: "http:", hostname: "127.0.0.1" },
    addEventListener(name, fn) { events.set(name, fn); },
    removeEventListener(name) { events.delete(name); },
  };
  const sandbox = {
    console,
    Date,
    Math,
    Buffer,
    ArrayBuffer,
    DataView,
    Float32Array,
    Uint8Array,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    fetch: () => Promise.resolve({ ok: false, json: async () => ({}) }),
    window: win,
    globalThis: null,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(clientSrc, sandbox, { filename: "client.js" });

  const registered = [];
  const effects = [];
  const ctx = {
    effect(fn) { effects.push(fn()); },
    slots: {
      inject(slotName, fn) {
        assert.equal(typeof fn, "function", "slots.inject second argument must be a callback");
        return fn();
      },
      register(meta, Comp) {
        registered.push({ meta, Comp });
        return () => {};
      },
    },
  };
  const dispose = loadedMod.apply(ctx);
  assert.equal(registered.length, 2);
  assert.equal(registered[0].meta.name, "conversation.session.header.actions");
  assert.equal(registered[1].meta.name, "shell.overlay");
  assert.equal(typeof win.__dshVideoReviewOpen, "function");
  assert.equal(typeof win.__dshVideoReviewStreamUrl, "function");
  assert.equal(effects.length, 1);
  dispose();
  assert.equal(win.__dshVideoReviewOpen, undefined);
});

test("hitTestShape accurately matches rect, circle, arrow, brush, and number for erasing", () => {
  assert.equal(mod.hitTestShape({ type: "rect", x1: 0.2, y1: 0.2, x2: 0.6, y2: 0.6 }, { x: 0.4, y: 0.4 }), true);
  assert.equal(mod.hitTestShape({ type: "rect", x1: 0.2, y1: 0.2, x2: 0.6, y2: 0.6 }, { x: 0.9, y: 0.9 }), false);
  assert.equal(mod.hitTestShape({ type: "arrow", x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.1 }, { x: 0.3, y: 0.11 }), true);
  assert.equal(mod.hitTestShape({ type: "arrow", x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.1 }, { x: 0.3, y: 0.4 }), false);
  assert.equal(mod.hitTestShape({ type: "brush", points: [{ x: 0.1, y: 0.5 }, { x: 0.4, y: 0.5 }] }, { x: 0.25, y: 0.51 }), true);
  assert.equal(mod.hitTestShape({ type: "number", x: 0.7, y: 0.3, num: 1 }, { x: 0.71, y: 0.31 }), true);
  assert.equal(mod.hitTestShape({ type: "number", x: 0.7, y: 0.3, num: 1 }, { x: 0.2, y: 0.2 }), false);
});

test("client.js isolates floating overlay from Electron window-drag region", () => {
  assert.match(clientSrc, /-webkit-app-region:\s*no-drag\s*!important/);
  assert.match(clientSrc, /data-window-drag-exclude/);
  assert.match(clientSrc, /createPortal/);
});

test("openVideoReview resets stale note, comparePath, I/O range, and seekTime when switching to a new video", () => {
  mod.openVideoReview("/tmp/video-a.mp4", {
    comparePath: "/tmp/video-a-b.mp4",
    time: 12.5,
    inTime: 3,
    outTime: 9,
    note: "旧视频修改意见",
  });
  const stateA = mod.getSharedState();
  assert.equal(stateA.videoPath, "/tmp/video-a.mp4");
  assert.equal(stateA.comparePath, "/tmp/video-a-b.mp4");
  assert.equal(stateA.note, "旧视频修改意见");
  assert.equal(stateA.inTime, 3);
  assert.equal(stateA.outTime, 9);

  mod.openVideoReview("/tmp/video-b.mp4");
  const stateB = mod.getSharedState();
  assert.equal(stateB.videoPath, "/tmp/video-b.mp4");
  assert.equal(stateB.comparePath, "");
  assert.equal(stateB.note, "");
  assert.equal(stateB.inTime, null);
  assert.equal(stateB.outTime, null);
  assert.equal(stateB.seekTime, null);
});

test("client.js and quick-dispatch prompts contain no hardcoded outdated model names or versions", () => {
  const forbidden = [
    /\bLyria\s*\d/i,
    /\bSeed-?VC/i,
    /\bQwen\s*\d/i,
    /\bVeo\s*\d/i,
    /\bgemini-\d/i,
    /\bgpt-\d/i,
    /\bclaude-\d/i,
    /\bwhisper-v\d/i,
    /\bMiniMax-H3\b/i,
    /\bFish-?Speech/i,
  ];
  for (const re of forbidden) {
    assert.equal(re.test(clientSrc), false, `client.js must not hardcode model pattern: ${re}`);
  }
  const bgm = mod.buildQuickDispatchPrompt("bgm", { videoPath: "/tmp/a.mp4", currentTime: 2.5 });
  assert.match(bgm, /Google Flow Music/);
  const voice = mod.buildQuickDispatchPrompt("voice_auto", { videoPath: "/tmp/a.mp4", currentTime: 1 });
  assert.match(voice, /动态择优/);
});
