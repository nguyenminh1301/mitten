import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseAppConfig, type LlmProfileConfig } from '../../src/config/config.js';
import { createOpenAiCompatibleAdapter } from '../../src/llm/openai-compatible.js';
import { createLlmAdapter } from '../../src/llm/select.js';
import { CHECK_IN_TOOLS } from '../../src/llm/tools.js';
import { LlmError, type LlmEvent, type LlmTurnRequest, type ToolCall } from '../../src/llm/types.js';
import { fakeFetch, ok, sse, status } from './fake-fetch.js';

const config = parseAppConfig(JSON.parse(readFileSync(join(import.meta.dirname, '../../fixtures/config.json'), 'utf8')));
const profile = (patch: Partial<LlmProfileConfig> = {}): LlmProfileConfig => ({ ...config.llm.dev, retryBackoffMs: 1, ...patch });
const request: LlmTurnRequest = { messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'It is 100.8' }], tools: CHECK_IN_TOOLS };

async function collect(it: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const out: LlmEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}
const toolCalls = (events: LlmEvent[]): ToolCall[] => events.flatMap((e) => (e.type === 'tool_call' ? [e.call] : []));

describe('openai-compatible adapter', () => {
  test('streams text deltas in order', async () => {
    const events = await collect(createOpenAiCompatibleAdapter(profile(), 'k', fakeFetch([ok(sse('text-only.txt'))])).streamTurn(request));
    expect(events.filter((e) => e.type === 'text').map((e) => (e.type === 'text' ? e.delta : '')).join('')).toBe('Thanks, Margaret. Did you take your medicines today?');
    expect(events.at(-1)?.type).toBe('done');
  });
  test('joins tool-call argument fragments by index', async () => {
    const calls = toolCalls(await collect(createOpenAiCompatibleAdapter(profile(), 'k', fakeFetch([ok(sse('tool-call-with-usage.txt'))])).streamTurn(request)));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.id).toBe('call_ds_1');
    expect(JSON.parse(calls[0]?.argumentsJson ?? '')).toEqual({ measured: true, value_f: 100.8, patient_confirmed: false });
  });
  test('handles tool-call chunks without index or id', async () => {
    const calls = toolCalls(await collect(createOpenAiCompatibleAdapter(profile(), 'k', fakeFetch([ok(sse('gemini-tool-call.txt'))])).streamTurn(request)));
    expect(calls[0]).toMatchObject({ id: 'call_0', name: 'record_temperature' });
  });
  test('keeps parallel tool calls apart when the provider gives them all index 0', async () => {
    const chunk = (part: object) => `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [part] } }] })}\n\n`;
    const body = chunk({ index: 0, id: 'c1', function: { name: 'record_symptom', arguments: '{"name":"fever"}' } })
      + chunk({ index: 0, id: 'c2', function: { name: 'record_temperature', arguments: '{"value_f":' } })
      + chunk({ index: 0, function: { arguments: '101}' } }) + 'data: [DONE]\n\n';
    const calls = toolCalls(await collect(createOpenAiCompatibleAdapter(profile(), 'k', fakeFetch([ok(body)])).streamTurn(request)));
    expect(calls.map((c) => [c.id, c.name, c.argumentsJson])).toEqual([
      ['c1', 'record_symptom', '{"name":"fever"}'],
      ['c2', 'record_temperature', '{"value_f":101}'],
    ]);
  });
  test('echoes provider fields on tool calls', async () => {
    const fetchImpl = fakeFetch([ok(sse('gemini-tool-call.txt')), ok(sse('text-only.txt'))]);
    const adapter = createOpenAiCompatibleAdapter(profile(), 'k', fetchImpl);
    const call = toolCalls(await collect(adapter.streamTurn(request)))[0] as ToolCall;
    await collect(adapter.streamTurn({ ...request, messages: [...request.messages, { role: 'assistant', content: null, toolCalls: [call] }, { role: 'tool', toolCallId: call.id, content: '{}' }] }));
    const sent = (fetchImpl.calls[1]?.body.messages as Array<Record<string, unknown>>)[2] as { tool_calls: Array<Record<string, unknown>> };
    expect(sent.tool_calls[0]?.extra_content).toEqual({ google: { thought_signature: 'c2lnbmF0dXJl' } });
    expect((fetchImpl.calls[1]?.body.messages as Array<Record<string, unknown>>)[3]).toEqual({ role: 'tool', tool_call_id: 'call_0', content: '{}' });
  });
  test('sends tools, model and extra body', async () => {
    const fetchImpl = fakeFetch([ok(sse('text-only.txt'))]);
    await collect(createOpenAiCompatibleAdapter(profile({ extraBody: { thinking: { type: 'disabled' } } }), 'secret', fetchImpl).streamTurn(request));
    const sent = fetchImpl.calls[0];
    expect(sent?.url).toBe(`${config.llm.dev.baseUrl}/chat/completions`);
    expect(sent?.headers.Authorization).toBe('Bearer secret');
    expect(sent?.body).toMatchObject({ model: config.llm.dev.model, tool_choice: 'auto', stream: true, thinking: { type: 'disabled' } });
    expect((sent?.body.tools as unknown[]).length).toBe(CHECK_IN_TOOLS.length);
  });
  test('reports first-token time and usage', async () => {
    const events = await collect(createOpenAiCompatibleAdapter(profile(), 'k', fakeFetch([ok(sse('tool-call-with-usage.txt'))])).streamTurn(request));
    const done = events.at(-1);
    expect(done).toMatchObject({ type: 'done', usage: { promptTokens: 812, completionTokens: 31 } });
    expect(done?.type === 'done' && typeof done.firstTokenMs).toBe('number');
  });
  test('retries once on 429 before streaming then throws', async () => {
    const fetchImpl = fakeFetch([status(429), status(429)]);
    const error = await collect(createOpenAiCompatibleAdapter(profile(), 'k', fetchImpl).streamTurn(request)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error).toMatchObject({ status: 429, retryable: true });
    expect(fetchImpl.calls).toHaveLength(2);
  });
  test('recovers when the retry succeeds', async () => {
    const events = await collect(createOpenAiCompatibleAdapter(profile(), 'k', fakeFetch([status(503), ok(sse('text-only.txt'))])).streamTurn(request));
    expect(events.at(-1)?.type).toBe('done');
  });
  test('does not retry a 400', async () => {
    const fetchImpl = fakeFetch([status(400)]);
    await expect(collect(createOpenAiCompatibleAdapter(profile(), 'k', fetchImpl).streamTurn(request))).rejects.toMatchObject({ status: 400, retryable: false });
    expect(fetchImpl.calls).toHaveLength(1);
  });
  test('times out a hanging stream', async () => {
    const hanging = () => new Response(new ReadableStream({ start() { /* never sends */ } }), { status: 200 });
    await expect(collect(createOpenAiCompatibleAdapter(profile({ timeoutMs: 50 }), 'k', fakeFetch([hanging])).streamTurn(request)))
      .rejects.toMatchObject({ name: 'LlmError', status: null });
  });
  test('a data line split across network chunks is parsed', async () => {
    const events = await collect(createOpenAiCompatibleAdapter(profile(), 'k', fakeFetch([ok(sse('tool-call-with-usage.txt'))])).streamTurn(request));
    expect(toolCalls(events)).toHaveLength(1);
  });
});

describe('profile selection', () => {
  test('mock profile needs no key', () => expect(createLlmAdapter('mock', config, {}).name).toBe('mock'));
  test('dev profile uses the gemini base url and key variable', async () => {
    const fetchImpl = fakeFetch([ok(sse('text-only.txt'))]);
    await collect(createLlmAdapter('dev', config, { GEMINI_API_KEY: 'g-key' }, { fetchImpl }).streamTurn(request));
    expect(fetchImpl.calls[0]?.url).toBe(`${config.llm.dev.baseUrl}/chat/completions`);
    expect(fetchImpl.calls[0]?.headers.Authorization).toBe('Bearer g-key');
  });
  test('missing key names the variable and not a value', () =>
    expect(() => createLlmAdapter('dev', config, { GEMINI_API_KEY: ' ' })).toThrow('Missing GEMINI_API_KEY for LLM profile dev'));
  test('unknown profile is rejected', () => expect(() => createLlmAdapter('prod' as 'dev', config, {})).toThrow(/dev, mock/));
});
