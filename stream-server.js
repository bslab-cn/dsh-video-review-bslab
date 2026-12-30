import crypto from "node:crypto";
import { createReadStream, existsSync, realpathSync, statSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MEDIA_MIME_BY_EXT = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export function isBlockedSensitivePath(targetPath) {
  if (typeof targetPath !== "string" || !targetPath || targetPath.includes("\0")) return true;
  const resolved = resolve(targetPath);
  const norm = resolved.replace(/\\/g, "/");
  const lower = norm.toLowerCase();
  const home = homedir().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

  const sensitiveHomePrefixes = [
    `${home}/.ssh`,
    `${home}/.aws`,
    `${home}/.gnupg`,
    `${home}/.kube`,
    `${home}/.dsh/agy-accounts`,
    `${home}/.dsh/auth`,
    `${home}/library/keychains`,
  ];
  for (const prefix of sensitiveHomePrefixes) {
    if (lower === prefix || lower.startsWith(`${prefix}/`)) return true;
  }

  const sensitiveHomeFiles = [
    `${home}/.dsh/.credentials.yaml`,
    `${home}/.dsh/.credentials.yml`,
    `${home}/.gemini/oauth_creds.json`,
    `${home}/.gemini/google_accounts.json`,
    `${home}/.docker/config.json`,
    `${home}/.npmrc`,
    `${home}/.pypirc`,
    `${home}/.netrc`,
    `${home}/.git-credentials`,
  ];
  if (sensitiveHomeFiles.includes(lower)) return true;

  if (/\/(?:\.ssh|\.aws|\.gnupg|\.kube)(?:\/|$)/i.test(norm)) return true;
  if (/^\/(?:private\/)?etc\/(?:shadow|master\.passwd|sudoers|passwd)(?:\/|$)/i.test(norm)) return true;
  if (/^\/(?:proc|dev)(?:\/|$)/i.test(norm)) return true;

  const base = basename(norm).toLowerCase();
  if (base === ".credentials.yaml" || base === ".credentials.yml") return true;
  if ((base === ".env" || base.startsWith(".env.")) && !/^\.env\.(?:example|sample|template|dist)$/i.test(base)) {
    return true;
  }
  if (/^(?:id_rsa|id_dsa|id_ecdsa|id_ed25519)(?:\.pub)?$/i.test(base)) return true;
  if (/\.(?:pem|key|p12|pfx)$/i.test(base)) return true;
  return false;
}

export function normalizeLocalPath(rawInput, { exists = existsSync } = {}) {
  if (typeof rawInput !== "string" || rawInput.includes("\0")) return "";
  let source = rawInput.trim();
  if (!source) return "";
  if (
    (source.startsWith("<") && source.endsWith(">")) ||
    (source.startsWith('"') && source.endsWith('"')) ||
    (source.startsWith("'") && source.endsWith("'")) ||
    (source.startsWith("`") && source.endsWith("`"))
  ) {
    source = source.slice(1, -1).trim();
  }

  const literalCandidate = source.startsWith("~/") ? resolve(homedir(), source.slice(2)) : source;
  if (isAbsolute(literalCandidate) && exists(literalCandidate)) return resolve(literalCandidate);

  source = source.replace(/#L\d+(?:-L?\d+)?$/i, "").replace(/:(\d+)(?:[-–:]\d+)*$/, "");
  let rawPath = source;
  if (/^file:\/\//i.test(source)) {
    try {
      const url = new URL(source);
      if (url.protocol !== "file:" || (url.host && url.host !== "localhost")) return "";
      rawPath = fileURLToPath(url);
    } catch {
      return "";
    }
  }
  const expand = (value) =>
    value === "~" ? homedir() : value.startsWith("~/") ? resolve(homedir(), value.slice(2)) : value;
  const literal = expand(rawPath);
  if (isAbsolute(literal) && exists(literal)) return resolve(literal);

  let decoded = literal;
  try {
    if (/%[0-9a-f]{2}/i.test(literal)) decoded = decodeURIComponent(literal);
  } catch {
    return "";
  }
  decoded = expand(decoded);
  if (!decoded || !isAbsolute(decoded) || decoded.includes("\0")) return "";
  return resolve(decoded);
}

export function isAllowedStreamOrigin(origin) {
  if (typeof origin !== "string" || !origin) return "";
  const trimmed = origin.trim();
  if (trimmed === "dsh-app://app") return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    const host = parsed.hostname;
    if (host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]") {
      return trimmed;
    }
  } catch {
    return "";
  }
  return "";
}

export function applyStreamCorsHeaders(req, headers = {}) {
  const allowedOrigin = isAllowedStreamOrigin(req?.headers?.origin);
  if (!allowedOrigin) return headers;
  return {
    ...headers,
    "Access-Control-Allow-Origin": allowedOrigin,
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range",
    "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
    "Cross-Origin-Resource-Policy": "cross-origin",
  };
}

/**
 * Parse a single HTTP byte-range header per RFC 7233.
 * Returns:
 * - null when no Range header is present
 * - { ok: true, start, end } for a valid satisfiable range
 * - { ok: false } for malformed or unsatisfiable ranges (caller should return 416)
 */
export function parseRangeHeader(rangeHeader, total) {
  if (typeof rangeHeader !== "string" || !rangeHeader.trim()) return null;
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match || total <= 0) return { ok: false };

  const startStr = match[1];
  const endStr = match[2];
  if (startStr === "" && endStr === "") return { ok: false };

  let start;
  let end;
  if (startStr === "" && endStr !== "") {
    const suffix = Number.parseInt(endStr, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return { ok: false };
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number.parseInt(startStr, 10);
    end = endStr === "" ? total - 1 : Math.min(Number.parseInt(endStr, 10), total - 1);
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= total ||
    end < start
  ) {
    return { ok: false };
  }
  return { ok: true, start, end };
}

export function timingSafeTokenEqual(expected, candidate) {
  if (typeof expected !== "string" || typeof candidate !== "string") return false;
  if (!expected || !candidate) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(candidate, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function streamMediaFile(
  req,
  res,
  { filePath, stat, mime, cacheControl = "private, max-age=60", includeCors = true },
) {
  const method = String(req?.method || "GET").toUpperCase();
  const total = stat.size;
  let baseHeaders = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  };
  if (includeCors) {
    baseHeaders = applyStreamCorsHeaders(req, baseHeaders);
  }

  const parsedRange = parseRangeHeader(req?.headers?.range, total);
  if (parsedRange && !parsedRange.ok) {
    const errHeaders = includeCors
      ? applyStreamCorsHeaders(req, {
          "Content-Range": `bytes */${total}`,
          "Accept-Ranges": "bytes",
          "X-Content-Type-Options": "nosniff",
        })
      : {
          "Content-Range": `bytes */${total}`,
          "Accept-Ranges": "bytes",
          "X-Content-Type-Options": "nosniff",
        };
    res.writeHead(416, errHeaders);
    res.end();
    return;
  }

  if (parsedRange && parsedRange.ok) {
    const { start, end } = parsedRange;
    const chunkLen = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": String(chunkLen),
    });
    if (method === "HEAD") {
      res.end();
      return;
    }
    const stream = createReadStream(filePath, { start, end });
    res.on?.("close", () => {
      try {
        stream.destroy();
      } catch {}
    });
    stream.on("error", () => {
      try {
        stream.destroy();
        if (!res.headersSent) res.writeHead(500);
        res.end();
      } catch {}
    });
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    ...baseHeaders,
    "Content-Length": String(total),
  });
  if (method === "HEAD") {
    res.end();
    return;
  }
  const stream = createReadStream(filePath);
  res.on?.("close", () => {
    try {
      stream.destroy();
    } catch {}
  });
  stream.on("error", () => {
    try {
      stream.destroy();
      if (!res.headersSent) res.writeHead(500);
      res.end();
    } catch {}
  });
  stream.pipe(res);
}

/**
 * Local loopback HTTP server dedicated to streaming media with full RFC 7233
 * Range + Content-Length support so Electron's dsh-app:// protocol handler
 * cannot strip Content-Length or break backward scrubbing.
 */
export function createDirectMediaStreamServer({
  isPathAllowed = null,
  mimeByExt = MEDIA_MIME_BY_EXT,
} = {}) {
  const token = crypto.randomBytes(32).toString("hex");
  const sockets = new Set();
  let port = 0;
  let baseUrl = "";
  let started = false;
  let closed = false;

  const sendText = (req, res, status, text) => {
    const headers = applyStreamCorsHeaders(req, {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });
    res.writeHead(status, headers);
    res.end(text);
  };

  const server = http.createServer((req, res) => {
    const method = String(req.method || "GET").toUpperCase();
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    } catch {
      return sendText(req, res, 400, "无效的请求地址");
    }

    if (parsedUrl.pathname !== "/stream") {
      return sendText(req, res, 404, "未找到该路由");
    }

    if (method === "OPTIONS") {
      const headers = applyStreamCorsHeaders(req, {
        "Cache-Control": "no-store",
      });
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (method !== "GET" && method !== "HEAD") {
      return sendText(req, res, 405, "仅支持 GET / HEAD / OPTIONS 请求");
    }

    const reqToken = parsedUrl.searchParams.get("token") || "";
    if (!timingSafeTokenEqual(token, reqToken)) {
      return sendText(req, res, 403, "令牌无效");
    }

    const rawPath = parsedUrl.searchParams.get("path") || "";
    const normalized = normalizeLocalPath(rawPath);
    if (!normalized) {
      return sendText(req, res, 400, "无效的本地路径");
    }
    if (isBlockedSensitivePath(normalized)) {
      return sendText(req, res, 403, "拒绝访问敏感路径或凭据文件");
    }

    const ext = extname(normalized).toLowerCase();
    const mime = mimeByExt[ext];
    if (!mime) {
      return sendText(req, res, 403, "不支持的媒体文件扩展名");
    }
    if (!existsSync(normalized)) {
      return sendText(req, res, 404, "文件不存在");
    }

    let realPath;
    try {
      realPath = realpathSync(normalized);
    } catch {
      return sendText(req, res, 404, "无法解析文件真实路径");
    }
    if (isBlockedSensitivePath(realPath)) {
      return sendText(req, res, 403, "拒绝通过符号链接访问敏感路径");
    }
    const realExt = extname(realPath).toLowerCase();
    const realMime = mimeByExt[realExt];
    if (!realMime) {
      return sendText(req, res, 403, "符号链接目标不属于允许的媒体类型");
    }

    if (typeof isPathAllowed === "function" && !isPathAllowed(realPath, normalized)) {
      return sendText(req, res, 403, "目标路径不在允许访问范围内");
    }

    let stat;
    try {
      stat = statSync(realPath);
    } catch {
      return sendText(req, res, 404, "读取文件状态失败");
    }
    if (!stat.isFile()) {
      return sendText(req, res, 400, "目标不是普通文件");
    }

    streamMediaFile(req, res, {
      filePath: realPath,
      stat,
      mime: realMime,
      cacheControl: "private, max-age=60",
      includeCors: true,
    });
  });

  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => {
      sockets.delete(socket);
    });
  });

  const start = () =>
    new Promise((resolveStart, rejectStart) => {
      if (closed) {
        rejectStart(new Error("流媒体服务已关闭"));
        return;
      }
      if (started) {
        resolveStart({ baseUrl, port, token });
        return;
      }
      const onError = (err) => {
        server.off("listening", onListening);
        rejectStart(err);
      };
      const onListening = () => {
        server.off("error", onError);
        const addr = server.address();
        port = typeof addr === "object" && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        started = true;
        server.unref?.();
        resolveStart({ baseUrl, port, token });
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(0, "127.0.0.1");
    });

  const close = () =>
    new Promise((resolveClose) => {
      if (closed) {
        resolveClose();
        return;
      }
      closed = true;
      for (const socket of sockets) {
        try {
          socket.destroy();
        } catch {}
      }
      sockets.clear();
      if (!started && !server.listening) {
        resolveClose();
        return;
      }
      server.close(() => {
        resolveClose();
      });
    });

  return {
    server,
    token,
    start,
    close,
    getInfo: () => ({ baseUrl, port, token }),
  };
}
