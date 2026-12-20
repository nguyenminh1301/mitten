import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { RULE_PHRASES, RULE_SOURCES } from '../../src/rules/sources.js';
import { ALL_RULE_IDS } from '../../src/rules/types.js';

const RULES_DIR = join(import.meta.dirname, '../../src/rules');

describe('rule sources', () => {
  test('every rule id has a source', () => expect(Object.keys(RULE_SOURCES).sort()).toEqual([...ALL_RULE_IDS].sort()));
  test('clinical rules cite a url and heuristics do not', () => {
    for (const [id, source] of Object.entries(RULE_SOURCES)) {
      if (id.startsWith('yellow.')) expect(source).toMatchObject({ kind: 'product_heuristic', url: null });
      else expect(source.url).toMatch(/^https:\/\//);
    }
  });
  test('every rule id has a spoken phrase without digits', () => {
    expect(Object.keys(RULE_PHRASES).sort()).toEqual([...ALL_RULE_IDS].sort());
    for (const phrase of Object.values(RULE_PHRASES)) expect(phrase).not.toMatch(/\d/);
  });
  test('rules code holds no numeric thresholds', () => {
    for (const file of readdirSync(RULES_DIR)) {
      const code = readFileSync(join(RULES_DIR, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/'[^'\n]*'|`[^`\n]*`/g, "''");
      const numbers = code.match(/\b\d+(\.\d+)?\b/g) ?? [];
      // 32, 5/9 and 10 are the Fahrenheit-to-Celsius formula and one-decimal rounding, not thresholds.
      const allowed = file === 'units.ts' ? ['0', '1', '10', '32', '5', '9'] : ['0', '1', '10'];
      expect(numbers.filter((n) => !allowed.includes(n)), file).toEqual([]);
    }
  });
});
