import { describe, expect, test } from 'vitest';
import { addDays, localDate, localTime, zonedDateTimeToInstant } from '../src/time.js';

describe('zoned time', () => {
  test('local date follows the patient time zone', () => expect(localDate(new Date('2030-01-15T03:00:00Z'), 'America/Chicago')).toBe('2030-01-14'));
  test('local time is HH:MM in the zone', () => expect(localTime(new Date('2030-01-15T22:05:00Z'), 'America/Chicago')).toBe('16:05'));
  test('wall time converts to an instant in standard time', () =>
    expect(zonedDateTimeToInstant('2030-01-15', '16:00', 'America/Chicago').toISOString()).toBe('2030-01-15T22:00:00.000Z'));
  test('wall time converts on the spring-forward day', () =>
    expect(zonedDateTimeToInstant('2030-03-10', '09:30', 'America/New_York').toISOString()).toBe('2030-03-10T13:30:00.000Z'));
  test('wall time converts on the fall-back day', () =>
    expect(zonedDateTimeToInstant('2030-11-03', '09:30', 'America/New_York').toISOString()).toBe('2030-11-03T14:30:00.000Z'));
  test('missing wall time in the spring gap resolves after the gap', () => {
    const instant = zonedDateTimeToInstant('2030-03-10', '02:30', 'America/New_York');
    expect(localTime(instant, 'America/New_York')).toBe('03:30');
  });
  test('addDays crosses month and year ends', () => {
    expect(addDays('2030-12-31', 1)).toBe('2031-01-01');
    expect(addDays('2030-03-01', -1)).toBe('2030-02-28');
  });
});
