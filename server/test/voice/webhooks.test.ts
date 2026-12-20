import { afterEach, describe, expect, test } from 'vitest';
import { createCall, finishCall, getCall, updateCallStatus } from '../../src/db/calls.js';
import { getDemoPersona } from '../../src/db/patients.js';
import { LLM_FALLBACK, DISCLAIMER } from '../../src/call/scripts.js';
import { conversationRelayTwiml, escapeXml, hangupTwiml, sayTwiml } from '../../src/voice/twiml.js';
import { close, listen, relayParams, twilioPost, voiceHarness } from './voice-harness.js';

let h: ReturnType<typeof voiceHarness>;
afterEach(() => close(h.server));

describe('twiml', () => {
  test('relay twiml carries url, greeting, parameters and voice settings', () => {
    h = voiceHarness();
    const xml = conversationRelayTwiml({
      wsUrl: 'wss://x/twilio/relay', actionUrl: 'https://x/a?callId=1&b=2', welcomeGreeting: 'Hi', greetingInterruptible: false,
      params: { callId: '1', relayToken: 't' }, voice: h.config.voice, hints: ['Fahrenheit', 'tingling'],
    });
    expect(xml).toContain('<ConversationRelay url="wss://x/twilio/relay"');
    expect(xml).toContain('action="https://x/a?callId=1&amp;b=2"');
    expect(xml).toContain('welcomeGreetingInterruptible="none"');
    expect(xml).toContain('hints="Fahrenheit,tingling"');
    expect(xml).toContain('<Parameter name="callId" value="1"/>');
    expect(xml).not.toContain('ttsProvider');
  });
  test('twiml escapes xml characters in spoken text', () => {
    h = voiceHarness();
    expect(escapeXml(`<a & "b">'`)).toBe('&lt;a &amp; &quot;b&quot;&gt;&apos;');
    expect(sayTwiml('Tom & Jerry', 2)).toContain('<Say loop="2">Tom &amp; Jerry</Say>');
    expect(hangupTwiml()).toContain('<Hangup/>');
  });
});

describe('webhooks', () => {
  test('unsigned webhook is rejected', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    expect((await twilioPost(base, '/twilio/voice/inbound', { CallSid: 'CA1' }, false)).status).toBe(403);
  });
  test('missing auth token answers 503', async () => {
    h = voiceHarness({ env: { TWILIO_AUTH_TOKEN: '' } });
    const base = await listen(h.server);
    expect((await twilioPost(base, '/twilio/voice/inbound', { CallSid: 'CA1' })).status).toBe(503);
  });
  test('inbound call binds the demo persona and includes the disclaimer', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const xml = await (await twilioPost(base, '/twilio/voice/inbound', { CallSid: 'CA1', From: '+15551234567' })).text();
    const { callId } = relayParams(xml);
    expect(getCall(h.db, callId)).toMatchObject({ patientId: getDemoPersona(h.db).id, direction: 'inbound', twilioCallSid: 'CA1' });
    expect(xml).toContain(escapeXml(DISCLAIMER));
    expect(xml).toContain('url="wss://mitten.example.test/twilio/relay"');
  });
  test('outbound answer skips the disclaimer after the first completed call', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const call = createCall(h.db, { patientId: 'ruth-alvarez', direction: 'outbound', trigger: 'manual', startedAt: h.clock.now().toISOString() });
    const xml = await (await twilioPost(base, `/twilio/voice/outbound-answer?callId=${call.id}`, { CallSid: 'CA2' })).text();
    expect(xml).not.toContain(escapeXml(DISCLAIMER));
    expect(xml).toContain('Am I speaking with Ruth?');
    expect(relayParams(xml).relayToken).toBe(call.relayToken);
  });
  test('connect action dials the triage line on a red flag', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const call = createCall(h.db, { patientId: 'walter-brooks', direction: 'outbound', trigger: 'manual', startedAt: h.clock.now().toISOString() });
    const xml = await (await twilioPost(base, `/twilio/voice/connect-action?callId=${call.id}`, { HandoffData: JSON.stringify({ callId: call.id, reason: 'red_flag' }), SessionStatus: 'ended' })).text();
    expect(xml).toContain('<Dial callerId="+15005550000">+15005550009</Dial>');
  });
  test('connect action hangs up after an emergency', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const call = createCall(h.db, { patientId: 'walter-brooks', direction: 'outbound', trigger: 'manual', startedAt: h.clock.now().toISOString() });
    finishCall(h.db, call.id, { outcome: 'emergency', level: 'emergency', summary: '', openItems: [], endedAt: h.clock.now().toISOString() });
    const xml = await (await twilioPost(base, `/twilio/voice/connect-action?callId=${call.id}`, { HandoffData: JSON.stringify({ reason: 'emergency' }), SessionStatus: 'ended' })).text();
    expect(xml).toContain('<Hangup/>');
    expect(xml).not.toContain('<Dial');
  });
  test('connect action speaks the fallback line when the session failed', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const call = createCall(h.db, { patientId: 'ruth-alvarez', direction: 'outbound', trigger: 'manual', startedAt: h.clock.now().toISOString() });
    const xml = await (await twilioPost(base, `/twilio/voice/connect-action?callId=${call.id}`, { SessionStatus: 'failed', ErrorCode: '64101' })).text();
    expect(xml).toContain(escapeXml(LLM_FALLBACK));
    expect(getCall(h.db, call.id)?.outcome).toBe('failed');
  });
  test('status callback maps twilio statuses and reports final ones', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const call = createCall(h.db, { patientId: 'ruth-alvarez', direction: 'outbound', trigger: 'scheduled', startedAt: h.clock.now().toISOString() });
    await twilioPost(base, `/twilio/voice/status?callId=${call.id}`, { CallStatus: 'ringing' });
    expect(getCall(h.db, call.id)?.status).toBe('ringing');
    await twilioPost(base, `/twilio/voice/status?callId=${call.id}`, { CallStatus: 'no-answer' });
    await twilioPost(base, `/twilio/voice/status?callId=${call.id}`, { CallStatus: 'no-answer' });
    expect(getCall(h.db, call.id)?.status).toBe('no_answer');
    expect(h.ended).toEqual([[call.id, 'no_answer']]);
  });
  test('triage line answers with the demo greeting', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    expect(await (await twilioPost(base, '/twilio/voice/triage-line', {})).text()).toContain('clinic triage line demo');
  });
  test('ended calls get no new relay session', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const call = createCall(h.db, { patientId: 'ruth-alvarez', direction: 'outbound', trigger: 'manual', startedAt: h.clock.now().toISOString() });
    updateCallStatus(h.db, call.id, 'completed', h.clock.now().toISOString());
    finishCall(h.db, call.id, { outcome: 'completed', level: 'green', summary: '', openItems: [], endedAt: h.clock.now().toISOString() });
    expect(await (await twilioPost(base, `/twilio/voice/outbound-answer?callId=${call.id}`, {})).text()).toContain('<Hangup/>');
  });
});
