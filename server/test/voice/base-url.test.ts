import { describe, expect, it } from 'vitest';
import { baseUrl } from '../../src/voice/deps.js';

describe('baseUrl', () => {
  it('uses PUBLIC_BASE_URL without a trailing slash', () => {
    expect(baseUrl({ PUBLIC_BASE_URL: 'https://mitten.example.test/' })).toBe('https://mitten.example.test');
  });
  it('falls back to the Render service URL', () => {
    expect(baseUrl({ RENDER_EXTERNAL_URL: 'https://mitten.onrender.com' })).toBe('https://mitten.onrender.com');
    expect(baseUrl({ PUBLIC_BASE_URL: ' ', RENDER_EXTERNAL_URL: 'https://mitten.onrender.com' })).toBe('https://mitten.onrender.com');
  });
  it('prefers PUBLIC_BASE_URL when both are set', () => {
    expect(baseUrl({ PUBLIC_BASE_URL: 'https://a.test', RENDER_EXTERNAL_URL: 'https://b.onrender.com' })).toBe('https://a.test');
  });
  it('fails without either', () => {
    expect(() => baseUrl({})).toThrow('Missing PUBLIC_BASE_URL');
  });
});
