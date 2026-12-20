import type { Patient } from '../db/patients.js';
import type { CheckInObservations } from '../domain.js';

export interface KeepWarmReminder { id: string; text: string; sourceUrl: string }

export const KEEP_WARM_SOURCE = 'https://www.mdanderson.org/cancerwise/2021/04/how-to-cope-with-cold-sensitivity-during-chemotherapy-oxaliplatin-drug.html';

const reminder = (id: string, text: string): KeepWarmReminder => ({ id, text, sourceUrl: KEEP_WARM_SOURCE });

export const ALL_REMINDERS: readonly KeepWarmReminder[] = [
  reminder('care-team', 'If the tingling keeps getting in the way, please let your care team know.'),
  reminder('warm-drinks', 'Since cold can make the tingling worse, try room-temperature or warm drinks instead of anything iced.'),
  reminder('gloves', 'Wearing gloves when you reach into the fridge or freezer can help too.'),
  reminder('layers-outdoors', 'When you head outside, cover your hands, face and neck with an extra layer.'),
  reminder('drafts', 'Try to stay away from drafts, and keep a warm layer close by at home.'),
  reminder('stay-warm', 'Stay warm today, and keep a warm drink close by.'),
];

/** Fixed keep-warm lines for the closing, most relevant first. Warmth and comfort only. */
export function chooseKeepWarmReminders(o: CheckInObservations, patient: Patient, max: number): KeepWarmReminder[] {
  const cold = o.coldExposure;
  const tingling = cold?.tingling ?? o.symptoms.some((s) => s.name === 'cold_tingling' && s.present);
  const outdoors = (cold?.minutesOutdoors ?? 0) > 0;
  const wanted = new Set<string>();
  if (tingling && cold?.limitsDailyActivities) wanted.add('care-team');
  if (tingling) {
    wanted.add('warm-drinks');
    wanted.add('gloves');
  }
  if (outdoors && (tingling || patient.regimenTags.includes('oxaliplatin'))) wanted.add('layers-outdoors');
  if (cold?.homeWarmEnough === false) wanted.add('drafts');
  if (wanted.size === 0) wanted.add('stay-warm');
  return ALL_REMINDERS.filter((r) => wanted.has(r.id)).slice(0, max);
}
