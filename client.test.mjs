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
    URL,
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
    URL,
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

test("computeSeekTarget clamps fast-forward and rewind cleanly within video duration", () => {
  assert.equal(mod.computeSeekTarget(10, 5, 60), 15);
  assert.equal(mod.computeSeekTarget(10, -5, 60), 5);
  assert.equal(mod.computeSeekTarget(2, -5, 60), 0);
  assert.equal(mod.computeSeekTarget(58, 5, 60), 60);
  assert.equal(mod.computeSeekTarget(60, -5, 60), 55);
  assert.equal(mod.computeSeekTarget(NaN, 5, 60), 5);
  assert.equal(mod.computeSeekTarget(5, -10, 0), 0);
  assert.equal(mod.computeSeekTarget(5, 10, 0), 15);
});

test("stepPlaybackRate steps cleanly across 0.25x-4x speed presets", () => {
  assert.deepEqual([...mod.SPEEDS], [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]);
  assert.deepEqual([...mod.SEEK_STEPS], [1, 2, 5, 10, 15, 30]);
  assert.equal(mod.stepPlaybackRate(1, 1), 1.25);
  assert.equal(mod.stepPlaybackRate(1, -1), 0.75);
  assert.equal(mod.stepPlaybackRate(2, 1), 3);
  assert.equal(mod.stepPlaybackRate(3, 1), 4);
  assert.equal(mod.stepPlaybackRate(4, 1), 4);
  assert.equal(mod.stepPlaybackRate(0.25, -1), 0.25);
});

test("formatShortTime and formatSeekHud produce concise timecode and seek HUD labels", () => {
  assert.equal(mod.formatShortTime(0), "00:00.0");
  assert.equal(mod.formatShortTime(59.54), "00:59.5");
  assert.equal(mod.formatShortTime(65.96), "01:06.0");
  assert.equal(mod.formatSeekHud(-5, 12.4), "⏪ -5s · 00:12.4");
  assert.equal(mod.formatSeekHud(10, 32.5), "⏩ +10s · 00:32.5");
  assert.equal(mod.formatSeekHud(1.5, 4.5), "⏩ +1.5s · 00:04.5");
});

test("VideoReviewOverlay renders fast-rewind, fast-forward, step selector, speed presets, keyboard seek, and press-and-hold seek", async () => {
  const renderedNodes = [];
  function fakeCreateElement(type, props, ...children) {
    const node = { type, props: props || {}, children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false) };
    renderedNodes.push(node);
    return node;
  }
  let stateIdx = 0;
  let refIdx = 0;
  const states = [];
  const refs = [];
  const effectHandlers = [];
  const windowListeners = new Map();
  let loadedMod = null;
  const win = {
    __ModuleLoader__: {
      load(spec) {
        loadedMod = spec.factory((id) => {
          if (id === "react") {
            return {
              createElement: fakeCreateElement,
              Fragment: "Fragment",
              useState(init) {
                const idx = stateIdx++;
                if (!(idx in states)) states[idx] = typeof init === "function" ? init() : init;
                return [states[idx], (v) => { states[idx] = typeof v === "function" ? v(states[idx]) : v; }];
              },
              useEffect(fn) { effectHandlers.push(fn); },
              useRef(init) {
                const idx = refIdx++;
                if (!(idx in refs)) refs[idx] = { current: init };
                return refs[idx];
              },
              useCallback(fn) { return fn; },
            };
          }
          return {};
        });
      },
    },
    location: { origin: "http://127.0.0.1:4100", protocol: "http:", hostname: "127.0.0.1" },
    addEventListener(name, fn) {
      if (!windowListeners.has(name)) windowListeners.set(name, []);
      windowListeners.get(name).push(fn);
    },
    removeEventListener(name, fn) {
      const list = windowListeners.get(name) || [];
      windowListeners.set(name, list.filter((x) => x !== fn));
    },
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
    URL,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: () => Promise.resolve({ ok: false, json: async () => ({}) }),
    window: win,
    globalThis: null,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(clientSrc, sandbox, { filename: "client.js" });

  let OverlayComp = null;
  loadedMod.apply({
    slots: {
      inject(_name, fn) { return fn(); },
      register(meta, Comp) {
        if (meta.name === "shell.overlay") OverlayComp = Comp;
        return () => {};
      },
    },
  });
  assert.ok(OverlayComp, "shell.overlay component should register");
  loadedMod.openVideoReview("/tmp/demo-review.mp4");
  stateIdx = 0;
  refIdx = 0;
  OverlayComp();

  const textOf = (n) => (typeof n === "string" || typeof n === "number" ? String(n) : (n?.children || []).map(textOf).join(""));
  const buttons = renderedNodes.filter((n) => n.type === "button");
  const rewindBtn = buttons.find((b) => textOf(b).includes("⏪ -5s"));
  const forwardBtn = buttons.find((b) => textOf(b).includes("+5s ⏩"));
  assert.ok(rewindBtn, "should render fast-rewind button (⏪ -5s)");
  assert.ok(forwardBtn, "should render fast-forward button (+5s ⏩)");
  assert.equal(typeof rewindBtn.props.onPointerDown, "function");
  assert.equal(typeof forwardBtn.props.onPointerDown, "function");

  const selects = renderedNodes.filter((n) => n.type === "select");
  const stepSelect = selects.find((s) => s.props.title === "快进/快退步长");
  const speedSelect = selects.find((s) => String(s.props.title || "").includes("播放倍速"));
  assert.ok(stepSelect, "should render seek step selector");
  assert.ok(speedSelect, "should render playback speed selector");
  assert.equal(stepSelect.children.length, 6);
  assert.equal(speedSelect.children.length, 9);

  // Attach mock video element into videoRef (refs[2]: rootRef=0, stageRef=1, videoRef=2)
  const mockVideo = {
    currentTime: 20,
    duration: 60,
    paused: false,
    playbackRate: 1,
    pause() { this.paused = true; },
    play() { this.paused = false; return Promise.resolve(); },
  };
  refs[2].current = mockVideo;

  // Run effects to bind keyboard shortcuts
  const cleanups = [];
  for (const eff of effectHandlers) {
    try {
      const res = eff();
      if (typeof res === "function") cleanups.push(res);
    } catch {}
  }
  const keyHandlers = windowListeners.get("keydown") || [];
  assert.ok(keyHandlers.length > 0, "should register keydown shortcut listener");
  const dispatchKey = (ev) => {
    const e = { preventDefault() {}, target: { tagName: "DIV" }, ...ev };
    for (const fn of keyHandlers) fn(e);
  };

  // J / L preserve playing state and jump by default 5s
  dispatchKey({ key: "j" });
  assert.equal(mockVideo.currentTime, 15);
  assert.equal(mockVideo.paused, false);
  dispatchKey({ key: "l" });
  assert.equal(mockVideo.currentTime, 20);
  assert.equal(mockVideo.paused, false);

  // Shift+Arrow jumps 5s, Alt+Arrow jumps 1s, Cmd+L is ignored
  dispatchKey({ key: "ArrowRight", shiftKey: true });
  assert.equal(mockVideo.currentTime, 25);
  dispatchKey({ key: "ArrowLeft", altKey: true });
  assert.equal(mockVideo.currentTime, 24);
  dispatchKey({ key: "l", metaKey: true });
  assert.equal(mockVideo.currentTime, 24);

  // Shortcuts must not trigger inside INPUT/TEXTAREA
  dispatchKey({ key: "l", target: { tagName: "TEXTAREA" } });
  assert.equal(mockVideo.currentTime, 24);

  // [ and ] adjust playback rate; Home and End jump to bounds
  dispatchKey({ key: "]" });
  assert.equal(mockVideo.playbackRate, 1.25);
  dispatchKey({ key: "Home" });
  assert.equal(mockVideo.currentTime, 0);
  dispatchKey({ key: "End" });
  assert.equal(mockVideo.currentTime, 60);

  // Mouse click (detail > 0) does not double-seek after pointerDown; keyboard click (detail === 0) seeks
  mockVideo.currentTime = 10;
  forwardBtn.props.onPointerDown({ button: 0, pointerId: 1, preventDefault() {}, currentTarget: {} });
  assert.equal(mockVideo.currentTime, 15);
  forwardBtn.props.onPointerUp();
  forwardBtn.props.onClick({ detail: 1 });
  assert.equal(mockVideo.currentTime, 15);
  forwardBtn.props.onClick({ detail: 0 });
  assert.equal(mockVideo.currentTime, 20);

  // Press-and-hold repeats continuously and stops cleanly on pointerUp
  rewindBtn.props.onPointerDown({ button: 0, pointerId: 2, preventDefault() {}, currentTarget: {} });
  assert.equal(mockVideo.currentTime, 15);
  await new Promise((r) => setTimeout(r, 520));
  rewindBtn.props.onPointerUp();
  assert.ok(mockVideo.currentTime <= 10, `hold rewind should repeat beyond first step, got ${mockVideo.currentTime}`);
  const afterRelease = mockVideo.currentTime;
  await new Promise((r) => setTimeout(r, 220));
  assert.equal(mockVideo.currentTime, afterRelease, "hold seek must stop after pointerUp");

  for (const fn of cleanups) {
    try { fn(); } catch {}
  }
});

test("normalizeScannedVideoPath and DOM scan ignore non-video file:// links, decode CJK/middle-dot, and deprioritize .build", () => {
  const mod = loadClientExports();

  // Must reject non-video file:/// paths such as HTML preview pages
  assert.equal(
    mod.normalizeScannedVideoPath("file:///Users/leidai/Documents/2026叮当阅阅回忆/成片交付/四季影集/电影版/一起看.html"),
    "",
  );

  // Must decode URL-encoded CJK + middle dot (·)
  const encodedUrl =
    "file:///Users/leidai/Documents/2026%E5%8F%AE%E5%BD%93%E9%98%85%E9%98%85%E5%9B%9E%E5%BF%86/%E6%88%90%E7%89%87%E4%BA%A4%E4%BB%98/%E5%9B%9B%E5%AD%A3%E5%BD%B1%E9%9B%86/%E7%94%B5%E5%BD%B1%E7%89%88/%E6%9C%89%E4%BD%A0%E4%BB%AC%E7%9A%84%E5%9B%9B%E5%AD%A3%C2%B7%E7%94%B5%E5%BD%B1%E7%89%88.mp4";
  const expectedDecoded =
    "/Users/leidai/Documents/2026叮当阅阅回忆/成片交付/四季影集/电影版/有你们的四季·电影版.mp4";
  assert.equal(mod.normalizeScannedVideoPath(encodedUrl), expectedDecoded);

  // Must extract path= query parameter from plugin media proxy URLs
  assert.equal(
    mod.normalizeScannedVideoPath(`/plugins/agy-link/media?path=${encodeURIComponent(expectedDecoded)}&raw=1`),
    expectedDecoded,
  );

  // Simulate DOM containing an HTML file:/// link, a .build/ temp mp4 in text, and delivered mp4 anchors
  const makeEl = (attrs, insidePortal = false) => ({
    getAttribute: (k) => attrs[k] ?? null,
    closest: (sel) => (insidePortal && sel.includes("dsh-video-review-portal") ? {} : null),
  });
  const fakeDoc = {
    querySelectorAll: () => [
      makeEl({ href: encodedUrl }),
      makeEl({ href: "file:///Users/leidai/Documents/2026叮当阅阅回忆/成片交付/四季影集/电影版/一起看.html" }),
      makeEl({ href: "file:///Users/leidai/Documents/ignored-inside-portal.mp4" }, true),
    ],
    body: {
      innerText: [
        "file:///Users/leidai/Documents/2026叮当阅阅回忆/成片交付/四季影集/电影版/一起看.html",
        "/Users/leidai/Documents/2026叮当阅阅回忆/.build/烛光修复/试字幕.mp4",
      ].join("\n"),
    },
  };

  const all = Array.from(mod.extractVideoPathsFromDom(fakeDoc));
  assert.deepEqual(all, [
    expectedDecoded,
    "/Users/leidai/Documents/2026叮当阅阅回忆/.build/烛光修复/试字幕.mp4",
  ]);
  assert.equal(mod.scanRecentVideoPathFromDom(fakeDoc), expectedDecoded);

  // openVideoReview should also decode file:/// URL-encoded paths
  mod.openVideoReview(encodedUrl);
  assert.equal(mod.getSharedState().videoPath, expectedDecoded);
});
