import { describe, expect, it } from 'vitest';
import { firstName, formatDuration, formatElapsed, formatTempF, formatTime, greeting, localDay, relativeDay } from '../src/format.js';

const NY = 'America/New_York';
const now = new Date('2026-12-20T15:00:00Z');

describe('format', () => {
  it('formats times in the patient zone', () => {
    expect(formatTime('2026-12-20T14:08:00Z', NY)).toBe('9:08 AM');
    expect(localDay('2026-12-21T03:00:00Z', NY)).toBe('2026-12-20');
  });
  it('names days relative to now in the zone', () => {
    expect(relativeDay('2026-12-20T13:00:00Z', NY, now)).toBe('Today');
    expect(relativeDay('2026-12-19T13:00:00Z', NY, now)).toBe('Yesterday');
    expect(relativeDay('2026-12-21T14:00:00Z', NY, now)).toBe('Tomorrow');
    expect(relativeDay('2026-12-17T13:00:00Z', NY, now)).toBe('3 days ago');
    expect(relativeDay('2026-12-01T13:00:00Z', NY, now)).toBe('Tue, Dec 1');
  });
  it('formats numbers people read', () => {
    expect(formatTempF(100.8)).toBe('100.8 °F');
    expect(formatDuration(42)).toBe('42 sec');
    expect(formatDuration(250)).toBe('4 min');
    expect(formatElapsed(134)).toBe('2:14');
    expect(formatElapsed(-3)).toBe('0:00');
    expect(firstName('Walter Brooks')).toBe('Walter');
    expect(greeting(new Date(2026, 11, 20, 9))).toBe('Good morning');
    expect(greeting(new Date(2026, 11, 20, 14))).toBe('Good afternoon');
    expect(greeting(new Date(2026, 11, 20, 20))).toBe('Good evening');
  });
});
