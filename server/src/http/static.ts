import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import type { Fallback } from './server.js';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json',
};

async function isFile(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

function send(req: http.IncomingMessage, res: http.ServerResponse, file: string, cache: string): void {
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(file).pipe(res);
}

/** Serves the built dashboard; unknown paths get index.html so client routes work. Never reads outside `rootDir`. */
export function createStaticHandler(rootDir: string): Fallback {
  const root = path.resolve(rootDir);
  const index = path.join(root, 'index.html');
  return async (req, res, url) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/twilio/')) return false;
    let decoded: string;
    try {
      decoded = decodeURIComponent(url.pathname);
    } catch {
      return false;
    }
    if (decoded.includes('\0')) return false;
    const target = path.resolve(root, `.${decoded}`);
    if (target !== root && !target.startsWith(root + path.sep)) return false;
    if (target !== root && (await isFile(target))) {
      send(req, res, target, url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      return true;
    }
    if (decoded.split('/').includes('..') || path.extname(decoded) !== '') return false;
    if (!(await isFile(index))) return false;
    send(req, res, index, 'no-cache');
    return true;
  };
}
