import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import WebSocket from 'ws';
import { createCall, getCall } from '../../src/db/calls.js';
import type { MockTurn } from '../../src/llm/mock.js';
import { close, listen, voiceHarness } from './voice-harness.js';

let h: ReturnType<typeof voiceHarness>;
afterEach(() => close(h.server));

const identity: MockTurn = { events: [{ type: 'tool_call', call: { id: 'i', name: 'record_identity', argumentsJson: '{"confirmed":true}' } }] };
const say = (t: string): MockTurn => ({ events: [{ type: 'text', delta: t }] });

interface Out { type: string; token?: string; last?: boolean; interruptible?: boolean; handoffData?: string }

async function connect(base: string, callId: string, relayToken: string) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/twilio/relay`);
  const received: Out[] = [];
  let closedCode: number | null = null;
  ws.on('message', (m) => received.push(JSON.parse(String(m)) as Out));
  ws.on('close', (code) => { closedCode = code; });
  await new Promise((resolve) => ws.on('open', resolve));
  ws.send(JSON.stringify({ type: 'setup', callSid: 'CA9', customParameters: { callId, relayToken } }));
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 200 && !check(); i += 1) await new Promise((r) => setTimeout(r, 5));
  };
  const prompt = (text: string, last = true) => ws.send(JSON.stringify({ type: 'prompt', voicePrompt: text, lang: 'en-US', last }));
  return { ws, received, prompt, until, closedCode: () => closedCode };
}

function newCall(patientId = 'ruth-alvarez') {
  return createCall(h.db, { patientId, direction: 'outbound', trigger: 'manual', startedAt: h.clock.now().toISOString() });
}

describe('relay socket', () => {
  test('setup with a valid token starts the session', async () => {
    h = voiceHarness({ turns: [[]] });
    const base = await listen(h.server);
    const call = newCall();
    const c = await connect(base, call.id, call.relayToken);
    await c.until(() => getCall(h.db, call.id)?.status === 'in_progress');
    expect(getCall(h.db, call.id)?.status).toBe('in_progress');
    c.ws.close();
  });

  test('setup with a wrong or reused token closes with 1008', async () => {
    h = voiceHarness({ turns: [[]] });
    const base = await listen(h.server);
    const call = newCall();
    const wrong = await connect(base, call.id, 'nope');
    await wrong.until(() => wrong.closedCode() !== null);
    expect(wrong.closedCode()).toBe(1008);
    const first = await connect(base, call.id, call.relayToken);
    const second = await connect(base, call.id, call.relayToken);
    await second.until(() => second.closedCode() !== null);
    expect(second.closedCode()).toBe(1008);
    first.ws.close();
  });

  test('final prompts reach the session and partial ones do not; text streams and the turn ends with last true', async () => {
    h = voiceHarness({ turns: [[identity, say('Did you take your temperature?')]] });
    const base = await listen(h.server);
    const call = newCall();
    const c = await connect(base, call.id, call.relayToken);
    c.prompt('Yes', false);
    c.prompt('Yes, this is Ruth.');
    await c.until(() => c.received.some((m) => m.last === true));
    expect(h.llms[0]?.requests).toHaveLength(2);
    expect(c.received.filter((m) => m.type === 'text').map((m) => m.token).join('')).toContain('Did you take your temperature?');
    expect(c.received.at(-1)).toMatchObject({ type: 'text', last: true });
    c.ws.close();
  });

  test('red flag ends with red_flag handoff data after waiting for the spoken line', async () => {
    const temp = (c: boolean): MockTurn => ({ events: [{ type: 'tool_call', call: { id: `t${c}`, name: 'record_temperature', argumentsJson: JSON.stringify({ measured: true, value_f: 101, patient_confirmed: c }) } }] });
    h = voiceHarness({ turns: [[identity, say('Temperature?'), temp(false), temp(true)]] });
    const base = await listen(h.server);
    const call = newCall('walter-brooks');
    const c = await connect(base, call.id, call.relayToken);
    c.prompt('Yes.');
    await c.until(() => c.received.some((m) => m.last));
    c.prompt('101.');
    await c.until(() => c.received.filter((m) => m.last).length >= 2);
    c.prompt('Yes.');
    await c.until(() => c.received.some((m) => m.type === 'end'));
    const end = c.received.find((m) => m.type === 'end');
    expect(JSON.parse(end?.handoffData ?? '{}')).toEqual({ callId: call.id, reason: 'red_flag' });
    const script = c.received.find((m) => m.token?.includes('triage line'));
    expect(script?.interruptible).toBe(false);
    expect(h.delays.at(-1)).toBeGreaterThan(h.config.voice.endPaddingMs);
    expect(getCall(h.db, call.id)).toMatchObject({ outcome: 'transferred', level: 'red' });
    c.ws.close();
  });

  test('socket close records a hang-up', async () => {
    h = voiceHarness({ turns: [[identity, say('Did you take your temperature?')]] });
    const base = await listen(h.server);
    const call = newCall();
    const c = await connect(base, call.id, call.relayToken);
    c.prompt('Yes.');
    await c.until(() => c.received.some((m) => m.last));
    c.ws.close();
    await c.until(() => getCall(h.db, call.id)?.outcome !== null);
    expect(getCall(h.db, call.id)?.outcome).toBe('hung_up');
  });

  test('full call over http and websocket on the mock adapter', async () => {
    const convo = JSON.parse(readFileSync(join(import.meta.dirname, '../fixtures/conversations/routine-green.json'), 'utf8')) as { utterances: string[]; turns: MockTurn[] };
    h = voiceHarness({ turns: [convo.turns] });
    const base = await listen(h.server);
    const call = newCall();
    const c = await connect(base, call.id, call.relayToken);
    for (const u of convo.utterances) {
      const before = c.received.filter((m) => m.last).length;
      c.prompt(u);
      await c.until(() => c.received.filter((m) => m.last).length > before);
    }
    await c.until(() => c.received.some((m) => m.type === 'end'));
    expect(JSON.parse(c.received.find((m) => m.type === 'end')?.handoffData ?? '{}')).toMatchObject({ reason: 'completed' });
    expect(getCall(h.db, call.id)).toMatchObject({ outcome: 'completed', level: 'green' });
    c.ws.close();
  });
});
