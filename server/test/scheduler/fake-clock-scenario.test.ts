import { afterEach, describe, expect, test } from 'vitest';
import { listAlerts } from '../../src/db/alerts.js';
import { listActiveCalls } from '../../src/db/calls.js';
import { listNotifications } from '../../src/db/notifications.js';
import { createMissedCallEvents } from '../../src/scheduler/missed-calls.js';
import { createScheduler } from '../../src/scheduler/scheduler.js';
import { createCaregiverCallNotifier } from '../../src/voice/alert-call.js';
import { placeCheckInCall } from '../../src/voice/outbound.js';
import { close, listen, twilioPost, voiceHarness } from '../voice/voice-harness.js';

let h: ReturnType<typeof voiceHarness>;
afterEach(() => close(h.server));

describe('fake-clock scenario', () => {
  test('two days of missed calls for Margaret Chen', async () => {
    h = voiceHarness({ env: { DEMO_PATIENT_PHONE_1: '+15005550001', DEMO_CAREGIVER_PHONE_1: '+15005550011' } });
    h.deps.callEvents = createMissedCallEvents({ db: h.db, config: h.config, clock: h.clock, notifier: createCaregiverCallNotifier(h.deps) });
    const base = await listen(h.server);
    const scheduler = createScheduler({ db: h.db, clock: h.clock, config: h.config, placeCall: (id, trigger) => placeCheckInCall(h.deps, id, trigger) });
    const margaretCalls = () => h.telephony.calls.filter((c) => c.to === '+15005550001');
    const noAnswer = async () => {
      const [active] = listActiveCalls(h.db, 'margaret-chen');
      if (!active) throw new Error('no active call');
      await twilioPost(base, `/twilio/voice/status?callId=${active.id}`, { CallStatus: 'no-answer' });
    };
    // Test data: 2030-01-16 08:30 in Chicago = 14:30Z.
    h.clock.set(new Date('2030-01-16T14:29:00Z'));
    await scheduler.tick();
    expect(margaretCalls()).toHaveLength(0);
    h.clock.set(new Date('2030-01-16T14:30:00Z'));
    await scheduler.tick();
    expect(margaretCalls()).toHaveLength(1);
    await noAnswer();
    h.clock.advance(29 * 60_000);
    await scheduler.tick();
    expect(margaretCalls()).toHaveLength(1);
    h.clock.advance(60_000);
    await scheduler.tick();
    expect(margaretCalls()).toHaveLength(2);
    await noAnswer();
    h.clock.set(new Date('2030-01-16T22:00:00Z'));
    await scheduler.tick();
    expect(margaretCalls()).toHaveLength(2);
    h.clock.set(new Date('2030-01-17T14:30:00Z'));
    await scheduler.tick();
    expect(margaretCalls()).toHaveLength(3);
    await noAnswer();
    const alerts = listAlerts(h.db, { patientId: 'margaret-chen', openOnly: true }).filter((a) => a.ruleIds.includes('yellow.missed_calls'));
    expect(alerts).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 10));
    expect(listNotifications(h.db, { alertId: alerts[0]?.id })).toHaveLength(1);
    expect(h.telephony.calls.filter((c) => c.to === '+15005550011')).toHaveLength(1);
  });
});
