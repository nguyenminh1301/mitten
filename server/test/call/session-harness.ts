import { join } from 'node:path';
import { fixedClock } from '../../src/clock.js';
import { CallSession, type Handoff } from '../../src/call/session.js';
import type { Alert } from '../../src/db/alerts.js';
import { createCall, updateCallStatus } from '../../src/db/calls.js';
import { loadConfig } from '../../src/db/config-store.js';
import { openDatabase } from '../../src/db/database.js';
import { loadFixtures, seedDatabase } from '../../src/db/seed.js';
import type { CallTrigger } from '../../src/domain.js';
import { createMockAdapter, type MockTurn } from '../../src/llm/mock.js';
import { createEventBus, type ChangeEvent } from '../../src/events.js';

export const HARNESS_NOW = new Date('2030-01-16T15:00:00Z');   // test data: the morning after the seeded "today"

export function createSessionHarness(turns: MockTurn[], opts: { patientId?: string; trigger?: CallTrigger; startAt?: Date } = {}) {
  const clock = fixedClock(opts.startAt ?? HARNESS_NOW);
  const db = openDatabase(':memory:');
  seedDatabase(db, loadFixtures(join(import.meta.dirname, '../../fixtures')), fixedClock(new Date(clock.now().getTime() - 16 * 3_600_000)), {});
  const config = loadConfig(db);
  const llm = createMockAdapter(turns);
  const output = { spoken: [] as string[], finals: [] as Array<{ text: string; interruptible: boolean }>, handoff: null as Handoff | null };
  const alerts: Alert[] = [];
  const published: ChangeEvent[] = [];
  const events = createEventBus();
  events.subscribe((e) => published.push(e));
  const trigger = opts.trigger ?? 'scheduled';
  const call = createCall(db, { patientId: opts.patientId ?? 'ruth-alvarez', direction: trigger === 'inbound' ? 'inbound' : 'outbound', trigger, startedAt: clock.now().toISOString() });
  const session = new CallSession(call.id, {
    db, config, llm, clock, events,
    output: {
      sendText(text, last, options) {
        if (text !== '') output.spoken.push(text);
        if (last && text !== '') output.finals.push({ text, interruptible: options?.interruptible ?? true });
      },
      endSession(handoff) { output.handoff = handoff; },
    },
    notifier: { notify(alert) { alerts.push(alert); return Promise.resolve(); } },
  });
  /** What Twilio would report when the call ends. */
  const hangUpLine = () => updateCallStatus(db, call.id, 'completed', clock.now().toISOString());
  return { session, db, config, llm, output, alerts, clock, callId: call.id, hangUpLine, published };
}
