import { execFile } from "node:child_process";
import crypto from "node:crypto";
import { existsSync, realpathSync, statSync } from "node:fs";
import fsp from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import {
  MEDIA_MIME_BY_EXT,
  createDirectMediaStreamServer,
  isBlockedSensitivePath,
  normalizeLocalPath,
  streamMediaFile,
} from "./stream-server.js";

export { isBlockedSensitivePath, normalizeLocalPath };

export const name = "dsh-video-review-bslab";
export const inject = [];

export const DEFAULT_VIDEO_BASE_ROOT = process.env.DSH_VIDEO_REVIEW_ROOT || join(homedir(), "Movies");
export const DEFAULT_FALLBACK_EXPORTS_ROOT = join(homedir(), ".dsh", "video-review", "exports");
export const DEFAULT_PYTHON_STD = process.env.DSH_VIDEO_REVIEW_PYTHON || "python3";
export const DEFAULT_PYTHON_IMG =
  process.env.DSH_VIDEO_REVIEW_PYTHON_IMG || process.env.DSH_VIDEO_REVIEW_PYTHON || "python3";
export const DEFAULT_FFMPEG_BIN =
  process.env.DSH_VIDEO_REVIEW_FFMPEG || process.env.FFMPEG_PATH || "ffmpeg";

const VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v", ".webm", ".mkv"]);
const IGNORED_SCAN_DIRS = new Set([
  "node_modules",
  ".git",
  ".venv",
  "venv",
  "__pycache__",
  ".Trash",
  "dist",
  "cache",
  ".cache",
  "tmp",
]);

const CATEGORY_LABELS = {
  visual_glitch: "画面穿帮",
  typography: "文字排版",
  motion_pacing: "动作节奏",
  audio_music: "声音配乐",
  compliance_privacy: "合规隐私",
  画面穿帮: "画面穿帮",
  文字排版: "文字排版",
  动作节奏: "动作节奏",
  声音配乐: "声音配乐",
  合规隐私: "合规隐私",
};

const MAX_FRAME_SAVE_BYTES = 20 * 1024 * 1024;
const MAX_TRANSCRIBE_JSON_BYTES = 6 * 1024 * 1024;
const MAX_DEFAULT_JSON_BYTES = 32 * 1024 * 1024;
const SSE_HEARTBEAT_MS = 20_000;

export function safeCtxGet(scope, key) {
  if (!scope) return null;
  if (typeof scope.get === "function") {
    try {
      return scope.get(key) ?? null;
    } catch {
      return null;
    }
  }
  try {
    return scope[key] ?? null;
  } catch {
    return null;
  }
}

export function isAllowedOrigin(req) {
  const secFetchSite = String(req?.headers?.["sec-fetch-site"] || "").trim().toLowerCase();
  if (secFetchSite === "cross-site") return false;
  const origin = req?.headers?.origin;
  if (!origin) return true;
  if (origin === "null") return false;
  if (origin.startsWith("dsh-app://")) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1" ||
      parsed.hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

export function checkDshConnectionRejection(connection, req) {
  if (!connection) return 401;
  if (typeof connection.requestRejection === "function") {
    return connection.requestRejection(req);
  }
  if (typeof connection.admit === "function") {
    const admission = connection.admit(req);
    return admission && "rejection" in admission ? admission.rejection : undefined;
  }
  return 401;
}

export function guardDshRouteHandler(connection, handler) {
  return (req, res, peer) => {
    const preAdmitted = Boolean(peer && typeof peer === "object" && !peer.signal?.aborted);
    if (!preAdmitted) {
      const rejection = checkDshConnectionRejection(connection, req);
      if (rejection !== undefined) {
        res.writeHead(rejection, {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        });
        res.end(rejection === 401 ? "unauthorized" : "forbidden");
        return;
      }
    }
    return handler(req, res, peer);
  };
}

export function hasDshConnectionGate(connection) {
  return Boolean(
    connection &&
      (typeof connection.requestRejection === "function" || typeof connection.admit === "function"),
  );
}

export function videoHash(absPath) {
  return crypto.createHash("sha256").update(resolve(String(absPath || ""))).digest("hex").slice(0, 16);
}

export function formatTimecode(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(3).padStart(6, "0")}`;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": String(Buffer.byteLength(body)),
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function createHttpError(status, message, code = "error") {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

async function readBoundedJsonBody(req, maxBytes = MAX_DEFAULT_JSON_BYTES) {
  const rawBody = await new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = (message, status, code = "bad_request") => {
      if (settled) return;
      settled = true;
      rejectBody(createHttpError(status, message, code));
    };
    req.on("data", (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
      total += buf.length;
      if (total > maxBytes) {
        fail("请求体过大", 413, "payload_too_large");
        try {
          req.destroy?.();
        } catch {}
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolveBody(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", (err) => {
      fail(err instanceof Error ? err.message : "读取请求失败", 400, "read_error");
    });
  });

  const trimmed = rawBody.trim();
  if (!trimmed) return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    throw createHttpError(400, "无效的 JSON 请求体", "invalid_json");
  }
}

async function readJsonSafe(filePath, fallback = null) {
  try {
    const raw = await fsp.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function atomicWriteJson(filePath, data) {
  await fsp.mkdir(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
  try {
    await fsp.writeFile(tmpPath, JSON.stringify(data, null, 2), "utf8");
    await fsp.rename(tmpPath, filePath);
  } catch (err) {
    await fsp.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

function defaultExecFileAsync(cmd, args, { timeout = 120_000, cwd } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(
      cmd,
      args,
      {
        cwd,
        timeout,
        maxBuffer: 12 * 1024 * 1024,
        env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      },
      (err, stdout, stderr) => {
        if (err) {
          const detail = String(stderr || stdout || err.message || "").trim();
          const wrapped = new Error(detail.slice(-1000) || `命令执行失败: ${cmd}`);
          wrapped.code = err.code;
          wrapped.stdout = stdout;
          wrapped.stderr = stderr;
          rejectPromise(wrapped);
          return;
        }
        resolvePromise({ stdout, stderr });
      },
    );
  });
}

function parseJsonFromStdout(stdout, fallbackError = "脚本未返回有效 JSON") {
  const trimmed = String(stdout || "").trim();
  if (!trimmed) throw new Error(fallbackError);
  try {
    return JSON.parse(trimmed);
  } catch {
    const idx = trimmed.lastIndexOf("\n{");
    if (idx >= 0) {
      return JSON.parse(trimmed.slice(idx + 1));
    }
    throw new Error(`${fallbackError}: ${trimmed.slice(-300)}`);
  }
}

function parseDataUrl(dataUrl, allowedMimes = ["image/png", "image/jpeg"]) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
    throw createHttpError(400, "无效的图像 dataUrl", "invalid_data_url");
  }
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) {
    throw createHttpError(400, "图像必须为 base64 编码的 dataUrl", "invalid_data_url");
  }
  const mime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  if (!allowedMimes.includes(mime)) {
    throw createHttpError(400, `不支持的图像类型：${mime}`, "unsupported_image_mime");
  }
  const b64 = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(b64, "base64");
  if (buffer.length === 0) {
    throw createHttpError(400, "图像数据为空", "empty_image");
  }
  if (buffer.length > MAX_FRAME_SAVE_BYTES) {
    throw createHttpError(413, "图像大小超过 20MB 上限", "image_too_large");
  }
  return { mime, ext: mime === "image/jpeg" ? ".jpg" : ".png", buffer };
}

export function decodeCanonicalBase64(rawInput) {
  if (typeof rawInput !== "string") {
    return { ok: false, error: "音频数据必须为 base64 字符串" };
  }
  const cleaned = rawInput.replace(/\s+/g, "");
  if (!cleaned) return { ok: false, error: "音频数据为空" };
  if (cleaned.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) {
    return { ok: false, error: "音频数据不是合法的 base64 编码" };
  }
  const buf = Buffer.from(cleaned, "base64");
  if (buf.length === 0) return { ok: false, error: "解码后的音频数据为空" };
  if (buf.toString("base64") !== cleaned) {
    return { ok: false, error: "音频 base64 编码不规范（非 canonical base64）" };
  }
  return { ok: true, buffer: buf };
}

export function validateWavBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) {
    return { ok: false, error: "音频数据过短，不是有效的 WAV 文件" };
  }
  const riff = buf.subarray(0, 4).toString("ascii");
  const wave = buf.subarray(8, 12).toString("ascii");
  if (riff !== "RIFF" || wave !== "WAVE") {
    return { ok: false, error: "音频头校验失败：仅支持 RIFF/WAVE 格式" };
  }
  return { ok: true };
}

function normalizeBox(rawBox) {
  if (!rawBox || typeof rawBox !== "object") return null;
  const x = Math.max(0, Math.min(1, Number(rawBox.x)));
  const y = Math.max(0, Math.min(1, Number(rawBox.y)));
  const w = Math.max(0, Math.min(1 - x, Number(rawBox.w)));
  const h = Math.max(0, Math.min(1 - y, Number(rawBox.h)));
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    w <= 0.005 ||
    h <= 0.005
  ) {
    return null;
  }
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
}

function validateSafeLocalMediaPath(rawPath, { mustExist = true, requireMediaExt = true } = {}) {
  const normalized = normalizeLocalPath(rawPath);
  if (!normalized) {
    throw createHttpError(400, "请提供有效的本地绝对路径", "invalid_path");
  }
  if (isBlockedSensitivePath(normalized)) {
    throw createHttpError(403, "出于安全限制，拒绝访问敏感目录或凭据文件", "blocked_path");
  }
  if (requireMediaExt) {
    const ext = extname(normalized).toLowerCase();
    if (!MEDIA_MIME_BY_EXT[ext]) {
      throw createHttpError(403, "仅支持常见视频、音频或图片文件类型", "unsupported_ext");
    }
  }
  if (!mustExist) {
    return { path: normalized, stat: null, mime: MEDIA_MIME_BY_EXT[extname(normalized).toLowerCase()] || "" };
  }
  if (!existsSync(normalized)) {
    throw createHttpError(404, `文件不存在：${normalized}`, "not_found");
  }
  let realPath;
  try {
    realPath = realpathSync(normalized);
  } catch {
    throw createHttpError(404, `无法读取文件真实路径：${normalized}`, "not_found");
  }
  if (isBlockedSensitivePath(realPath)) {
    throw createHttpError(403, "拒绝通过符号链接访问敏感目录或凭据文件", "blocked_path");
  }
  const realExt = extname(realPath).toLowerCase();
  const mime = MEDIA_MIME_BY_EXT[realExt] || "";
  if (requireMediaExt && !mime) {
    throw createHttpError(403, "符号链接目标不属于允许的媒体文件类型", "unsupported_ext");
  }
  const stat = statSync(realPath);
  if (!stat.isFile()) {
    throw createHttpError(400, "目标路径不是普通文件", "not_a_file");
  }
  return { path: realPath, stat, mime };
}

export function buildFixInstructions(videoPath, inspectData, annotations) {
  const list = Array.isArray(annotations) ? annotations : [];
  const fileName = basename(String(videoPath || ""));
  const lines = [
    `# 视频返修指令单 — ${fileName}`,
    "",
    `- 源视频路径：\`${videoPath}\``,
  ];

  if (inspectData?.video) {
    lines.push(
      `- 画幅与编码：${inspectData.video.resolution || "-"} (${inspectData.video.aspect || "-"}) / ${inspectData.video.fps || "-"} fps / ${inspectData.video.codec || "-"} / 时长 ${inspectData.durationFormatted || formatTimecode(inspectData.duration)}`,
    );
  }
  if (inspectData?.loudness) {
    lines.push(
      `- 实测响度：${inspectData.loudness.input_i ?? "N/A"} LUFS · 真峰值 ${inspectData.loudness.input_tp ?? "N/A"} dBTP · LRA ${inspectData.loudness.input_lra ?? "N/A"} LU（结论：${inspectData.status || "-"}）`,
    );
  }
  lines.push(`- 批注总数：${list.length} 条`);
  lines.push(`- 导出时间：${new Date().toISOString()}`);
  lines.push("");

  if (inspectData && inspectData.status && inspectData.status !== "pass" && Array.isArray(inspectData.checks)) {
    lines.push("## 响度与基础质检提示");
    for (const c of inspectData.checks) {
      if (c && c.status !== "pass") {
        lines.push(`- [${String(c.status || "warn").toUpperCase()}] ${c.label}：当前 ${c.value}（目标 ${c.target}）— ${c.message}`);
      }
    }
    lines.push("");
  }

  lines.push("## 分时间点返修清单");
  const imagePaths = [];
  if (list.length === 0) {
    lines.push("- 暂无打点批注。");
  } else {
    list.forEach((ann, idx) => {
      const cat = CATEGORY_LABELS[ann.category] || ann.category || "画面穿帮";
      const rangeStr =
        Number.isFinite(Number(ann.inTime)) && Number.isFinite(Number(ann.outTime)) && Number(ann.outTime) > Number(ann.inTime)
          ? ` (${formatTimecode(ann.inTime)}–${formatTimecode(ann.outTime)})`
          : "";
      lines.push(`### ${idx + 1}. [${formatTimecode(ann.time)}]${rangeStr} ${cat}`);
      lines.push(`- 修改意见：${ann.comment || "（未填写）"}`);
      if (ann.box) {
        lines.push(`- 框选区域（归一化 x,y,w,h）：\`${ann.box.x}, ${ann.box.y}, ${ann.box.w}, ${ann.box.h}\``);
      }
      if (ann.boxPixels) {
        lines.push(`- 框选像素（x,y,w,h）：\`${ann.boxPixels.x}px, ${ann.boxPixels.y}px, ${ann.boxPixels.w}px, ${ann.boxPixels.h}px\``);
      }
      if (ann.annotatedPath) {
        lines.push(`- 标注参考帧：\`${ann.annotatedPath}\``);
        imagePaths.push(ann.annotatedPath);
      } else if (ann.framePath) {
        lines.push(`- 原始参考帧：\`${ann.framePath}\``);
        imagePaths.push(ann.framePath);
      }
      lines.push("");
    });
  }

  const promptLines = [
    "请依据以下审片打点清单，使用对应的视频编辑、画面修复、文字排版或音频修音能力完成精准返修，保持未点名镜头、音色与时间轴节奏不变：",
    `源视频：${videoPath}`,
  ];
  if (inspectData?.video) {
    promptLines.push(
      `规格：${inspectData.video.resolution || "-"} / ${inspectData.video.fps || "-"}fps / 时长 ${inspectData.durationFormatted || formatTimecode(inspectData.duration)}`,
    );
  }
  if (inspectData?.loudness) {
    promptLines.push(
      `响度体检：${inspectData.loudness.input_i ?? "N/A"} LUFS / ${inspectData.loudness.input_tp ?? "N/A"} dBTP（若偏离 -14±1 LUFS 或真峰值 >-1.0 dBTP，请同步调用标准修音工具处理）`,
    );
  }
  promptLines.push("");
  list.forEach((ann, idx) => {
    const cat = CATEGORY_LABELS[ann.category] || ann.category || "画面穿帮";
    const boxText = ann.box ? ` 区域(${ann.box.x},${ann.box.y},${ann.box.w},${ann.box.h})` : "";
    const refText = ann.annotatedPath
      ? ` 参考标注图：${ann.annotatedPath}`
      : ann.framePath
        ? ` 参考原帧：${ann.framePath}`
        : "";
    promptLines.push(`${idx + 1}. [${formatTimecode(ann.time)}] 【${cat}】${boxText}：${ann.comment || ""}${refText}`);
  });
  if (list.length === 0) {
    promptLines.push("（当前无具体画面打点，仅按上述响度/基础体检结果处理。）");
  }

  return {
    markdown: lines.join("\n"),
    promptText: promptLines.join("\n"),
    imagePaths: [...new Set(imagePaths)],
  };
}

function getComplianceHintForTrack(track) {
  if (!track) return "";
  if (track.complianceGate === "baoshi-product-ssot") {
    return "宝世商用对外出口：文案、证号、规格与产品图须先过宝世产品唯一真相底库校验，严禁编造参数或放行未核准内容。";
  }
  if (track.complianceGate === "local-privacy-isolation") {
    return "家庭与未成年人隐私隔离：全链路仅限本地/NAS 处理，禁止外发至公网平台。";
  }
  if (track.complianceGate === "fact-verified-plus-baoshi-when-applicable") {
    return "硬核科普：涉及行业原理与数据时须有可靠来源核验；若提及宝世产品，须同步过宝世底库校验。";
  }
  return "";
}

export function createVideoReviewRuntime({
  ctx = null,
  videoBaseRoot = process.env.DSH_VIDEO_BASE_ROOT || DEFAULT_VIDEO_BASE_ROOT,
  fallbackExportsRoot = DEFAULT_FALLBACK_EXPORTS_ROOT,
  pythonStd = DEFAULT_PYTHON_STD,
  pythonImg = DEFAULT_PYTHON_IMG,
  ffmpegBin = DEFAULT_FFMPEG_BIN,
  execFileAsync = defaultExecFileAsync,
} = {}) {
  const resolvedBaseRoot = resolve(videoBaseRoot);
  const registryProjectsPath = join(resolvedBaseRoot, "registry", "projects.json");
  const inspectScript = join(resolvedBaseRoot, "tools", "audio_video_inspect.py");
  const polishScript = join(resolvedBaseRoot, "tools", "color_lut_and_audio_polish.py");

  const getExportsRoot = () => {
    if (existsSync(resolvedBaseRoot)) {
      return join(resolvedBaseRoot, "review-studio", "exports");
    }
    return fallbackExportsRoot;
  };

  const getReviewDir = (absVideoPath) => join(getExportsRoot(), videoHash(absVideoPath));

  const resolvePythonBin = (preferImg = false) => {
    if (preferImg && existsSync(pythonImg)) return pythonImg;
    if (existsSync(pythonStd)) return pythonStd;
    return "python3";
  };

  const getFfmpegBin = () => {
    if (existsSync(ffmpegBin)) return ffmpegBin;
    return "ffmpeg";
  };

  // Live review window snapshot + per-video inspect cache + SSE subscribers
  const inspectCache = new Map();
  const sseClients = new Set();
  const activeClientState = {
    open: false,
    videoPath: "",
    comparePath: "",
    currentTime: 0,
    duration: 0,
    inTime: null,
    outTime: null,
    dockMode: "float",
    sessionId: "",
    updatedAt: null,
  };

  const streamServer = createDirectMediaStreamServer({
    isPathAllowed: (realPath) => !isBlockedSensitivePath(realPath),
    mimeByExt: MEDIA_MIME_BY_EXT,
  });

  let streamStartPromise = null;
  const ensureStreamServerStarted = () => {
    if (!streamStartPromise) {
      streamStartPromise = streamServer.start().catch((err) => {
        streamStartPromise = null;
        throw err;
      });
    }
    return streamStartPromise;
  };

  const broadcastSseEvent = (eventName, payload) => {
    const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of [...sseClients]) {
      try {
        if (client.res.writableEnded || client.res.destroyed) {
          client.cleanup();
          continue;
        }
        client.res.write(chunk);
      } catch {
        client.cleanup();
      }
    }
  };

  const loadAnnotationsFile = async (absVideoPath) => {
    const reviewDir = getReviewDir(absVideoPath);
    const jsonPath = join(reviewDir, "annotations.json");
    const existing = await readJsonSafe(jsonPath, null);
    if (existing && Array.isArray(existing.annotations)) {
      return { reviewDir, jsonPath, data: existing };
    }
    return {
      reviewDir,
      jsonPath,
      data: {
        videoPath: absVideoPath,
        videoHash: videoHash(absVideoPath),
        fileName: basename(absVideoPath),
        updatedAt: null,
        annotations: [],
      },
    };
  };

  const saveAnnotationsFile = async (jsonPath, data) => {
    data.updatedAt = new Date().toISOString();
    await atomicWriteJson(jsonPath, data);
  };

  const loadProjectsRegistry = async () => {
    if (!existsSync(registryProjectsPath)) return null;
    return await readJsonSafe(registryProjectsPath, null);
  };

  const findTrackForVideo = async (absVideoPath) => {
    const registry = await loadProjectsRegistry();
    if (!registry || !Array.isArray(registry.tracks)) return null;
    const normVideo = resolve(absVideoPath);
    for (const track of registry.tracks) {
      for (const proj of Array.isArray(track.projects) ? track.projects : []) {
        if (!proj?.path) continue;
        const projRoot = resolve(proj.path);
        if (normVideo === projRoot || normVideo.startsWith(projRoot + sep)) {
          return track;
        }
      }
    }
    return null;
  };

  const scanVideos = async (trackFilter = "") => {
    if (!existsSync(resolvedBaseRoot)) {
      return { tracks: [], videos: [] };
    }
    const registry = await loadProjectsRegistry();
    const exportsRoot = getExportsRoot();
    const tracks = Array.isArray(registry?.tracks)
      ? registry.tracks.map((t) => ({
          id: t.id,
          name: t.name || t.id,
          status: t.status || "active",
          complianceGate: t.complianceGate || "",
        }))
      : [];

    const scanTargets = [
      {
        path: join(exportsRoot, "motion"),
        trackId: "studio-motion",
        trackName: "工坊动效导出",
        projectName: "2D 代码动效库",
        maxDepth: 2,
      },
      {
        path: join(exportsRoot, "tools"),
        trackId: "studio-tools",
        trackName: "工坊后期导出",
        projectName: "修音与调色输出",
        maxDepth: 2,
      },
    ];

    if (Array.isArray(registry?.tracks)) {
      for (const track of registry.tracks) {
        if (trackFilter && track.id !== trackFilter) continue;
        for (const proj of Array.isArray(track.projects) ? track.projects : []) {
          if (proj?.path && proj.role !== "ssot") {
            scanTargets.push({
              path: proj.path,
              trackId: track.id,
              trackName: track.name || track.id,
              projectName: proj.name || basename(proj.path),
              maxDepth: 4,
            });
          }
        }
      }
    }

    const videos = [];
    const seen = new Set();
    const limit = 160;
    const perRootLimit = 32;

    const walk = async (rootDir, dir, depth, meta, state) => {
      if (videos.length >= limit || state.count >= perRootLimit || depth > meta.maxDepth) return;
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of entries) {
        if (videos.length >= limit || state.count >= perRootLimit) return;
        const entryName = ent.name;
        if (entryName.startsWith(".") || entryName.startsWith("._")) continue;
        const fullPath = join(dir, entryName);
        if (ent.isDirectory()) {
          if (IGNORED_SCAN_DIRS.has(entryName.toLowerCase())) continue;
          await walk(rootDir, fullPath, depth + 1, meta, state);
        } else if (ent.isFile()) {
          const ext = extname(entryName).toLowerCase();
          if (!VIDEO_EXTS.has(ext)) continue;
          if (seen.has(fullPath) || isBlockedSensitivePath(fullPath)) continue;
          try {
            const st = await fsp.stat(fullPath);
            if (!st.isFile() || st.size < 1024) continue;
            seen.add(fullPath);
            state.count += 1;
            videos.push({
              path: fullPath,
              fileName: entryName,
              relPath: relative(rootDir, fullPath),
              trackId: meta.trackId,
              trackName: meta.trackName,
              projectName: meta.projectName,
              sizeBytes: st.size,
              mtimeMs: st.mtimeMs,
              modifiedAt: new Date(st.mtimeMs).toISOString(),
            });
          } catch {}
        }
      }
    };

    for (const target of scanTargets) {
      if (trackFilter && target.trackId !== trackFilter) continue;
      if (!existsSync(target.path) || isBlockedSensitivePath(target.path)) continue;
      await walk(target.path, target.path, 0, target, { count: 0 });
    }

    videos.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return { tracks, videos: videos.slice(0, 120) };
  };

  const getSpeechStatus = () => {
    const stt = safeCtxGet(ctx, "speechToText");
    if (!stt) {
      return { ok: true, available: false, providers: [], selection: null };
    }
    let providers = [];
    let selection = null;
    try {
      if (typeof stt.snapshot === "function") {
        const snap = stt.snapshot();
        if (Array.isArray(snap?.providers)) providers = snap.providers;
        if (snap?.selection !== undefined) selection = snap.selection;
      }
    } catch {}
    if (!providers.length) {
      try {
        if (typeof stt.listProviders === "function") providers = stt.listProviders() || [];
        else if (typeof stt.providers === "function") providers = stt.providers() || [];
        else if (Array.isArray(stt.providers)) providers = stt.providers;
      } catch {}
    }
    if (selection === null) {
      try {
        if (typeof stt.selection === "function") selection = stt.selection() ?? null;
        else if (typeof stt.getSelection === "function") selection = stt.getSelection() ?? null;
        else if (stt.selection !== undefined && typeof stt.selection !== "function") selection = stt.selection ?? null;
      } catch {}
    }
    const available = typeof stt.resolve === "function" && typeof stt.transcribe === "function";
    return { ok: true, available, providers, selection };
  };

  const handleHttp = (fn) => async (req, res) => {
    if (!isAllowedOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "拒绝跨站调用" });
    }
    try {
      await fn(req, res);
    } catch (err) {
      const status = Number(err?.status) || 500;
      if (!res.headersSent) {
        sendJson(res, status, {
          ok: false,
          code: err?.code || "error",
          error: err instanceof Error ? err.message : String(err),
        });
      } else {
        try {
          res.end();
        } catch {}
      }
    }
  };

  const parseReqUrl = (req) => new URL(req.url || "/", "http://127.0.0.1");

  const handlers = {
    health: handleHttp(async (req, res) => {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        throw createHttpError(405, "仅支持 GET 请求", "method_not_allowed");
      }
      const streamInfo = await ensureStreamServerStarted();
      const speech = getSpeechStatus();
      const videoBaseAvailable = existsSync(resolvedBaseRoot);
      sendJson(res, 200, {
        ok: true,
        streamBaseUrl: streamInfo.baseUrl,
        streamToken: streamInfo.token,
        videoBaseAvailable,
        videoBaseRoot: resolvedBaseRoot,
        speechAvailable: speech.available,
        capabilities: {
          ffmpeg: existsSync(ffmpegBin),
          inspect: existsSync(inspectScript),
          polish: existsSync(polishScript),
          registry: existsSync(registryProjectsPath),
        },
      });
    }),

    streamInfo: handleHttp(async (req, res) => {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        throw createHttpError(405, "仅支持 GET 请求", "method_not_allowed");
      }
      const info = await ensureStreamServerStarted();
      sendJson(res, 200, { ok: true, baseUrl: info.baseUrl, token: info.token });
    }),

    media: handleHttp(async (req, res) => {
      const method = (req.method || "GET").toUpperCase();
      if (method === "OPTIONS") {
        res.writeHead(204, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (method !== "GET" && method !== "HEAD") {
        throw createHttpError(405, "仅支持 GET / HEAD 请求", "method_not_allowed");
      }
      const url = parseReqUrl(req);
      const { path: realPath, stat, mime } = validateSafeLocalMediaPath(url.searchParams.get("path") || "", {
        mustExist: true,
        requireMediaExt: true,
      });
      streamMediaFile(req, res, {
        filePath: realPath,
        stat,
        mime,
        cacheControl: "private, max-age=60",
        includeCors: false,
      });
    }),

    videos: handleHttp(async (req, res) => {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        throw createHttpError(405, "仅支持 GET 请求", "method_not_allowed");
      }
      const url = parseReqUrl(req);
      const track = String(url.searchParams.get("track") || "").trim();
      const { tracks, videos } = await scanVideos(track);
      sendJson(res, 200, { ok: true, tracks, videos });
    }),

    annotations: handleHttp(async (req, res) => {
      const method = (req.method || "GET").toUpperCase();
      const url = parseReqUrl(req);

      if (method === "GET") {
        const { path: videoPath } = validateSafeLocalMediaPath(url.searchParams.get("video") || "", {
          mustExist: true,
          requireMediaExt: true,
        });
        const { data } = await loadAnnotationsFile(videoPath);
        sendJson(res, 200, { ok: true, ...data });
        return;
      }

      if (method === "POST") {
        const body = await readBoundedJsonBody(req);
        const { path: videoPath } = validateSafeLocalMediaPath(body.video || body.path || "", {
          mustExist: true,
          requireMediaExt: true,
        });
        const time = Math.max(0, Number(body.time) || 0);
        const inTime = body.inTime !== undefined && body.inTime !== null && Number.isFinite(Number(body.inTime))
          ? Math.max(0, Number(body.inTime))
          : null;
        const outTime = body.outTime !== undefined && body.outTime !== null && Number.isFinite(Number(body.outTime))
          ? Math.max(0, Number(body.outTime))
          : null;
        const category = String(body.category || "画面穿帮").slice(0, 40);
        const comment = String(body.comment || "").trim();
        if (!comment) {
          throw createHttpError(400, "请填写修改意见", "missing_comment");
        }

        const boxNorm = normalizeBox(body.box);
        const shapes = Array.isArray(body.shapes) ? body.shapes.slice(0, 200) : [];
        const id = `ann_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
        const { reviewDir, jsonPath, data } = await loadAnnotationsFile(videoPath);
        const framesDir = join(reviewDir, "frames");
        await fsp.mkdir(framesDir, { recursive: true });

        let framePath = null;
        let annotatedPath = null;
        let frameMeta = null;

        if (typeof body.rawDataUrl === "string" && body.rawDataUrl.startsWith("data:")) {
          const parsedRaw = parseDataUrl(body.rawDataUrl, ["image/png", "image/jpeg"]);
          const outRaw = join(framesDir, `${id}_raw${parsedRaw.ext}`);
          await fsp.writeFile(outRaw, parsedRaw.buffer);
          framePath = outRaw;
        }

        if (typeof body.annotatedDataUrl === "string" && body.annotatedDataUrl.startsWith("data:")) {
          const parsedAnn = parseDataUrl(body.annotatedDataUrl, ["image/png", "image/jpeg"]);
          const outAnn = join(framesDir, `${id}_annotated${parsedAnn.ext}`);
          await fsp.writeFile(outAnn, parsedAnn.buffer);
          annotatedPath = outAnn;
        }

        const needGrabFrame = !framePath || (boxNorm && !annotatedPath);
        if (needGrabFrame) {
          const fallbackRawOut = join(framesDir, `${id}_raw.png`);
          const fallbackAnnOut = join(framesDir, `${id}_annotated.png`);
          if (existsSync(inspectScript)) {
            const pyArgs = [
              inspectScript,
              "grab-frame",
              "--video",
              videoPath,
              "--time",
              time.toFixed(3),
              "--out",
              fallbackRawOut,
            ];
            if (boxNorm && !annotatedPath) {
              pyArgs.push("--box", `${boxNorm.x},${boxNorm.y},${boxNorm.w},${boxNorm.h}`, "--annotated-out", fallbackAnnOut);
            }
            try {
              const { stdout } = await execFileAsync(resolvePythonBin(false), pyArgs, {
                timeout: 60_000,
                cwd: resolvedBaseRoot,
              });
              frameMeta = parseJsonFromStdout(stdout, "抽帧失败");
              if (!framePath && frameMeta?.framePath) framePath = frameMeta.framePath;
              if (!annotatedPath && frameMeta?.annotatedPath) annotatedPath = frameMeta.annotatedPath;
            } catch {
              // Fall back cleanly if python grab-frame fails on synthetic/test media
            }
          } else if (!framePath) {
            try {
              await execFileAsync(
                getFfmpegBin(),
                ["-y", "-ss", time.toFixed(3), "-i", videoPath, "-frames:v", "1", fallbackRawOut],
                { timeout: 30_000 },
              );
              if (existsSync(fallbackRawOut)) framePath = fallbackRawOut;
            } catch {}
          }
        }

        const record = {
          id,
          time: frameMeta?.time ?? Number(time.toFixed(3)),
          inTime,
          outTime,
          category,
          categoryLabel: CATEGORY_LABELS[category] || category,
          comment,
          box: boxNorm,
          boxPixels: frameMeta?.boxPixels || null,
          shapes,
          videoWidth: frameMeta?.width || null,
          videoHeight: frameMeta?.height || null,
          framePath,
          annotatedPath,
          createdAt: new Date().toISOString(),
        };

        data.annotations.push(record);
        data.annotations.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
        await saveAnnotationsFile(jsonPath, data);

        sendJson(res, 201, {
          ok: true,
          annotation: record,
          total: data.annotations.length,
        });
        return;
      }

      if (method === "DELETE") {
        const annId = String(url.searchParams.get("id") || "").trim();
        if (!annId) throw createHttpError(400, "缺少批注 ID", "missing_id");
        const { path: videoPath } = validateSafeLocalMediaPath(url.searchParams.get("video") || "", {
          mustExist: true,
          requireMediaExt: true,
        });
        const { reviewDir, jsonPath, data } = await loadAnnotationsFile(videoPath);
        const idx = data.annotations.findIndex((a) => a.id === annId);
        if (idx === -1) throw createHttpError(404, "未找到对应批注", "not_found");
        const [removed] = data.annotations.splice(idx, 1);
        const reviewRoot = resolve(reviewDir) + sep;
        for (const fp of [removed.framePath, removed.annotatedPath]) {
          if (fp && resolve(fp).startsWith(reviewRoot)) {
            await fsp.unlink(fp).catch(() => {});
          }
        }
        await saveAnnotationsFile(jsonPath, data);
        sendJson(res, 200, { ok: true, deleted: annId, remaining: data.annotations.length });
        return;
      }

      throw createHttpError(405, "仅支持 GET / POST / DELETE 请求", "method_not_allowed");
    }),

    frameSave: handleHttp(async (req, res) => {
      if ((req.method || "POST").toUpperCase() !== "POST") {
        throw createHttpError(405, "仅支持 POST 请求", "method_not_allowed");
      }
      const body = await readBoundedJsonBody(req, MAX_DEFAULT_JSON_BYTES);
      const { path: videoPath } = validateSafeLocalMediaPath(body.video || body.path || "", {
        mustExist: true,
        requireMediaExt: true,
      });
      const time = Math.max(0, Number(body.time) || 0);
      const kind = String(body.kind || "frame").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "frame";
      const parsed = parseDataUrl(body.dataUrl, ["image/png", "image/jpeg"]);
      const framesDir = join(getReviewDir(videoPath), "frames");
      await fsp.mkdir(framesDir, { recursive: true });
      const fileName = `${kind}_${time.toFixed(3).replace(/\./g, "_")}_${Date.now().toString(36)}_${crypto.randomBytes(2).toString("hex")}${parsed.ext}`;
      const outPath = join(framesDir, fileName);
      await fsp.writeFile(outPath, parsed.buffer);
      sendJson(res, 200, { ok: true, path: outPath });
    }),

    exportFix: handleHttp(async (req, res) => {
      if ((req.method || "POST").toUpperCase() !== "POST") {
        throw createHttpError(405, "仅支持 POST 请求", "method_not_allowed");
      }
      const body = await readBoundedJsonBody(req);
      const { path: videoPath } = validateSafeLocalMediaPath(body.video || body.path || "", {
        mustExist: true,
        requireMediaExt: true,
      });
      const { reviewDir, data } = await loadAnnotationsFile(videoPath);
      let inspectData = body.inspectData || inspectCache.get(videoPath) || null;
      if (!inspectData && existsSync(inspectScript)) {
        try {
          const { stdout } = await execFileAsync(
            resolvePythonBin(false),
            [inspectScript, "inspect", "--video", videoPath],
            { timeout: 90_000, cwd: resolvedBaseRoot },
          );
          inspectData = parseJsonFromStdout(stdout);
          inspectCache.set(videoPath, inspectData);
        } catch {
          inspectData = null;
        }
      }

      const { markdown, promptText, imagePaths } = buildFixInstructions(videoPath, inspectData, data.annotations);
      await fsp.mkdir(reviewDir, { recursive: true });
      const mdPath = join(reviewDir, "fix_instructions.md");
      const jsonOutPath = join(reviewDir, "fix_instructions.json");
      const bundle = {
        videoPath,
        fileName: basename(videoPath),
        exportedAt: new Date().toISOString(),
        inspect: inspectData,
        annotationCount: data.annotations.length,
        annotations: data.annotations,
        promptText,
        imagePaths,
      };
      await fsp.writeFile(mdPath, markdown, "utf8");
      await atomicWriteJson(jsonOutPath, bundle);

      sendJson(res, 200, {
        ok: true,
        mdPath,
        jsonPath: jsonOutPath,
        annotationCount: data.annotations.length,
        markdown,
        promptText,
        imagePaths,
      });
    }),

    inspect: handleHttp(async (req, res) => {
      if ((req.method || "POST").toUpperCase() !== "POST") {
        throw createHttpError(405, "仅支持 POST 请求", "method_not_allowed");
      }
      if (!existsSync(inspectScript)) {
        throw createHttpError(503, "视频体检脚本尚未就绪", "tool_unavailable");
      }
      const body = await readBoundedJsonBody(req);
      const { path: videoPath } = validateSafeLocalMediaPath(body.video || body.path || "", {
        mustExist: true,
        requireMediaExt: true,
      });
      const { stdout } = await execFileAsync(
        resolvePythonBin(false),
        [inspectScript, "inspect", "--video", videoPath],
        { timeout: 120_000, cwd: resolvedBaseRoot },
      );
      const report = parseJsonFromStdout(stdout, "质检脚本输出异常");
      inspectCache.set(videoPath, report);
      sendJson(res, 200, { ok: true, report });
    }),

    contactSheet: handleHttp(async (req, res) => {
      if ((req.method || "POST").toUpperCase() !== "POST") {
        throw createHttpError(405, "仅支持 POST 请求", "method_not_allowed");
      }
      if (!existsSync(inspectScript)) {
        throw createHttpError(503, "联系表脚本尚未就绪", "tool_unavailable");
      }
      const body = await readBoundedJsonBody(req);
      const { path: videoPath } = validateSafeLocalMediaPath(body.video || body.path || "", {
        mustExist: true,
        requireMediaExt: true,
      });
      const start = Math.max(0, Number(body.start) || 0);
      const duration = Math.max(0.25, Math.min(30, Number(body.duration) || 4));
      const fps = Math.max(0.5, Math.min(12, Number(body.fps) || 4));
      const cols = Math.max(1, Math.min(8, Number(body.cols) || 4));
      const csDir = join(getReviewDir(videoPath), "contact_sheets");
      await fsp.mkdir(csDir, { recursive: true });
      const outFile = join(csDir, `cs_${start.toFixed(2)}s_${duration.toFixed(2)}s_${Date.now()}.jpg`);

      const { stdout } = await execFileAsync(
        resolvePythonBin(false),
        [
          inspectScript,
          "contact-sheet",
          "--video",
          videoPath,
          "--start",
          String(start),
          "--duration",
          String(duration),
          "--fps",
          String(fps),
          "--cols",
          String(cols),
          "--out",
          outFile,
        ],
        { timeout: 120_000, cwd: resolvedBaseRoot },
      );
      const info = parseJsonFromStdout(stdout, "联系表脚本输出异常");
      const finalPath = info.out || outFile;
      let sizeBytes = 0;
      try {
        sizeBytes = statSync(finalPath).size;
      } catch {}
      sendJson(res, 200, {
        ok: true,
        path: finalPath,
        start: info.start ?? start,
        duration: info.duration ?? duration,
        fps: info.fps ?? fps,
        cols: info.cols ?? cols,
        rows: info.rows ?? null,
        sizeBytes: info.sizeBytes ?? sizeBytes,
        hasTimestampOverlay: Boolean(info.hasTimestampOverlay ?? true),
      });
    }),

    polishAudio: handleHttp(async (req, res) => {
      if ((req.method || "POST").toUpperCase() !== "POST") {
        throw createHttpError(405, "仅支持 POST 请求", "method_not_allowed");
      }
      if (!existsSync(polishScript)) {
        throw createHttpError(503, "修音脚本尚未就绪", "tool_unavailable");
      }
      const body = await readBoundedJsonBody(req);
      const { path: inputPath } = validateSafeLocalMediaPath(body.input || body.video || body.path || "", {
        mustExist: true,
        requireMediaExt: true,
      });
      const preset = ["studio_voice", "clean_outdoor"].includes(body.preset) ? body.preset : "studio_voice";
      const toolsDir = join(getExportsRoot(), "tools");
      await fsp.mkdir(toolsDir, { recursive: true });
      const ext = extname(inputPath).toLowerCase() || ".mp4";
      const safeExt = [".mp4", ".mov", ".mkv", ".wav", ".mp3", ".m4a", ".flac"].includes(ext) ? ext : ".mp4";
      const baseName = basename(inputPath, extname(inputPath)).replace(/[^\w\u4e00-\u9fa5.-]/g, "_").slice(0, 48);
      const outFile = join(toolsDir, `${baseName}_${preset}_${Date.now()}${safeExt}`);

      const { stdout } = await execFileAsync(
        resolvePythonBin(true),
        [polishScript, "polish-audio", "--input", inputPath, "--out", outFile, "--preset", preset],
        { timeout: 240_000, cwd: resolvedBaseRoot },
      );
      const result = parseJsonFromStdout(stdout, "标准修音失败");
      sendJson(res, 200, {
        ok: true,
        outputPath: result.outputPath || outFile,
        result,
      });
    }),

    matchLut: handleHttp(async (req, res) => {
      if ((req.method || "POST").toUpperCase() !== "POST") {
        throw createHttpError(405, "仅支持 POST 请求", "method_not_allowed");
      }
      if (!existsSync(polishScript)) {
        throw createHttpError(503, "调色 LUT 脚本尚未就绪", "tool_unavailable");
      }
      const body = await readBoundedJsonBody(req);
      const { path: refPath } = validateSafeLocalMediaPath(body.ref || "", {
        mustExist: true,
        requireMediaExt: true,
      });
      const { path: targetPath } = validateSafeLocalMediaPath(body.target || "", {
        mustExist: true,
        requireMediaExt: true,
      });
      const strength = Number.isFinite(Number(body.strength))
        ? Math.max(0, Math.min(1, Number(body.strength)))
        : 0.85;
      const toolsDir = join(getExportsRoot(), "tools");
      await fsp.mkdir(toolsDir, { recursive: true });
      const stamp = Date.now();
      const lutOut = join(toolsDir, `match_${stamp}.cube`);
      const previewOut = join(toolsDir, `match_${stamp}_preview.jpg`);

      const { stdout } = await execFileAsync(
        resolvePythonBin(true),
        [
          polishScript,
          "match-lut",
          "--ref",
          refPath,
          "--target",
          targetPath,
          "--strength",
          String(strength),
          "--out",
          lutOut,
          "--preview-out",
          previewOut,
        ],
        { timeout: 120_000, cwd: resolvedBaseRoot },
      );
      const result = parseJsonFromStdout(stdout, "LUT 生成失败");
      sendJson(res, 200, {
        ok: true,
        lutPath: result.lutPath || lutOut,
        previewPath: result.previewPath || previewOut,
        result,
      });
    }),

    speechStatus: handleHttp(async (req, res) => {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        throw createHttpError(405, "仅支持 GET 请求", "method_not_allowed");
      }
      sendJson(res, 200, getSpeechStatus());
    }),

    transcribe: handleHttp(async (req, res) => {
      if ((req.method || "POST").toUpperCase() !== "POST") {
        throw createHttpError(405, "仅支持 POST 请求", "method_not_allowed");
      }
      const body = await readBoundedJsonBody(req, MAX_TRANSCRIBE_JSON_BYTES);
      const b64Check = decodeCanonicalBase64(body.audioBase64);
      if (!b64Check.ok) {
        return sendJson(res, 400, { ok: false, code: "invalid_base64", error: b64Check.error });
      }
      const wavCheck = validateWavBuffer(b64Check.buffer);
      if (!wavCheck.ok) {
        return sendJson(res, 400, { ok: false, code: "invalid_wav", error: wavCheck.error });
      }
      const stt = safeCtxGet(ctx, "speechToText");
      if (!stt || typeof stt.resolve !== "function" || typeof stt.transcribe !== "function") {
        return sendJson(res, 503, {
          ok: false,
          code: "speech_unavailable",
          error: "当前宿主未启用语音转写服务（speechToText），请在设置中检查语音转写模块。",
        });
      }
      const language = typeof body.language === "string" && body.language.trim() ? body.language.trim() : "zh";
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60_000);
      timeoutId.unref?.();
      try {
        const spec = await stt.resolve({ audio: b64Check.buffer, language });
        const rawResult = await stt.transcribe(spec, controller.signal);
        const text = typeof rawResult === "string" ? rawResult : String(rawResult?.text ?? "");
        const providerId = spec?.providerId || spec?.provider || rawResult?.providerId || null;
        sendJson(res, 200, { ok: true, text, providerId });
      } catch (err) {
        sendJson(res, 500, {
          ok: false,
          code: "transcribe_failed",
          error: err instanceof Error ? `语音转写失败：${err.message}` : "语音转写失败",
        });
      } finally {
        clearTimeout(timeoutId);
      }
    }),

    clientState: handleHttp(async (req, res) => {
      if ((req.method || "POST").toUpperCase() !== "POST") {
        throw createHttpError(405, "仅支持 POST 请求", "method_not_allowed");
      }
      const body = await readBoundedJsonBody(req, 64 * 1024);
      if (typeof body.open === "boolean") activeClientState.open = body.open;
      if (typeof body.videoPath === "string") {
        const trimmed = body.videoPath.trim();
        activeClientState.videoPath = trimmed && !isBlockedSensitivePath(trimmed) ? resolve(trimmed) : "";
      }
      if (typeof body.comparePath === "string") {
        const trimmed = body.comparePath.trim();
        activeClientState.comparePath = trimmed && !isBlockedSensitivePath(trimmed) ? resolve(trimmed) : "";
      }
      if (Number.isFinite(Number(body.currentTime))) {
        activeClientState.currentTime = Math.max(0, Number(body.currentTime));
      }
      if (Number.isFinite(Number(body.duration))) {
        activeClientState.duration = Math.max(0, Number(body.duration));
      }
      if (body.inTime === null) activeClientState.inTime = null;
      else if (Number.isFinite(Number(body.inTime))) activeClientState.inTime = Math.max(0, Number(body.inTime));
      if (body.outTime === null) activeClientState.outTime = null;
      else if (Number.isFinite(Number(body.outTime))) activeClientState.outTime = Math.max(0, Number(body.outTime));
      if (typeof body.dockMode === "string") activeClientState.dockMode = body.dockMode.slice(0, 24);
      if (typeof body.sessionId === "string") activeClientState.sessionId = body.sessionId.slice(0, 128);
      activeClientState.updatedAt = new Date().toISOString();
      sendJson(res, 200, { ok: true, state: { ...activeClientState } });
    }),

    events: handleHttp(async (req, res) => {
      if ((req.method || "GET").toUpperCase() !== "GET") {
        throw createHttpError(405, "仅支持 GET 请求", "method_not_allowed");
      }
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      });
      res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, state: activeClientState })}\n\n`);

      let cleaned = false;
      const heartbeat = setInterval(() => {
        if (cleaned || res.writableEnded || res.destroyed) {
          cleanup();
          return;
        }
        try {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          cleanup();
        }
      }, SSE_HEARTBEAT_MS);
      heartbeat.unref?.();

      const client = { res, cleanup: () => cleanup() };
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        clearInterval(heartbeat);
        sseClients.delete(client);
        try {
          if (!res.writableEnded) res.end();
        } catch {}
      };

      sseClients.add(client);
      req.on?.("close", cleanup);
      res.on?.("close", cleanup);
    }),
  };

  // Native AI tool implementations
  const toolOpenVideo = async (args = {}) => {
    const { path: realPath } = validateSafeLocalMediaPath(args.path || "", {
      mustExist: true,
      requireMediaExt: true,
    });
    let comparePath = "";
    if (args.comparePath) {
      comparePath = validateSafeLocalMediaPath(args.comparePath, {
        mustExist: true,
        requireMediaExt: true,
      }).path;
    }
    const time = args.time !== undefined && Number.isFinite(Number(args.time)) ? Math.max(0, Number(args.time)) : 0;
    const inTime = args.inTime !== undefined && args.inTime !== null && Number.isFinite(Number(args.inTime))
      ? Math.max(0, Number(args.inTime))
      : null;
    const outTime = args.outTime !== undefined && args.outTime !== null && Number.isFinite(Number(args.outTime))
      ? Math.max(0, Number(args.outTime))
      : null;
    const note = typeof args.note === "string" ? args.note.slice(0, 500) : "";

    activeClientState.open = true;
    activeClientState.videoPath = realPath;
    activeClientState.comparePath = comparePath;
    activeClientState.currentTime = time;
    activeClientState.inTime = inTime;
    activeClientState.outTime = outTime;
    activeClientState.updatedAt = new Date().toISOString();

    const payload = { type: "open", path: realPath, comparePath, time, inTime, outTime, note };
    broadcastSseEvent("command", payload);

    return {
      ok: true,
      opened: realPath,
      comparePath,
      time,
      inTime,
      outTime,
      connectedClients: sseClients.size,
    };
  };

  const toolGetReviewState = async (args = {}) => {
    const targetRaw = args.videoPath || activeClientState.videoPath || "";
    let videoPath = "";
    let annotations = [];
    let inspectReport = null;
    let track = null;
    let complianceHint = "";

    if (targetRaw) {
      const validated = validateSafeLocalMediaPath(targetRaw, {
        mustExist: false,
        requireMediaExt: true,
      });
      videoPath = validated.path;
      const loaded = await loadAnnotationsFile(videoPath);
      annotations = loaded.data.annotations || [];
      inspectReport = inspectCache.get(videoPath) || null;
      track = await findTrackForVideo(videoPath);
      complianceHint = getComplianceHintForTrack(track);
    }

    return {
      ok: true,
      open: activeClientState.open,
      videoPath,
      comparePath: activeClientState.comparePath,
      currentTime: activeClientState.currentTime,
      duration: activeClientState.duration,
      inTime: activeClientState.inTime,
      outTime: activeClientState.outTime,
      dockMode: activeClientState.dockMode,
      sessionId: activeClientState.sessionId,
      updatedAt: activeClientState.updatedAt,
      annotationCount: annotations.length,
      annotations,
      inspect: inspectReport,
      track: track ? { id: track.id, name: track.name, complianceGate: track.complianceGate || "" } : null,
      complianceHint,
    };
  };

  const getRouteDefinitions = () => [
    { kind: "exact", path: "/plugins/video-review/health", handler: handlers.health },
    { kind: "exact", path: "/plugins/video-review/stream-info", handler: handlers.streamInfo },
    { kind: "exact", path: "/plugins/video-review/media", handler: handlers.media },
    { kind: "exact", path: "/plugins/video-review/videos", handler: handlers.videos },
    { kind: "exact", path: "/plugins/video-review/annotations", handler: handlers.annotations },
    { kind: "exact", path: "/plugins/video-review/frame-save", handler: handlers.frameSave },
    { kind: "exact", path: "/plugins/video-review/export", handler: handlers.exportFix },
    { kind: "exact", path: "/plugins/video-review/inspect", handler: handlers.inspect },
    { kind: "exact", path: "/plugins/video-review/contact-sheet", handler: handlers.contactSheet },
    { kind: "exact", path: "/plugins/video-review/polish-audio", handler: handlers.polishAudio },
    { kind: "exact", path: "/plugins/video-review/match-lut", handler: handlers.matchLut },
    { kind: "exact", path: "/plugins/video-review/speech-status", handler: handlers.speechStatus },
    { kind: "exact", path: "/plugins/video-review/transcribe", handler: handlers.transcribe },
    { kind: "exact", path: "/plugins/video-review/client-state", handler: handlers.clientState },
    { kind: "exact", path: "/plugins/video-review/events", handler: handlers.events },
  ];

  const getToolDefinitions = () => [
    {
      name: "video_review_open",
      description: "在 DSH 视频精审浮窗中打开指定本地视频，支持同时挂载对比版视频、定位播放时间点与 I/O 区间。",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "主视频本地绝对路径" },
          comparePath: { type: "string", description: "可选，对比版视频本地绝对路径" },
          time: { type: "number", description: "可选，初始定位时间（秒）" },
          inTime: { type: "number", description: "可选，入点时间（秒）" },
          outTime: { type: "number", description: "可选，出点时间（秒）" },
          note: { type: "string", description: "可选，打开时附带的审片提示" },
        },
        required: ["path"],
      },
      execute: toolOpenVideo,
    },
    {
      name: "video_review_state",
      description: "读取当前打开（或指定路径）视频的实时审片状态：时间码、I/O 区间、对比版路径、所有打点批注及标注图绝对路径、最近一次响度体检结果与赛道合规提示。",
      parameters: {
        type: "object",
        properties: {
          videoPath: { type: "string", description: "可选，指定查询的视频绝对路径；缺省返回当前活跃审片窗的视频" },
        },
      },
      execute: toolGetReviewState,
    },
  ];

  const dispose = async () => {
    for (const client of [...sseClients]) {
      client.cleanup();
    }
    sseClients.clear();
    await streamServer.close();
  };

  return {
    streamServer,
    ensureStreamServerStarted,
    broadcastSseEvent,
    getExportsRoot,
    getReviewDir,
    handlers,
    getRouteDefinitions,
    getToolDefinitions,
    toolOpenVideo,
    toolGetReviewState,
    getActiveClientState: () => ({ ...activeClientState }),
    getSseClientCount: () => sseClients.size,
    listVideos: (trackFilter = "") => scanVideos(trackFilter),
    dispose,
  };
}

function mountRoutes(scope, webServer, connection, runtime) {
  if (!webServer || typeof webServer.register !== "function") return false;
  if (!hasDshConnectionGate(connection)) return false;
  const disposers = [];
  for (const def of runtime.getRouteDefinitions()) {
    const off = webServer.register({
      kind: def.kind,
      path: def.path,
      handler: guardDshRouteHandler(connection, def.handler),
    });
    if (off) disposers.push(off);
  }
  if (typeof scope?.effect === "function" && disposers.length > 0) {
    scope.effect(() => () => {
      for (const off of disposers.splice(0).reverse()) {
        try {
          if (typeof off === "function") off();
          else off?.dispose?.();
        } catch {}
      }
    });
  }
  return true;
}

function mountTools(scope, toolsSvc, runtime) {
  if (!toolsSvc || typeof toolsSvc.register !== "function") return false;
  const disposers = [];
  for (const def of runtime.getToolDefinitions()) {
    try {
      const off = toolsSvc.register(def);
      if (off) disposers.push(off);
    } catch {}
  }
  if (typeof scope?.effect === "function" && disposers.length > 0) {
    scope.effect(() => () => {
      for (const off of disposers.splice(0).reverse()) {
        try {
          if (typeof off === "function") off();
          else off?.dispose?.();
        } catch {}
      }
    });
  }
  return disposers.length > 0;
}

export function apply(ctx, config = {}) {
  if (config?.enabled === false) return null;
  const runtime = createVideoReviewRuntime({
    ctx,
    videoBaseRoot: config?.videoBaseRoot || process.env.DSH_VIDEO_BASE_ROOT || DEFAULT_VIDEO_BASE_ROOT,
  });
  globalThis.__DSH_VIDEO_REVIEW_RUNTIME__ = runtime;

  if (typeof ctx?.effect === "function") {
    ctx.effect(() => () => {
      if (globalThis.__DSH_VIDEO_REVIEW_RUNTIME__ === runtime) {
        delete globalThis.__DSH_VIDEO_REVIEW_RUNTIME__;
      }
      void runtime.dispose();
    });
  }

  let routesMounted = false;
  const directWs = safeCtxGet(ctx, "webServer");
  const directConn = safeCtxGet(ctx, "connection");
  if (directWs && directConn) {
    routesMounted = mountRoutes(ctx, directWs, directConn, runtime);
  }
  if (!routesMounted && typeof ctx?.inject === "function") {
    ctx.inject(["webServer", "connection"], (sub) => {
      if (routesMounted) return;
      const ws = safeCtxGet(sub, "webServer");
      const conn = safeCtxGet(sub, "connection");
      if (ws && conn) {
        routesMounted = mountRoutes(sub, ws, conn, runtime);
      }
    });
  }

  let toolsMounted = false;
  const directTools = safeCtxGet(ctx, "tools");
  if (directTools) {
    toolsMounted = mountTools(ctx, directTools, runtime);
  }
  if (!toolsMounted && typeof ctx?.inject === "function") {
    ctx.inject(["tools"], (sub) => {
      if (toolsMounted) return;
      const t = safeCtxGet(sub, "tools");
      if (t) {
        toolsMounted = mountTools(sub, t, runtime);
      }
    });
  }

  return runtime;
}

export default { name, inject, apply };
