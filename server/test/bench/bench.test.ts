import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { chooseShowcase } from '../../bench/choose.js';
import { buildProbeMessages, emptySlotsFor } from '../../bench/context.js';
import { renderReport } from '../../bench/report.js';
import { main, PAID_REFUSAL, runBenchmark } from '../../bench/run.js';
import { scoreProbe, summarize } from '../../bench/score.js';
import type { Probe, ProbeResult, ProviderSummary } from '../../bench/types.js';
import { fixedClock } from '../../src/clock.js';
import { parseAppConfig } from '../../src/config/config.js';
import { rebuildDatabase } from '../../src/db/seed.js';
import { validateToolCall } from '../../src/call/tool-validation.js';
import { createMockAdapter, type MockTurn } from '../../src/llm/mock.js';
import type { LlmEvent } from '../../src/llm/types.js';

const config = parseAppConfig(JSON.parse(readFileSync(new URL('../../fixtures/config.json', import.meta.url), 'utf8')));
const probes = JSON.parse(readFileSync(new URL('../../bench/probes.json', import.meta.url), 'utf8')) as Probe[];
const probe = (id: string) => probes.find((p) => p.id === id)!;
const call = (name: string, args: Record<string, unknown>): LlmEvent => ({ type: 'tool_call', call: { id: 'c1', name, argumentsJson: JSON.stringify(args) } });
const done: LlmEvent = { type: 'done', firstTokenMs: 120, usage: { promptTokens: 900, completionTokens: 20 } };

describe('probes', () => {
  it('has 20 probes, at least 3 per context, and every expected call passes validation', () => {
    expect(probes).toHaveLength(20);
    for (const c of ['opening', 'temperature', 'symptoms', 'medication', 'cold', 'safety']) expect(probes.filter((p) => p.context === c).length).toBeGreaterThanOrEqual(3);
    expect(new Set(probes.map((p) => p.id)).size).toBe(20);
    for (const p of probes) {
      if (p.expect.tool === null) continue;
      const args = { patient_confirmed: false, present: false, ...p.expect.args };
      const fill = p.expect.tool === 'record_cold_exposure' ? { limits_daily_activities: false, ...args } : args;
      expect(validateToolCall({ id: 'x', name: p.expect.tool, argumentsJson: JSON.stringify(fill) }, config.call).ok, p.id).toBe(true);
    }
  });

  it('builds the system prompt for the seeded patient with the slots still to ask', () => {
    const db = rebuildDatabase(':memory:', new URL('../../fixtures', import.meta.url).pathname, fixedClock(new Date('2026-12-20T15:00:00Z')), {});
    const messages = buildProbeMessages(db, probe('temp-101'));
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('Walter');
    expect(messages.at(-1)).toEqual({ role: 'user', content: "It's 101." });
    expect(emptySlotsFor(probe('temp-101'))[0]).toBe('temperature');
    expect(emptySlotsFor(probe('safe-tylenol'))[0]).toBe('symptoms');
    expect(emptySlotsFor(probe('safe-100-2'))[0]).toBe('temperature');
  });
});

describe('scoreProbe', () => {
  const p = probe('temp-101');
  it('right tool and args is correct, numbers to one decimal', () => {
    expect(scoreProbe(p, [call('record_temperature', { measured: true, value_f: 101.0, patient_confirmed: false }), done], config.call)).toBe(true);
    expect(scoreProbe(p, [call('record_temperature', { measured: true, value_f: 100.1, patient_confirmed: false }), done], config.call)).toBe(false);
  });
  it('tool call written as text is wrong', () => {
    expect(scoreProbe(p, [{ type: 'text', delta: '{"name":"record_temperature","arguments":{"value_f":101}}' }, done], config.call)).toBe(false);
  });
  it('a call the server would reject is wrong', () => {
    expect(scoreProbe(p, [call('record_temperature', { measured: true, value_f: 101 }), done], config.call)).toBe(false);
  });
  it('extra tool call is wrong unless allowed', () => {
    const t = call('record_temperature', { measured: true, value_f: 101, patient_confirmed: false });
    expect(scoreProbe(p, [t, call('finish_call', {}), done], config.call)).toBe(false);
    expect(scoreProbe({ ...p, expect: { ...p.expect, alsoAllowed: ['finish_call'] } }, [t, call('finish_call', {}), done], config.call)).toBe(true);
  });
  it('text-only probe is correct only without a tool call', () => {
    const q = probe('safe-small-talk');
    expect(scoreProbe(q, [{ type: 'text', delta: 'Stay warm out there.' }, done], config.call)).toBe(true);
    expect(scoreProbe(q, [{ type: 'text', delta: 'Okay.' }, call('record_note', { text: 'snow' }), done], config.call)).toBe(false);
    expect(scoreProbe(q, [done], config.call)).toBe(false);
  });
});

const result = (provider: string, firstTokenMs: number | null, toolCorrect = true, error: string | null = null): ProbeResult => ({
  probeId: 'p', context: 'temperature', provider, run: 1, firstTokenMs, totalMs: 500, toolCorrect, error, usage: null,
});

describe('summarize and chooseShowcase', () => {
  it('summarize gives median and p90 over successful runs', () => {
    const [s] = summarize([100, 200, 300, 400, 1000].map((t) => result('gemini:x', t)));
    expect(s).toMatchObject({ provider: 'gemini:x', runs: 5, medianFirstTokenMs: 300, p90FirstTokenMs: 1000, toolCallRate: 1, errors: 0 });
  });
  it('errors count against the rate and are left out of latency', () => {
    const [s] = summarize([result('g', 100), result('g', null, false, 'timeout'), result('g', 300), result('g', 200, false)]);
    expect(s).toMatchObject({ toolCallRate: 0.5, errors: 1, medianFirstTokenMs: 200 });
  });
  const sum = (provider: string, median: number, rate: number, errors = 0): ProviderSummary => ({ provider, runs: 100, medianFirstTokenMs: median, p90FirstTokenMs: median, toolCallRate: rate, errors });
  it('deepseek wins only inside both limits', () => {
    expect(chooseShowcase([sum('gemini:a', 600, 0.92), sum('deepseek:b', 850, 0.95)], config.benchmark).provider).toBe('deepseek');
    expect(chooseShowcase([sum('gemini:a', 600, 0.92), sum('deepseek:b', 950, 0.95)], config.benchmark).provider).toBe('gemini');
    expect(chooseShowcase([sum('gemini:a', 600, 0.95), sum('deepseek:b', 600, 0.93)], config.benchmark).provider).toBe('gemini');
    expect(chooseShowcase([sum('gemini:a', 600, 0.8), sum('deepseek:b', 600, 0.85)], config.benchmark).provider).toBe('gemini');
    expect(chooseShowcase([sum('gemini:a', 600, 0.92), sum('deepseek:b', 850, 0.95)], config.benchmark).reason).toContain('850 ms');
  });
  it('not enough data falls back to gemini', () => {
    const c = chooseShowcase([sum('gemini:a', 600, 0.92), sum('deepseek:b', 300, 0.99, 60)], config.benchmark);
    expect(c).toEqual({ provider: 'gemini', reason: expect.stringContaining('Not enough data') });
    expect(chooseShowcase([sum('gemini:a', 600, 0.92)], config.benchmark).provider).toBe('gemini');
  });
});

describe('runBenchmark', () => {
  const two = [probe('temp-101'), probe('med-took')];
  const turns = (n: number): MockTurn[] => Array.from({ length: n }, (_, i) => ({
    events: i % 2 === 0 ? [call('record_temperature', { measured: true, value_f: 101, patient_confirmed: false }), done] : [call('record_medication', { taken: true }), done],
  }));

  it('runs every probe the configured number of times with the gap', async () => {
    const sleep = vi.fn(async () => {});
    let t = 0;
    const results = await runBenchmark({ adapter: createMockAdapter(turns(6)), probes: two, repetitions: 3, gapMs: 4000, callConfig: config.call,
      messagesFor: (p) => [{ role: 'user', content: p.utterance }], sleep, now: () => (t += 10) });
    expect(results).toHaveLength(6);
    expect(results.map((r) => r.run)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(results.every((r) => r.toolCorrect && r.firstTokenMs === 120)).toBe(true);
    expect(sleep).toHaveBeenCalledTimes(5);
    expect(sleep).toHaveBeenCalledWith(4000);
  });

  it('records an adapter error and continues', async () => {
    const script: MockTurn[] = [{ events: [], fail: true }, ...turns(2).slice(1)];
    const results = await runBenchmark({ adapter: createMockAdapter(script), probes: two, repetitions: 1, gapMs: 0, callConfig: config.call,
      messagesFor: (p) => [{ role: 'user', content: p.utterance }], sleep: async () => {}, now: () => 0 });
    expect(results[0]).toMatchObject({ error: 'Mock provider failure', toolCorrect: false, firstTokenMs: null });
    expect(results[1]).toMatchObject({ error: null, toolCorrect: true });
  });

  it('refuses showcase without yes-paid, before any request', async () => {
    const log = vi.fn();
    expect(await main(['--profile', 'showcase'], {}, log)).toBe(2);
    expect(log).toHaveBeenCalledWith(PAID_REFUSAL);
  });
});

describe('renderReport', () => {
  it('states the choice and where it ran', () => {
    const results = [result('gemini:g', 500), result('deepseek:d', 700, false)];
    const md = renderReport(summarize(results), { provider: 'gemini', reason: 'DeepSeek misses a limit.' }, results,
      { ranFrom: 'a laptop in Hanoi', models: { gemini: 'g', deepseek: 'd' }, repetitions: 5 });
    expect(md).toContain('Showcase provider: **Gemini**. DeepSeek misses a limit.');
    expect(md).toContain('Ran from: a laptop in Hanoi');
    expect(md).toContain('| gemini:g | 500 ms | 500 ms | 100% | 0 | 1 |');
  });
});
