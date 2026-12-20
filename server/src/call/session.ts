import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from '../clock.js';
import type { EventSink } from '../events.js';
import type { AppConfig } from '../config/config.js';
import { createAlert, type Alert } from '../db/alerts.js';
import {
  appendTurn, finishCall, getCall, getCallHistory, getLastCompletedCall, updateCallStatus, type CallRecord,
} from '../db/calls.js';
import { getObservations, saveObservation, type ObservationRecord } from '../db/observations.js';
import { getCaregivers, getCarePlan, getPatient, type Caregiver, type CarePlan, type Patient } from '../db/patients.js';
import type { CallHistoryEntry, CallOutcome, CallTrigger, Level } from '../domain.js';
import type { LlmAdapter, ChatMessage, ToolCall } from '../llm/types.js';
import { CHECK_IN_TOOLS } from '../llm/tools.js';
import { evaluate } from '../rules/evaluate.js';
import type { RuleResult } from '../rules/types.js';
import { detectEmergency, detectEndRequest } from './emergency-guard.js';
import { chooseKeepWarmReminders } from './keep-warm.js';
import { buildSystemPrompt } from './prompt.js';
import {
  emergencyScript, goodbye, LLM_FALLBACK, MAX_DURATION, NO_MEDICAL_ADVICE, PATIENT_ENDED, readBackSeverity, readBackTemperature, redFlagScript,
  welcomeGreeting, WRONG_PERSON,
} from './scripts.js';
import { emptySlots } from './slots.js';
import { closingReadBack, summarizeCall } from './summary.js';
import { validateToolCall, type ValidatedToolCall } from './tool-validation.js';

export type HandoffReason = 'completed' | 'red_flag' | 'emergency' | 'wrong_person' | 'max_duration' | 'failed';
export interface Handoff { callId: string; reason: HandoffReason }
export interface SessionOutput {
  sendText(text: string, last: boolean, options?: { interruptible?: boolean }): void;
  endSession(handoff: Handoff): void;
}
export interface AlertNotifier { notify(alert: Alert): Promise<void> }
export interface SessionDeps {
  db: DatabaseSync; config: AppConfig; llm: LlmAdapter; output: SessionOutput; notifier: AlertNotifier; clock: Clock; events?: EventSink;
}

/** History depth the rules engine sees. */
const HISTORY_CALLS = 7;
const MINUTE_MS = 60_000;

interface PendingReadBack { key: string; value: number; heardSince: boolean }

export function shouldIncludeDisclaimer(trigger: CallTrigger, isFirstCall: boolean): boolean {
  return trigger === 'inbound' || isFirstCall;
}

/** One check-in call: slot tracking, tool validation, read-back, rules after each write, escalation and closing. */
export class CallSession {
  private call!: CallRecord;
  private patient!: Patient;
  private carePlan!: CarePlan;
  private caregiver: Caregiver | null = null;
  private history: CallHistoryEntry[] = [];
  private openItems: string[] = [];
  private isFirstCall = false;
  private messages: ChatMessage[] = [];
  private pending: PendingReadBack | null = null;
  private readonly confirmedValues = new Set<string>();
  private queue: Promise<void> = Promise.resolve();
  private abort: AbortController | null = null;
  private agentText = '';
  private alerted = false;
  private startedAtMs = 0;
  private endedFlag = false;

  constructor(private readonly callId: string, private readonly deps: SessionDeps) {}

  get ended(): boolean {
    return this.endedFlag;
  }

  private now(): string {
    return this.deps.clock.now().toISOString();
  }

  private publish(topic: 'calls' | 'turns' | 'observations' | 'alerts', alertId?: string): void {
    this.deps.events?.publish({ topic, patientId: this.call.patientId, callId: this.callId, ...(alertId && { alertId }) });
  }

  start(): void {
    const { db } = this.deps;
    const call = getCall(db, this.callId);
    if (!call) throw new Error(`Unknown call ${this.callId}`);
    const patient = getPatient(db, call.patientId);
    if (!patient) throw new Error(`Unknown patient ${call.patientId}`);
    this.call = call;
    this.patient = patient;
    this.carePlan = getCarePlan(db, patient.id);
    this.caregiver = getCaregivers(db, patient.id)[0] ?? null;
    this.history = getCallHistory(db, patient.id, HISTORY_CALLS, { beforeIso: call.startedAt, excludeInbound: true });
    const last = getLastCompletedCall(db, patient.id, { excludeInbound: true });
    this.openItems = last && last.id !== call.id ? last.openItems : [];
    this.isFirstCall = !this.history.some((h) => h.status === 'completed');
    this.startedAtMs = this.deps.clock.now().getTime();
    this.call = updateCallStatus(db, call.id, 'in_progress', this.now());
    this.publish('calls');
    const greeting = welcomeGreeting(patient, shouldIncludeDisclaimer(call.trigger, this.isFirstCall));
    this.recordAgent(greeting);
    this.messages = [{ role: 'system', content: this.systemPrompt() }, { role: 'assistant', content: greeting, toolCalls: [] }];
  }

  handleUtterance(text: string): Promise<void> {
    this.queue = this.queue.then(() => this.processUtterance(text)).catch((error: unknown) => {
      console.error('call session failed', this.callId, error);
    });
    return this.queue;
  }

  handleInterrupt(spokenSoFar: string): void {
    this.abort?.abort();
    if (spokenSoFar.trim() !== '' && spokenSoFar !== this.agentText) {
      appendTurn(this.deps.db, this.callId, 'agent', spokenSoFar.trim(), this.now());
      this.publish('turns');
    }
    this.agentText = '';
  }

  async handleHangup(): Promise<void> {
    this.abort?.abort();
    await this.queue;
    if (this.endedFlag) return;
    this.close('hung_up', null);
  }

  // --- turn processing ---

  private async processUtterance(text: string): Promise<void> {
    if (this.endedFlag) return;
    const { db, config } = this.deps;
    appendTurn(db, this.callId, 'patient', text, this.now());
    this.publish('turns');
    if (this.pending) this.pending.heardSince = true;

    if (this.deps.clock.now().getTime() - this.startedAtMs >= config.call.maxCallMinutes * MINUTE_MS) {
      this.speakFixed(MAX_DURATION);
      this.close('max_duration', 'max_duration');
      return;
    }

    if (detectEmergency(text, config.emergency)) {
      const result: RuleResult = {
        level: 'emergency', ruleIds: ['emergency.keyword'], reasons: [`Patient said: "${text.trim()}"`],
        hits: [{ ruleId: 'emergency.keyword', level: 'emergency', reason: `Patient said: "${text.trim()}"` }],
      };
      this.escalate(result);
      return;
    }

    if (detectEndRequest(text, config)) {
      this.speakFixed(PATIENT_ENDED);
      this.close('hung_up', 'completed');
      return;
    }

    this.messages.push({ role: 'user', content: text });
    for (let round = 0; round < config.call.maxToolRoundsPerTurn && !this.endedFlag; round += 1) {
      const more = await this.runRound();
      if (!more) return;
    }
    if (!this.endedFlag) this.deps.output.sendText('', true);
  }

  /** One model round. Returns true when the model should be asked again (tool results to react to). */
  private async runRound(): Promise<boolean> {
    const { llm, output } = this.deps;
    this.messages[0] = { role: 'system', content: this.systemPrompt() };
    this.abort = new AbortController();
    this.agentText = '';
    const toolCalls: ToolCall[] = [];
    try {
      for await (const event of llm.streamTurn({ messages: this.messages, tools: CHECK_IN_TOOLS }, this.abort.signal)) {
        if (event.type === 'text') {
          this.agentText += event.delta;
          output.sendText(event.delta, false);
        } else if (event.type === 'tool_call') {
          toolCalls.push(event.call);
        }
      }
    } catch (error) {
      if (this.abort.signal.aborted) return false;
      console.error('language model failed', this.callId, error);
      this.speakFixed(LLM_FALLBACK);
      this.close('failed', 'failed');
      return false;
    } finally {
      this.abort = null;
    }
    const spoken = this.agentText.trim();
    if (spoken !== '') this.recordAgent(spoken);
    this.messages.push({ role: 'assistant', content: spoken === '' ? null : spoken, toolCalls });
    if (toolCalls.length === 0) {
      output.sendText('', true);
      return false;
    }
    let askAgain = true;
    for (const call of toolCalls) {
      if (this.endedFlag) {
        this.messages.push({ role: 'tool', toolCallId: call.id, content: JSON.stringify({ ok: false, error: 'call_ended' }) });
        continue;
      }
      const outcome = this.handleToolCall(call);
      this.messages.push({ role: 'tool', toolCallId: call.id, content: JSON.stringify(outcome.result) });
      if (outcome.endTurn) askAgain = false;
    }
    return askAgain && !this.endedFlag;
  }

  private handleToolCall(call: ToolCall): { result: unknown; endTurn: boolean } {
    const validation = validateToolCall(call, this.deps.config.call);
    if (!validation.ok) return { result: { ok: false, error: validation.error }, endTurn: false };
    const v = validation.value;
    switch (v.tool) {
      case 'record_identity':
        if (!v.confirmed) {
          this.speakFixed(WRONG_PERSON, true);
          this.close('wrong_person', 'wrong_person', false);
          return { result: { ok: true, stored: 'identity' }, endTurn: true };
        }
        return this.store({ slot: 'identity', confirmed: true });
      case 'record_temperature': {
        if (v.reading.measured && v.reading.valueF !== null) {
          const readBack = this.needsReadBack('temperature', v.reading.valueF, v.patientConfirmed);
          if (readBack) return this.speakReadBack(readBackTemperature(v.reading.valueF), 'temperature', v.reading.valueF);
        }
        return this.store({ slot: 'temperature', reading: v.reading });
      }
      case 'record_symptom': {
        const report = v.report;
        if (report && report.present && report.severity !== null) {
          const key = `symptom:${report.name}`;
          if (this.needsReadBack(key, report.severity, v.patientConfirmed)) {
            return this.speakReadBack(readBackSeverity(report.name, report.severity), key, report.severity);
          }
        }
        return this.store({ slot: 'symptom', report });
      }
      case 'record_medication': return this.store({ slot: 'medication', report: v.report });
      case 'record_cold_exposure': return this.store({ slot: 'cold_exposure', report: v.report });
      case 'record_sick_contacts': return this.store({ slot: 'sick_contacts', report: v.report });
      case 'record_note': return this.store({ slot: 'note', text: v.text });
      case 'decline_medical_advice':
        this.speakFixed(NO_MEDICAL_ADVICE, true);
        return { result: { ok: true, status: 'fixed_line_spoken' }, endTurn: false };
      case 'finish_call': return this.finish();
    }
  }

  private needsReadBack(key: string, value: number, patientConfirmed: boolean): boolean {
    if (this.confirmedValues.has(`${key}=${value}`)) return false;
    const p = this.pending;
    const confirmed = patientConfirmed && p !== null && p.key === key && p.value === value && p.heardSince;
    if (confirmed) this.confirmedValues.add(`${key}=${value}`);
    return !confirmed;
  }

  private speakReadBack(line: string, key: string, value: number): { result: unknown; endTurn: boolean } {
    this.recordAgent(line);
    this.deps.output.sendText(line, true);
    this.pending = { key, value, heardSince: false };
    return { result: { ok: false, status: 'read_back_spoken' }, endTurn: true };
  }

  private store(record: ObservationRecord): { result: unknown; endTurn: boolean } {
    const { db } = this.deps;
    saveObservation(db, this.callId, record, this.now());
    this.publish('observations');
    if (record.slot === 'temperature' || record.slot === 'symptom') this.pending = null;
    const observations = getObservations(db, this.callId);
    const result = evaluate(observations, this.history, this.deps.config.rules);
    if (result.level === 'emergency' || result.level === 'red') {
      this.escalate(result);
      return { result: { ok: true, stored: record.slot, escalated: result.level }, endTurn: true };
    }
    return { result: { ok: true, stored: record.slot, emptySlots: emptySlots(observations) }, endTurn: false };
  }

  private finish(): { result: unknown; endTurn: boolean } {
    const observations = getObservations(this.deps.db, this.callId);
    const missing = emptySlots(observations);
    if (missing.length > 0) return { result: { ok: false, error: 'missing_slots', missing }, endTurn: false };
    const reminders = chooseKeepWarmReminders(observations, this.patient, this.deps.config.call.keepWarmMax);
    const closing = [closingReadBack(observations), ...reminders.map((r) => r.text), goodbye(this.patient)].filter(Boolean).join(' ');
    this.recordAgent(closing);
    this.deps.output.sendText(closing, true);
    this.close('completed', 'completed');
    return { result: { ok: true, status: 'call_finished' }, endTurn: true };
  }

  // --- escalation and closing ---

  private escalate(result: RuleResult): void {
    if (result.level === 'emergency') {
      this.speakFixed(emergencyScript(this.caregiver));
      this.raiseAlert(result);
      this.close('emergency', 'emergency', false, result.level);
    } else {
      this.speakFixed(redFlagScript(result.ruleIds, this.caregiver));
      this.raiseAlert(result);
      this.close('transferred', 'red_flag', false, result.level);
    }
  }

  private raiseAlert(result: RuleResult): void {
    if (this.alerted || result.level === 'green') return;
    this.alerted = true;
    const alert = createAlert(this.deps.db, { patientId: this.patient.id, callId: this.callId, result, createdAt: this.now() });
    this.publish('alerts', alert.id);
    this.deps.notifier.notify(alert).catch((error: unknown) => console.error('caregiver alert failed', alert.id, error));
  }

  /** Saves the outcome; yellow findings alert once. `handoff` null means the caller already left (no end-of-session message). */
  private close(outcome: CallOutcome, handoff: HandoffReason | null, alertYellow = true, forcedLevel?: Level): void {
    if (this.endedFlag) return;
    this.endedFlag = true;
    const { db } = this.deps;
    const observations = getObservations(db, this.callId);
    const result = evaluate(observations, this.history, this.deps.config.rules);
    const level = forcedLevel ?? (outcome === 'wrong_person' ? 'green' : result.level);
    if (alertYellow && outcome !== 'wrong_person' && result.level !== 'green') this.raiseAlert(result);
    const { summary, openItems } = summarizeCall(observations, this.patient);
    finishCall(db, this.callId, {
      outcome, level, summary: summary || 'No answers recorded', openItems, endedAt: this.now(),
    });
    this.publish('calls');
    if (handoff) this.deps.output.endSession({ callId: this.callId, reason: handoff });
  }

  private speakFixed(text: string, interruptible = false): void {
    this.recordAgent(text);
    this.deps.output.sendText(text, true, interruptible ? undefined : { interruptible: false });
  }

  private recordAgent(text: string): void {
    appendTurn(this.deps.db, this.callId, 'agent', text, this.now());
    this.publish('turns');
  }

  private systemPrompt(): string {
    return buildSystemPrompt({
      patient: this.patient,
      carePlan: this.carePlan,
      openItems: this.openItems,
      emptySlots: emptySlots(getObservations(this.deps.db, this.callId)),
      isFirstCall: this.isFirstCall,
    });
  }
}

export type { ValidatedToolCall };
