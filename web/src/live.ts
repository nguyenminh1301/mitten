import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import type { ChangeEvent, ChangeTopic } from './api-types.js';

type Listener = (e: ChangeEvent | 'reconnect') => void;

/** One shared EventSource for the page; listeners get change events and a 'reconnect' signal. */
export function createLiveStream(open: (url: string) => EventSource = (url) => new EventSource(url)) {
  const listeners = new Set<Listener>();
  let source: EventSource | null = null;
  let hadError = false;
  function ensure() {
    if (source) return;
    source = open('/api/events');
    source.addEventListener('change', (msg) => {
      const e = JSON.parse((msg as MessageEvent<string>).data) as ChangeEvent;
      for (const fn of listeners) fn(e);
    });
    source.addEventListener('error', () => { hadError = true; });
    source.addEventListener('open', () => {
      if (!hadError) return;
      hadError = false;
      for (const fn of listeners) fn('reconnect');
    });
  }
  return {
    subscribe(fn: Listener): () => void {
      ensure();
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
        if (listeners.size === 0 && source) {
          source.close();
          source = null;
        }
      };
    },
  };
}

/** Whether an event should refetch a view that watches `topics` (and, when given, one patient). */
export function isRelevant(e: ChangeEvent, topics: readonly ChangeTopic[], patientId?: string): boolean {
  return topics.includes(e.topic) && (!patientId || e.patientId === patientId);
}

let shared: ReturnType<typeof createLiveStream> | null = null;
const liveStream = () => (shared ??= createLiveStream());

export function useView<T>(path: string, topics: readonly ChangeTopic[], patientId?: string) {
  const [state, setState] = useState<{ data: T | null; error: Error | null; loading: boolean }>({ data: null, error: null, loading: true });
  const pending = useRef(false);
  const reload = useCallback(() => {
    api.get<T>(path).then(
      (data) => setState({ data, error: null, loading: false }),
      (error: unknown) => setState((s) => ({ ...s, error: error as Error, loading: false })),
    );
  }, [path]);
  useEffect(() => {
    setState({ data: null, error: null, loading: true });
    reload();
    return liveStream().subscribe((e) => {
      if (e !== 'reconnect' && !isRelevant(e, topics, patientId)) return;
      if (pending.current) return;
      pending.current = true;
      requestAnimationFrame(() => {
        pending.current = false;
        reload();
      });
    });
    // `topics` is a fixed list per screen, so it is left out of the dependencies.
  }, [path, patientId, reload]);
  return { ...state, reload };
}
