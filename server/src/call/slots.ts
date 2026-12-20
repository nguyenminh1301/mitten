import type { CheckInObservations } from '../domain.js';

export type SlotName = 'identity' | 'temperature' | 'symptoms' | 'medication' | 'cold_exposure' | 'sick_contacts';

/** Every slot a check-in must fill, in call-flow order. */
export const REQUIRED_SLOTS: readonly SlotName[] = ['identity', 'temperature', 'symptoms', 'medication', 'cold_exposure', 'sick_contacts'];

export function emptySlots(o: CheckInObservations): SlotName[] {
  const filled: Record<SlotName, boolean> = {
    identity: o.identityConfirmed,
    temperature: o.temperature !== null,
    symptoms: o.symptomsAsked,
    medication: o.medication !== null,
    cold_exposure: o.coldExposure !== null,
    sick_contacts: o.sickContacts !== null,
  };
  return REQUIRED_SLOTS.filter((slot) => !filled[slot]);
}
