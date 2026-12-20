/**
 * tools/serve.mjs — 极简静态服务器（零依赖，仅 node:http）
 *
 *   node tools/serve.mjs          # → http://127.0.0.1:8787/
 *   node tools/serve.mjs 9000     # 换端口
 *
 * 供 test/browser.mjs 复用：
 *   import { startServer } from '../tools/serve.mjs';
 *   const srv = await startServer(8787);   // 端口占用则 reject(EADDRINUSE)
 *   ...
 *   await srv.close();
 *
 * 约定：正确 MIME（.js/.mjs 必须是 text/javascript，否则 ES module 被拒）、
 * 支持 HEAD、目录自动回 index.html、显式禁用缓存（no-store，避免刷新拿旧模块）、
 * 防目录穿越（解析后必须仍在 root 内）。
 */

import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 项目根 = 本文件上一级 */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.hdr': 'application/octet-stream',
};

export function mimeOf(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

/** 统一响应头：类型 + 长度 + 禁缓存 + nosniff */
function baseHeaders(file, size) {
  return {
    'Content-Type': mimeOf(file),
    'Content-Length': String(size),
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
    Expires: '0',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
  };
}

function sendText(res, status, text, method = 'GET') {
  const body = Buffer.from(text + '\n', 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (method === 'HEAD') res.end();
  else res.end(body);
}

/**
 * 把一个 URL pathname 映射到磁盘绝对路径；越界返回 null。
 * '/' 与目录都回 index.html。
 */
function resolvePath(root, pathname) {
  let p;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    return null; // 非法百分号编码
  }
  if (p.includes('\0')) return null;
  const rel = p.endsWith('/') ? p + 'index.html' : p;
  const abs = path.resolve(root, '.' + rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  return abs;
}

async function serveFile(req, res, abs, method, log) {
  let info;
  try {
    info = await stat(abs);
  } catch (e) {
    const code = e.code === 'EACCES' ? 403 : 404;
    if (log) log(method, req.url, code);
    return sendText(res, code, code === 404 ? `404 Not Found: ${req.url}` : '403 Forbidden', method);
  }

  if (info.isDirectory()) {
    // 目录 → index.html（避免末尾少斜杠的 301 循环，直接内部重写）
    const idx = path.join(abs, 'index.html');
    try {
      const s = await stat(idx);
      if (s.isFile()) return serveFile(req, res, idx, method, log);
    } catch {
      /* fallthrough */
    }
    if (log) log(method, req.url, 404);
    return sendText(res, 404, `404 Not Found: ${req.url}（目录内无 index.html）`, method);
  }

  if (!info.isFile()) {
    if (log) log(method, req.url, 404);
    return sendText(res, 404, `404 Not Found: ${req.url}`, method);
  }

  if (log) log(method, req.url, 200);
  res.writeHead(200, baseHeaders(abs, info.size));
  if (method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(abs);
  stream.on('error', () => {
    try {
      res.destroy();
    } catch {
      /* ignore */
    }
  });
  stream.pipe(res);
}

/**
 * 起服务。
 * @param {number} port 0 = 随机空闲端口
 * @param {{root?:string, log?:boolean|Function}} [opts]
 */
export async function startServer(port = 8787, opts = {}) {
  const root = path.resolve(opts.root || ROOT);
  const log =
    opts.log === undefined
      ? false
      : opts.log === true
        ? (m, u, s) => console.log(`${m} ${u} → ${s}`)
        : opts.log;

  const server = http.createServer((req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return sendText(res, 405, '405 Method Not Allowed', method);
    }
    const queryAt = req.url.indexOf('?');
    const pathname = queryAt >= 0 ? req.url.slice(0, queryAt) : req.url;
    const abs = resolvePath(root, pathname || '/');
    if (!abs) {
      if (log) log(method, req.url, 403);
      return sendText(res, 403, '403 Forbidden', method);
    }
    serveFile(req, res, abs, method, log).catch((e) => {
      if (log) log(method, req.url, 500);
      try {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('500 ' + e.message + '\n');
      } catch {
        /* headers already sent */
      }
    });
  });

  server.on('clientError', (err, socket) => {
    try {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    } catch {
      /* ignore */
    }
  });

  await new Promise((resolve, reject) => {
    const onError = (e) => {
      server.off('listening', onListening);
      reject(e);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });

  const actual = server.address().port;
  return {
    port: actual,
    root,
    url: `http://127.0.0.1:${actual}/`,
    server,
    close() {
      return new Promise((resolve) => {
        server.close(() => resolve());
        // close() 只停新连接；keep-alive 的空闲 socket 也一并断掉
        if (server.closeIdleConnections) server.closeIdleConnections();
      });
    },
  };
}

/** 直接运行：监听并日志 */
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const arg = process.argv.find((a, i) => i >= 2 && /^\d+$/.test(a));
  const port = Number(arg || process.env.PORT || 8787);
  const srv = await startServer(port, { log: true });
  console.log(`serving ${srv.root}`);
  console.log(`  ${srv.url}`);
  const stop = async () => {
    console.log('\nstop');
    await srv.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
