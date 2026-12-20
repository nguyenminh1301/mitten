import { describe, expect, it } from 'vitest';
import { matchRoute } from '../src/router.js';

describe('matchRoute', () => {
  it.each([
    ['/', { name: 'overview' }], ['/live', { name: 'live' }], ['/alerts/', { name: 'alerts' }], ['/patients', { name: 'patients' }],
    ['/call-now', { name: 'callnow' }], ['/try', { name: 'try' }], ['/schedule', { name: 'schedule-home' }],
    ['/patients/walter-brooks', { name: 'journal', id: 'walter-brooks' }], ['/patients/walter-brooks/trends', { name: 'trends', id: 'walter-brooks' }],
    ['/patients/walter-brooks/schedule', { name: 'schedule', id: 'walter-brooks' }], ['/calls/c1', { name: 'call', id: 'c1' }],
    ['/patients/a%20b', { name: 'journal', id: 'a b' }],
  ])('%s', (path, expected) => expect(matchRoute(path)).toEqual(expected));
  it.each(['/nope', '/patients/x/other', '/calls/x/y', '/a/b/c/d'])('unknown %s', (path) => expect(matchRoute(path)).toEqual({ name: 'notfound' }));
  it('does not throw on a broken escape', () => expect(matchRoute('/calls/%E0')).toEqual({ name: 'call', id: '' }));
});
