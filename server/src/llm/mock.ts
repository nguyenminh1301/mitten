import type { LlmAdapter, LlmEvent, LlmTurnRequest } from './types.js';

export interface MockTurn { expectUserIncludes?: string; events: LlmEvent[] }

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
      for (const event of turn.events) yield event;
      if (!turn.events.some((e) => e.type === 'done')) yield { type: 'done', firstTokenMs: 0, usage: null };
    },
  };
}
