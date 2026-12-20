import { LlmError, type LlmAdapter, type LlmEvent, type LlmTurnRequest } from './types.js';

/** One scripted model turn; `fail` makes the turn throw like a provider outage. */
export interface MockTurn { expectUserIncludes?: string; events: LlmEvent[]; fail?: boolean }

/** Replays scripted turns in order and records every request. */
export function createMockAdapter(turns: MockTurn[]): LlmAdapter & { remaining(): number; requests: LlmTurnRequest[] } {
  const queue = [...turns];
  const requests: LlmTurnRequest[] = [];
  return {
    name: 'mock',
    requests,
    remaining: () => queue.length,
    async *streamTurn(request: LlmTurnRequest): AsyncIterable<LlmEvent> {
      requests.push(structuredClone(request));
      const turn = queue.shift();
      if (!turn) throw new Error('Mock LLM script is exhausted');
      const lastUser = [...request.messages].reverse().find((m) => m.role === 'user');
      const userText = lastUser?.role === 'user' ? lastUser.content : '';
      if (turn.expectUserIncludes !== undefined && !userText.toLowerCase().includes(turn.expectUserIncludes.toLowerCase())) {
        throw new Error(`Mock LLM expected the user to say "${turn.expectUserIncludes}" but got "${userText}"`);
      }
      await Promise.resolve();
      if (turn.fail) throw new LlmError('Mock provider failure', 'mock', 503, true);
      for (const event of turn.events) yield event;
      if (!turn.events.some((e) => e.type === 'done')) yield { type: 'done', firstTokenMs: 0, usage: null };
    },
  };
}
