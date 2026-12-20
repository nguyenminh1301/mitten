import { readFileSync } from 'node:fs';
import type { AppConfig } from '../config/config.js';
import { createMockAdapter, type MockTurn } from './mock.js';
import { createOpenAiCompatibleAdapter } from './openai-compatible.js';
import type { LlmAdapter } from './types.js';

export type LlmProfileName = 'dev' | 'showcase' | 'mock';
export const LLM_PROFILES: readonly LlmProfileName[] = ['dev', 'showcase', 'mock'];

export function loadMockConversation(): MockTurn[] {
  return JSON.parse(readFileSync(new URL('../../fixtures/mock-conversation.json', import.meta.url), 'utf8')) as MockTurn[];
}

/** Builds the adapter for a profile; the API key is read only for the selected profile. */
export function createLlmAdapter(
  profile: LlmProfileName,
  config: AppConfig,
  env: NodeJS.ProcessEnv,
  options: { fetchImpl?: typeof fetch; mockTurns?: MockTurn[] } = {},
): LlmAdapter {
  if (profile === 'mock') return createMockAdapter(options.mockTurns ?? loadMockConversation());
  if (profile !== 'dev' && profile !== 'showcase') {
    throw new Error(`Unknown LLM profile "${String(profile)}"; use one of ${LLM_PROFILES.join(', ')}`);
  }
  const settings = config.llm[profile];
  const key = env[settings.apiKeyEnv]?.trim();
  if (!key) throw new Error(`Missing ${settings.apiKeyEnv} for LLM profile ${profile}`);
  return createOpenAiCompatibleAdapter(settings, key, options.fetchImpl);
}
