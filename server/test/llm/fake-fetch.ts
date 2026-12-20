import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const sse = (name: string): string => readFileSync(join(import.meta.dirname, '../fixtures/sse', name), 'utf8');

/** A body that streams text in small pieces of varying size. */
export function streamOf(text: string, pieceSizes = [3, 7, 1, 13, 5]): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      const size = pieceSizes[i++ % pieceSizes.length] ?? 4;
      controller.enqueue(bytes.slice(offset, offset + size));
      offset += size;
    },
  });
}

export interface Recorded { url: string; body: Record<string, unknown>; headers: Record<string, string> }

export function fakeFetch(responses: Array<() => Response>): typeof fetch & { calls: Recorded[] } {
  const calls: Recorded[] = [];
  const impl = ((input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(input),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      headers: init?.headers as Record<string, string>,
    });
    const next = responses.shift();
    if (!next) throw new Error('unexpected fetch');
    return Promise.resolve(next());
  }) as typeof fetch & { calls: Recorded[] };
  impl.calls = calls;
  return impl;
}

export const ok = (text: string) => () => new Response(streamOf(text), { status: 200, headers: { 'content-type': 'text/event-stream' } });
export const status = (code: number) => () => new Response('{"error":"x"}', { status: code });
