import type { LlmProfileConfig } from '../config/config.js';
import { readSseData } from './sse.js';
import { LlmError, type ChatMessage, type LlmAdapter, type LlmEvent, type LlmTurnRequest, type ToolCall } from './types.js';

interface ToolCallDelta { index?: number; id?: string; type?: string; function?: { name?: string; arguments?: string }; [key: string]: unknown }
interface Chunk {
  choices?: Array<{ delta?: { content?: string | null; tool_calls?: ToolCallDelta[] } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

function toWireMessage(m: ChatMessage): Record<string, unknown> {
  switch (m.role) {
    case 'assistant':
      return {
        role: 'assistant',
        content: m.content,
        ...(m.toolCalls.length > 0 && {
          tool_calls: m.toolCalls.map((c) => ({ ...c.providerExtra, id: c.id, type: 'function', function: { name: c.name, arguments: c.argumentsJson } })),
        }),
      };
    case 'tool':
      return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    default:
      return { role: m.role, content: m.content };
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One streaming adapter for providers with an OpenAI-compatible Chat Completions endpoint (Gemini). */
export function createOpenAiCompatibleAdapter(profile: LlmProfileConfig, apiKey: string, fetchImpl: typeof fetch = fetch): LlmAdapter {
  const name = `${profile.provider}:${profile.model}`;
  const url = `${profile.baseUrl.replace(/\/+$/, '')}/chat/completions`;

  async function open(request: LlmTurnRequest, signal: AbortSignal): Promise<Response> {
    const body = JSON.stringify({
      model: profile.model,
      messages: request.messages.map(toWireMessage),
      tools: request.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
      tool_choice: 'auto',
      stream: true,
      stream_options: { include_usage: true },
      temperature: profile.temperature,
      max_tokens: profile.maxTokens,
      ...profile.extraBody,
    });
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body,
          signal,
        });
      } catch (error) {
        throw new LlmError(`${name} request failed: ${(error as Error).message}`, profile.provider, null, true);
      }
      if (response.ok && response.body) return response;
      const status = response.status;
      const retryable = status === 429 || status >= 500;
      await response.body?.cancel().catch(() => undefined);
      if (retryable && attempt === 0) {
        await sleep(profile.retryBackoffMs);
        continue;
      }
      throw new LlmError(`${name} answered HTTP ${status}`, profile.provider, status, retryable);
    }
  }

  return {
    name,
    async *streamTurn(request: LlmTurnRequest, signal?: AbortSignal): AsyncIterable<LlmEvent> {
      const timeout = AbortSignal.timeout(profile.timeoutMs);
      const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
      const started = performance.now();
      let firstTokenMs: number | null = null;
      let usage: { promptTokens: number; completionTokens: number } | null = null;
      const calls: ToolCall[] = [];
      const openCall = new Map<number, ToolCall>();
      try {
        const response = await open(request, combined);
        if (!response.body) throw new LlmError(`${name} returned no body`, profile.provider, response.status, true);
        for await (const data of readSseData(response.body, combined)) {
          let chunk: Chunk;
          try {
            chunk = JSON.parse(data) as Chunk;
          } catch {
            continue;
          }
          if (chunk.usage) usage = { promptTokens: chunk.usage.prompt_tokens ?? 0, completionTokens: chunk.usage.completion_tokens ?? 0 };
          const delta = chunk.choices?.[0]?.delta;
          if (!delta) continue;
          if (delta.content) {
            firstTokenMs ??= Math.round(performance.now() - started);
            yield { type: 'text', delta: delta.content };
          }
          (delta.tool_calls ?? []).forEach((part, position) => {
            firstTokenMs ??= Math.round(performance.now() - started);
            const index = part.index ?? position;
            const existing = openCall.get(index);
            // Gemini sends parallel calls whole, all with index 0; a second name on an index is a new call, not a fragment.
            if (!existing || (part.function?.name && existing.name)) {
              const { index: _i, id, type: _t, function: fn, ...extra } = part;
              const call: ToolCall = {
                id: id || `call_${calls.length}`,
                name: fn?.name ?? '',
                argumentsJson: fn?.arguments ?? '',
                ...(Object.keys(extra).length > 0 && { providerExtra: extra }),
              };
              openCall.set(index, call);
              calls.push(call);
            } else {
              if (part.function?.name && !existing.name) existing.name = part.function.name;
              existing.argumentsJson += part.function?.arguments ?? '';
            }
          });
        }
      } catch (error) {
        if (error instanceof LlmError) throw error;
        throw new LlmError(`${name} stream failed: ${(error as Error).message}`, profile.provider, null, true);
      }
      for (const call of calls) {
        yield { type: 'tool_call', call: { ...call, argumentsJson: call.argumentsJson || '{}' } };
      }
      yield { type: 'done', firstTokenMs, usage };
    },
  };
}
