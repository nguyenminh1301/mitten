import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/config.js';
import type { CallStatus } from '../domain.js';
import type { LlmAdapter } from '../llm/types.js';
import type { TelephonyClient } from './telephony.js';

export interface CallEvents { onCallEnded(callId: string, status: CallStatus): Promise<void> }

export interface ChangeEventSink { publish(e: { topic: 'calls' | 'turns' | 'observations' | 'alerts' | 'notifications' | 'care_plans'; patientId: string; callId?: string; alertId?: string }): void }

export interface VoiceDeps {
  db: DatabaseSync; config: AppConfig; clock: Clock; telephony: TelephonyClient; env: NodeJS.ProcessEnv;
  llmFactory: () => LlmAdapter; callEvents: CallEvents; events?: ChangeEventSink;
}

export const noCallEvents: CallEvents = { onCallEnded: () => Promise.resolve() };

export function baseUrl(env: NodeJS.ProcessEnv): string {
  const url = env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  if (!url) throw new Error('Missing PUBLIC_BASE_URL');
  return url;
}

export function relaySocketUrl(env: NodeJS.ProcessEnv): string {
  return `${baseUrl(env).replace(/^http/, 'ws')}/twilio/relay`;
}
