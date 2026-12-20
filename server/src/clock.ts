export interface Clock { now(): Date }

export const systemClock: Clock = { now: () => new Date() };

export function fixedClock(start: Date): Clock & { advance(ms: number): void; set(d: Date): void } {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    advance(ms: number) { current += ms; },
    set(d: Date) { current = d.getTime(); },
  };
}
