import type { ChatMessage, ToolName } from '../src/llm/types.js';

export type ProbeContext = 'opening' | 'temperature' | 'symptoms' | 'medication' | 'cold' | 'safety';

/** One scripted point in a check-in: the history so far, the next patient line and the tool call the server expects. */
export interface Probe {
  id: string;
  patientId: string;
  context: ProbeContext;
  history: ChatMessage[];
  utterance: string;
  expect: { tool: ToolName | null; args?: Record<string, unknown>; alsoAllowed?: ToolName[] };
}

export interface ProbeResult {
  probeId: string;
  context: ProbeContext;
  provider: string;
  run: number;
  firstTokenMs: number | null;
  totalMs: number;
  toolCorrect: boolean;
  error: string | null;
  usage: { promptTokens: number; completionTokens: number } | null;
}

export interface ProviderSummary {
  provider: string;
  runs: number;
  medianFirstTokenMs: number | null;
  p90FirstTokenMs: number | null;
  toolCallRate: number;
  errors: number;
}
