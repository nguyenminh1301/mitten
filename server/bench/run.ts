// Runs the scripted probes through one LLM profile and writes the results.
// Usage: npm run bench -w server -- --profile dev|showcase [--yes-paid] [--repetitions n]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { AppConfig } from '../src/config/config.js';
import { parseAppConfig } from '../src/config/config.js';
import { fixedClock } from '../src/clock.js';
import { rebuildDatabase } from '../src/db/seed.js';
import { createLlmAdapter, type LlmProfileName } from '../src/llm/select.js';
import { CHECK_IN_TOOLS } from '../src/llm/tools.js';
import type { ChatMessage, LlmAdapter, LlmEvent } from '../src/llm/types.js';
import { chooseShowcase } from './choose.js';
import { buildProbeMessages } from './context.js';
import { renderReport } from './report.js';
import { scoreProbe, summarize } from './score.js';
import type { Probe, ProbeResult } from './types.js';

export const PAID_REFUSAL = 'DeepSeek is paid. Ask the owner, then pass --yes-paid.';

export interface RunInput {
  adapter: LlmAdapter; probes: Probe[]; repetitions: number; gapMs: number; callConfig: AppConfig['call'];
  messagesFor(probe: Probe): ChatMessage[]; sleep(ms: number): Promise<void>; now(): number;
}

/** Sends every probe `repetitions` times, one request at a time with `gapMs` between requests; an error is recorded and the run goes on. */
export async function runBenchmark(input: RunInput): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  let first = true;
  for (let run = 1; run <= input.repetitions; run++) {
    for (const probe of input.probes) {
      if (!first) await input.sleep(input.gapMs);
      first = false;
      const start = input.now();
      const events: LlmEvent[] = [];
      let firstEventMs: number | null = null;
      let error: string | null = null;
      try {
        for await (const event of input.adapter.streamTurn({ messages: input.messagesFor(probe), tools: CHECK_IN_TOOLS })) {
          firstEventMs ??= input.now() - start;
          events.push(event);
        }
      } catch (e) {
        error = (e as Error).message;
      }
      const done = events.find((e) => e.type === 'done');
      results.push({
        probeId: probe.id, context: probe.context, provider: input.adapter.name, run,
        firstTokenMs: error ? null : (done?.firstTokenMs ?? (firstEventMs === null ? null : Math.round(firstEventMs))), totalMs: Math.round(input.now() - start),
        toolCorrect: error ? false : scoreProbe(probe, events, input.callConfig), error, usage: done?.usage ?? null,
      });
    }
  }
  return results;
}

function argValue(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

export async function main(args: string[], env: NodeJS.ProcessEnv, log: (line: string) => void = console.log): Promise<number> {
  const profile = argValue(args, '--profile') as LlmProfileName | undefined;
  if (profile !== 'dev' && profile !== 'showcase' && profile !== 'mock') {
    log('Pass --profile dev or --profile showcase.');
    return 2;
  }
  if (profile === 'showcase' && !args.includes('--yes-paid')) {
    log(PAID_REFUSAL);
    return 2;
  }
  const root = new URL('../', import.meta.url);
  const config = parseAppConfig(JSON.parse(readFileSync(new URL('fixtures/config.json', root), 'utf8')));
  const repetitions = Number(argValue(args, '--repetitions') ?? config.benchmark.repetitions);
  if (!Number.isInteger(repetitions) || repetitions < 1) {
    log('--repetitions must be a whole number of at least 1.');
    return 2;
  }
  const probes = JSON.parse(readFileSync(new URL('bench/probes.json', root), 'utf8')) as Probe[];
  const db = rebuildDatabase(':memory:', new URL('fixtures', root).pathname, fixedClock(new Date()), {});
  const adapter = createLlmAdapter(profile, config, env);
  const gapMs = profile === 'mock' ? 0 : config.benchmark.requestGapMs;
  log(`Running ${probes.length} probes x ${repetitions} through ${adapter.name}, ${gapMs} ms apart.`);
  const results = await runBenchmark({
    adapter, probes, repetitions, gapMs, callConfig: config.call,
    messagesFor: (p) => buildProbeMessages(db, p), sleep: (ms) => new Promise((r) => setTimeout(r, ms)), now: () => performance.now(),
  });
  const out = new URL('../docs/benchmarks/', root);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL(`results-${profile}.json`, out), `${JSON.stringify({ ranAt: new Date().toISOString(), ranFrom: ranFrom(env), results }, null, 1)}\n`);
  const usage = results.reduce((a, r) => ({ prompt: a.prompt + (r.usage?.promptTokens ?? 0), completion: a.completion + (r.usage?.completionTokens ?? 0) }), { prompt: 0, completion: 0 });
  const [s] = summarize(results);
  log(`Done: tool calls ${Math.round((s?.toolCallRate ?? 0) * 100)}%, median first token ${s?.medianFirstTokenMs ?? '-'} ms, errors ${s?.errors ?? 0}.`);
  log(`Tokens used: ${usage.prompt} input, ${usage.completion} output.`);
  const dev = new URL('results-dev.json', out);
  const showcase = new URL('results-showcase.json', out);
  if (existsSync(dev) && existsSync(showcase)) {
    const both = [dev, showcase].map((f) => JSON.parse(readFileSync(f, 'utf8')) as { ranFrom: string; results: ProbeResult[] });
    const all = both.flatMap((b) => b.results);
    const summary = summarize(all);
    writeFileSync(new URL('llm-benchmark.md', out), renderReport(summary, chooseShowcase(summary, config.benchmark), all, {
      ranFrom: both.map((b) => b.ranFrom).join(' / '), models: { gemini: config.llm.dev.model, deepseek: config.llm.showcase.model }, repetitions,
    }));
    log('Wrote docs/benchmarks/llm-benchmark.md.');
  }
  return 0;
}

const ranFrom = (env: NodeJS.ProcessEnv) => env.BENCH_RAN_FROM?.trim() || `a machine in ${Intl.DateTimeFormat().resolvedOptions().timeZone}`;

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main(process.argv.slice(2), process.env);
}
