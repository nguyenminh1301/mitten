import type { AlertNotifier } from '../call/session.js';
import type { Alert } from '../db/alerts.js';
import { createNotification, lastNotificationAt, updateNotification } from '../db/notifications.js';
import { getCaregivers, getCarePlan, getPatient, type Patient } from '../db/patients.js';
import { RULE_PHRASES } from '../rules/sources.js';
import { baseUrl, type VoiceDeps } from './deps.js';
import { sayTwiml } from './twiml.js';

const MINUTE_MS = 60_000;
export const SMS_SKIPPED_PREFIX = 'SMS not sent: needs A2P registration.';

function joinAnd(items: string[]): string {
  return items.length <= 1 ? items[0] ?? '' : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
}

/** Fixed wording of the caregiver alert call. */
export function caregiverAlertMessage(alert: Alert, patient: Patient): string {
  const kind = alert.level === 'emergency' ? 'an emergency' : alert.level === 'red' ? 'an urgent' : 'a non-urgent';
  const findings = joinAnd([...new Set(alert.ruleIds.map((id) => RULE_PHRASES[id]))]);
  const action = alert.level === 'emergency'
    ? `${patient.firstName} was told to hang up and call 9 1 1.`
    : alert.level === 'red'
      ? `${patient.firstName} is being connected to the clinic triage line.`
      : 'No call transfer was needed.';
  return `Hello, this is Mitten calling about ${patient.name}. Today's check-in raised ${kind} alert: ${findings}. ${action} Please check the Mitten dashboard for details.`;
}

/** Calls each caregiver with a fixed alert message; never throws into the call. */
export function createCaregiverCallNotifier(deps: VoiceDeps): AlertNotifier {
  return {
    async notify(alert: Alert): Promise<void> {
      const { db, config, clock, env, telephony } = deps;
      const patient = getPatient(db, alert.patientId);
      if (!patient) return;
      const now = clock.now();
      const at = now.toISOString();
      const message = caregiverAlertMessage(alert, patient);
      const last = lastNotificationAt(db, patient.id);
      const coolingDown = alert.level !== 'emergency' && last !== null
        && now.getTime() - Date.parse(last) < config.voice.caregiverAlertCooldownMinutes * MINUTE_MS;
      const publish = () => deps.events?.publish({ topic: 'notifications', patientId: patient.id, alertId: alert.id });

      for (const caregiver of getCaregivers(db, patient.id)) {
        const skip = !caregiver.callable || coolingDown;
        const notification = createNotification(db, {
          alertId: alert.id, caregiverId: caregiver.id, channel: 'voice', to: caregiver.phone, message,
          status: skip ? 'skipped' : 'queued', createdAt: at, updatedAt: at,
        });
        publish();
        if (skip) continue;
        try {
          const from = env.TWILIO_PHONE_NUMBER?.trim();
          if (!from) throw new Error('Missing TWILIO_PHONE_NUMBER');
          const { sid } = await telephony.placeTwimlCall({
            to: caregiver.phone, from, twiml: sayTwiml(message, config.voice.alertRepeat),
            statusCallback: `${baseUrl(env)}/twilio/alert/status?notificationId=${notification.id}`,
            timeoutSeconds: config.scheduler.ringTimeoutSeconds,
          });
          updateNotification(db, notification.id, { twilioCallSid: sid }, clock.now().toISOString());
        } catch (error) {
          console.error('caregiver alert call failed', notification.id, (error as Error).message);
          updateNotification(db, notification.id, { status: 'failed' }, clock.now().toISOString());
        }
        publish();
      }

      if (getCarePlan(db, patient.id).familySms) {
        const caregiver = getCaregivers(db, patient.id)[0];
        if (caregiver) {
          createNotification(db, {
            alertId: alert.id, caregiverId: caregiver.id, channel: 'sms', to: caregiver.phone,
            message: `${SMS_SKIPPED_PREFIX} ${message}`, status: 'skipped', createdAt: at, updatedAt: at,
          });
          publish();
        }
      }
    },
  };
}
