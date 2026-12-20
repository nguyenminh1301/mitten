import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createCall, updateCallStatus } from '../src/db/calls.js';
import { createEventBus, type ChangeEvent } from '../src/events.js';
import type { MockTurn } from '../src/llm/mock.js';
import { createMissedCallEvents } from '../src/scheduler/missed-calls.js';
import { createSessionHarness } from './call/session-harness.js';
import { close, listen, twilioPost, voiceHarness } from './voice/voice-harness.js';

describe('event bus', () => {
  const e = (topic: ChangeEvent['topic']): ChangeEvent => ({ topic, patientId: 'p' });
  test('subscribers get published events in order', () => {
    const bus = createEventBus();
    const got: string[] = [];
    bus.subscribe((x) => got.push(x.topic));
    bus.publish(e('calls'));
    bus.publish(e('turns'));
    expect(got).toEqual(['calls', 'turns']);
  });
  test('unsubscribe stops delivery', () => {
    const bus = createEventBus();
    const fn = vi.fn();
    const off = bus.subscribe(fn);
    off();
    bus.publish(e('alerts'));
    expect(fn).not.toHaveBeenCalled();
  });
  test('a throwing subscriber does not stop the others', () => {
    const bus = createEventBus();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const second = vi.fn();
    bus.subscribe(() => { throw new Error('boom'); });
    bus.subscribe(second);
    bus.publish(e('alerts'));
    expect(second).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});

describe('writers publish changes', () => {
  let server: ReturnType<typeof voiceHarness>['server'] | null = null;
  afterEach(async () => { if (server) await close(server); server = null; });

  test('session publishes turns, observations, calls and alerts', async () => {
    const c = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/conversations/fever-red.json'), 'utf8')) as { utterances: string[]; turns: MockTurn[] };
    const h = createSessionHarness(c.turns, { patientId: 'walter-brooks' });
    h.session.start();
    for (const u of c.utterances) await h.session.handleUtterance(u);
    expect(new Set(h.published.map((p) => p.topic))).toEqual(new Set(['calls', 'turns', 'observations', 'alerts']));
    expect(h.published.every((p) => p.patientId === 'walter-brooks')).toBe(true);
  });

  test('status webhook publishes calls and notifications', async () => {
    const h = voiceHarness();
    server = h.server;
    const base = await listen(h.server);
    const call = createCall(h.db, { patientId: 'ruth-alvarez', direction: 'outbound', trigger: 'manual', startedAt: h.clock.now().toISOString() });
    await twilioPost(base, `/twilio/voice/status?callId=${call.id}`, { CallStatus: 'ringing' });
    expect(h.published).toContainEqual({ topic: 'calls', patientId: 'ruth-alvarez', callId: call.id });
  });

  test('missed-call events publish alerts when the miss count is reached', async () => {
    const h = voiceHarness();
    server = h.server;
    const events = createMissedCallEvents({ db: h.db, config: h.config, clock: h.clock, notifier: { notify: () => Promise.resolve() }, events: h.events });
    for (let i = 0; i < 3; i += 1) {
      h.clock.advance(3_600_000);
      const call = createCall(h.db, { patientId: 'ana-silva', direction: 'outbound', trigger: 'scheduled', startedAt: h.clock.now().toISOString() });
      updateCallStatus(h.db, call.id, 'no_answer', h.clock.now().toISOString());
      await events.onCallEnded(call.id, 'no_answer');
    }
    expect(h.published.filter((p) => p.topic === 'alerts' && p.patientId === 'ana-silva')).toHaveLength(1);
  });
});
