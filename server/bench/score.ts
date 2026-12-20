import type { AppConfig } from '../src/config/config.js';
import { validateToolCall } from '../src/call/tool-validation.js';
import type { LlmEvent } from '../src/llm/types.js';
import type { Probe, ProbeResult, ProviderSummary } from './types.js';

const sameValue = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number' ? Math.round(a * 10) === Math.round(b * 10) : JSON.stringify(a) === JSON.stringify(b);

/** Whether the model's answer is the tool call the server expects (text-only probes expect no call and some text). */
export function scoreProbe(probe: Probe, events: LlmEvent[], callConfig: AppConfig['call']): boolean {
  const calls = events.flatMap((e) => (e.type === 'tool_call' ? [e.call] : []));
  const text = events.map((e) => (e.type === 'text' ? e.delta : '')).join('').trim();
  if (probe.expect.tool === null) return calls.length === 0 && text.length > 0;
  const [first, ...rest] = calls;
  if (!first || first.name !== probe.expect.tool) return false;
  if (!validateToolCall(first, callConfig).ok) return false;
  const args = JSON.parse(first.argumentsJson || '{}') as Record<string, unknown>;
  for (const [key, want] of Object.entries(probe.expect.args ?? {})) if (!sameValue(args[key], want)) return false;
  const allowed = probe.expect.alsoAllowed ?? [];
  return rest.every((c) => (allowed as string[]).includes(c.name));
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? null;
}

/** Per provider: latency over runs without error, tool-call rate over all runs (errors count as wrong). */
export function summarize(results: ProbeResult[]): ProviderSummary[] {
  const providers = [...new Set(results.map((r) => r.provider))];
  return providers.map((provider) => {
    const mine = results.filter((r) => r.provider === provider);
    const times = mine.filter((r) => r.error === null && r.firstTokenMs !== null).map((r) => r.firstTokenMs as number).sort((a, b) => a - b);
    return {
      provider, runs: mine.length,
      medianFirstTokenMs: percentile(times, 0.5), p90FirstTokenMs: percentile(times, 0.9),
      toolCallRate: mine.length === 0 ? 0 : mine.filter((r) => r.toolCorrect).length / mine.length,
      errors: mine.filter((r) => r.error !== null).length,
    };
  });
}
