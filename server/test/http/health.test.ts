import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type http from 'node:http';
import { createBaseServer, healthRoute } from '../../src/http/server.js';

let server: http.Server | undefined;

async function start(): Promise<string> {
  server = createBaseServer([healthRoute]);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

describe('health route', () => {
  it('answers ok', async () => {
    const base = await start();
    const ok = await fetch(`${base}/health`);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
  });

  it('answers 404 json for unknown paths', async () => {
    const base = await start();
    const missing = await fetch(`${base}/nope`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'not_found' });
  });
});
