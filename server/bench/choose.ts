import type { AppConfig } from '../src/config/config.js';
import type { ProviderSummary } from './types.js';

const pct = (n: number) => `${Math.round(n * 100)}%`;
const ms = (n: number | null) => (n === null ? 'no data' : `${Math.round(n)} ms`);
const family = (provider: string) => provider.split(':')[0] ?? provider;

/** MASTER_PLAN "showcase chosen": DeepSeek only when it is close enough on latency and at least as good on tool calls. */
export function chooseShowcase(summary: ProviderSummary[], config: AppConfig['benchmark']): { provider: 'gemini' | 'deepseek'; reason: string } {
  const gemini = summary.find((s) => family(s.provider) === 'gemini');
  const deepseek = summary.find((s) => family(s.provider) === 'deepseek');
  if (!gemini || !deepseek) return { provider: 'gemini', reason: 'Not enough data: both providers need a run.' };
  for (const s of [gemini, deepseek]) {
    if (s.runs === 0 || s.runs - s.errors < s.runs / 2 || s.medianFirstTokenMs === null) {
      return { provider: 'gemini', reason: `Not enough data: ${s.provider} finished ${s.runs - s.errors} of ${s.runs} runs without an error.` };
    }
  }
  const extra = (deepseek.medianFirstTokenMs as number) - (gemini.medianFirstTokenMs as number);
  const minRate = Math.max(config.minToolCallRate, gemini.toolCallRate);
  const facts = `DeepSeek median first token ${ms(deepseek.medianFirstTokenMs)} vs Gemini ${ms(gemini.medianFirstTokenMs)} (limit +${config.maxExtraFirstTokenMs} ms); `
    + `tool calls ${pct(deepseek.toolCallRate)} vs ${pct(gemini.toolCallRate)} (needs at least ${pct(minRate)}).`;
  if (extra <= config.maxExtraFirstTokenMs && deepseek.toolCallRate >= minRate) return { provider: 'deepseek', reason: `DeepSeek is within both limits. ${facts}` };
  return { provider: 'gemini', reason: `DeepSeek misses a limit. ${facts}` };
}
