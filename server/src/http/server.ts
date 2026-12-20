import http from 'node:http';

export type Route = {
  method: 'GET' | 'POST' | 'PUT';
  /** Exact path, or segments like `/api/patients/:id/journal`. */
  path: string;
  handle(req: http.IncomingMessage, res: http.ServerResponse, url: URL, params: Record<string, string>): Promise<void> | void;
};

export type Fallback = (req: http.IncomingMessage, res: http.ServerResponse, url: URL) => Promise<boolean>;

function matchPath(pattern: string, pathname: string): Record<string, string> | null {
  const want = pattern.split('/');
  const got = pathname.split('/');
  if (want.length !== got.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i += 1) {
    const w = want[i] ?? '';
    const g = got[i] ?? '';
    if (w.startsWith(':')) {
      if (g === '') return null;
      try {
        params[w.slice(1)] = decodeURIComponent(g);
      } catch {
        return null;
      }
    } else if (w !== g) return null;
  }
  return params;
}

export function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) });
  res.end(payload);
}

const MAX_BODY_BYTES = 64 * 1024;

export class BodyError extends Error {}

async function readBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new BodyError('body_too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Parses an application/x-www-form-urlencoded body (Twilio webhooks). */
export async function readForm(req: http.IncomingMessage): Promise<Record<string, string>> {
  return Object.fromEntries(new URLSearchParams(await readBody(req)));
}

/** Parses a JSON body; throws BodyError on malformed JSON. */
export async function readJson(req: http.IncomingMessage): Promise<unknown> {
  const text = await readBody(req);
  if (text.trim() === '') return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new BodyError('invalid_json');
  }
}

export function sendXml(res: http.ServerResponse, xml: string): void {
  res.writeHead(200, { 'content-type': 'text/xml; charset=utf-8', 'content-length': Buffer.byteLength(xml) });
  res.end(xml);
}

export function createBaseServer(routes: Route[], fallback?: Fallback): http.Server {
  return http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let params: Record<string, string> | null = null;
    const route = routes.find((r) => r.method === req.method && (params = matchPath(r.path, url.pathname)) !== null);
    const work = route && params
      ? Promise.resolve(route.handle(req, res, url, params))
      : (fallback ? fallback(req, res, url) : Promise.resolve(false)).then((handled) => {
        if (!handled) sendJson(res, 404, { error: 'not_found' });
      });
    work.catch((error: unknown) => {
      if (error instanceof BodyError) {
        if (!res.headersSent) sendJson(res, 400, { error: error.message });
        return;
      }
      console.error('route failed', url.pathname, error);
      if (!res.headersSent) sendJson(res, 500, { error: 'internal' });
      else res.end();
    });
  });
}

export const healthRoute: Route = {
  method: 'GET',
  path: '/health',
  handle(_req, res) {
    sendJson(res, 200, { ok: true });
  },
};
