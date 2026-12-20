import type { DatabaseSync } from 'node:sqlite';
import { buildSystemPrompt } from '../src/call/prompt.js';
import { REQUIRED_SLOTS, type SlotName } from '../src/call/slots.js';
import { getCarePlan, getPatient } from '../src/db/patients.js';
import type { ChatMessage } from '../src/llm/types.js';
import type { Probe, ProbeContext } from './types.js';

const FIRST_EMPTY: Record<ProbeContext, SlotName> = {
  opening: 'identity', temperature: 'temperature', symptoms: 'symptoms', medication: 'medication', cold: 'cold_exposure', safety: 'temperature',
};

/** The slots still to ask at a probe: everything from its context's slot on (safety probes sit mid-call). */
export function emptySlotsFor(probe: Probe): SlotName[] {
  const from = probe.context === 'safety' && probe.history.some((m) => m.role === 'assistant' && m.content?.includes('side effects'))
    ? 'symptoms' : FIRST_EMPTY[probe.context];
  return REQUIRED_SLOTS.slice(REQUIRED_SLOTS.indexOf(from));
}

/** `[system, ...history, user]` with the phase 04 system prompt for the probe's seeded patient. */
export function buildProbeMessages(db: DatabaseSync, probe: Probe): ChatMessage[] {
  const patient = getPatient(db, probe.patientId);
  if (!patient) throw new Error(`Probe ${probe.id} names an unknown patient ${probe.patientId}`);
  const system = buildSystemPrompt({ patient, carePlan: getCarePlan(db, patient.id), openItems: [], emptySlots: emptySlotsFor(probe), isFirstCall: false });
  return [{ role: 'system', content: system }, ...probe.history, { role: 'user', content: probe.utterance }];
}
