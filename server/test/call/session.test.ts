import { describe, expect, test } from 'vitest';
import { DISCLAIMER } from '../../src/call/scripts.js';
import { getCall, listTurns } from '../../src/db/calls.js';
import type { MockTurn } from '../../src/llm/mock.js';
import { createSessionHarness } from './session-harness.js';

const say = (text: string): MockTurn => ({ events: [{ type: 'text', delta: text }] });
const identity: MockTurn = { events: [{ type: 'tool_call', call: { id: 'i', name: 'record_identity', argumentsJson: '{"confirmed":true}' } }] };

describe('call session', () => {
  test('start marks the call in progress and greets first without a disclaimer for a returning patient', () => {
    const h = createSessionHarness([]);
    h.session.start();
    expect(getCall(h.db, h.callId)?.status).toBe('in_progress');
    const first = listTurns(h.db, h.callId)[0];
    expect(first).toMatchObject({ speaker: 'agent', text: 'Hi, this is Mitten with your daily check-in call. Am I speaking with Ruth?' });
  });

  test('inbound demo-line calls always open with the disclaimer', () => {
    const h = createSessionHarness([], { patientId: 'margaret-chen', trigger: 'inbound' });
    h.session.start();
    expect(listTurns(h.db, h.callId)[0]?.text.startsWith(DISCLAIMER)).toBe(true);
  });

  test('the system prompt follows up on the last open items', async () => {
    const h = createSessionHarness([identity, say('How are the mouth sores today?')], { patientId: 'joe-okafor' });
    h.session.start();
    await h.session.handleUtterance('Yes, Joe here.');
    const system = h.llm.requests[0]?.messages[0];
    expect(system?.role === 'system' && system.content).toContain('mouth sores 1 out of 10');
  });

  test('ends with the fixed line once the call runs past the time limit', async () => {
    const h = createSessionHarness([identity, say('Did you take your temperature?')]);
    h.session.start();
    await h.session.handleUtterance('Yes.');
    h.clock.advance(h.config.call.maxCallMinutes * 60_000);
    await h.session.handleUtterance('Hold on a moment.');
    expect(getCall(h.db, h.callId)?.outcome).toBe('max_duration');
    expect(h.output.handoff?.reason).toBe('max_duration');
  });

  test('safety lines are sent as not interruptible', async () => {
    const h = createSessionHarness([identity, say('How are you?')]);
    h.session.start();
    await h.session.handleUtterance('Yes.');
    await h.session.handleUtterance('My chest hurts.');
    expect(h.output.finals.at(-1)).toMatchObject({ interruptible: false });
  });

  test('an interruption stores what was spoken so far as the agent turn', async () => {
    const h = createSessionHarness([identity, say('Did you take your temperature today, and')]);
    h.session.start();
    await h.session.handleUtterance('Yes.');
    h.session.handleInterrupt('Did you take your');
    expect(listTurns(h.db, h.callId).map((t) => t.text)).toContain('Did you take your');
  });

  test('hangup after the call ended is a no-op', async () => {
    const h = createSessionHarness([{ events: [{ type: 'tool_call', call: { id: 'w', name: 'record_identity', argumentsJson: '{"confirmed":false}' } }] }]);
    h.session.start();
    await h.session.handleUtterance('Wrong number.');
    await h.session.handleHangup();
    expect(getCall(h.db, h.callId)?.outcome).toBe('wrong_person');
  });

  test('an invalid tool call goes back to the model as an error', async () => {
    const bad: MockTurn = { events: [{ type: 'tool_call', call: { id: 'b', name: 'record_temperature', argumentsJson: '{"measured":true,"value_f":140,"patient_confirmed":false}' } }] };
    const h = createSessionHarness([identity, say('Temperature?'), bad, say('Sorry, could you say that again?')]);
    h.session.start();
    await h.session.handleUtterance('Yes.');
    await h.session.handleUtterance('140.');
    const lastRequest = h.llm.requests.at(-1)?.messages.at(-1);
    expect(lastRequest).toMatchObject({ role: 'tool', content: JSON.stringify({ ok: false, error: 'value_f_out_of_range: 90-110' }) });
  });
});
