import { afterEach, describe, expect, test } from 'vitest';
import { getCall, listActiveCalls } from '../../src/db/calls.js';
import type { PlaceCallInput } from '../../src/voice/telephony.js';
import { close, listen, voiceHarness } from './voice-harness.js';

let h: ReturnType<typeof voiceHarness>;
afterEach(() => close(h.server));

const post = (base: string, body: unknown) =>
  fetch(`${base}/api/calls`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('call now', () => {
  test('call now dials the seeded patient number only', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const res = await post(base, { patientId: 'ruth-alvarez', phone: '+19999999999' });
    expect(res.status).toBe(202);
    const { callId } = (await res.json()) as { callId: string };
    const placed = h.telephony.calls[0] as PlaceCallInput;
    expect(placed).toMatchObject({ to: '+15005550003', from: '+15005550000', url: `https://mitten.example.test/twilio/voice/outbound-answer?callId=${callId}` });
    expect(getCall(h.db, callId)).toMatchObject({ trigger: 'manual', twilioCallSid: expect.stringMatching(/^CA/) as unknown as string });
  });
  test('call now rejects a bad body and unknown patients', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    expect((await post(base, {})).status).toBe(400);
    expect((await fetch(`${base}/api/calls`, { method: 'POST', body: '{oops' })).status).toBe(400);
    expect((await post(base, { patientId: 'nobody' })).status).toBe(404);
  });
  test('call now refuses a patient on a fictional number', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const res = await post(base, { patientId: 'joe-okafor' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'no_demo_number' });
    expect(h.telephony.calls).toHaveLength(0);
  });
  test('call now rejects a second call while one is active and is limited by the manual cooldown', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    expect((await post(base, { patientId: 'ruth-alvarez' })).status).toBe(202);
    expect((await post(base, { patientId: 'ruth-alvarez' })).status).toBe(429);
    h.clock.advance(h.config.voice.manualCallCooldownSeconds * 1000);
    const res = await post(base, { patientId: 'ruth-alvarez' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'call_in_progress' });
  });
  test('telephony failure marks the call failed and reports it', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    h.telephony.failNext = true;
    expect((await post(base, { patientId: 'ruth-alvarez' })).status).toBe(502);
    expect(listActiveCalls(h.db, 'ruth-alvarez')).toEqual([]);
    expect(h.ended.map(([, s]) => s)).toEqual(['failed']);
  });
});
