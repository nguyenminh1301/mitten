import type { ProbeResult, ProviderSummary } from './types.js';

const ms = (n: number | null) => (n === null ? '–' : `${Math.round(n)} ms`);
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Markdown summary: one row per provider, per-context tool-call rates, the choice and how the run was made. */
export function renderReport(
  summary: ProviderSummary[], choice: { provider: 'gemini' | 'deepseek'; reason: string }, results: ProbeResult[],
  meta: { ranFrom: string; models: Record<string, string>; repetitions: number },
): string {
  const contexts = [...new Set(results.map((r) => r.context))];
  const rate = (provider: string, context: string) => {
    const rs = results.filter((r) => r.provider === provider && r.context === context);
    return rs.length === 0 ? '–' : pct(rs.filter((r) => r.toolCorrect).length / rs.length);
  };
  return [
    '# LLM provider benchmark',
    '',
    `Same scripted check-in turns through each provider, ${meta.repetitions} times each. Time to first token is measured from the request to the first streamed token; a tool call counts as correct when it is the expected tool with the expected arguments.`,
    '',
    '| Provider | Median first token | p90 first token | Correct tool calls | Errors | Runs |',
    '| --- | --- | --- | --- | --- | --- |',
    ...summary.map((s) => `| ${s.provider} | ${ms(s.medianFirstTokenMs)} | ${ms(s.p90FirstTokenMs)} | ${pct(s.toolCallRate)} | ${s.errors} | ${s.runs} |`),
    '',
    '## Correct tool calls by part of the call',
    '',
    `| Provider | ${contexts.join(' | ')} |`,
    `| --- | ${contexts.map(() => '---').join(' | ')} |`,
    ...summary.map((s) => `| ${s.provider} | ${contexts.map((c) => rate(s.provider, c)).join(' | ')} |`),
    '',
    '## Choice',
    '',
    `Showcase provider: **${choice.provider === 'gemini' ? 'Gemini' : 'DeepSeek'}**. ${choice.reason}`,
    '',
    '## How it ran',
    '',
    `- Ran from: ${meta.ranFrom}. Latency from there can differ from what US callers hear; phase 09 repeats a short Gemini run from the Render instance.`,
    `- Models: ${Object.entries(meta.models).map(([k, v]) => `${k} \`${v}\``).join(', ')}.`,
    `- Repetitions: ${meta.repetitions}.`,
    '',
  ].join('\n');
}
