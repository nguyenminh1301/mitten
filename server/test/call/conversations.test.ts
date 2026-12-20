import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { emptySlots, REQUIRED_SLOTS, type SlotName } from '../../src/call/slots.js';
import { getCall, listTurns } from '../../src/db/calls.js';
import { getObservations } from '../../src/db/observations.js';
import type { MockTurn } from '../../src/llm/mock.js';
import { createSessionHarness } from './session-harness.js';

interface Conversation {
  patientId: string; utterances: string[]; turns: MockTurn[];
  expect: {
    outcome: string; level: string; handoff: string | null; alertLevels: string[]; spokenIncludes: string[]; storedSlots: SlotName[];
    temperatureF?: number; llmRequests?: number; refusedFinish?: boolean;
  };
}

const DIR = join(import.meta.dirname, '../fixtures/conversations');
const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

describe('conversations on the mock adapter', () => {
  test.each(files)('%s', async (file) => {
    const c = JSON.parse(readFileSync(join(DIR, file), 'utf8')) as Conversation;
    const h = createSessionHarness(c.turns, { patientId: c.patientId });
    h.session.start();
    for (const u of c.utterances) {
      if (h.session.ended) break;
      h.clock.advance(10_000);
      await h.session.handleUtterance(u);
    }
    if (!h.session.ended) await h.session.handleHangup();

    const call = getCall(h.db, h.callId);
    expect(call?.outcome, 'outcome').toBe(c.expect.outcome);
    expect(call?.level, 'level').toBe(c.expect.level);
    expect(h.output.handoff?.reason ?? null, 'handoff').toBe(c.expect.handoff);
    await Promise.resolve();
    expect(h.alerts.map((a) => a.level), 'alerts').toEqual(c.expect.alertLevels);
    const spoken = h.output.spoken.join(' ');
    for (const s of c.expect.spokenIncludes) expect(spoken, 'spoken').toContain(s);
    const observations = getObservations(h.db, h.callId);
    const stored = REQUIRED_SLOTS.filter((s) => !emptySlots(observations).includes(s));
    expect(stored, 'stored slots').toEqual(c.expect.storedSlots);
    if (c.expect.temperatureF !== undefined) expect(observations.temperature?.valueF).toBe(c.expect.temperatureF);
    if (c.expect.llmRequests !== undefined) expect(h.llm.requests).toHaveLength(c.expect.llmRequests);
    if (c.expect.refusedFinish) {
      const toolResults = h.llm.requests.flatMap((r) => r.messages).filter((m) => m.role === 'tool').map((m) => (m.role === 'tool' ? m.content : ''));
      expect(toolResults.some((r) => r.includes('missing_slots'))).toBe(true);
    }
    expect(h.llm.remaining(), 'unused scripted turns').toBe(0);
    expect(listTurns(h.db, h.callId)[0]?.speaker).toBe('agent');
  });
});
