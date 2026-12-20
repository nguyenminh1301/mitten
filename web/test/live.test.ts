import { describe, expect, it, vi } from 'vitest';
import type { ChangeEvent } from '../src/api-types.js';
import { createLiveStream, isRelevant } from '../src/live.js';

class FakeSource {
  closed = false;
  handlers = new Map<string, Array<(e: unknown) => void>>();
  addEventListener(type: string, fn: (e: unknown) => void) { this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]); }
  emit(type: string, e: unknown = {}) { for (const fn of this.handlers.get(type) ?? []) fn(e); }
  close() { this.closed = true; }
}

describe('live stream', () => {
  it('filters events by topic and patient', () => {
    const e: ChangeEvent = { topic: 'calls', patientId: 'p1' } as ChangeEvent;
    expect(isRelevant(e, ['calls'])).toBe(true);
    expect(isRelevant(e, ['alerts'])).toBe(false);
    expect(isRelevant(e, ['calls'], 'p2')).toBe(false);
  });

  it('shares one source, signals reconnects and closes with the last listener', () => {
    const sources: FakeSource[] = [];
    const stream = createLiveStream(() => { const s = new FakeSource(); sources.push(s); return s as unknown as EventSource; });
    const a = vi.fn();
    const b = vi.fn();
    const offA = stream.subscribe(a);
    const offB = stream.subscribe(b);
    expect(sources).toHaveLength(1);
    const src = sources[0]!;
    src.emit('change', { data: JSON.stringify({ topic: 'alerts', patientId: 'p1' }) });
    expect(a).toHaveBeenCalledWith({ topic: 'alerts', patientId: 'p1' });
    src.emit('open');
    expect(a).toHaveBeenCalledTimes(1);
    src.emit('error');
    src.emit('open');
    expect(b).toHaveBeenLastCalledWith('reconnect');
    offA();
    expect(src.closed).toBe(false);
    offB();
    expect(src.closed).toBe(true);
  });
});
