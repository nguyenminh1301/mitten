import http from 'node:http';

export type Route = {
  method: 'GET' | 'POST';
  path: string;
  handle(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> | void;
};

export function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) });
  res.end(payload);
}

export function createBaseServer(routes: Route[]): http.Server {
  return http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const route = routes.find((r) => r.method === req.method && r.path === url.pathname);
    if (!route) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    Promise.resolve(route.handle(req, res, url)).catch((error: unknown) => {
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
