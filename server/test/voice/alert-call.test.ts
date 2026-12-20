import { afterEach, describe, expect, test } from 'vitest';
import { createAlert, type Alert } from '../../src/db/alerts.js';
import { listNotifications } from '../../src/db/notifications.js';
import { getPatient, updateCarePlan } from '../../src/db/patients.js';
import type { Level } from '../../src/domain.js';
import type { RuleId } from '../../src/rules/types.js';
import { caregiverAlertMessage, createCaregiverCallNotifier, SMS_SKIPPED_PREFIX } from '../../src/voice/alert-call.js';
import { createTwilioClient, MAX_INLINE_TWIML, type TwimlCallInput } from '../../src/voice/telephony.js';
import { sayTwiml } from '../../src/voice/twiml.js';
import { ALL_RULE_IDS } from '../../src/rules/types.js';
import { close, voiceHarness } from './voice-harness.js';

let h: ReturnType<typeof voiceHarness>;
afterEach(() => close(h.server));

function alertFor(patientId: string, level: Level, ruleIds: RuleId[]): Alert {
  return createAlert(h.db, { patientId, callId: null, result: { level, ruleIds, reasons: ['r'], hits: [] }, createdAt: h.clock.now().toISOString() });
}

describe('caregiver alert calls', () => {
  test('alert message names the patient, the findings and the action', () => {
    h = voiceHarness();
    const walter = getPatient(h.db, 'walter-brooks');
    if (!walter) throw new Error('missing');
    expect(caregiverAlertMessage(alertFor('walter-brooks', 'red', ['red.fever']), walter)).toBe(
      "Hello, this is Mitten calling about Walter Brooks. Today's check-in raised an urgent alert: a fever. Walter is being connected to the clinic triage line. Please check the Mitten dashboard for details.");
    expect(caregiverAlertMessage(alertFor('walter-brooks', 'emergency', ['emergency.chest_pain']), walter)).toContain('an emergency alert: chest pain. Walter was told to hang up and call 9 1 1.');
    expect(caregiverAlertMessage(alertFor('walter-brooks', 'yellow', ['yellow.symptom_severe', 'yellow.medication_missed']), walter)).toContain('a non-urgent alert: a severe symptom and missed medication. No call transfer was needed.');
  });
  test('alert message fits the twiml limit after repetition', () => {
    h = voiceHarness();
    const walter = getPatient(h.db, 'walter-brooks');
    if (!walter) throw new Error('missing');
    const longest = caregiverAlertMessage(alertFor('walter-brooks', 'emergency', [...ALL_RULE_IDS]), walter);
    expect(sayTwiml(longest, h.config.voice.alertRepeat).length).toBeLessThanOrEqual(MAX_INLINE_TWIML);
  });
  test('notifier calls every caregiver from the demo number', async () => {
    h = voiceHarness();
    const alert = alertFor('ruth-alvarez', 'yellow', ['yellow.symptom_severe']);
    await createCaregiverCallNotifier(h.deps).notify(alert);
    const call = h.telephony.calls[0] as TwimlCallInput;
    expect(call).toMatchObject({ to: '+15005550013', from: '+15005550000' });
    expect(call.statusCallback).toMatch(/^https:\/\/mitten\.example\.test\/twilio\/alert\/status\?notificationId=/);
    expect(listNotifications(h.db, { alertId: alert.id })[0]).toMatchObject({ status: 'queued', twilioCallSid: expect.stringMatching(/^CA/) as unknown as string });
  });
  test('notifier skips within the cooldown except for emergencies', async () => {
    h = voiceHarness();
    const notifier = createCaregiverCallNotifier(h.deps);
    await notifier.notify(alertFor('ruth-alvarez', 'yellow', ['yellow.symptom_severe']));
    const second = alertFor('ruth-alvarez', 'red', ['red.fever']);
    await notifier.notify(second);
    expect(listNotifications(h.db, { alertId: second.id })[0]?.status).toBe('skipped');
    const third = alertFor('ruth-alvarez', 'emergency', ['emergency.chest_pain']);
    await notifier.notify(third);
    expect(listNotifications(h.db, { alertId: third.id })[0]?.status).toBe('queued');
    expect(h.telephony.calls).toHaveLength(2);
  });
  test('notifier never dials a caregiver without a demo number', async () => {
    h = voiceHarness();
    const alert = alertFor('joe-okafor', 'emergency', ['emergency.chest_pain']);
    await createCaregiverCallNotifier(h.deps).notify(alert);
    expect(h.telephony.calls).toHaveLength(0);
    expect(listNotifications(h.db, { alertId: alert.id })[0]?.status).toBe('skipped');
  });
  test('family sms is recorded as skipped, never sent', async () => {
    h = voiceHarness();
    updateCarePlan(h.db, 'ruth-alvarez', { familySms: true }, h.config.dashboard);
    const alert = alertFor('ruth-alvarez', 'yellow', ['yellow.symptom_severe']);
    await createCaregiverCallNotifier(h.deps).notify(alert);
    const sms = listNotifications(h.db, { alertId: alert.id }).find((n) => n.channel === 'sms');
    expect(sms?.status).toBe('skipped');
    expect(sms?.message.startsWith(SMS_SKIPPED_PREFIX)).toBe(true);
  });
  test('telephony failure marks the notification failed without throwing', async () => {
    h = voiceHarness();
    h.telephony.failNext = true;
    const alert = alertFor('ruth-alvarez', 'yellow', ['yellow.symptom_severe']);
    await expect(createCaregiverCallNotifier(h.deps).notify(alert)).resolves.toBeUndefined();
    expect(listNotifications(h.db, { alertId: alert.id })[0]?.status).toBe('failed');
  });
  test('twilio client reports missing credentials by name', async () => {
    h = voiceHarness();
    await expect(createTwilioClient({}).placeCall({ to: '+1', from: '+1', url: 'u', statusCallback: 's', timeoutSeconds: 1 }))
      .rejects.toThrow('Missing TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN');
  });
});
