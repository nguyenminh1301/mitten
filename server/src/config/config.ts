import type { RulesConfig } from '../rules/types.js';

export interface LlmProfileConfig {
  provider: 'gemini' | 'deepseek'; baseUrl: string; model: string; apiKeyEnv: string;
  temperature: number; maxTokens: number; timeoutMs: number; retryBackoffMs: number; extraBody: Record<string, unknown>;
}

export interface AppConfig {
  rules: RulesConfig;
  emergency: { keywords: string[]; negators: string[]; clauseBreaks: string[]; negationWindowWords: number };
  call: { endPhrases: string[]; endNegators: string[]; maxCallMinutes: number; maxToolRoundsPerTurn: number; temperatureRangeF: [number, number]; noteMaxChars: number; keepWarmMax: number; hints: string[] };
  voice: {
    language: string; ttsProvider: string | null; voice: string | null; transcriptionProvider: string | null; alertRepeat: number;
    caregiverAlertCooldownMinutes: number; manualCallCooldownSeconds: number; speechWordsPerMinute: number; endPaddingMs: number;
  };
  scheduler: { tickSeconds: number; ringTimeoutSeconds: number; catchUpMinutes: number };
  llm: { dev: LlmProfileConfig; showcase: LlmProfileConfig };
  dashboard: {
    viewerName: string; clinicName: string; journalDays: number; trendDays: number; retryDelayOptionsMinutes: number[];
    missedCallOptions: number[]; maxMedications: number; sseHeartbeatSeconds: number;
  };
  benchmark: { repetitions: number; requestGapMs: number; maxExtraFirstTokenMs: number; minToolCallRate: number };
}

export class ConfigError extends Error {
  constructor(public readonly path: string, problem: string) {
    super(`Invalid config at ${path}: ${problem}`);
    this.name = 'ConfigError';
  }
}

type Spec =
  | 'positive' | 'nonNegative' | 'number' | 'string' | 'nullableString' | 'stringList' | 'positiveList' | 'record' | 'provider' | 'range'
  | { [key: string]: Spec };

const PROFILE: Spec = {
  provider: 'provider', baseUrl: 'string', model: 'string', apiKeyEnv: 'string', temperature: 'nonNegative',
  maxTokens: 'positive', timeoutMs: 'positive', retryBackoffMs: 'nonNegative', extraBody: 'record',
};

const SPEC: Spec = {
  rules: {
    feverThresholdF: 'positive', fluidsNotKeptDownHours: 'positive', symptomWorseningMargin: 'positive', symptomSeverityYellow: 'positive',
    missedMedicationDaysYellow: 'positive', missedCallsYellow: 'positive',
  },
  emergency: { keywords: 'stringList', negators: 'stringList', clauseBreaks: 'stringList', negationWindowWords: 'positive' },
  call: { endPhrases: 'stringList', endNegators: 'stringList', maxCallMinutes: 'positive', maxToolRoundsPerTurn: 'positive', temperatureRangeF: 'range', noteMaxChars: 'positive', keepWarmMax: 'nonNegative', hints: 'stringList' },
  voice: {
    language: 'string', ttsProvider: 'nullableString', voice: 'nullableString', transcriptionProvider: 'nullableString', alertRepeat: 'positive',
    caregiverAlertCooldownMinutes: 'nonNegative', manualCallCooldownSeconds: 'nonNegative', speechWordsPerMinute: 'positive', endPaddingMs: 'nonNegative',
  },
  scheduler: { tickSeconds: 'positive', ringTimeoutSeconds: 'positive', catchUpMinutes: 'nonNegative' },
  llm: { dev: PROFILE, showcase: PROFILE },
  dashboard: {
    viewerName: 'string', clinicName: 'string', journalDays: 'positive', trendDays: 'positive', retryDelayOptionsMinutes: 'positiveList',
    missedCallOptions: 'positiveList', maxMedications: 'positive', sseHeartbeatSeconds: 'positive',
  },
  benchmark: { repetitions: 'positive', requestGapMs: 'nonNegative', maxExtraFirstTokenMs: 'nonNegative', minToolCallRate: 'nonNegative' },
};

function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function check(value: unknown, spec: Spec, path: string): void {
  if (typeof spec === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ConfigError(path, 'expected an object');
    const obj = value as Record<string, unknown>;
    for (const [key, child] of Object.entries(spec)) {
      if (!(key in obj)) throw new ConfigError(`${path}.${key}`, 'missing');
      check(obj[key], child, `${path}.${key}`);
    }
    return;
  }
  switch (spec) {
    case 'positive': if (!isNumber(value) || value <= 0) throw new ConfigError(path, 'expected a number above zero'); return;
    case 'nonNegative': if (!isNumber(value) || value < 0) throw new ConfigError(path, 'expected a number of zero or more'); return;
    case 'number': if (!isNumber(value)) throw new ConfigError(path, 'expected a number'); return;
    case 'string': if (typeof value !== 'string' || value.trim() === '') throw new ConfigError(path, 'expected a non-empty string'); return;
    case 'nullableString': if (value !== null && typeof value !== 'string') throw new ConfigError(path, 'expected a string or null'); return;
    case 'stringList':
      if (!Array.isArray(value) || value.length === 0 || !value.every((v) => typeof v === 'string' && v.trim() !== '')) {
        throw new ConfigError(path, 'expected a non-empty list of strings');
      }
      return;
    case 'positiveList':
      if (!Array.isArray(value) || value.length === 0 || !value.every((v) => isNumber(v) && v > 0)) {
        throw new ConfigError(path, 'expected a non-empty list of numbers above zero');
      }
      return;
    case 'record': if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ConfigError(path, 'expected an object'); return;
    case 'provider': if (value !== 'gemini' && value !== 'deepseek') throw new ConfigError(path, 'expected "gemini" or "deepseek"'); return;
    case 'range':
      if (!Array.isArray(value) || value.length !== 2 || !isNumber(value[0]) || !isNumber(value[1]) || value[0] >= value[1]) {
        throw new ConfigError(path, 'expected [low, high] with low below high');
      }
      return;
  }
}

/** Validates raw configuration JSON; throws ConfigError naming the bad key path. */
export function parseAppConfig(raw: unknown): AppConfig {
  check(raw, SPEC, 'config');
  return structuredClone(raw) as AppConfig;
}
