import type { AddressInfo } from 'node:net';
import type http from 'node:http';
import { join } from 'node:path';
import twilio from 'twilio';
import { fixedClock } from '../../src/clock.js';
import { loadConfig } from '../../src/db/config-store.js';
import { openDatabase } from '../../src/db/database.js';
import { loadFixtures, seedDatabase } from '../../src/db/seed.js';
import type { CallStatus } from '../../src/domain.js';
import { createHttpServer } from '../../src/http/app.js';
import { createMockAdapter, type MockTurn } from '../../src/llm/mock.js';
import type { VoiceDeps } from '../../src/voice/deps.js';
import { createEventBus, type ChangeEvent } from '../../src/events.js';
import { createFakeTelephony } from '../../src/voice/telephony.js';

export const TOKEN = 'test-auth-token';
export const BASE = 'https://mitten.example.test';
export const NOW = new Date('2030-01-16T15:00:00Z');   // test data

export function voiceHarness(opts: { turns?: MockTurn[][]; env?: NodeJS.ProcessEnv } = {}) {
  const clock = fixedClock(NOW);
  const db = openDatabase(':memory:');
  const env: NodeJS.ProcessEnv = {
    TWILIO_AUTH_TOKEN: TOKEN, PUBLIC_BASE_URL: BASE, TWILIO_DEMO_NUMBER: '+15005550000', TRIAGE_LINE_NUMBER: '+15005550009',
    DEMO_PATIENT_PHONE_3: '+15005550003', DEMO_CAREGIVER_PHONE_3: '+15005550013', DEMO_CAREGIVER_PHONE_2: '+15005550012',
    ...opts.env,
  };
  seedDatabase(db, loadFixtures(join(import.meta.dirname, '../../fixtures')), fixedClock(new Date(NOW.getTime() - 16 * 3_600_000)), env);
  const config = loadConfig(db);
  const telephony = createFakeTelephony();
  const ended: Array<[string, CallStatus]> = [];
  const scripts = [...(opts.turns ?? [])];
  const llms: Array<ReturnType<typeof createMockAdapter>> = [];
  const delays: number[] = [];
  const published: ChangeEvent[] = [];
  const events = createEventBus();
  events.subscribe((e) => published.push(e));
  const deps: VoiceDeps = {
    db, config, clock, telephony, env, events,
    llmFactory: () => {
      const llm = createMockAdapter(scripts.shift() ?? []);
      llms.push(llm);
      return llm;
    },
    callEvents: { onCallEnded: (id, status) => { ended.push([id, status]); return Promise.resolve(); } },
  };
  const server = createHttpServer(deps, { delay: (ms) => { delays.push(ms); return Promise.resolve(); } });
  return { db, config, clock, telephony, env, deps, server, ended, llms, delays, events, published };
}

export async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

export async function close(server: http.Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

/** POSTs a form the way Twilio does, signed for the public URL. */
export async function twilioPost(local: string, pathAndQuery: string, form: Record<string, string>, sign = true): Promise<Response> {
  const signature = twilio.getExpectedTwilioSignature(TOKEN, `${BASE}${pathAndQuery}`, form);
  return fetch(`${local}${pathAndQuery}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(sign && { 'x-twilio-signature': signature }) },
    body: new URLSearchParams(form).toString(),
  });
}

export function relayParams(twiml: string): { callId: string; relayToken: string } {
  const callId = /name="callId" value="([^"]+)"/.exec(twiml)?.[1] ?? '';
  const relayToken = /name="relayToken" value="([^"]+)"/.exec(twiml)?.[1] ?? '';
  return { callId, relayToken };
}
