export type ToolName =
  | 'record_identity' | 'record_temperature' | 'record_symptom' | 'record_medication'
  | 'record_cold_exposure' | 'record_sick_contacts' | 'record_note' | 'decline_medical_advice' | 'finish_call';

export interface ToolDefinition { name: ToolName; description: string; parameters: Record<string, unknown> }

/** A raw tool call from a provider; validated by the call session. `providerExtra` is echoed back unchanged. */
export interface ToolCall { id: string; name: string; argumentsJson: string; providerExtra?: Record<string, unknown> }

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; toolCalls: ToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

export interface LlmTurnRequest { messages: ChatMessage[]; tools: readonly ToolDefinition[] }

export type LlmEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; call: ToolCall }
  | { type: 'done'; firstTokenMs: number | null; usage: { promptTokens: number; completionTokens: number } | null };

export interface LlmAdapter {
  readonly name: string;
  streamTurn(request: LlmTurnRequest, signal?: AbortSignal): AsyncIterable<LlmEvent>;
}

export class LlmError extends Error {
  constructor(message: string, public readonly provider: string, public readonly status: number | null, public readonly retryable: boolean) {
    super(message);
    this.name = 'LlmError';
  }
}
