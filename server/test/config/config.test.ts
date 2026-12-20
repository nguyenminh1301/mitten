import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseAppConfig } from '../../src/config/config.js';

const raw = (): Record<string, Record<string, unknown>> =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../fixtures/config.json'), 'utf8')) as Record<string, Record<string, unknown>>;

describe('config', () => {
  test('fixture config parses', () => expect(parseAppConfig(raw()).rules.feverThresholdF).toBe(100.4));
  test('config error names the key path', () => {
    const r = raw();
    r.rules = { ...r.rules, feverThresholdF: '100.4' };
    expect(() => parseAppConfig(r)).toThrow('config.rules.feverThresholdF');
  });
  test('config error names a missing key', () => {
    const r = raw();
    delete r.scheduler?.tickSeconds;
    expect(() => parseAppConfig(r)).toThrow('config.scheduler.tickSeconds');
  });
  test('config rejects an empty keyword list', () => {
    const r = raw();
    r.emergency = { ...r.emergency, keywords: [] };
    expect(() => parseAppConfig(r)).toThrow('config.emergency.keywords');
  });
  test('config rejects an unknown provider', () => {
    const r = raw();
    const llm = r.llm as { dev: Record<string, unknown> };
    llm.dev.provider = 'other';
    expect(() => parseAppConfig(r)).toThrow('config.llm.dev.provider');
  });
});
