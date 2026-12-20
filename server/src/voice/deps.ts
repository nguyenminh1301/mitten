import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/config.js';
import type { CallStatus } from '../domain.js';
import type { LlmAdapter } from '../llm/types.js';
import type { TelephonyClient } from './telephony.js';

export interface CallEvents { onCallEnded(callId: string, status: CallStatus): Promise<void> }

export type { EventSink as ChangeEventSink } from '../events.js';
import type { EventBus, EventSink } from '../events.js';

export interface VoiceDeps {
  db: DatabaseSync; config: AppConfig; clock: Clock; telephony: TelephonyClient; env: NodeJS.ProcessEnv;
  llmFactory: () => LlmAdapter; callEvents: CallEvents; events?: EventSink | EventBus;
}

export const noCallEvents: CallEvents = { onCallEnded: () => Promise.resolve() };

/** The public origin Twilio calls; on Render it falls back to the service's own onrender.com URL. */
export function baseUrl(env: NodeJS.ProcessEnv): string {
  const url = (env.PUBLIC_BASE_URL?.trim() || env.RENDER_EXTERNAL_URL?.trim())?.replace(/\/+$/, '');
  if (!url) throw new Error('Missing PUBLIC_BASE_URL');
  return url;
}

export function relaySocketUrl(env: NodeJS.ProcessEnv): string {
  return `${baseUrl(env).replace(/^http/, 'ws')}/twilio/relay`;
}
