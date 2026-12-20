import type http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { CallSession, type Handoff, type SessionOutput } from '../call/session.js';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/config.js';
import { getCall, setCallTwilioSid, updateCallStatus, FINAL_STATUSES } from '../db/calls.js';
import { createCaregiverCallNotifier } from './alert-call.js';
import type { VoiceDeps } from './deps.js';

export const RELAY_PATH = '/twilio/relay';
const SETUP_TIMEOUT_MS = 5000;
const POLICY_VIOLATION = 1008;
const MINUTE_MS = 60_000;

type Delay = (ms: number) => Promise<void>;
const realDelay: Delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export interface RelayOutput extends SessionOutput {
  /** The patient finished speaking, so everything Mitten said before has been heard. */
  heard(): void;
}

/**
 * Sends session speech to ConversationRelay; ends the session only after the closing lines had time to be spoken.
 * Only words sent since the patient last spoke count, because earlier lines finished before the patient answered.
 */
export function createRelayOutput(ws: WebSocket, config: AppConfig, _clock: Clock, delay: Delay = realDelay): RelayOutput {
  let wordsSinceEnd = 0;
  const send = (message: Record<string, unknown>) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  return {
    heard() {
      wordsSinceEnd = 0;
    },
    sendText(text, last, options) {
      wordsSinceEnd += text.split(/\s+/).filter(Boolean).length;
      send({ type: 'text', token: text, last, ...(options?.interruptible !== undefined && { interruptible: options.interruptible }) });
    },
    endSession(handoff: Handoff) {
      const waitMs = (wordsSinceEnd / config.voice.speechWordsPerMinute) * MINUTE_MS + config.voice.endPaddingMs;
      wordsSinceEnd = 0;
      void delay(waitMs).then(() => send({ type: 'end', handoffData: JSON.stringify(handoff) }));
    },
  };
}

interface RelayMessage {
  type?: string; callSid?: string; customParameters?: Record<string, string>; voicePrompt?: string; last?: boolean;
  utteranceUntilInterrupt?: string; description?: string;
}

/** WebSocket endpoint for Twilio ConversationRelay; one CallSession per call, guarded by the call's one-time relay token. */
export function attachRelaySocket(server: http.Server, deps: VoiceDeps, options: { delay?: Delay } = {}): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });
  const active = new Set<string>();
  const used = new Set<string>();

  server.on('upgrade', (req, socket, head) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path !== RELAY_PATH) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    let session: CallSession | null = null;
    let output: RelayOutput | null = null;
    let callId: string | null = null;
    const reject = (reason: string) => ws.close(POLICY_VIOLATION, reason);
    const setupTimer = setTimeout(() => reject('setup_timeout'), SETUP_TIMEOUT_MS);

    ws.on('message', (raw) => {
      let message: RelayMessage;
      try {
        message = JSON.parse(String(raw)) as RelayMessage;
      } catch {
        return;
      }
      if (!session) {
        if (message.type !== 'setup') return reject('setup_required');
        clearTimeout(setupTimer);
        const id = message.customParameters?.callId ?? '';
        const token = message.customParameters?.relayToken ?? '';
        const call = getCall(deps.db, id);
        if (!call || call.relayToken !== token || used.has(id) || active.has(id) || call.outcome !== null || FINAL_STATUSES.includes(call.status)) {
          return reject('invalid_call');
        }
        used.add(id);
        active.add(id);
        callId = id;
        if (!call.twilioCallSid && message.callSid) setCallTwilioSid(deps.db, id, message.callSid);
        output = createRelayOutput(ws, deps.config, deps.clock, options.delay);
        session = new CallSession(id, {
          db: deps.db, config: deps.config, clock: deps.clock, llm: deps.llmFactory(),
          output,
          notifier: createCaregiverCallNotifier(deps),
          ...(deps.events && { events: deps.events }),
        });
        session.start();
        return;
      }
      if (message.type === 'prompt' && message.last && message.voicePrompt) {
        output?.heard();
        void session.handleUtterance(message.voicePrompt);
      }
      else if (message.type === 'interrupt') session.handleInterrupt(message.utteranceUntilInterrupt ?? '');
      else if (message.type === 'error') console.error('conversation relay error', callId, message.description);
    });

    ws.on('close', () => {
      clearTimeout(setupTimer);
      if (!session || !callId) return;
      const id = callId;
      active.delete(id);
      void session.handleHangup().then(() => {
        const call = getCall(deps.db, id);
        // Inbound demo-line calls have no status callback; mark them finished here.
        if (call && call.direction === 'inbound' && !FINAL_STATUSES.includes(call.status)) {
          updateCallStatus(deps.db, id, 'completed', deps.clock.now().toISOString());
          deps.events?.publish({ topic: 'calls', patientId: call.patientId, callId: id });
        }
      });
    });
  });
  return wss;
}
