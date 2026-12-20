import { describe, expect, test } from 'vitest';
import { RED_FLAG_SYMPTOMS, TRACKED_SYMPTOMS } from '../../src/domain.js';
import { createMockAdapter, type MockTurn } from '../../src/llm/mock.js';
import { loadMockConversation } from '../../src/llm/select.js';
import { CHECK_IN_TOOLS, SYMPTOM_TOOL_NAMES } from '../../src/llm/tools.js';
import type { LlmEvent } from '../../src/llm/types.js';

async function collect(it: AsyncIterable<LlmEvent>): Promise<LlmEvent[]> {
  const out: LlmEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe('check-in tools', () => {
  test('tool list matches the design tool names', () =>
    expect(CHECK_IN_TOOLS.map((t) => t.name)).toEqual([
      'record_identity', 'record_temperature', 'record_symptom', 'record_medication', 'record_cold_exposure',
      'record_sick_contacts', 'record_note', 'decline_medical_advice', 'finish_call',
    ]));
  test('every tool schema is a closed object', () => {
    for (const tool of CHECK_IN_TOOLS) {
      const p = tool.parameters as { type: string; additionalProperties: boolean; required: string[]; properties: Record<string, unknown> };
      expect(p.type).toBe('object');
      expect(p.additionalProperties).toBe(false);
      for (const r of p.required) expect(Object.keys(p.properties)).toContain(r);
    }
  });
  test('symptom names in the schema match the domain list plus none', () =>
    expect([...SYMPTOM_TOOL_NAMES].sort()).toEqual([...TRACKED_SYMPTOMS, ...RED_FLAG_SYMPTOMS, 'none'].sort()));
});

describe('mock adapter', () => {
  const turns: MockTurn[] = [
    { events: [{ type: 'text', delta: 'Hi' }] },
    { expectUserIncludes: 'nausea', events: [{ type: 'text', delta: 'Sorry' }, { type: 'done', firstTokenMs: 5, usage: null }] },
  ];
  test('mock replays turns in order and records requests', async () => {
    const mock = createMockAdapter(turns);
    expect(await collect(mock.streamTurn({ messages: [{ role: 'user', content: 'hello' }], tools: [] }))).toEqual([
      { type: 'text', delta: 'Hi' }, { type: 'done', firstTokenMs: 0, usage: null },
    ]);
    await collect(mock.streamTurn({ messages: [{ role: 'user', content: 'Some Nausea today' }], tools: [] }));
    expect(mock.requests).toHaveLength(2);
    expect(mock.remaining()).toBe(0);
  });
  test('mock fails loudly when the user text does not match', async () => {
    const mock = createMockAdapter([turns[1] as MockTurn]);
    await expect(collect(mock.streamTurn({ messages: [{ role: 'user', content: 'hello' }], tools: [] }))).rejects.toThrow(/nausea.*hello/);
  });
  test('mock fails loudly when the script is exhausted', async () => {
    await expect(collect(createMockAdapter([]).streamTurn({ messages: [], tools: [] }))).rejects.toThrow('exhausted');
  });
  test('fixture mock conversation fills every required slot', () => {
    const names = loadMockConversation().flatMap((t) => t.events).flatMap((e) => (e.type === 'tool_call' ? [e.call.name] : []));
    for (const n of ['record_identity', 'record_temperature', 'record_symptom', 'record_medication', 'record_cold_exposure', 'record_sick_contacts']) {
      expect(names).toContain(n);
    }
    expect(names.at(-1)).toBe('finish_call');
  });
});
