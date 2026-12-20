import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { createBaseServer, readJson, sendJson, type Route } from '../../src/http/server.js';
import { createStaticHandler } from '../../src/http/static.js';

let server: http.Server | null = null;
afterEach(async () => {
  if (server) await new Promise<void>((r) => server?.close(() => r()));
  server = null;
});

async function start(routes: Route[], fallback?: Parameters<typeof createBaseServer>[1]): Promise<string> {
  server = createBaseServer(routes, fallback);
  await new Promise<void>((r) => server?.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const echo: Route[] = [
  { method: 'GET', path: '/api/patients/:id/journal', handle: (_q, res, _u, params) => sendJson(res, 200, params) },
  { method: 'PUT', path: '/api/patients/:id/schedule', handle: async (req, res, _u, params) => sendJson(res, 200, { params, body: await readJson(req) }) },
];

function buildDir(): string {
  const parent = mkdtempSync(join(tmpdir(), 'mitten-static-'));
  const root = join(parent, 'dist');
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'index.html'), '<h1>Mitten</h1>');
  writeFileSync(join(root, 'assets', 'a.js'), 'console.log(1)');
  writeFileSync(join(parent, 'secret.txt'), 'secret');
  return root;
}

describe('routing', () => {
  test('matches :id segments and passes params', async () => {
    const base = await start(echo);
    expect(await (await fetch(`${base}/api/patients/p1/journal`)).json()).toEqual({ id: 'p1' });
  });
  test('method mismatch is 404', async () => {
    const base = await start(echo);
    expect((await fetch(`${base}/api/patients/p1/journal`, { method: 'POST' })).status).toBe(404);
  });
  test('PUT routes read a JSON body', async () => {
    const base = await start(echo);
    const res = await fetch(`${base}/api/patients/p2/schedule`, { method: 'PUT', body: JSON.stringify({ callTime: '09:00' }) });
    expect(await res.json()).toEqual({ params: { id: 'p2' }, body: { callTime: '09:00' } });
    expect((await fetch(`${base}/api/patients/p2/schedule`, { method: 'PUT', body: '{bad' })).status).toBe(400);
  });
});

describe('static files', () => {
  test('serves a built file with its content type', async () => {
    const base = await start([], createStaticHandler(buildDir()));
    const res = await fetch(`${base}/assets/a.js`);
    expect(res.headers.get('content-type')).toContain('text/javascript');
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect(await res.text()).toBe('console.log(1)');
  });
  test('unknown client route gets index.html', async () => {
    const base = await start([], createStaticHandler(buildDir()));
    const res = await fetch(`${base}/patients/p1/trends`);
    expect(await res.text()).toBe('<h1>Mitten</h1>');
    expect(res.headers.get('cache-control')).toBe('no-cache');
  });
  test('refuses paths outside the build folder', async () => {
    const base = await start([], createStaticHandler(buildDir()));
    for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/assets/..%2f..%2fsecret.txt', '/%2e%2e%2fsecret.txt']) {
      const res = await fetch(`${base}${p}`);
      expect(await res.text(), p).not.toBe('secret');
    }
  });
  test('api and twilio paths are never served as files', async () => {
    const base = await start([], createStaticHandler(buildDir()));
    expect((await fetch(`${base}/api/nothing`)).status).toBe(404);
    expect((await fetch(`${base}/twilio/nothing`)).status).toBe(404);
  });
});
