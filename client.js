window.__ModuleLoader__.load({
  id: "dsh-video-review-bslab",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const name = "dsh-video-review-bslab";
    const inject = ["slots"];

    const STYLE_ID = "dsh-video-review-styles";
    const PREFS_KEY = "dsh-video-review:ui:v1";
    const DEFAULT_FPS = 24;
    const VIDEO_EXT_RE = /\.(?:mp4|m4v|mov|webm|mkv)$/i;
    const ABS_VIDEO_RE = /(?:file:\/\/\/[^\s"'<>`)\]]+|(?:\/Users|\/Volumes|\/tmp|\/private\/tmp|\/opt|\/var|~)\/[^\s"'<>`)\],;，。；]+)\.(?:mp4|m4v|mov|webm|mkv)(?:[?#][^\s"'<>`)\]]*)?/gi;

    const COLORS = [
      { id: "red", value: "#ff3b30", label: "红" },
      { id: "amber", value: "#f59e0b", label: "橙" },
      { id: "green", value: "#22c55e", label: "绿" },
      { id: "cyan", value: "#38bdf8", label: "青" },
      { id: "white", value: "#ffffff", label: "白" },
    ];

    const TOOLS = [
      { id: "rect", label: "框", title: "红框标记" },
      { id: "circle", label: "圈", title: "圆圈标记" },
      { id: "arrow", label: "箭", title: "箭头指示" },
      { id: "brush", label: "笔", title: "自由画笔" },
      { id: "number", label: "①", title: "顺序标号" },
      { id: "eraser", label: "擦", title: "橡皮擦（拖过即可擦掉图形，任意工具下右键也可单条删除）" },
    ];

    const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
    const SEEK_STEPS = [1, 2, 5, 10, 15, 30];

    const SAFE_ZONES = {
      off: null,
      "9:16": {
        label: "9:16 竖屏避让",
        top: 0.09,
        right: 0.145,
        bottom: 0.19,
        left: 0.07,
        notes: {
          top: "顶 9% 状态栏",
          right: "右 14.5% 互动栏",
          bottom: "底 19% 标题/进度",
          left: "左 7% 边距",
        },
      },
      "3:4": {
        label: "3:4 留白",
        top: 0.1,
        right: 0.1,
        bottom: 0.1,
        left: 0.1,
        notes: {
          top: "顶 10% 留白",
          right: "右 10%",
          bottom: "底 10% 留白",
          left: "左 10%",
        },
      },
      "16:9": {
        label: "16:9 留白",
        top: 0.1,
        right: 0.1,
        bottom: 0.1,
        left: 0.1,
        notes: {
          top: "顶 10% 留白",
          right: "右 10%",
          bottom: "底 10% 留白",
          left: "左 10%",
        },
      },
    };

    const CATEGORIES = [
      { id: "画面穿帮", label: "画面穿帮" },
      { id: "文字排版", label: "文字排版" },
      { id: "动作节奏", label: "动作节奏" },
      { id: "声音配乐", label: "声音配乐" },
      { id: "合规隐私", label: "合规隐私" },
    ];

    const TOP_SAFE_OFFSET = 52;
    const PORTAL_ID = "dsh-video-review-portal";

    const DEFAULT_PREFS = Object.freeze({
      dockMode: "float",
      x: 120,
      y: 72,
      width: 680,
      height: 620,
      dockWidthPct: 46,
      safeZone: "off",
      color: "#ff3b30",
      tool: "rect",
      seekStep: 5,
    });

    // ---- Pure Helpers (exported for unit testing) ----

    function clamp(n, min, max) {
      if (!Number.isFinite(n)) return min;
      return Math.min(max, Math.max(min, n));
    }

    function formatTimecode(seconds) {
      const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
      const totalMs = Math.round(s * 1000);
      const mins = Math.floor(totalMs / 60000);
      const secs = Math.floor((totalMs % 60000) / 1000);
      const ms = totalMs % 1000;
      return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
    }

    function formatTimecodeWithFrame(seconds, fps = DEFAULT_FPS) {
      const safeFps = Number.isFinite(fps) && fps > 0 ? fps : DEFAULT_FPS;
      const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
      const frame = Math.round(s * safeFps);
      return `${formatTimecode(s)} · F${frame}`;
    }

    function formatShortTime(seconds) {
      const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
      const totalTenths = Math.round(s * 10);
      const mins = Math.floor(totalTenths / 600);
      const secs = Math.floor((totalTenths % 600) / 10);
      const tenths = totalTenths % 10;
      return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
    }

    function computeSeekTarget(currentTime, deltaSeconds, duration) {
      const cur = Number.isFinite(currentTime) && currentTime > 0 ? currentTime : 0;
      const delta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
      const maxDur = Number.isFinite(duration) && duration > 0 ? duration : null;
      const raw = cur + delta;
      if (maxDur != null) return clamp(raw, 0, maxDur);
      return Math.max(0, raw);
    }

    function stepPlaybackRate(currentRate, direction, speeds = SPEEDS) {
      if (!Array.isArray(speeds) || !speeds.length) return 1;
      const cur = Number.isFinite(currentRate) ? currentRate : 1;
      let nearestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < speeds.length; i++) {
        const diff = Math.abs(speeds[i] - cur);
        if (diff < bestDiff) {
          bestDiff = diff;
          nearestIdx = i;
        }
      }
      const step = direction > 0 ? 1 : direction < 0 ? -1 : 0;
      return speeds[clamp(nearestIdx + step, 0, speeds.length - 1)];
    }

    function formatSeekHud(deltaSeconds, targetSeconds) {
      const d = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
      const abs = Math.abs(d);
      const absLabel = Math.abs(abs - Math.round(abs)) < 0.05 ? `${Math.round(abs)}s` : `${abs.toFixed(1)}s`;
      const prefix = d < 0 ? `⏪ -${absLabel}` : d > 0 ? `⏩ +${absLabel}` : "⏱";
      return `${prefix} · ${formatShortTime(targetSeconds)}`;
    }

    function getSafeZoneRects(mode, box) {
      const spec = SAFE_ZONES[mode];
      if (!spec || !box || box.width <= 0 || box.height <= 0) return null;
      const topH = box.height * spec.top;
      const bottomH = box.height * spec.bottom;
      const leftW = box.width * spec.left;
      const rightW = box.width * spec.right;
      return {
        label: spec.label,
        spec,
        inner: {
          x: box.x + leftW,
          y: box.y + topH,
          width: Math.max(0, box.width - leftW - rightW),
          height: Math.max(0, box.height - topH - bottomH),
        },
        zones: {
          top: { x: box.x, y: box.y, width: box.width, height: topH, label: spec.notes.top },
          bottom: { x: box.x, y: box.y + box.height - bottomH, width: box.width, height: bottomH, label: spec.notes.bottom },
          left: { x: box.x, y: box.y + topH, width: leftW, height: Math.max(0, box.height - topH - bottomH), label: spec.notes.left },
          right: { x: box.x + box.width - rightW, y: box.y + topH, width: rightW, height: Math.max(0, box.height - topH - bottomH), label: spec.notes.right },
        },
      };
    }

    function computeContainedRect(containerW, containerH, mediaW, mediaH) {
      if (containerW <= 0 || containerH <= 0) return { x: 0, y: 0, width: 0, height: 0 };
      if (mediaW <= 0 || mediaH <= 0) return { x: 0, y: 0, width: containerW, height: containerH };
      const containerRatio = containerW / containerH;
      const mediaRatio = mediaW / mediaH;
      if (mediaRatio > containerRatio) {
        const width = containerW;
        const height = width / mediaRatio;
        return { x: 0, y: (containerH - height) / 2, width, height };
      }
      const height = containerH;
      const width = height * mediaRatio;
      return { x: (containerW - width) / 2, y: 0, width, height };
    }

    function computeNormalizedBox(shapes) {
      if (!Array.isArray(shapes) || !shapes.length) return null;
      let minX = 1, minY = 1, maxX = 0, maxY = 0;
      let found = false;
      const include = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        found = true;
        minX = Math.min(minX, clamp(x, 0, 1));
        minY = Math.min(minY, clamp(y, 0, 1));
        maxX = Math.max(maxX, clamp(x, 0, 1));
        maxY = Math.max(maxY, clamp(y, 0, 1));
      };
      for (const s of shapes) {
        if (!s) continue;
        if (s.type === "rect" || s.type === "circle" || s.type === "arrow") {
          include(s.x1, s.y1);
          include(s.x2, s.y2);
        } else if (s.type === "brush" && Array.isArray(s.points)) {
          for (const p of s.points) include(p.x, p.y);
        } else if (s.type === "number") {
          include(s.x - 0.025, s.y - 0.025);
          include(s.x + 0.025, s.y + 0.025);
        }
      }
      if (!found) return null;
      return {
        x: Number(minX.toFixed(4)),
        y: Number(minY.toFixed(4)),
        w: Number(Math.max(0.005, maxX - minX).toFixed(4)),
        h: Number(Math.max(0.005, maxY - minY).toFixed(4)),
      };
    }

    function isLikelyLocalMediaPath(rawPath) {
      if (!rawPath || typeof rawPath !== "string") return false;
      const s = rawPath.trim();
      if (!s) return false;
      if (/^(?:https?:|data:|blob:)/i.test(s)) return false;
      if (s.startsWith("/plugins/") || s.startsWith("/api/")) return false;
      return s.startsWith("/") || s.startsWith("~/") || /^file:\/\//i.test(s) || /^[A-Za-z]:[\\/]/.test(s);
    }

    function resolveStreamUrlFromInfo(absPath, streamInfo, apiOrigin, locationLike) {
      if (!isLikelyLocalMediaPath(absPath)) return null;
      const cleanOrigin = String(apiOrigin || "").replace(/\/$/, "");
      const proto = String(locationLike?.protocol || "").toLowerCase();
      const host = String(locationLike?.hostname || "").toLowerCase();
      const isLocalDesktop = proto === "dsh-app:" || host === "127.0.0.1" || host === "localhost" || host === "::1";
      if (isLocalDesktop && streamInfo && streamInfo.ok && streamInfo.baseUrl && streamInfo.token) {
        const base = String(streamInfo.baseUrl).replace(/\/$/, "");
        return `${base}/stream?token=${encodeURIComponent(streamInfo.token)}&path=${encodeURIComponent(absPath)}`;
      }
      return `${cleanOrigin}/plugins/video-review/media?path=${encodeURIComponent(absPath)}`;
    }

    /**
     * Pure JS linear resampler + 16 kHz mono 16-bit PCM WAV encoder (44-byte RIFF/WAVE header).
     * Strictly compatible with DSH validateWave check.
     */
    function resampleLinear(samples, srcRate, dstRate) {
      if (!samples || !samples.length) return new Float32Array(0);
      if (srcRate === dstRate || !Number.isFinite(srcRate) || srcRate <= 0) {
        return samples instanceof Float32Array ? samples : new Float32Array(samples);
      }
      const ratio = srcRate / dstRate;
      const outLen = Math.max(1, Math.round(samples.length / ratio));
      const out = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const srcIdx = i * ratio;
        const i0 = Math.floor(srcIdx);
        const i1 = Math.min(samples.length - 1, i0 + 1);
        const frac = srcIdx - i0;
        out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
      }
      return out;
    }

    function encodeWav16kMono(floatSamples, inputSampleRate = 16000) {
      const targetRate = 16000;
      const mono = resampleLinear(floatSamples, inputSampleRate, targetRate);
      const numSamples = mono.length;
      const bytesPerSample = 2;
      const dataSize = numSamples * bytesPerSample;
      const buffer = new ArrayBuffer(44 + dataSize);
      const view = new DataView(buffer);

      const writeAscii = (offset, str) => {
        for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
      };

      writeAscii(0, "RIFF");
      view.setUint32(4, 36 + dataSize, true);
      writeAscii(8, "WAVE");
      writeAscii(12, "fmt ");
      view.setUint32(16, 16, true); // PCM chunk size
      view.setUint16(20, 1, true); // audioFormat = 1 (PCM)
      view.setUint16(22, 1, true); // numChannels = 1 (mono)
      view.setUint32(24, targetRate, true); // sampleRate = 16000
      view.setUint32(28, targetRate * 1 * bytesPerSample, true); // byteRate = 32000
      view.setUint16(32, 1 * bytesPerSample, true); // blockAlign = 2
      view.setUint16(34, 16, true); // bitsPerSample = 16
      writeAscii(36, "data");
      view.setUint32(40, dataSize, true);

      let offset = 44;
      for (let i = 0; i < numSamples; i++) {
        const s = Math.max(-1, Math.min(1, mono[i] || 0));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
      return new Uint8Array(buffer);
    }

    function uint8ToBase64(bytes) {
      if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
        return Buffer.from(bytes).toString("base64");
      }
      let bin = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(bin);
    }

    function baseNameOf(filePath) {
      if (!filePath || typeof filePath !== "string") return "";
      const clean = filePath.replace(/[\\/]+$/, "");
      const idx = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
      return idx >= 0 ? clean.slice(idx + 1) : clean;
    }

    function buildTimeRangeText(currentTime, inTime, outTime) {
      if (Number.isFinite(inTime) && Number.isFinite(outTime) && outTime > inTime) {
        return `[${formatTimecode(inTime)} – ${formatTimecode(outTime)}]`;
      }
      return `@ ${formatTimecodeWithFrame(currentTime)}`;
    }

    function buildQuickDispatchPrompt(action, ctxInfo) {
      const file = ctxInfo.videoPath || "(未选视频)";
      const span = buildTimeRangeText(ctxInfo.currentTime, ctxInfo.inTime, ctxInfo.outTime);
      const comment = (ctxInfo.comment || "").trim();
      const extra = comment ? `\n补充说明：${comment}` : "";
      const hasBox = ctxInfo.hasAnnotation ? "\n（已附带当前帧红框圈画图，请重点查看标记区域）" : "";
      switch (action) {
        case "bgm":
          return `请帮我替换视频「${file}」${span} 的配乐。\n优先使用 Google Flow Music 当前最新在役方案或本机音乐引擎重做该区间配乐，保留原人声/画面并完成双轨混音。${extra}${hasBox}`;
        case "voice_local":
          return `请帮我重做视频「${file}」${span} 的配音。\n方案：使用本机当前最新在役的离线语音合成方案（动态核验，不要写死旧型号）；整句自然呼吸不切气口，保留原画面双轨混音。${extra}${hasBox}`;
        case "voice_cloud":
          return `请帮我重做视频「${file}」${span} 的配音。\n方案：使用线上当前新一代语音方案（含氛围与情绪控制，动态核验最新在役方案，不要写死旧型号）；整句自然呼吸不切气口，保留原画面双轨混音。${extra}${hasBox}`;
        case "voice_auto":
          return `请帮我重做视频「${file}」${span} 的配音。\n方案：由你按本机与在线当前最新在役语音方案动态择优核验（不要写死旧型号）；整句自然呼吸不切气口，保留原画面双轨混音。${extra}${hasBox}`;
        case "polish_audio":
          return `请对视频「${file}」${span} 执行响度标准化与人声修音（目标 -14 LUFS），输出到新版本供我 A/B 试听。${extra}`;
        case "lut":
          return `请帮我为视频「${file}」${span} 做调色匹配并生成 .cube LUT 及改前改后对比图。${extra}${hasBox}`;
        case "cut":
          return `请对视频「${file}」的精确区间 ${span} 做无损裁切废帧或衔接提速，并保留备份。${extra}${hasBox}`;
        case "motion":
          return `请在视频「${file}」${span} 处按视频底座规范补充代码动效（注意 9:16 竖屏避让安全区）。${extra}${hasBox}`;
        case "compliance":
          return `请对视频「${file}」执行离线语音转写与广告法/合规红线体检，并给出风险时间点清单。${extra}`;
        default:
          return `视频审片返修：${file}\n时间：${span}\n意见：${comment || "请检查此处画面与节奏问题并提出修复方案"}${hasBox}`;
      }
    }

    // ---- Host / DOM Helpers ----

    function pointToSegmentDist(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq <= 1e-12) return Math.hypot(px - x1, py - y1);
      const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    function hitTestShape(shape, pt, threshold = 0.03) {
      if (!shape || !pt) return false;
      const { x, y } = pt;
      if (shape.type === "rect") {
        const minX = Math.min(shape.x1, shape.x2);
        const maxX = Math.max(shape.x1, shape.x2);
        const minY = Math.min(shape.y1, shape.y2);
        const maxY = Math.max(shape.y1, shape.y2);
        if (x < minX - threshold || x > maxX + threshold || y < minY - threshold || y > maxY + threshold) return false;
        const nearH = Math.abs(y - minY) <= threshold || Math.abs(y - maxY) <= threshold;
        const nearV = Math.abs(x - minX) <= threshold || Math.abs(x - maxX) <= threshold;
        return nearH || nearV || (x >= minX && x <= maxX && y >= minY && y <= maxY);
      }
      if (shape.type === "circle") {
        const cx = (shape.x1 + shape.x2) / 2;
        const cy = (shape.y1 + shape.y2) / 2;
        const rx = Math.max(threshold, Math.abs(shape.x2 - shape.x1) / 2);
        const ry = Math.max(threshold, Math.abs(shape.y2 - shape.y1) / 2);
        const nx = (x - cx) / (rx + threshold);
        const ny = (y - cy) / (ry + threshold);
        return nx * nx + ny * ny <= 1;
      }
      if (shape.type === "arrow") {
        return pointToSegmentDist(x, y, shape.x1, shape.y1, shape.x2, shape.y2) <= threshold;
      }
      if (shape.type === "brush" && Array.isArray(shape.points) && shape.points.length) {
        if (shape.points.length === 1) {
          return Math.hypot(x - shape.points[0].x, y - shape.points[0].y) <= threshold;
        }
        for (let i = 1; i < shape.points.length; i++) {
          const p0 = shape.points[i - 1];
          const p1 = shape.points[i];
          if (pointToSegmentDist(x, y, p0.x, p0.y, p1.x, p1.y) <= threshold) return true;
        }
        return false;
      }
      if (shape.type === "number") {
        return Math.hypot(x - shape.x, y - shape.y) <= Math.max(threshold, 0.04);
      }
      return false;
    }

    function getReactDOM() {
      try {
        const mod = require("react-dom");
        return mod?.default || mod || null;
      } catch {
        return globalThis.ReactDOM || null;
      }
    }

    function ensurePortalHost() {
      if (typeof document === "undefined" || !document.body) return null;
      let host = document.getElementById(PORTAL_ID);
      if (!host) {
        host = document.createElement("div");
        host.id = PORTAL_ID;
        host.setAttribute("data-window-drag-exclude", "true");
        document.body.appendChild(host);
      }
      return host;
    }

    function getReact() {
      try {
        const mod = require("react");
        return mod?.default || mod || null;
      } catch {
        return globalThis.React || null;
      }
    }

    function getApiOrigin() {
      try {
        const boot = window.__DSH_BOOT__;
        if (boot && typeof boot.apiOrigin === "string" && boot.apiOrigin) return boot.apiOrigin.replace(/\/$/, "");
        if (boot && typeof boot.origin === "string" && boot.origin) return boot.origin.replace(/\/$/, "");
      } catch {}
      return typeof window !== "undefined" ? window.location.origin : "";
    }

    function loadPrefs() {
      try {
        const raw = globalThis.localStorage?.getItem(PREFS_KEY);
        if (!raw) return { ...DEFAULT_PREFS };
        const parsed = JSON.parse(raw);
        return {
          dockMode: ["float", "dock-left", "dock-right", "mini"].includes(parsed?.dockMode) ? parsed.dockMode : DEFAULT_PREFS.dockMode,
          x: Number.isFinite(parsed?.x) ? parsed.x : DEFAULT_PREFS.x,
          y: Number.isFinite(parsed?.y) ? Math.max(TOP_SAFE_OFFSET, parsed.y) : DEFAULT_PREFS.y,
          width: Number.isFinite(parsed?.width) ? clamp(parsed.width, 420, 1600) : DEFAULT_PREFS.width,
          height: Number.isFinite(parsed?.height) ? clamp(parsed.height, 360, 1200) : DEFAULT_PREFS.height,
          dockWidthPct: Number.isFinite(parsed?.dockWidthPct) ? clamp(parsed.dockWidthPct, 28, 72) : DEFAULT_PREFS.dockWidthPct,
          safeZone: Object.prototype.hasOwnProperty.call(SAFE_ZONES, parsed?.safeZone) ? parsed.safeZone : DEFAULT_PREFS.safeZone,
          color: typeof parsed?.color === "string" ? parsed.color : DEFAULT_PREFS.color,
          tool: TOOLS.some((t) => t.id === parsed?.tool) ? parsed.tool : DEFAULT_PREFS.tool,
          seekStep: SEEK_STEPS.includes(Number(parsed?.seekStep)) ? Number(parsed.seekStep) : DEFAULT_PREFS.seekStep,
        };
      } catch {
        return { ...DEFAULT_PREFS };
      }
    }

    function savePrefs(prefs) {
      try {
        globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify(prefs));
      } catch {}
    }

    function apiUrl(path) {
      return `${getApiOrigin()}/plugins/video-review${path}`;
    }

    async function apiFetchJson(path, opts = {}) {
      const resp = await fetch(apiUrl(path), {
        credentials: "same-origin",
        headers: opts.body ? { "Content-Type": "application/json", ...(opts.headers || {}) } : opts.headers,
        ...opts,
      });
      let data = null;
      try {
        data = await resp.json();
      } catch {}
      if (!resp.ok) {
        const err = new Error(data?.error || `请求失败（HTTP ${resp.status}）`);
        err.status = resp.status;
        err.data = data;
        throw err;
      }
      return data;
    }

    function dataUrlToFile(dataUrl, filename = "video-review.png") {
      const [header, b64] = String(dataUrl).split(",");
      const mimeMatch = /^data:([^;]+);/i.exec(header || "");
      const mime = mimeMatch ? mimeMatch[1] : "image/png";
      const binary = atob(b64 || "");
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new File([bytes], filename, { type: mime });
    }

    function findComposerInput() {
      if (typeof document === "undefined") return null;
      const candidates = [
        ...document.querySelectorAll('[data-composer-input], textarea[placeholder], [contenteditable="true"][role="textbox"], div[contenteditable="true"]'),
      ].filter((el) => {
        if (!el || !el.isConnected) return false;
        if (el.closest?.(".dvr-root")) return false;
        const rect = el.getBoundingClientRect?.();
        return rect && rect.width > 80 && rect.height > 18;
      });
      if (!candidates.length) return null;
      candidates.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
      return candidates[0];
    }

    function findComposerFileInput(composerEl) {
      const scope = composerEl?.closest?.("[data-composer-card], [data-composer-dock], [data-composer], form") || document;
      const inputs = [...scope.querySelectorAll('input[type="file"]')];
      return inputs.find((i) => !i.disabled) || inputs[0] || null;
    }

    function countComposerImageThumbs(target) {
      const scope = target?.closest?.("[data-composer-card], [data-composer-dock], [data-composer], form");
      if (!scope) return 0;
      return scope.querySelectorAll('img[src^="blob:"], img[src^="data:image/"], [data-attachment-item]').length;
    }

    function attachImageToComposer(dataUrl, filename = "video-review.png") {
      if (!dataUrl || typeof document === "undefined" || typeof DataTransfer === "undefined") {
        return { ok: false, method: "none" };
      }
      let file;
      try {
        file = dataUrlToFile(dataUrl, filename);
      } catch {
        return { ok: false, method: "none" };
      }
      const target = findComposerInput();
      if (!target || !target.closest?.("[data-composer-card], [data-composer-dock], [data-composer], form")) {
        return { ok: false, method: "none" };
      }
      const fileInput = findComposerFileInput(target);
      if (fileInput) {
        try {
          const dt = new DataTransfer();
          dt.items.add(file);
          const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files");
          if (desc?.set) desc.set.call(fileInput, dt.files);
          else fileInput.files = dt.files;
          fileInput.dispatchEvent(new Event("change", { bubbles: true }));
          target.focus?.();
          return { ok: true, method: "file-input" };
        } catch {}
      }
      try {
        const thumbsBefore = countComposerImageThumbs(target);
        target.focus?.();
        const dt = new DataTransfer();
        dt.items.add(file);
        const evt = typeof ClipboardEvent === "function"
          ? new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt })
          : Object.defineProperty(new Event("paste", { bubbles: true, cancelable: true }), "clipboardData", { value: dt, configurable: true });
        const notCancelled = target.dispatchEvent(evt);
        if (!notCancelled || countComposerImageThumbs(target) > thumbsBefore) {
          return { ok: true, method: "paste" };
        }
      } catch {}
      try {
        const dropZone = target.closest?.("[data-composer], form") || target;
        const dt = new DataTransfer();
        dt.items.add(file);
        const dropEvt = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt });
        if (!dropZone.dispatchEvent(dropEvt)) {
          target.focus?.();
          return { ok: true, method: "drop" };
        }
      } catch {}
      return { ok: false, method: "none" };
    }

    function sendToComposer(text, { autoSubmit = false } = {}) {
      const inputEl = findComposerInput();
      if (!inputEl) return false;
      inputEl.focus();
      if (inputEl instanceof HTMLTextAreaElement || inputEl instanceof HTMLInputElement) {
        const proto = inputEl instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        const tracker = inputEl._valueTracker;
        if (tracker && typeof tracker.setValue === "function") tracker.setValue(inputEl.value ?? "");
        if (setter) setter.call(inputEl, text);
        else inputEl.value = text;
        inputEl.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        inputEl.dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        let inserted = false;
        try {
          const sel = window.getSelection?.();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(inputEl);
            sel.removeAllRanges();
            sel.addRange(range);
          }
          inserted = document.execCommand("insertText", false, text);
        } catch {}
        if (!inserted) {
          inputEl.textContent = text;
          inputEl.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        }
      }
      if (autoSubmit) {
        requestAnimationFrame(() => {
          setTimeout(() => {
            const scope = inputEl.closest('form, [data-composer], [data-composer-card], [data-composer-dock]');
            const sendBtn = scope?.querySelector('button[type="submit"], button[aria-label*="发送"], button[aria-label*="Send"]');
            if (sendBtn && !sendBtn.disabled) {
              sendBtn.click();
            } else {
              inputEl.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
            }
          }, 90);
        });
      }
      return true;
    }

    function detectCurrentSessionId() {
      try {
        const m = String(window.location?.pathname || "").match(/\/sessions?\/([^/?#]+)/i);
        if (m) return decodeURIComponent(m[1]);
        const q = new URLSearchParams(window.location?.search || "").get("sessionId");
        if (q) return q;
      } catch {}
      return "";
    }

    function normalizeScannedVideoPath(raw) {
      if (!raw || typeof raw !== "string") return "";
      let s = raw.trim();
      if (!s) return "";
      if (
        (s.startsWith("<") && s.endsWith(">")) ||
        (s.startsWith('"') && s.endsWith('"')) ||
        (s.startsWith("'") && s.endsWith("'")) ||
        (s.startsWith("`") && s.endsWith("`"))
      ) {
        s = s.slice(1, -1).trim();
      }
      if (s.includes("path=")) {
        try {
          const base = typeof window !== "undefined" && window.location?.origin ? window.location.origin : "http://127.0.0.1";
          const u = new URL(s, base);
          const qPath = u.searchParams.get("path");
          if (qPath) s = qPath.trim();
        } catch {}
      }
      s = s.split(/[?#]/, 1)[0];
      if (/^file:\/\//i.test(s)) {
        s = s.replace(/^file:\/\/(?:localhost)?(?=\/)/i, "");
      }
      try {
        if (/%[0-9A-Fa-f]{2}/.test(s)) s = decodeURIComponent(s);
      } catch {}
      s = s.replace(/:(\d+)(?:[-–:]\d+)*$/, "").trim();
      if (!s || !VIDEO_EXT_RE.test(s) || !isLikelyLocalMediaPath(s)) return "";
      return s;
    }

    function extractVideoPathsFromDom(doc = typeof document !== "undefined" ? document : null) {
      if (!doc) return [];
      const linkPaths = [];
      const textPaths = [];
      const seen = new Set();
      const pushUnique = (list, raw) => {
        const p = normalizeScannedVideoPath(raw);
        if (!p || seen.has(p)) return;
        seen.add(p);
        list.push(p);
      };

      try {
        const links = [...(doc.querySelectorAll?.("a[href], [data-path], [data-file-path], [data-filepath], [data-local-path], [data-full-path], [data-abs-path]") || [])];
        for (const el of links) {
          if (el?.closest?.(`#${PORTAL_ID}`)) continue;
          const candidates = [
            el.getAttribute?.("data-path"),
            el.getAttribute?.("data-file-path"),
            el.getAttribute?.("data-filepath"),
            el.getAttribute?.("data-local-path"),
            el.getAttribute?.("data-full-path"),
            el.getAttribute?.("data-abs-path"),
            el.getAttribute?.("href"),
          ];
          for (const raw of candidates) {
            if (raw) pushUnique(linkPaths, raw);
          }
        }
      } catch {}

      try {
        const text = doc.body?.innerText || "";
        const matches = text.match(ABS_VIDEO_RE);
        if (matches && matches.length) {
          for (const m of matches) pushUnique(textPaths, m);
        }
      } catch {}

      return [...linkPaths, ...textPaths];
    }

    function scanRecentVideoPathFromDom(doc = typeof document !== "undefined" ? document : null) {
      const all = extractVideoPathsFromDom(doc);
      if (!all.length) return "";
      const nonBuild = all.filter((p) => !/\/\.build\//i.test(p));
      const pool = nonBuild.length ? nonBuild : all;
      return pool[pool.length - 1];
    }

    // ---- Stream Info Cache (shared across plugins) ----

    let cachedStreamInfo = null;
    let streamInfoPromise = null;

    async function ensureStreamInfo(force = false) {
      if (cachedStreamInfo?.ok && !force) return cachedStreamInfo;
      if (streamInfoPromise && !force) return streamInfoPromise;
      streamInfoPromise = apiFetchJson("/stream-info")
        .then((data) => {
          if (data?.ok) cachedStreamInfo = data;
          return data;
        })
        .catch(() => null)
        .finally(() => {
          streamInfoPromise = null;
        });
      return streamInfoPromise;
    }

    function getStreamUrlSync(filePath) {
      if (!filePath || typeof filePath !== "string") return null;
      if (!cachedStreamInfo?.ok) {
        void ensureStreamInfo();
        return null;
      }
      return resolveStreamUrlFromInfo(filePath, cachedStreamInfo, getApiOrigin(), globalThis.location);
    }

    async function resolveStreamUrlAsync(filePath) {
      if (!filePath || typeof filePath !== "string") return null;
      const info = await ensureStreamInfo();
      return resolveStreamUrlFromInfo(filePath, info, getApiOrigin(), globalThis.location);
    }

    // ---- Styles ----

    function ensureStyles() {
      if (typeof document === "undefined") return;
      if (document.getElementById(STYLE_ID)) return;
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `
#${PORTAL_ID},
#${PORTAL_ID} *,
.dvr-hdr-btn,
.dvr-root,
.dvr-root *,
.dvr-mini,
.dvr-mini * {
  -webkit-app-region: no-drag !important;
  app-region: no-drag !important;
}
.dvr-hdr-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid rgba(128, 128, 128, 0.28);
  background: rgba(128, 128, 128, 0.1);
  color: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.dvr-hdr-btn:hover {
  background: rgba(128, 128, 128, 0.2);
  border-color: rgba(255, 59, 48, 0.45);
}
.dvr-root {
  position: fixed;
  z-index: 2147483500;
  display: flex;
  flex-direction: column;
  background: rgba(20, 21, 26, 0.96);
  color: #f4f4f5;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
  font-size: 12px;
  overflow: hidden;
  box-sizing: border-box;
}
.dvr-root--float {
  border-radius: 14px;
}
.dvr-root--dock-left {
  top: ${TOP_SAFE_OFFSET}px !important;
  left: 0 !important;
  bottom: 0 !important;
  height: calc(100vh - ${TOP_SAFE_OFFSET}px) !important;
  border-radius: 0 12px 12px 0;
  border-left: 0;
}
.dvr-root--dock-right {
  top: ${TOP_SAFE_OFFSET}px !important;
  right: 0 !important;
  bottom: 0 !important;
  height: calc(100vh - ${TOP_SAFE_OFFSET}px) !important;
  border-radius: 12px 0 0 12px;
  border-right: 0;
}
.dvr-mini {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 2147483500;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(22, 23, 29, 0.95);
  color: #f4f4f5;
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(14px);
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
.dvr-mini:hover {
  border-color: rgba(255, 59, 48, 0.65);
}
.dvr-titlebar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  background: rgba(255, 255, 255, 0.04);
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  user-select: none;
  flex-shrink: 0;
}
.dvr-titlebar--drag {
  cursor: grab;
}
.dvr-titlebar--drag:active {
  cursor: grabbing;
}
.dvr-grip {
  opacity: 0.55;
  font-size: 13px;
  letter-spacing: -1px;
  flex-shrink: 0;
}
.dvr-title {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 600;
  font-size: 12.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dvr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 3px 7px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #e4e4e7;
  font-size: 11px;
  line-height: 1.3;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.dvr-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.14);
}
.dvr-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.dvr-btn--active {
  background: rgba(255, 59, 48, 0.24);
  border-color: rgba(255, 59, 48, 0.72);
  color: #ffd5d2;
}
.dvr-btn--primary {
  background: rgba(59, 130, 246, 0.28);
  border-color: rgba(59, 130, 246, 0.72);
  color: #dbeafe;
}
.dvr-btn--accent {
  background: rgba(16, 185, 129, 0.24);
  border-color: rgba(16, 185, 129, 0.72);
  color: #d1fae5;
}
.dvr-btn--seek {
  font-variant-numeric: tabular-nums;
}
.dvr-row {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.dvr-subbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(0, 0, 0, 0.22);
  flex-shrink: 0;
}
.dvr-stage {
  position: relative;
  flex: 1 1 260px;
  min-height: 200px;
  background: #0b0c10;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  user-select: none;
}
.dvr-stage video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  pointer-events: none;
}
.dvr-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}
.dvr-canvas--eraser {
  cursor: cell;
}
.dvr-empty {
  color: #a1a1aa;
  text-align: center;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
}
.dvr-controls {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 7px 10px;
  background: rgba(255, 255, 255, 0.03);
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
}
.dvr-scrub-wrap {
  position: relative;
  height: 20px;
  display: flex;
  align-items: center;
  cursor: pointer;
}
.dvr-scrub-track {
  position: relative;
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  transition: height 0.12s ease;
}
.dvr-scrub-wrap:hover .dvr-scrub-track {
  height: 8px;
}
.dvr-scrub-tip {
  position: absolute;
  bottom: 18px;
  transform: translateX(-50%);
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(15, 16, 22, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #f4f4f5;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
  z-index: 25;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}
.dvr-seek-hud {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(15, 16, 22, 0.84);
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #ffffff;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
  pointer-events: none;
  z-index: 22;
  white-space: nowrap;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
}
.dvr-scrub-io {
  position: absolute;
  top: 0;
  bottom: 0;
  background: rgba(245, 158, 11, 0.48);
  border-radius: 999px;
}
.dvr-scrub-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  background: #ff3b30;
  border-radius: 999px;
}
.dvr-scrub-thumb {
  position: absolute;
  top: 50%;
  width: 12px;
  height: 12px;
  border-radius: 999px;
  background: #fff;
  border: 2px solid #ff3b30;
  transform: translate(-50%, -50%);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
}
.dvr-scrub-marker {
  position: absolute;
  top: 50%;
  width: 7px;
  height: 7px;
  background: #f59e0b;
  border: 1px solid #fff;
  transform: translate(-50%, -50%) rotate(45deg);
  cursor: pointer;
}
.dvr-timecode {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: #e4e4e7;
  white-space: nowrap;
}
.dvr-timecode-dur {
  color: #a1a1aa;
}
.dvr-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  max-height: 290px;
  overflow-y: auto;
  flex-shrink: 0;
}
.dvr-select, .dvr-input, .dvr-textarea {
  background: rgba(0, 0, 0, 0.36);
  color: #f4f4f5;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 7px;
  padding: 4px 7px;
  font: inherit;
  font-size: 11.5px;
  outline: none;
}
.dvr-textarea {
  flex: 1 1 auto;
  min-height: 46px;
  resize: vertical;
  line-height: 1.4;
}
.dvr-textarea:focus, .dvr-input:focus {
  border-color: rgba(255, 59, 48, 0.65);
}
.dvr-color-dot {
  width: 15px;
  height: 15px;
  border-radius: 999px;
  border: 2px solid transparent;
  cursor: pointer;
  padding: 0;
}
.dvr-color-dot--active {
  border-color: #fff;
  box-shadow: 0 0 0 1px #000;
}
.dvr-rec-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #ff3b30;
  animation: dvr-pulse 1s ease-in-out infinite;
}
@keyframes dvr-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.35; transform: scale(0.75); }
}
.dvr-toast {
  position: absolute;
  left: 50%;
  top: 44px;
  transform: translateX(-50%);
  padding: 5px 11px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: #fff;
  font-size: 11.5px;
  pointer-events: none;
  z-index: 30;
  white-space: nowrap;
}
.dvr-kpi-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 11px;
}
.dvr-kpi-ok { color: #4ade80; }
.dvr-kpi-warn { color: #fbbf24; }
.dvr-kpi-bad { color: #f87171; }
.dvr-ann-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 110px;
  overflow-y: auto;
}
.dvr-ann-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 7px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  font-size: 11px;
  cursor: pointer;
}
.dvr-ann-item:hover {
  background: rgba(255, 255, 255, 0.11);
}
.dvr-resize-se {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
  z-index: 12;
}
.dvr-resize-sw {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: nesw-resize;
  z-index: 12;
}
.dvr-resize-edge-r {
  position: absolute;
  top: 40px;
  right: 0;
  bottom: 14px;
  width: 7px;
  cursor: ew-resize;
  z-index: 11;
}
.dvr-resize-edge-l {
  position: absolute;
  top: 40px;
  left: 0;
  bottom: 14px;
  width: 7px;
  cursor: ew-resize;
  z-index: 11;
}
.dvr-resize-edge-b {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 0;
  height: 7px;
  cursor: ns-resize;
  z-index: 11;
}
.dvr-popover {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 7px;
  background: rgba(15, 16, 22, 0.98);
  border: 1px solid rgba(255, 255, 255, 0.22);
}
.dvr-sheet-preview {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px;
  border-radius: 7px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.dvr-sheet-preview img {
  max-width: 100%;
  max-height: 150px;
  object-fit: contain;
  border-radius: 4px;
}
`;
      document.head.appendChild(style);
    }

    // ---- Canvas Drawing & Compositing ----

    function drawSingleShape(ctx, shape, rect, scale = 1) {
      const toX = (nx) => rect.x + nx * rect.width;
      const toY = (ny) => rect.y + ny * rect.height;
      const color = shape.color || "#ff3b30";
      const lw = Math.max(2, Math.round((shape.lineWidth || 3) * scale));
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = lw;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (shape.type === "rect") {
        const x1 = toX(shape.x1), y1 = toY(shape.y1);
        const x2 = toX(shape.x2), y2 = toY(shape.y2);
        ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      } else if (shape.type === "circle") {
        const x1 = toX(shape.x1), y1 = toY(shape.y1);
        const x2 = toX(shape.x2), y2 = toY(shape.y2);
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
        const rx = Math.max(2, Math.abs(x2 - x1) / 2);
        const ry = Math.max(2, Math.abs(y2 - y1) / 2);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (shape.type === "arrow") {
        const x1 = toX(shape.x1), y1 = toY(shape.y1);
        const x2 = toX(shape.x2), y2 = toY(shape.y2);
        const head = 12 * scale;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      } else if (shape.type === "brush" && Array.isArray(shape.points) && shape.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(toX(shape.points[0].x), toY(shape.points[0].y));
        for (let i = 1; i < shape.points.length; i++) {
          ctx.lineTo(toX(shape.points[i].x), toY(shape.points[i].y));
        }
        ctx.stroke();
      } else if (shape.type === "number") {
        const cx = toX(shape.x), cy = toY(shape.y);
        const r = 13 * scale;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, 2 * scale);
        ctx.strokeStyle = "#fff";
        ctx.stroke();
        ctx.fillStyle = color === "#ffffff" ? "#111827" : "#ffffff";
        ctx.font = `bold ${Math.round(13 * scale)}px -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(shape.num || 1), cx, cy + 0.5 * scale);
      }
      ctx.restore();
    }

    function drawSafeZoneOverlay(ctx, mode, rect, dpr = 1) {
      const sz = getSafeZoneRects(mode, rect);
      if (!sz) return;
      ctx.save();
      ctx.fillStyle = "rgba(255, 59, 48, 0.16)";
      for (const key of ["top", "bottom", "left", "right"]) {
        const z = sz.zones[key];
        if (z.width > 0 && z.height > 0) ctx.fillRect(z.x, z.y, z.width, z.height);
      }
      ctx.strokeStyle = "rgba(255, 59, 48, 0.85)";
      ctx.lineWidth = Math.max(1, 1.5 * dpr);
      ctx.setLineDash([5 * dpr, 4 * dpr]);
      ctx.strokeRect(sz.inner.x, sz.inner.y, sz.inner.width, sz.inner.height);
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.font = `600 ${Math.round(10 * dpr)}px -apple-system, "PingFang SC", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (sz.zones.top.height > 12 * dpr) {
        ctx.fillText(sz.zones.top.label, sz.zones.top.x + sz.zones.top.width / 2, sz.zones.top.y + sz.zones.top.height / 2);
      }
      if (sz.zones.bottom.height > 12 * dpr) {
        ctx.fillText(sz.zones.bottom.label, sz.zones.bottom.x + sz.zones.bottom.width / 2, sz.zones.bottom.y + sz.zones.bottom.height / 2);
      }
      ctx.restore();
    }

    function captureFrameDataUrls(videoEl, shapes = [], includeAnnotations = true) {
      if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
        return { rawDataUrl: null, annotatedDataUrl: null };
      }
      try {
        const w = videoEl.videoWidth;
        const h = videoEl.videoHeight;
        const rawCanvas = document.createElement("canvas");
        rawCanvas.width = w;
        rawCanvas.height = h;
        const rawCtx = rawCanvas.getContext("2d");
        rawCtx.drawImage(videoEl, 0, 0, w, h);
        const rawDataUrl = rawCanvas.toDataURL("image/png");

        if (!includeAnnotations || !shapes.length) {
          return { rawDataUrl, annotatedDataUrl: rawDataUrl };
        }
        const annCanvas = document.createElement("canvas");
        annCanvas.width = w;
        annCanvas.height = h;
        const annCtx = annCanvas.getContext("2d");
        annCtx.drawImage(rawCanvas, 0, 0);
        const scale = Math.max(1, Math.min(w, h) / 480);
        const fullRect = { x: 0, y: 0, width: w, height: h };
        for (const s of shapes) drawSingleShape(annCtx, s, fullRect, scale);
        return { rawDataUrl, annotatedDataUrl: annCanvas.toDataURL("image/png") };
      } catch {
        return { rawDataUrl: null, annotatedDataUrl: null };
      }
    }

    // ---- Shared Controller Store (allows header button, SSE, window API to drive overlay) ----

    const listeners = new Set();
    let sharedState = {
      open: false,
      videoPath: "",
      comparePath: "",
      activeSlot: "A",
      seekTime: null,
      seekSeq: 0,
      inTime: null,
      outTime: null,
      note: "",
      reloadSeq: 0,
    };

    function updateShared(patch) {
      sharedState = { ...sharedState, ...patch };
      for (const fn of listeners) {
        try {
          fn(sharedState);
        } catch {}
      }
    }

    function subscribeShared(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    function openVideoReview(videoPath, opts = {}) {
      const rawExplicit = typeof videoPath === "string" ? videoPath.trim() : "";
      const explicitPath = normalizeScannedVideoPath(rawExplicit) || rawExplicit;
      let targetPath = explicitPath;
      if (!targetPath) {
        const scanned = scanRecentVideoPathFromDom();
        if (scanned && (!sharedState.open || !sharedState.videoPath)) {
          targetPath = scanned;
        } else {
          targetPath = sharedState.videoPath || scanned || "";
        }
      }
      const switchedVideo = Boolean(targetPath && targetPath !== sharedState.videoPath);
      const next = { open: true };
      if (targetPath) {
        next.videoPath = targetPath;
        if (switchedVideo || explicitPath) next.activeSlot = "A";
      }
      if (switchedVideo) {
        next.comparePath = "";
        next.inTime = null;
        next.outTime = null;
        next.note = "";
        next.seekTime = null;
      }
      if (typeof opts.comparePath === "string") next.comparePath = opts.comparePath.trim();
      if (Number.isFinite(opts.time)) {
        next.seekTime = Math.max(0, opts.time);
        next.seekSeq = sharedState.seekSeq + 1;
      }
      if (opts.inTime !== undefined) next.inTime = Number.isFinite(opts.inTime) ? opts.inTime : null;
      if (opts.outTime !== undefined) next.outTime = Number.isFinite(opts.outTime) ? opts.outTime : null;
      if (typeof opts.note === "string") next.note = opts.note;
      if (opts.dockMode && ["float", "dock-left", "dock-right", "mini"].includes(opts.dockMode)) {
        const prefs = loadPrefs();
        prefs.dockMode = opts.dockMode;
        savePrefs(prefs);
        next.dockModeOverride = opts.dockMode;
      }
      updateShared(next);
    }

    // ---- React Components ----

    function buildComponents(React) {
      const h = React.createElement;
      const { useState, useEffect, useRef, useCallback } = React;

      function HeaderButton() {
        return h(
          "button",
          {
            type: "button",
            className: "dvr-hdr-btn",
            title: "打开独立审片窗（回拖/圈画/口播/Agent 调度）",
            onClick: () => {
              if (sharedState.open) {
                const p = loadPrefs();
                if (p.dockMode === "mini") openVideoReview(sharedState.videoPath, { dockMode: "float" });
                else updateShared({ open: false });
              } else {
                openVideoReview();
              }
            },
          },
          "🎬 审片",
        );
      }

      function VideoReviewOverlay() {
        const [shared, setShared] = useState(sharedState);
        const [prefs, setPrefs] = useState(() => loadPrefs());
        const [videos, setVideos] = useState([]);
        const [activeSrc, setActiveSrc] = useState("");
        const [isPlaying, setIsPlaying] = useState(false);
        const [currentTime, setCurrentTime] = useState(0);
        const [duration, setDuration] = useState(0);
        const [playbackRate, setPlaybackRate] = useState(1);
        const [inTime, setInTime] = useState(null);
        const [outTime, setOutTime] = useState(null);
        const [loopIO, setLoopIO] = useState(false);
        const [videoFps, setVideoFps] = useState(DEFAULT_FPS);
        const [category, setCategory] = useState("画面穿帮");
        const [comment, setComment] = useState("");
        const [shapes, setShapes] = useState([]);
        const [annotations, setAnnotations] = useState([]);
        const [selectedAnnId, setSelectedAnnId] = useState(null);
        const [showAnnList, setShowAnnList] = useState(false);
        const [toast, setToast] = useState("");
        const [inspectReport, setInspectReport] = useState(null);
        const [contactSheet, setContactSheet] = useState(null);
        const [busyAction, setBusyAction] = useState("");
        const [showVoiceMenu, setShowVoiceMenu] = useState(false);
        const [showPolishMenu, setShowPolishMenu] = useState(false);
        const [showLutBox, setShowLutBox] = useState(false);
        const [showPathBox, setShowPathBox] = useState(false);
        const [manualPath, setManualPath] = useState("");
        const [lutRefPath, setLutRefPath] = useState("");
        const [recording, setRecording] = useState(false);
        const [recSeconds, setRecSeconds] = useState(0);
        const [seekHud, setSeekHud] = useState("");
        const [hoverScrub, setHoverScrub] = useState(null);
        const [loadError, setLoadError] = useState("");

        const rootRef = useRef(null);
        const stageRef = useRef(null);
        const videoRef = useRef(null);
        const canvasRef = useRef(null);
        const dragRef = useRef(null);
        const scrubRef = useRef(false);
        const drawingRef = useRef(null);
        const pendingSeekRef = useRef(null);
        const lastVideoPathRef = useRef(sharedState.videoPath || "");
        const toastTimerRef = useRef(null);
        const seekHudTimerRef = useRef(null);
        const holdSeekRef = useRef(null);
        const audioRecRef = useRef(null);
        const recTimerRef = useRef(null);
        const streamFallbackTriedRef = useRef(false);

        const activeVideoPath = shared.activeSlot === "B" && shared.comparePath ? shared.comparePath : shared.videoPath;
        const seekStep = SEEK_STEPS.includes(Number(prefs.seekStep)) ? Number(prefs.seekStep) : DEFAULT_PREFS.seekStep;

        const notify = useCallback((msg) => {
          setToast(msg);
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
          toastTimerRef.current = setTimeout(() => setToast(""), 2800);
        }, []);

        const flashSeekHud = useCallback((msg) => {
          setSeekHud(msg);
          if (seekHudTimerRef.current) clearTimeout(seekHudTimerRef.current);
          seekHudTimerRef.current = setTimeout(() => setSeekHud(""), 750);
        }, []);

        const seekTo = useCallback((targetSeconds, { pause = false, hudLabel = "" } = {}) => {
          const v = videoRef.current;
          if (!v) return null;
          const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : duration;
          const nextT = computeSeekTarget(targetSeconds, 0, dur);
          if (pause && !v.paused) v.pause();
          v.currentTime = nextT;
          setCurrentTime(nextT);
          if (hudLabel) flashSeekHud(hudLabel);
          return nextT;
        }, [duration, flashSeekHud]);

        const seekBy = useCallback((deltaSeconds, { pause = false, showHud = true } = {}) => {
          const v = videoRef.current;
          if (!v) return null;
          const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : duration;
          const baseT = Number.isFinite(v.currentTime) ? v.currentTime : currentTime;
          const nextT = computeSeekTarget(baseT, deltaSeconds, dur);
          if (pause && !v.paused) v.pause();
          v.currentTime = nextT;
          setCurrentTime(nextT);
          if (showHud) flashSeekHud(formatSeekHud(deltaSeconds, nextT));
          return nextT;
        }, [currentTime, duration, flashSeekHud]);

        const changePlaybackRate = useCallback((nextRate, showHud = true) => {
          const r = Number(nextRate) || 1;
          setPlaybackRate(r);
          if (videoRef.current) videoRef.current.playbackRate = r;
          if (showHud) flashSeekHud(`⚡ 倍速 ${r}x`);
        }, [flashSeekHud]);

        const stopHoldSeek = useCallback(() => {
          const hState = holdSeekRef.current;
          if (!hState) return;
          if (hState.delayTimer) clearTimeout(hState.delayTimer);
          if (hState.repeatTimer) clearInterval(hState.repeatTimer);
          if (hState.captureEl && hState.pointerId != null) {
            try { hState.captureEl.releasePointerCapture?.(hState.pointerId); } catch {}
          }
          holdSeekRef.current = null;
        }, []);

        const startHoldSeek = useCallback((direction, e) => {
          if (e.button !== 0 || !activeVideoPath) return;
          e.preventDefault();
          stopHoldSeek();
          const v = videoRef.current;
          if (!v) return;
          const step = direction * seekStep;
          const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : duration;
          const startT = Number.isFinite(v.currentTime) ? v.currentTime : currentTime;
          const firstT = computeSeekTarget(startT, step, dur);
          const state = {
            cursorTime: firstT,
            accumDelta: firstT - startT,
            delayTimer: null,
            repeatTimer: null,
            pointerId: e.pointerId,
            captureEl: e.currentTarget,
          };
          holdSeekRef.current = state;
          try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
          seekTo(firstT, { hudLabel: formatSeekHud(step, firstT) });

          state.delayTimer = setTimeout(() => {
            state.repeatTimer = setInterval(() => {
              const vid = videoRef.current;
              if (!vid || holdSeekRef.current !== state) return;
              const liveDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : duration;
              const nextT = computeSeekTarget(state.cursorTime, step, liveDur);
              const moved = nextT - state.cursorTime;
              if (Math.abs(moved) < 1e-6) return;
              state.cursorTime = nextT;
              state.accumDelta += moved;
              seekTo(nextT, { hudLabel: formatSeekHud(state.accumDelta, nextT) });
            }, 150);
          }, 320);
        }, [activeVideoPath, currentTime, duration, seekStep, seekTo, stopHoldSeek]);

        const updatePrefs = useCallback((patch) => {
          setPrefs((prev) => {
            const next = { ...prev, ...patch };
            savePrefs(next);
            return next;
          });
        }, []);

        // Subscribe to shared store
        useEffect(() => {
          const unsub = subscribeShared((next) => {
            setShared(next);
            if (next.dockModeOverride) {
              setPrefs((prev) => ({ ...prev, dockMode: next.dockModeOverride }));
              next.dockModeOverride = null;
            }
          });
          return unsub;
        }, []);

        // Sync I/O and seek commands from shared store
        useEffect(() => {
          if (shared.inTime !== undefined) setInTime(shared.inTime);
          if (shared.outTime !== undefined) setOutTime(shared.outTime);
        }, [shared.inTime, shared.outTime]);

        useEffect(() => {
          if (!shared.open || shared.seekTime == null) return;
          const v = videoRef.current;
          if (v && v.readyState >= 1) {
            v.currentTime = clamp(shared.seekTime, 0, v.duration || shared.seekTime);
            setCurrentTime(v.currentTime);
          } else {
            pendingSeekRef.current = shared.seekTime;
          }
        }, [shared.seekSeq, shared.seekTime, shared.open]);

        // Reset all per-video draft/overlay/inspect state immediately when switching to a new video
        useEffect(() => {
          const nextPath = shared.videoPath || "";
          if (nextPath === lastVideoPathRef.current) return;
          lastVideoPathRef.current = nextPath;
          setComment(shared.note || "");
          setShapes([]);
          setAnnotations([]);
          setSelectedAnnId(null);
          setInspectReport(null);
          setContactSheet(null);
          setInTime(shared.inTime ?? null);
          setOutTime(shared.outTime ?? null);
          setLoopIO(false);
          setCurrentTime(0);
          setDuration(0);
          setIsPlaying(false);
          setVideoFps(DEFAULT_FPS);
          setShowVoiceMenu(false);
          setShowPolishMenu(false);
          setShowLutBox(false);
          setShowPathBox(false);
          setLutRefPath("");
          setSeekHud("");
          setHoverScrub(null);
          setLoadError("");
          streamFallbackTriedRef.current = false;
          stopHoldSeek();
        }, [shared.videoPath, shared.note, shared.inTime, shared.outTime, stopHoldSeek]);

        useEffect(() => {
          if (shared.note) setComment(shared.note);
        }, [shared.note]);

        // Load videos & annotations when opened
        const loadVideos = useCallback(async () => {
          const domVideos = extractVideoPathsFromDom().map((p) => ({
            path: p,
            fileName: baseNameOf(p),
            projectName: "当前对话",
          }));
          let serverList = [];
          try {
            const res = await apiFetchJson("/videos");
            serverList = Array.isArray(res?.videos) ? res.videos : Array.isArray(res) ? res : [];
          } catch {}
          const seen = new Set();
          const merged = [];
          for (const item of [...domVideos, ...serverList]) {
            const p = typeof item === "string" ? item : item?.path;
            if (!p || seen.has(p)) continue;
            seen.add(p);
            merged.push(item);
          }
          setVideos(merged);
        }, []);

        const loadAnnotations = useCallback(async (vp) => {
          if (!vp) {
            setAnnotations([]);
            return;
          }
          try {
            const res = await apiFetchJson(`/annotations?video=${encodeURIComponent(vp)}`);
            const list = Array.isArray(res?.annotations) ? res.annotations : Array.isArray(res) ? res : [];
            setAnnotations(list);
          } catch {}
        }, []);

        useEffect(() => {
          if (!shared.open) return;
          void loadVideos();
          void loadAnnotations(shared.videoPath);
        }, [shared.open, shared.videoPath, shared.reloadSeq, loadVideos, loadAnnotations]);

        // Resolve direct Range 206 stream URL
        useEffect(() => {
          let cancelled = false;
          setLoadError("");
          streamFallbackTriedRef.current = false;
          if (!shared.open || !activeVideoPath) {
            setActiveSrc("");
            return;
          }
          const syncUrl = getStreamUrlSync(activeVideoPath);
          if (syncUrl) setActiveSrc(syncUrl);
          void resolveStreamUrlAsync(activeVideoPath).then((url) => {
            if (!cancelled && url) setActiveSrc(url);
          });
          return () => {
            cancelled = true;
          };
        }, [shared.open, activeVideoPath, shared.reloadSeq]);

        // SSE command subscription
        useEffect(() => {
          if (typeof EventSource !== "function") return;
          let es = null;
          try {
            es = new EventSource(apiUrl("/events"));
            es.addEventListener("command", (ev) => {
              try {
                const cmd = JSON.parse(ev.data || "{}");
                if (cmd.type === "open") {
                  openVideoReview(cmd.path, cmd);
                } else if (cmd.type === "seek") {
                  openVideoReview(cmd.path || sharedState.videoPath, { time: cmd.time, inTime: cmd.inTime, outTime: cmd.outTime });
                } else if (cmd.type === "compare") {
                  openVideoReview(cmd.path || sharedState.videoPath, { comparePath: cmd.comparePath, time: cmd.time });
                } else if (cmd.type === "reload") {
                  updateShared({ reloadSeq: sharedState.reloadSeq + 1 });
                }
              } catch {}
            });
          } catch {}
          return () => {
            try { es?.close(); } catch {}
          };
        }, []);

        // Heartbeat client-state sync
        useEffect(() => {
          if (!shared.open) return;
          const timer = setTimeout(() => {
            void apiFetchJson("/client-state", {
              method: "POST",
              body: JSON.stringify({
                open: shared.open,
                videoPath: shared.videoPath,
                comparePath: shared.comparePath,
                currentTime,
                duration,
                inTime,
                outTime,
                dockMode: prefs.dockMode,
                sessionId: detectCurrentSessionId(),
              }),
            }).catch(() => {});
          }, 450);
          return () => clearTimeout(timer);
        }, [shared.open, shared.videoPath, shared.comparePath, Math.floor(currentTime), duration, inTime, outTime, prefs.dockMode]);

        // Redraw canvas overlay (annotations + safe zone)
        const redrawCanvas = useCallback(() => {
          const canvas = canvasRef.current;
          const stage = stageRef.current;
          const video = videoRef.current;
          if (!canvas || !stage) return;
          const rect = stage.getBoundingClientRect();
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const cw = Math.max(1, Math.round(rect.width * dpr));
          const ch = Math.max(1, Math.round(rect.height * dpr));
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0, 0, cw, ch);
          const vidBoxCss = computeContainedRect(rect.width, rect.height, video?.videoWidth || 0, video?.videoHeight || 0);
          const vidBox = {
            x: vidBoxCss.x * dpr,
            y: vidBoxCss.y * dpr,
            width: vidBoxCss.width * dpr,
            height: vidBoxCss.height * dpr,
          };
          drawSafeZoneOverlay(ctx, prefs.safeZone, vidBox, dpr);
          // Draw saved annotations near current timestamp (±0.4s)
          const nowT = video?.currentTime ?? currentTime;
          annotations.forEach((ann, idx) => {
            if (Math.abs((Number(ann.time) || 0) - nowT) > 0.45 && ann.id !== selectedAnnId) return;
            const isSel = ann.id === selectedAnnId;
            if (Array.isArray(ann.shapes) && ann.shapes.length > 0) {
              ctx.save();
              ctx.globalAlpha = isSel ? 0.95 : 0.65;
              for (const s of ann.shapes) drawSingleShape(ctx, s, vidBox, dpr);
              ctx.restore();
            } else if (ann.box && ann.box.w > 0.005 && ann.box.h > 0.005) {
              const rx = vidBox.x + ann.box.x * vidBox.width;
              const ry = vidBox.y + ann.box.y * vidBox.height;
              const rw = ann.box.w * vidBox.width;
              const rh = ann.box.h * vidBox.height;
              ctx.save();
              ctx.strokeStyle = isSel ? "#fbbf24" : "#ff545d";
              ctx.lineWidth = (isSel ? 2.5 : 2) * dpr;
              ctx.strokeRect(rx, ry, rw, rh);
              ctx.fillStyle = isSel ? "#fbbf24" : "#ff545d";
              ctx.font = `600 ${Math.round(11 * dpr)}px -apple-system, "PingFang SC", sans-serif`;
              ctx.fillText(`#${idx + 1} ${ann.categoryLabel || ann.category || ""}`, rx + 4 * dpr, Math.max(14 * dpr, ry - 4 * dpr));
              ctx.restore();
            }
          });
          for (const s of shapes) drawSingleShape(ctx, s, vidBox, dpr);
          if (drawingRef.current?.preview) drawSingleShape(ctx, drawingRef.current.preview, vidBox, dpr);
        }, [shapes, annotations, selectedAnnId, currentTime, prefs.safeZone]);

        useEffect(() => {
          if (!shared.open || prefs.dockMode === "mini") return;
          redrawCanvas();
          const onResize = () => redrawCanvas();
          window.addEventListener("resize", onResize);
          return () => window.removeEventListener("resize", onResize);
        }, [shared.open, prefs.dockMode, prefs.width, prefs.height, prefs.dockWidthPct, redrawCanvas]);

        // Clamp floating bounds cleanly inside viewport on open/resize so close button is always reachable
        useEffect(() => {
          if (!shared.open || prefs.dockMode !== "float") return;
          const clampIntoView = () => {
            const vw = window.innerWidth || 1280;
            const vh = window.innerHeight || 800;
            const w = clamp(prefs.width, 420, Math.max(420, vw - 24));
            const h = clamp(prefs.height, 380, Math.max(380, vh - TOP_SAFE_OFFSET - 16));
            const x = clamp(prefs.x, 8, Math.max(8, vw - w - 8));
            const y = clamp(prefs.y, TOP_SAFE_OFFSET, Math.max(TOP_SAFE_OFFSET, vh - 80));
            if (x !== prefs.x || y !== prefs.y || w !== prefs.width || h !== prefs.height) {
              updatePrefs({ x, y, width: w, height: h });
            }
          };
          clampIntoView();
          window.addEventListener("resize", clampIntoView);
          return () => window.removeEventListener("resize", clampIntoView);
        }, [shared.open, prefs.dockMode]);

        // Keyboard shortcuts (only when NOT in input/textarea/contenteditable)
        useEffect(() => {
          if (!shared.open || prefs.dockMode === "mini") return;
          const onKey = (e) => {
            const target = e.target;
            const tag = String(target?.tagName || "").toUpperCase();
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
            if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
              if (shapes.length > 0) {
                e.preventDefault();
                setShapes((prev) => prev.slice(0, -1));
                notify("已撤销上一笔");
              }
              return;
            }
            if (e.key === "Escape") {
              if (rootRef.current?.contains(document.activeElement) || document.activeElement === document.body) {
                e.preventDefault();
                updateShared({ open: false });
              }
              return;
            }
            const v = videoRef.current;
            if (!v) return;
            if (e.metaKey || e.ctrlKey) return;
            const lower = e.key.toLowerCase();
            if (e.code === "Space") {
              e.preventDefault();
              if (v.paused) v.play().catch(() => {});
              else v.pause();
            } else if (e.key === "ArrowLeft") {
              e.preventDefault();
              if (e.shiftKey) seekBy(-seekStep);
              else if (e.altKey) seekBy(-1);
              else seekBy(-1 / videoFps, { pause: true, showHud: false });
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              if (e.shiftKey) seekBy(seekStep);
              else if (e.altKey) seekBy(1);
              else seekBy(1 / videoFps, { pause: true, showHud: false });
            } else if (e.key === ",") {
              e.preventDefault();
              seekBy(-1 / videoFps, { pause: true, showHud: false });
            } else if (e.key === ".") {
              e.preventDefault();
              seekBy(1 / videoFps, { pause: true, showHud: false });
            } else if (lower === "j") {
              e.preventDefault();
              seekBy(-seekStep);
            } else if (lower === "k") {
              e.preventDefault();
              v.pause();
            } else if (lower === "l") {
              e.preventDefault();
              seekBy(seekStep);
            } else if (e.key === "[") {
              e.preventDefault();
              changePlaybackRate(stepPlaybackRate(playbackRate, -1));
            } else if (e.key === "]") {
              e.preventDefault();
              changePlaybackRate(stepPlaybackRate(playbackRate, 1));
            } else if (e.key === "Home") {
              e.preventDefault();
              seekTo(0, { hudLabel: "⏮ 回到开头 · 00:00.0" });
            } else if (e.key === "End") {
              e.preventDefault();
              const endDur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : duration;
              if (endDur > 0) seekTo(endDur, { hudLabel: `⏭ 跳至结尾 · ${formatShortTime(endDur)}` });
            } else if (lower === "i") {
              e.preventDefault();
              setInTime(v.currentTime);
              notify(`入点已设为 ${formatTimecode(v.currentTime)}`);
            } else if (lower === "o") {
              e.preventDefault();
              setOutTime(v.currentTime);
              notify(`出点已设为 ${formatTimecode(v.currentTime)}`);
            }
          };
          window.addEventListener("keydown", onKey);
          return () => window.removeEventListener("keydown", onKey);
        }, [shared.open, prefs.dockMode, videoFps, seekStep, playbackRate, duration, shapes.length, seekBy, seekTo, changePlaybackRate, notify]);

        // Canvas pointer drawing & erasing
        const pointerToNorm = (e) => {
          const stage = stageRef.current;
          const video = videoRef.current;
          const rect = stage.getBoundingClientRect();
          const vidBox = computeContainedRect(rect.width, rect.height, video?.videoWidth || 0, video?.videoHeight || 0);
          return {
            x: clamp((e.clientX - rect.left - vidBox.x) / Math.max(1, vidBox.width), 0, 1),
            y: clamp((e.clientY - rect.top - vidBox.y) / Math.max(1, vidBox.height), 0, 1),
          };
        };

        const eraseAtPoint = (pt) => {
          setShapes((prev) => {
            const next = prev.filter((s) => !hitTestShape(s, pt, 0.032));
            return next.length === prev.length ? prev : next;
          });
        };

        const onCanvasContextMenu = (e) => {
          if (!activeVideoPath) return;
          e.preventDefault();
          e.stopPropagation();
          const pt = pointerToNorm(e);
          setShapes((prev) => {
            for (let i = prev.length - 1; i >= 0; i--) {
              if (hitTestShape(prev[i], pt, 0.035)) {
                const next = prev.slice();
                next.splice(i, 1);
                notify("已擦除选中标注");
                return next;
              }
            }
            return prev;
          });
        };

        const onCanvasPointerDown = (e) => {
          if (e.button !== 0 || !activeVideoPath) return;
          e.preventDefault();
          e.stopPropagation();
          const v = videoRef.current;
          if (v && !v.paused) v.pause();
          const pt = pointerToNorm(e);
          if (prefs.tool === "eraser") {
            eraseAtPoint(pt);
            drawingRef.current = { tool: "eraser", preview: null };
            canvasRef.current?.setPointerCapture?.(e.pointerId);
            return;
          }
          if (prefs.tool === "number") {
            const nextNum = shapes.filter((s) => s.type === "number").length + 1;
            setShapes((prev) => [...prev, { type: "number", x: pt.x, y: pt.y, num: nextNum, color: prefs.color }]);
            return;
          }
          drawingRef.current = {
            tool: prefs.tool,
            color: prefs.color,
            start: pt,
            points: [pt],
            preview: null,
          };
          canvasRef.current?.setPointerCapture?.(e.pointerId);
        };

        const onCanvasPointerMove = (e) => {
          const d = drawingRef.current;
          if (!d) return;
          const pt = pointerToNorm(e);
          if (d.tool === "eraser") {
            eraseAtPoint(pt);
            return;
          }
          if (d.tool === "brush") {
            d.points.push(pt);
            d.preview = { type: "brush", points: d.points, color: d.color };
          } else {
            d.preview = { type: d.tool, x1: d.start.x, y1: d.start.y, x2: pt.x, y2: pt.y, color: d.color };
          }
          redrawCanvas();
        };

        const onCanvasPointerUp = (e) => {
          const d = drawingRef.current;
          if (!d) return;
          const preview = d.preview;
          drawingRef.current = null;
          canvasRef.current?.releasePointerCapture?.(e.pointerId);
          if (preview) setShapes((prev) => [...prev, preview]);
          redrawCanvas();
        };

        // Window drag / resize handlers (works in float mode AND smoothly undocks from left/right split!)
        const startDrag = (e) => {
          if (e.button !== 0 || e.target.closest("button, select, input")) return;
          e.preventDefault();
          e.stopPropagation();
          const curRect = rootRef.current?.getBoundingClientRect();
          let origX = prefs.x;
          let origY = prefs.y;
          let origW = prefs.width;
          let origH = prefs.height;
          if (prefs.dockMode !== "float" && curRect) {
            origW = clamp(Math.round(curRect.width), 460, Math.min(760, window.innerWidth - 40));
            origH = clamp(Math.round(Math.min(curRect.height, prefs.height || 620)), 420, window.innerHeight - TOP_SAFE_OFFSET - 20);
            origX = clamp(Math.round(e.clientX - origW / 2), 8, Math.max(8, window.innerWidth - origW - 8));
            origY = clamp(Math.round(e.clientY - 18), TOP_SAFE_OFFSET, Math.max(TOP_SAFE_OFFSET, window.innerHeight - 80));
            updatePrefs({ dockMode: "float", x: origX, y: origY, width: origW, height: origH });
          }
          dragRef.current = {
            mode: "move",
            pointerId: e.pointerId,
            captureEl: e.currentTarget,
            startX: e.clientX,
            startY: e.clientY,
            origX,
            origY,
            origW,
            origH,
          };
          try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
        };

        const startResize = (mode, e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          dragRef.current = {
            mode,
            pointerId: e.pointerId,
            captureEl: e.currentTarget,
            startX: e.clientX,
            startY: e.clientY,
            origX: prefs.x,
            origY: prefs.y,
            origW: prefs.width,
            origH: prefs.height,
            origPct: prefs.dockWidthPct,
          };
          try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}
        };

        useEffect(() => {
          const onMove = (e) => {
            const d = dragRef.current;
            if (!d) return;
            const dx = e.clientX - d.startX;
            const dy = e.clientY - d.startY;
            const vw = window.innerWidth || 1280;
            const vh = window.innerHeight || 800;
            if (d.mode === "move") {
              updatePrefs({
                x: clamp(d.origX + dx, -d.origW + 140, vw - 140),
                y: clamp(d.origY + dy, TOP_SAFE_OFFSET, vh - 60),
              });
            } else if (d.mode === "se") {
              updatePrefs({
                width: clamp(d.origW + dx, 420, vw - 16),
                height: clamp(d.origH + dy, 380, vh - TOP_SAFE_OFFSET - 12),
              });
            } else if (d.mode === "sw") {
              const nextW = clamp(d.origW - dx, 420, vw - 16);
              updatePrefs({
                x: d.origX + (d.origW - nextW),
                width: nextW,
                height: clamp(d.origH + dy, 380, vh - TOP_SAFE_OFFSET - 12),
              });
            } else if (d.mode === "e") {
              updatePrefs({ width: clamp(d.origW + dx, 420, vw - 16) });
            } else if (d.mode === "w") {
              const nextW = clamp(d.origW - dx, 420, vw - 16);
              updatePrefs({ x: d.origX + (d.origW - nextW), width: nextW });
            } else if (d.mode === "s") {
              updatePrefs({ height: clamp(d.origH + dy, 380, vh - TOP_SAFE_OFFSET - 12) });
            } else if (d.mode === "dock-l") {
              updatePrefs({ dockWidthPct: clamp(d.origPct + (dx / vw) * 100, 28, 72) });
            } else if (d.mode === "dock-r") {
              updatePrefs({ dockWidthPct: clamp(d.origPct - (dx / vw) * 100, 28, 72) });
            }
          };
          const onUp = () => {
            const d = dragRef.current;
            if (d?.captureEl && d.pointerId != null) {
              try { d.captureEl.releasePointerCapture?.(d.pointerId); } catch {}
            }
            dragRef.current = null;
          };
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onUp);
          return () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
          };
        }, [updatePrefs]);

        // Voice dictation (16kHz mono 16-bit PCM WAV)
        const stopRecording = useCallback(async () => {
          const rec = audioRecRef.current;
          audioRecRef.current = null;
          if (recTimerRef.current) {
            clearInterval(recTimerRef.current);
            recTimerRef.current = null;
          }
          setRecording(false);
          setRecSeconds(0);
          if (!rec) return;
          try { rec.processor?.disconnect(); } catch {}
          try { rec.source?.disconnect(); } catch {}
          try { rec.stream?.getTracks?.().forEach((t) => t.stop()); } catch {}
          const sampleRate = rec.audioCtx?.sampleRate || 48000;
          try { await rec.audioCtx?.close(); } catch {}

          const totalLen = rec.chunks.reduce((sum, c) => sum + c.length, 0);
          if (totalLen < 800) {
            notify("录音太短，未识别");
            return;
          }
          const merged = new Float32Array(totalLen);
          let off = 0;
          for (const c of rec.chunks) {
            merged.set(c, off);
            off += c.length;
          }
          const wavBytes = encodeWav16kMono(merged, sampleRate);
          const audioBase64 = uint8ToBase64(wavBytes);
          setBusyAction("transcribe");
          try {
            const res = await apiFetchJson("/transcribe", {
              method: "POST",
              body: JSON.stringify({ audioBase64, language: "zh" }),
            });
            if (res?.ok && res.text) {
              setComment((prev) => (prev.trim() ? `${prev.trim()} ${res.text.trim()}` : res.text.trim()));
              notify("口播转写完成");
            } else {
              notify(res?.error || "语音服务暂未就绪，可直接文字输入");
            }
          } catch (err) {
            notify(`转写失败：${err.message || "语音服务未就绪"}`);
          } finally {
            setBusyAction("");
          }
        }, [notify]);

        const toggleRecording = useCallback(async () => {
          if (recording) {
            await stopRecording();
            return;
          }
          if (!navigator?.mediaDevices?.getUserMedia) {
            notify("当前环境不支持麦克风录音");
            return;
          }
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            const audioCtx = new AudioCtx();
            const source = audioCtx.createMediaStreamSource(stream);
            const processor = audioCtx.createScriptProcessor(4096, 1, 1);
            const chunks = [];
            processor.onaudioprocess = (ev) => {
              const ch = ev.inputBuffer.getChannelData(0);
              chunks.push(new Float32Array(ch));
            };
            source.connect(processor);
            processor.connect(audioCtx.destination);
            audioRecRef.current = { stream, audioCtx, source, processor, chunks };
            setRecording(true);
            setRecSeconds(0);
            recTimerRef.current = setInterval(() => setRecSeconds((s) => s + 1), 1000);
          } catch (err) {
            notify(`无法开启麦克风：${err.message || "请检查权限"}`);
          }
        }, [recording, stopRecording, notify]);

        // Cleanup recording & seek timers on unmount
        useEffect(() => {
          const onBlur = () => stopHoldSeek();
          window.addEventListener("blur", onBlur);
          return () => {
            window.removeEventListener("blur", onBlur);
            stopHoldSeek();
            if (recTimerRef.current) clearInterval(recTimerRef.current);
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            if (seekHudTimerRef.current) clearTimeout(seekHudTimerRef.current);
            try { audioRecRef.current?.stream?.getTracks?.().forEach((t) => t.stop()); } catch {}
          };
        }, [stopHoldSeek]);

        // Switch A/B slot aligned to exact millisecond timestamp
        const switchSlot = (slot) => {
          if (slot === "B" && !shared.comparePath) {
            notify("尚未载入 B 版对比视频");
            return;
          }
          const v = videoRef.current;
          if (v) pendingSeekRef.current = v.currentTime;
          updateShared({ activeSlot: slot });
        };

        // Actions
        const dispatchToComposer = (text, autoSubmit = false, attachFrame = true) => {
          if (attachFrame && videoRef.current && videoRef.current.videoWidth > 0) {
            const { annotatedDataUrl } = captureFrameDataUrls(videoRef.current, shapes, shapes.length > 0);
            if (annotatedDataUrl) {
              attachImageToComposer(annotatedDataUrl, `review-${Math.round(currentTime * 1000)}ms.png`);
            }
          }
          const ok = sendToComposer(text, { autoSubmit });
          if (ok) {
            setComment("");
            setShapes([]);
            setSelectedAnnId(null);
            if (sharedState.note) updateShared({ note: "" });
            notify(autoSubmit ? "已带着标注帧直发 Agent" : "已填入对话输入框");
          } else {
            notify("未找到聊天输入框");
          }
        };

        const handleQuickAction = (action) => {
          setShowVoiceMenu(false);
          const text = buildQuickDispatchPrompt(action, {
            videoPath: activeVideoPath,
            currentTime,
            inTime,
            outTime,
            comment,
            hasAnnotation: shapes.length > 0,
          });
          dispatchToComposer(text, false, true);
        };

        const handleAddAnnotation = async () => {
          if (!shared.videoPath) return notify("请先选择视频");
          const { rawDataUrl, annotatedDataUrl } = captureFrameDataUrls(videoRef.current, shapes, shapes.length > 0);
          setBusyAction("save-ann");
          try {
            await apiFetchJson("/annotations", {
              method: "POST",
              body: JSON.stringify({
                video: shared.videoPath,
                time: currentTime,
                inTime,
                outTime,
                category,
                comment: comment.trim() || "请复核此处画面",
                box: computeNormalizedBox(shapes),
                shapes,
                annotatedDataUrl,
                rawDataUrl,
              }),
            });
            setShapes([]);
            setComment("");
            await loadAnnotations(shared.videoPath);
            notify("已记入返修清单");
          } catch (err) {
            notify(`保存失败：${err.message}`);
          } finally {
            setBusyAction("");
          }
        };

        const handleDeleteAnnotation = async (id) => {
          if (!shared.videoPath || !id) return;
          try {
            await apiFetchJson(`/annotations?video=${encodeURIComponent(shared.videoPath)}&id=${encodeURIComponent(id)}`, {
              method: "DELETE",
            });
            await loadAnnotations(shared.videoPath);
          } catch (err) {
            notify(`删除失败：${err.message}`);
          }
        };

        const handleExportAll = async () => {
          if (!shared.videoPath) return notify("请先选择视频");
          setBusyAction("export");
          try {
            const res = await apiFetchJson("/export", {
              method: "POST",
              body: JSON.stringify({ video: shared.videoPath, inspectData: inspectReport }),
            });
            const prompt = res?.promptText || `请按返修清单处理视频「${shared.videoPath}」\n清单：${res?.mdPath || ""}`;
            const { annotatedDataUrl } = captureFrameDataUrls(videoRef.current, shapes, shapes.length > 0);
            if (annotatedDataUrl) attachImageToComposer(annotatedDataUrl, "review-summary.png");
            sendToComposer(prompt, { autoSubmit: false });
            notify(`已导出 ${res?.mdPath ? baseNameOf(res.mdPath) : "返修单"} 并填入对话`);
          } catch (err) {
            notify(`导出失败：${err.message}`);
          } finally {
            setBusyAction("");
          }
        };

        const handleInspect = async () => {
          if (!activeVideoPath) return notify("请先选择视频");
          setBusyAction("inspect");
          try {
            const res = await apiFetchJson("/inspect", {
              method: "POST",
              body: JSON.stringify({ video: activeVideoPath }),
            });
            const report = res?.report || res;
            setInspectReport(report);
            const detectedFps = Number(report?.video?.fps || report?.fps);
            if (Number.isFinite(detectedFps) && detectedFps >= 5 && detectedFps <= 120) {
              setVideoFps(detectedFps);
            }
            notify("-14 LUFS 体检完成");
          } catch (err) {
            notify(`体检失败：${err.message}`);
          } finally {
            setBusyAction("");
          }
        };

        const handleContactSheet = async () => {
          if (!activeVideoPath) return notify("请先选择视频");
          setBusyAction("sheet");
          try {
            const start = Number.isFinite(inTime) ? inTime : Math.max(0, currentTime - 1);
            const dur = Number.isFinite(inTime) && Number.isFinite(outTime) && outTime > inTime
              ? Math.min(12, outTime - inTime)
              : 4;
            const res = await apiFetchJson("/contact-sheet", {
              method: "POST",
              body: JSON.stringify({ video: activeVideoPath, start, duration: dur, fps: 4, cols: 4 }),
            });
            setContactSheet(res);
            notify("4fps 联系表已生成");
          } catch (err) {
            notify(`联系表失败：${err.message}`);
          } finally {
            setBusyAction("");
          }
        };

        const handlePolishInPlace = async (preset = "studio_voice") => {
          setShowPolishMenu(false);
          if (!activeVideoPath) return notify("请先选择视频");
          setBusyAction("polish");
          try {
            const res = await apiFetchJson("/polish-audio", {
              method: "POST",
              body: JSON.stringify({ video: activeVideoPath, preset }),
            });
            if (res?.outputPath) {
              const v = videoRef.current;
              if (v) pendingSeekRef.current = v.currentTime;
              updateShared({ comparePath: res.outputPath, activeSlot: "B" });
              notify("修音完成，已载入 B 槽可 A/B 秒切试听");
            } else {
              notify("修音完成");
            }
          } catch (err) {
            notify(`修音失败：${err.message}`);
          } finally {
            setBusyAction("");
          }
        };

        const handleMatchLut = async () => {
          if (!activeVideoPath || !lutRefPath.trim()) return notify("请填写参考图路径");
          setBusyAction("lut");
          try {
            const res = await apiFetchJson("/match-lut", {
              method: "POST",
              body: JSON.stringify({ ref: lutRefPath.trim(), target: activeVideoPath, strength: 1 }),
            });
            setShowLutBox(false);
            notify(`LUT 已生成：${baseNameOf(res?.lutPath || "")}`);
            if (res?.previewPath) {
              dispatchToComposer(`已生成调色 LUT：${res.lutPath}\n对比预览：${res.previewPath}\n请帮我确认效果并应用到视频「${activeVideoPath}」。`, false, false);
            }
          } catch (err) {
            notify(`LUT 生成失败：${err.message}`);
          } finally {
            setBusyAction("");
          }
        };

        const handleOpenBanana = async () => {
          if (!videoRef.current || !videoRef.current.videoWidth) return notify("视频尚未就绪");
          const { rawDataUrl } = captureFrameDataUrls(videoRef.current, [], false);
          if (!rawDataUrl) return notify("抽帧失败");
          setBusyAction("banana");
          try {
            const res = await apiFetchJson("/frame-save", {
              method: "POST",
              body: JSON.stringify({ video: activeVideoPath, time: currentTime, dataUrl: rawDataUrl, kind: "raw" }),
            });
            if (res?.path && typeof window.__dshBananaCanvasOpenImage === "function") {
              window.__dshBananaCanvasOpenImage(res.path);
              notify("已送进香蕉画布");
            } else {
              notify(res?.path ? `帧已保存：${baseNameOf(res.path)}（未检测到香蕉画布）` : "保存失败");
            }
          } catch (err) {
            notify(`送入失败：${err.message}`);
          } finally {
            setBusyAction("");
          }
        };

        const handleAttachSheet = async () => {
          if (!contactSheet?.path) return;
          try {
            const url = getStreamUrlSync(contactSheet.path) || (await resolveStreamUrlAsync(contactSheet.path));
            const resp = await fetch(url);
            const blob = await resp.blob();
            const reader = new FileReader();
            reader.onload = () => {
              attachImageToComposer(String(reader.result || ""), baseNameOf(contactSheet.path) || "contact-sheet.png");
              sendToComposer(`请逐格检查这张 4fps 联系表（来源：${activeVideoPath}），帮我抓出穿帮、跳帧或异常位置。`, { autoSubmit: false });
              notify("联系表已贴入对话");
            };
            reader.readAsDataURL(blob);
          } catch {
            sendToComposer(`请检查 4fps 联系表文件：${contactSheet.path}（来源视频：${activeVideoPath}）`, { autoSubmit: false });
            notify("已将联系表路径填入对话");
          }
        };

        const getScrubPosition = (el, clientX) => {
          if (!el || !duration) return null;
          const rect = el.getBoundingClientRect();
          const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
          return { pct: ratio * 100, time: ratio * duration };
        };

        const seekByPointer = (el, clientX) => {
          const v = videoRef.current;
          const pos = getScrubPosition(el, clientX);
          if (!v || !pos) return;
          v.currentTime = pos.time;
          setCurrentTime(pos.time);
          setHoverScrub(pos);
        };

        const onScrubPointerDown = (e) => {
          if (e.button !== 0 || !duration) return;
          e.preventDefault();
          scrubRef.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          seekByPointer(e.currentTarget, e.clientX);
        };

        const onScrubPointerMove = (e) => {
          const pos = getScrubPosition(e.currentTarget, e.clientX);
          if (pos) setHoverScrub(pos);
          if (!scrubRef.current) return;
          seekByPointer(e.currentTarget, e.clientX);
        };

        const onScrubPointerUp = (e) => {
          if (!scrubRef.current) return;
          scrubRef.current = false;
          try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch {}
          if (e.type === "pointercancel") {
            setHoverScrub(null);
            return;
          }
          const rect = e.currentTarget?.getBoundingClientRect?.();
          if (rect && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) {
            setHoverScrub(null);
          }
        };

        const onScrubPointerLeave = () => {
          if (!scrubRef.current) setHoverScrub(null);
        };

        if (!shared.open) return null;

        const renderOverlay = (node) => {
          const ReactDOM = getReactDOM();
          const host = ensurePortalHost();
          if (ReactDOM && typeof ReactDOM.createPortal === "function" && host) {
            return ReactDOM.createPortal(node, host);
          }
          return node;
        };

        // Mini capsule mode
        if (prefs.dockMode === "mini") {
          return renderOverlay(
            h(
              "button",
              {
                type: "button",
                className: "dvr-mini",
                "data-window-drag-exclude": "true",
                onClick: () => updatePrefs({ dockMode: "float" }),
                title: "点击还原独立审片窗",
              },
              h("span", null, isPlaying ? "▶" : "⏸"),
              h("span", { style: { maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, baseNameOf(activeVideoPath) || "独立审片"),
              h("span", { className: "dvr-timecode", style: { minWidth: "auto" } }, formatTimecode(currentTime)),
            ),
          );
        }

        const isDock = prefs.dockMode === "dock-left" || prefs.dockMode === "dock-right";
        const rootStyle = isDock
          ? { width: `${prefs.dockWidthPct}vw` }
          : { left: `${prefs.x}px`, top: `${Math.max(TOP_SAFE_OFFSET, prefs.y)}px`, width: `${prefs.width}px`, height: `${prefs.height}px` };

        const pct = duration > 0 ? (currentTime / duration) * 100 : 0;
        const ioLeft = duration > 0 && Number.isFinite(inTime) ? (inTime / duration) * 100 : null;
        const ioRight = duration > 0 && Number.isFinite(outTime) ? (outTime / duration) * 100 : null;

        const lufsRaw = inspectReport?.loudness?.input_i ?? inspectReport?.lufs ?? inspectReport?.integratedLufs ?? null;
        const lufsVal = lufsRaw != null && Number.isFinite(Number(lufsRaw)) ? Number(lufsRaw) : null;
        const tpRaw = inspectReport?.loudness?.input_tp ?? inspectReport?.truePeak ?? null;
        const tpVal = tpRaw != null && Number.isFinite(Number(tpRaw)) ? Number(tpRaw) : null;
        const resLabel = inspectReport?.video?.resolution ?? inspectReport?.resolution ?? null;
        const fpsLabel = inspectReport?.video?.fps ?? inspectReport?.fps ?? null;
        const lufsCls = lufsVal == null ? "" : Math.abs(lufsVal - -14) <= 1.0 ? "dvr-kpi-ok" : Math.abs(lufsVal - -14) <= 2.5 ? "dvr-kpi-warn" : "dvr-kpi-bad";
        const stopPtr = (e) => { e.stopPropagation(); };

        return renderOverlay(
          h(
            "div",
            {
              ref: rootRef,
              className: `dvr-root dvr-root--${prefs.dockMode}`,
              "data-window-drag-exclude": "true",
              style: rootStyle,
            },
            toast && h("div", { className: "dvr-toast" }, toast),
            // Titlebar (always draggable; dragging while docked undocks smoothly!)
            h(
              "div",
              {
                className: "dvr-titlebar dvr-titlebar--drag",
                title: "按住此处拖动独立审片窗（双击切换浮窗/右分屏）",
                onPointerDown: startDrag,
                onDoubleClick: (e) => {
                  if (e.target.closest("button, select, input")) return;
                  updatePrefs({ dockMode: prefs.dockMode === "float" ? "dock-right" : "float" });
                },
              },
              h("span", { className: "dvr-grip", "aria-hidden": "true" }, "⠿"),
              h("span", { className: "dvr-title", title: activeVideoPath }, `🎬 ${baseNameOf(activeVideoPath) || "独立审片窗"}`),
              h("button", { type: "button", className: `dvr-btn ${prefs.dockMode === "dock-left" ? "dvr-btn--active" : ""}`, title: "左侧分屏", onPointerDown: stopPtr, onClick: () => updatePrefs({ dockMode: "dock-left" }) }, "左"),
              h("button", { type: "button", className: `dvr-btn ${prefs.dockMode === "float" ? "dvr-btn--active" : ""}`, title: "自由浮窗", onPointerDown: stopPtr, onClick: () => updatePrefs({ dockMode: "float" }) }, "浮"),
              h("button", { type: "button", className: `dvr-btn ${prefs.dockMode === "dock-right" ? "dvr-btn--active" : ""}`, title: "右侧分屏", onPointerDown: stopPtr, onClick: () => updatePrefs({ dockMode: "dock-right" }) }, "右"),
              h("button", { type: "button", className: "dvr-btn", title: "折叠为迷你胶囊", onPointerDown: stopPtr, onClick: () => updatePrefs({ dockMode: "mini" }) }, "—"),
              h("button", { type: "button", className: "dvr-btn", title: "关闭审片窗 (Esc)", onPointerDown: stopPtr, onClick: () => updateShared({ open: false }) }, "✕"),
            ),
          // Subbar: video picker + A/B compare + safe zone
          h(
            "div",
            { className: "dvr-subbar" },
            h(
              "div",
              { className: "dvr-row", style: { flex: "1 1 auto", minWidth: 0 } },
              h(
                "select",
                {
                  className: "dvr-select",
                  style: { maxWidth: 190 },
                  value: shared.videoPath,
                  onChange: (e) => {
                    const p = e.target.value;
                    if (p) openVideoReview(p);
                  },
                },
                h("option", { value: "" }, videos.length ? "选择台账视频…" : "暂无台账视频"),
                shared.videoPath && !videos.some((x) => (x.path || x) === shared.videoPath)
                  ? h("option", { value: shared.videoPath }, baseNameOf(shared.videoPath))
                  : null,
                videos.map((item) => {
                  const p = typeof item === "string" ? item : item.path;
                  const lbl = typeof item === "string"
                    ? baseNameOf(item)
                    : (item.projectName ? `[${item.projectName}] ${item.fileName || baseNameOf(item.path)}` : (item.fileName || item.name || baseNameOf(item.path)));
                  return h("option", { key: p, value: p }, lbl);
                }),
              ),
              h("button", { type: "button", className: `dvr-btn ${shared.activeSlot === "A" ? "dvr-btn--active" : ""}`, onClick: () => switchSlot("A") }, "A 原版"),
              h("button", { type: "button", className: `dvr-btn ${shared.activeSlot === "B" ? "dvr-btn--active" : ""}`, onClick: () => shared.comparePath ? switchSlot("B") : setShowPathBox((x) => !x), title: shared.comparePath || "点击可载入 B 版对比视频" }, shared.comparePath ? "B 新版" : "B 载入"),
              h("button", { type: "button", className: `dvr-btn ${showPathBox ? "dvr-btn--active" : ""}`, title: "粘贴本地路径载入 A 主片或 B 对比片", onClick: () => setShowPathBox((x) => !x) }, "📂 路径"),
            ),
            h(
              "div",
              { className: "dvr-row" },
              h(
                "select",
                {
                  className: "dvr-select",
                  title: "安全区红线",
                  value: prefs.safeZone,
                  onChange: (e) => updatePrefs({ safeZone: e.target.value }),
                },
                h("option", { value: "off" }, "安全区：关"),
                h("option", { value: "9:16" }, "9:16 竖屏避让"),
                h("option", { value: "3:4" }, "3:4 留白"),
                h("option", { value: "16:9" }, "16:9 留白"),
              ),
            ),
          ),
          showPathBox && h(
            "div",
            { className: "dvr-subbar", style: { gap: 4 } },
            h("input", {
              className: "dvr-input",
              style: { flex: 1, minWidth: 0 },
              placeholder: "粘贴本地视频绝对路径（.mp4/.mov/.webm）…",
              value: manualPath,
              onChange: (e) => setManualPath(e.target.value),
            }),
            h("button", {
              type: "button",
              className: "dvr-btn dvr-btn--primary",
              onClick: () => {
                const p = manualPath.trim();
                if (!p) return notify("请输入视频路径");
                openVideoReview(p);
                setShowPathBox(false);
              },
            }, "载入 A 主片"),
            h("button", {
              type: "button",
              className: "dvr-btn dvr-btn--accent",
              onClick: () => {
                const p = manualPath.trim();
                if (!p) return notify("请输入对比视频路径");
                const v = videoRef.current;
                if (v) pendingSeekRef.current = v.currentTime;
                updateShared({ comparePath: p, activeSlot: "B" });
                setShowPathBox(false);
                notify("已载入 B 槽对比");
              },
            }, "载入 B 对比"),
          ),
          // Video + Canvas Stage
          h(
            "div",
            { ref: stageRef, className: "dvr-stage" },
            activeVideoPath && activeSrc
              ? h("video", {
                  ref: videoRef,
                  src: activeSrc,
                  crossOrigin: "anonymous",
                  playsInline: true,
                  preload: "auto",
                  onLoadedMetadata: (e) => {
                    const v = e.currentTarget;
                    setLoadError("");
                    setDuration(v.duration || 0);
                    v.playbackRate = playbackRate;
                    if (pendingSeekRef.current != null) {
                      v.currentTime = clamp(pendingSeekRef.current, 0, v.duration || pendingSeekRef.current);
                      pendingSeekRef.current = null;
                    }
                    setCurrentTime(v.currentTime);
                    redrawCanvas();
                  },
                  onError: () => {
                    const proxyUrl = apiUrl(`/media?path=${encodeURIComponent(activeVideoPath)}`);
                    if (!streamFallbackTriedRef.current && activeSrc && activeSrc !== proxyUrl) {
                      streamFallbackTriedRef.current = true;
                      setActiveSrc(proxyUrl);
                      notify("直连流加载失败，已自动切换代理流重试");
                      return;
                    }
                    setLoadError(`无法加载视频：${baseNameOf(activeVideoPath) || activeVideoPath}（请确认文件存在且为浏览器支持的 MP4/MOV/WebM）`);
                  },
                  onTimeUpdate: (e) => {
                    const v = e.currentTarget;
                    if (loopIO && Number.isFinite(inTime) && Number.isFinite(outTime) && outTime > inTime && v.currentTime >= outTime) {
                      v.currentTime = inTime;
                    }
                    setCurrentTime(v.currentTime);
                  },
                  onSeeked: (e) => {
                    setCurrentTime(e.currentTarget.currentTime);
                    redrawCanvas();
                  },
                  onPlay: () => setIsPlaying(true),
                  onPause: () => setIsPlaying(false),
                  onEnded: () => setIsPlaying(false),
                })
              : h(
                  "div",
                  { className: "dvr-empty" },
                  h("div", null, "从上方台账选片，或在聊天中点击任意视频链接打开"),
                  h("button", { type: "button", className: "dvr-btn", onClick: () => { const s = scanRecentVideoPathFromDom(); if (s) openVideoReview(s); else notify("当前对话未扫描到视频路径"); } }, "扫描当前对话视频"),
                ),
            activeVideoPath && h("canvas", {
              ref: canvasRef,
              className: `dvr-canvas ${prefs.tool === "eraser" ? "dvr-canvas--eraser" : ""}`,
              onPointerDown: onCanvasPointerDown,
              onPointerMove: onCanvasPointerMove,
              onPointerUp: onCanvasPointerUp,
              onContextMenu: onCanvasContextMenu,
            }),
            loadError && h(
              "div",
              { className: "dvr-empty", style: { position: "absolute", inset: 0, background: "rgba(10,12,18,0.88)", zIndex: 4, padding: 16, textAlign: "center" } },
              h("div", { style: { color: "#fca5a5", fontWeight: 600 } }, loadError),
              h(
                "div",
                { className: "dvr-row", style: { marginTop: 8, justifyContent: "center" } },
                h("button", { type: "button", className: "dvr-btn dvr-btn--primary", onClick: () => { setLoadError(""); updateShared({ reloadSeq: sharedState.reloadSeq + 1 }); } }, "重新加载"),
                h("button", { type: "button", className: "dvr-btn", onClick: () => { const s = scanRecentVideoPathFromDom(); if (s) openVideoReview(s); else notify("当前对话未扫描到视频路径"); } }, "扫描当前对话视频"),
              ),
            ),
            seekHud && h("div", { className: "dvr-seek-hud" }, seekHud),
          ),
          // Playback & Draw Controls
          h(
            "div",
            { className: "dvr-controls" },
            // Scrubber
            h(
              "div",
              {
                className: "dvr-scrub-wrap",
                onPointerDown: onScrubPointerDown,
                onPointerMove: onScrubPointerMove,
                onPointerUp: onScrubPointerUp,
                onPointerCancel: onScrubPointerUp,
                onPointerLeave: onScrubPointerLeave,
              },
              hoverScrub && duration > 0 && h(
                "div",
                { className: "dvr-scrub-tip", style: { left: `${clamp(hoverScrub.pct, 8, 92)}%` } },
                formatShortTime(hoverScrub.time),
              ),
              h(
                "div",
                { className: "dvr-scrub-track" },
                ioLeft != null && ioRight != null && ioRight > ioLeft
                  ? h("div", { className: "dvr-scrub-io", style: { left: `${ioLeft}%`, width: `${ioRight - ioLeft}%` } })
                  : null,
                h("div", { className: "dvr-scrub-fill", style: { width: `${pct}%` } }),
                annotations.map((ann) => {
                  const ap = duration > 0 ? clamp((ann.time / duration) * 100, 0, 100) : 0;
                  return h("span", {
                    key: ann.id || ann.time,
                    className: "dvr-scrub-marker",
                    style: { left: `${ap}%` },
                    title: `${formatTimecode(ann.time)} ${ann.comment || ""}`,
                    onClick: (ev) => {
                      ev.stopPropagation();
                      setSelectedAnnId(ann.id || null);
                      if (videoRef.current) {
                        videoRef.current.pause();
                        videoRef.current.currentTime = ann.time || 0;
                        setCurrentTime(ann.time || 0);
                      }
                    },
                  });
                }),
                h("div", { className: "dvr-scrub-thumb", style: { left: `${pct}%` } }),
              ),
            ),
            // Transport row
            h(
              "div",
              { className: "dvr-row", style: { justifyContent: "space-between" } },
              h(
                "div",
                { className: "dvr-row" },
                h("button", {
                  type: "button",
                  className: "dvr-btn dvr-btn--seek",
                  disabled: !activeVideoPath,
                  title: `快退 ${seekStep} 秒（按住可连退 · 快捷键 J / Shift+←，Alt+← 退 1s）`,
                  onPointerDown: (e) => startHoldSeek(-1, e),
                  onPointerUp: stopHoldSeek,
                  onPointerCancel: stopHoldSeek,
                  onLostPointerCapture: stopHoldSeek,
                  onClick: (e) => {
                    if (e && e.detail > 0) return;
                    seekBy(-seekStep);
                  },
                }, `⏪ -${seekStep}s`),
                h("button", {
                  type: "button",
                  className: "dvr-btn",
                  disabled: !activeVideoPath,
                  title: "退一帧 (← 或 ,)",
                  onClick: () => seekBy(-1 / videoFps, { pause: true, showHud: false }),
                }, "◀|"),
                h("button", {
                  type: "button",
                  className: "dvr-btn",
                  disabled: !activeVideoPath,
                  title: "播放 / 暂停 (Space)",
                  onClick: () => { const v = videoRef.current; if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); } },
                }, isPlaying ? "⏸" : "▶"),
                h("button", {
                  type: "button",
                  className: "dvr-btn",
                  disabled: !activeVideoPath,
                  title: "进一帧 (→ 或 .)",
                  onClick: () => seekBy(1 / videoFps, { pause: true, showHud: false }),
                }, "|▶"),
                h("button", {
                  type: "button",
                  className: "dvr-btn dvr-btn--seek",
                  disabled: !activeVideoPath,
                  title: `快进 ${seekStep} 秒（按住可连进 · 快捷键 L / Shift+→，Alt+→ 进 1s）`,
                  onPointerDown: (e) => startHoldSeek(1, e),
                  onPointerUp: stopHoldSeek,
                  onPointerCancel: stopHoldSeek,
                  onLostPointerCapture: stopHoldSeek,
                  onClick: (e) => {
                    if (e && e.detail > 0) return;
                    seekBy(seekStep);
                  },
                }, `+${seekStep}s ⏩`),
                h(
                  "span",
                  { className: "dvr-timecode" },
                  formatTimecode(currentTime),
                  duration > 0 && h("span", { className: "dvr-timecode-dur" }, ` / ${formatShortTime(duration)}`),
                  ` · F${Math.round(Math.max(0, currentTime) * (Number.isFinite(videoFps) && videoFps > 0 ? videoFps : DEFAULT_FPS))}`,
                ),
                h("button", { type: "button", className: `dvr-btn ${Number.isFinite(inTime) ? "dvr-btn--active" : ""}`, title: "设入点 (I)", onClick: () => setInTime(currentTime) }, Number.isFinite(inTime) ? `I:${formatTimecode(inTime).slice(0, 5)}` : "I"),
                h("button", { type: "button", className: `dvr-btn ${Number.isFinite(outTime) ? "dvr-btn--active" : ""}`, title: "设出点 (O)", onClick: () => setOutTime(currentTime) }, Number.isFinite(outTime) ? `O:${formatTimecode(outTime).slice(0, 5)}` : "O"),
                h("button", { type: "button", className: `dvr-btn ${loopIO ? "dvr-btn--active" : ""}`, title: "循环播放 I-O 区间", onClick: () => setLoopIO((x) => !x) }, "🔁"),
                (Number.isFinite(inTime) || Number.isFinite(outTime))
                  ? h("button", { type: "button", className: "dvr-btn", title: "清除 I/O", onClick: () => { setInTime(null); setOutTime(null); setLoopIO(false); } }, "清IO")
                  : null,
              ),
              h(
                "div",
                { className: "dvr-row" },
                h(
                  "select",
                  {
                    className: "dvr-select",
                    title: "快进/快退步长",
                    value: String(seekStep),
                    onChange: (e) => {
                      const step = Number(e.target.value) || DEFAULT_PREFS.seekStep;
                      updatePrefs({ seekStep: step });
                      notify(`快进/快退步长：${step}s`);
                    },
                  },
                  SEEK_STEPS.map((s) => h("option", { key: s, value: String(s) }, `±${s}s`)),
                ),
                h(
                  "select",
                  {
                    className: "dvr-select",
                    title: "播放倍速（快捷键 [ 降速 / ] 提速）",
                    value: String(playbackRate),
                    onChange: (e) => changePlaybackRate(Number(e.target.value) || 1, false),
                  },
                  SPEEDS.map((s) => h("option", { key: s, value: String(s) }, `${s}x`)),
                ),
              ),
            ),
            // Draw toolbar
            h(
              "div",
              { className: "dvr-row", style: { justifyContent: "space-between" } },
              h(
                "div",
                { className: "dvr-row" },
                TOOLS.map((t) => h("button", { key: t.id, type: "button", title: t.title, className: `dvr-btn ${prefs.tool === t.id ? "dvr-btn--active" : ""}`, onClick: () => updatePrefs({ tool: t.id }) }, t.label)),
                COLORS.map((c) => h("button", { key: c.id, type: "button", title: c.label, className: `dvr-color-dot ${prefs.color === c.value ? "dvr-color-dot--active" : ""}`, style: { background: c.value }, onClick: () => updatePrefs({ color: c.value }) })),
                h("button", { type: "button", className: "dvr-btn", disabled: !shapes.length, onClick: () => setShapes((prev) => prev.slice(0, -1)) }, "撤销"),
                h("button", { type: "button", className: "dvr-btn", disabled: !shapes.length && !selectedAnnId, onClick: () => { setShapes([]); setSelectedAnnId(null); notify("已清空当前画面标注"); } }, "清空"),
              ),
              h(
                "select",
                { className: "dvr-select", value: category, onChange: (e) => setCategory(e.target.value) },
                CATEGORIES.map((c) => h("option", { key: c.id, value: c.id }, c.label)),
              ),
            ),
          ),
          // Comment + Voice + Quick Dispatch Body
          h(
            "div",
            { className: "dvr-body" },
            h(
              "div",
              { className: "dvr-row", style: { alignItems: "stretch" } },
              h("textarea", {
                className: "dvr-textarea",
                placeholder: "在画面上直接圈画后，输入或口播你的修改意见…",
                value: comment,
                onChange: (e) => setComment(e.target.value),
              }),
              h(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: 4 } },
                h(
                  "button",
                  {
                    type: "button",
                    className: `dvr-btn ${recording ? "dvr-btn--active" : ""}`,
                    style: { flex: 1, minWidth: 74 },
                    disabled: busyAction === "transcribe",
                    onClick: toggleRecording,
                  },
                  recording
                    ? h(React.Fragment, null, h("span", { className: "dvr-rec-dot" }), ` ${recSeconds}s`)
                    : busyAction === "transcribe" ? "转写中…" : "🎙️ 口播",
                ),
                h("button", { type: "button", className: "dvr-btn dvr-btn--primary", disabled: busyAction === "save-ann", onClick: handleAddAnnotation }, "＋记入清单"),
              ),
            ),
            // Main dispatch row
            h(
              "div",
              { className: "dvr-row" },
              h("button", { type: "button", className: "dvr-btn", onClick: () => handleQuickAction("default") }, "💬 填入对话"),
              h("button", { type: "button", className: "dvr-btn dvr-btn--accent", onClick: () => dispatchToComposer(buildQuickDispatchPrompt("default", { videoPath: activeVideoPath, currentTime, inTime, outTime, comment, hasAnnotation: shapes.length > 0 }), true, true) }, "🚀 直发 Agent"),
              h("button", { type: "button", className: "dvr-btn", onClick: () => setShowAnnList((x) => !x) }, `清单 (${annotations.length})`),
              h("button", { type: "button", className: "dvr-btn", disabled: !annotations.length || busyAction === "export", onClick: handleExportAll }, "📦 打包全部发给 Agent"),
            ),
            // Agent quick chips
            h(
              "div",
              { className: "dvr-row" },
              h("button", { type: "button", className: "dvr-btn", onClick: () => handleQuickAction("bgm") }, "🎵 换配乐"),
              h("button", { type: "button", className: `dvr-btn ${showVoiceMenu ? "dvr-btn--active" : ""}`, onClick: () => { setShowVoiceMenu((x) => !x); setShowPolishMenu(false); } }, "🎙️ 换配音"),
              h("button", { type: "button", className: `dvr-btn ${showPolishMenu ? "dvr-btn--active" : ""}`, onClick: () => { setShowPolishMenu((x) => !x); setShowVoiceMenu(false); } }, "🔊 修音"),
              h("button", { type: "button", className: `dvr-btn ${showLutBox ? "dvr-btn--active" : ""}`, onClick: () => setShowLutBox((x) => !x) }, "🎨 调色 LUT"),
              h("button", { type: "button", className: "dvr-btn", onClick: () => handleQuickAction("cut") }, "✂️ 裁废帧"),
              h("button", { type: "button", className: "dvr-btn", onClick: () => handleQuickAction("motion") }, "✨ 补动效"),
              h("button", { type: "button", className: "dvr-btn", disabled: busyAction === "banana", onClick: handleOpenBanana }, "🍌 进香蕉画布"),
              h("button", { type: "button", className: "dvr-btn", onClick: () => handleQuickAction("compliance") }, "🛡️ 合规检"),
            ),
            showVoiceMenu && h(
              "div",
              { className: "dvr-popover" },
              h("button", { type: "button", className: "dvr-btn", onClick: () => handleQuickAction("voice_local") }, "本机最新离线语音"),
              h("button", { type: "button", className: "dvr-btn", onClick: () => handleQuickAction("voice_cloud") }, "线上新一代语音(含氛围/情绪)"),
              h("button", { type: "button", className: "dvr-btn", onClick: () => handleQuickAction("voice_auto") }, "由 Agent 动态择优"),
            ),
            showPolishMenu && h(
              "div",
              { className: "dvr-popover" },
              h("button", { type: "button", className: "dvr-btn dvr-btn--accent", disabled: busyAction === "polish", onClick: () => handlePolishInPlace("studio_voice") }, busyAction === "polish" ? "处理中…" : "棚拍人声 → B槽"),
              h("button", { type: "button", className: "dvr-btn dvr-btn--accent", disabled: busyAction === "polish", onClick: () => handlePolishInPlace("clean_outdoor") }, "户外降闷 → B槽"),
              h("button", { type: "button", className: "dvr-btn", onClick: () => { setShowPolishMenu(false); handleQuickAction("polish_audio"); } }, "交 Agent 处理"),
            ),
            showLutBox && h(
              "div",
              { className: "dvr-popover", style: { flexWrap: "wrap" } },
              h("input", { className: "dvr-input", style: { flex: "1 1 180px" }, placeholder: "参考图绝对路径（留空则仅发给 Agent）", value: lutRefPath, onChange: (e) => setLutRefPath(e.target.value) }),
              h("button", { type: "button", className: "dvr-btn dvr-btn--primary", disabled: busyAction === "lut", onClick: () => lutRefPath.trim() ? handleMatchLut() : (setShowLutBox(false), handleQuickAction("lut")) }, lutRefPath.trim() ? "提取 .cube LUT" : "交 Agent"),
            ),
            // 1-second local inspect strip
            h(
              "div",
              { className: "dvr-row" },
              h("button", { type: "button", className: "dvr-btn", disabled: busyAction === "inspect", onClick: handleInspect }, busyAction === "inspect" ? "体检中…" : "📊 -14 LUFS 体检"),
              h("button", { type: "button", className: "dvr-btn", disabled: busyAction === "sheet", onClick: handleContactSheet }, busyAction === "sheet" ? "生成中…" : "🎞️ 4fps 联系表"),
            ),
            inspectReport && h(
              "div",
              { className: "dvr-kpi-bar" },
              h("span", { className: lufsCls }, `响度: ${lufsVal != null ? `${lufsVal.toFixed(1)} LUFS` : "N/A"}`),
              tpVal != null && h("span", { className: tpVal <= -1 ? "dvr-kpi-ok" : "dvr-kpi-bad" }, `峰值: ${tpVal.toFixed(1)} dBTP`),
              resLabel && h("span", null, `分辨率: ${resLabel}`),
              fpsLabel && h("span", null, `帧率: ${fpsLabel}fps`),
              inspectReport.status && h("span", { className: inspectReport.status === "pass" ? "dvr-kpi-ok" : inspectReport.status === "warn" ? "dvr-kpi-warn" : "dvr-kpi-bad" }, inspectReport.status === "pass" ? "通过" : inspectReport.status === "warn" ? "轻偏" : "未达标"),
            ),
            contactSheet?.path && h(
              "div",
              { className: "dvr-sheet-preview" },
              h("div", { className: "dvr-row", style: { justifyContent: "space-between" } },
                h("span", null, `4fps 联系表：${baseNameOf(contactSheet.path)}`),
                h("button", { type: "button", className: "dvr-btn dvr-btn--primary", onClick: handleAttachSheet }, "贴进对话给 Agent 抓穿帮"),
              ),
              h("img", { src: getStreamUrlSync(contactSheet.path) || apiUrl(`/media?path=${encodeURIComponent(contactSheet.path)}`), alt: "4fps 联系表" }),
            ),
            showAnnList && h(
              "div",
              { className: "dvr-ann-list" },
              !annotations.length && h("div", { style: { color: "#a1a1aa", fontSize: 11 } }, "当前视频暂无打点记录"),
              annotations.map((ann) =>
                h(
                  "div",
                  {
                    key: ann.id || `${ann.time}-${ann.comment}`,
                    className: "dvr-ann-item",
                    onClick: () => {
                      setSelectedAnnId(ann.id || null);
                      if (videoRef.current) {
                        videoRef.current.pause();
                        videoRef.current.currentTime = ann.time || 0;
                        setCurrentTime(ann.time || 0);
                      }
                    },
                  },
                  h("span", { className: "dvr-timecode", style: { minWidth: 66, color: "#fbbf24" } }, formatTimecode(ann.time).slice(0, 8)),
                  h("span", { style: { flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, ann.comment || ""),
                  h("button", { type: "button", className: "dvr-btn", onClick: (ev) => { ev.stopPropagation(); handleDeleteAnnotation(ann.id); } }, "删"),
                ),
              ),
            ),
          ),
          // Resize handles
          prefs.dockMode === "float" && h("div", { className: "dvr-resize-se", onPointerDown: (e) => startResize("se", e) }),
          prefs.dockMode === "float" && h("div", { className: "dvr-resize-sw", onPointerDown: (e) => startResize("sw", e) }),
          prefs.dockMode === "float" && h("div", { className: "dvr-resize-edge-r", onPointerDown: (e) => startResize("e", e) }),
          prefs.dockMode === "float" && h("div", { className: "dvr-resize-edge-l", onPointerDown: (e) => startResize("w", e) }),
          prefs.dockMode === "float" && h("div", { className: "dvr-resize-edge-b", onPointerDown: (e) => startResize("s", e) }),
          prefs.dockMode === "dock-left" && h("div", { className: "dvr-resize-edge-r", onPointerDown: (e) => startResize("dock-l", e) }),
          prefs.dockMode === "dock-right" && h("div", { className: "dvr-resize-edge-l", onPointerDown: (e) => startResize("dock-r", e) }),
        ));
      }

      return { HeaderButton, VideoReviewOverlay };
    }

    // ---- Plugin Apply ----

    function apply(ctx) {
      ensureStyles();
      const cleanups = [];
      const React = getReact();

      // Pre-warm stream-info so sync bridge resolves immediately for other plugins
      void ensureStreamInfo();

      if (typeof window !== "undefined") {
        const onOpenEvent = (ev) => {
          const detail = ev?.detail || {};
          openVideoReview(detail.path || detail.videoPath, detail);
        };
        window.__dshVideoReviewOpen = openVideoReview;
        window.__dshVideoReviewStreamUrl = getStreamUrlSync;
        window.__dshVideoReviewResolveStreamUrl = resolveStreamUrlAsync;
        window.addEventListener("dsh-video-review:open", onOpenEvent);
        cleanups.push(() => {
          if (window.__dshVideoReviewOpen === openVideoReview) delete window.__dshVideoReviewOpen;
          if (window.__dshVideoReviewStreamUrl === getStreamUrlSync) delete window.__dshVideoReviewStreamUrl;
          if (window.__dshVideoReviewResolveStreamUrl === resolveStreamUrlAsync) delete window.__dshVideoReviewResolveStreamUrl;
          window.removeEventListener("dsh-video-review:open", onOpenEvent);
        });
      }

      if (React && ctx?.slots && typeof ctx.slots.inject === "function" && typeof ctx.slots.register === "function") {
        const { HeaderButton, VideoReviewOverlay } = buildComponents(React);
        const d1 = ctx.slots.inject("conversation.session.header.actions", () =>
          ctx.slots.register(
            { name: "conversation.session.header.actions", id: `${name}:header-btn`, order: 19 },
            HeaderButton,
          ),
        );
        if (typeof d1 === "function") cleanups.push(d1);
        else if (d1?.dispose) cleanups.push(() => d1.dispose());
        const d2 = ctx.slots.inject("shell.overlay", () =>
          ctx.slots.register(
            { name: "shell.overlay", id: `${name}:overlay`, order: 42 },
            VideoReviewOverlay,
          ),
        );
        if (typeof d2 === "function") cleanups.push(d2);
        else if (d2?.dispose) cleanups.push(() => d2.dispose());
      }

      const disposeAll = () => {
        for (const fn of cleanups.splice(0).reverse()) {
          try { fn(); } catch {}
        }
        try {
          if (typeof document !== "undefined") {
            document.getElementById(PORTAL_ID)?.remove();
          }
        } catch {}
      };
      if (typeof ctx?.effect === "function") {
        ctx.effect(() => disposeAll);
      }
      return disposeAll;
    }

    exports.name = name;
    exports.inject = inject;
    exports.apply = apply;
    exports.formatTimecode = formatTimecode;
    exports.formatTimecodeWithFrame = formatTimecodeWithFrame;
    exports.formatShortTime = formatShortTime;
    exports.computeSeekTarget = computeSeekTarget;
    exports.stepPlaybackRate = stepPlaybackRate;
    exports.formatSeekHud = formatSeekHud;
    exports.SPEEDS = SPEEDS;
    exports.SEEK_STEPS = SEEK_STEPS;
    exports.getSafeZoneRects = getSafeZoneRects;
    exports.computeContainedRect = computeContainedRect;
    exports.computeNormalizedBox = computeNormalizedBox;
    exports.hitTestShape = hitTestShape;
    exports.openVideoReview = openVideoReview;
    exports.getSharedState = () => ({ ...sharedState });
    exports.resolveStreamUrlFromInfo = resolveStreamUrlFromInfo;
    exports.normalizeScannedVideoPath = normalizeScannedVideoPath;
    exports.extractVideoPathsFromDom = extractVideoPathsFromDom;
    exports.scanRecentVideoPathFromDom = scanRecentVideoPathFromDom;
    exports.resampleLinear = resampleLinear;
    exports.encodeWav16kMono = encodeWav16kMono;
    exports.buildQuickDispatchPrompt = buildQuickDispatchPrompt;
    exports.SAFE_ZONES = SAFE_ZONES;

    return module.exports;
  },
});
