import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { WebSocket } from 'ws';
import { fixedClock } from '../../src/clock.js';
import { parseAppConfig } from '../../src/config/config.js';
import { createRelayOutput } from '../../src/voice/relay-socket.js';

const config = parseAppConfig(JSON.parse(readFileSync(join(import.meta.dirname, '../../fixtures/config.json'), 'utf8')));
const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');

function setup() {
  const sent: Array<Record<string, unknown>> = [];
  const ws = { readyState: 1, OPEN: 1, send: (data: string) => sent.push(JSON.parse(data) as Record<string, unknown>) } as unknown as WebSocket;
  const delays: number[] = [];
  const output = createRelayOutput(ws, config, fixedClock(new Date('2026-12-20T15:00:00Z')), (ms) => { delays.push(ms); return Promise.resolve(); });
  return { output, sent, delays };
}

const msFor = (n: number) => (n / config.voice.speechWordsPerMinute) * 60_000 + config.voice.endPaddingMs;

describe('relay output', () => {
  test('waits only for the words spoken since the patient last spoke before ending the call', async () => {
    const { output, delays, sent } = setup();
    output.sendText(words(300), true);
    output.heard();
    output.sendText(words(16), true);
    output.endSession({ callId: 'c', reason: 'completed' });
    await Promise.resolve();
    expect(delays).toEqual([msFor(16)]);
    expect(sent.at(-1)).toMatchObject({ type: 'end' });
  });

  test('counts every line said after the patient spoke', () => {
    const { output, delays } = setup();
    output.heard();
    output.sendText(words(10), true);
    output.sendText(words(6), true);
    output.endSession({ callId: 'c', reason: 'emergency' });
    expect(delays).toEqual([msFor(16)]);
  });
});
