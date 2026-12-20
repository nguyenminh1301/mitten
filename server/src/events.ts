export type ChangeTopic = 'calls' | 'turns' | 'observations' | 'alerts' | 'notifications' | 'care_plans';
export interface ChangeEvent { topic: ChangeTopic; patientId: string; callId?: string; alertId?: string }
export interface EventSink { publish(e: ChangeEvent): void }
export interface EventBus extends EventSink { subscribe(fn: (e: ChangeEvent) => void): () => void }

/** In-process change notifications: writers publish after a database write, the live stream subscribes. */
export function createEventBus(): EventBus {
  const listeners = new Set<(e: ChangeEvent) => void>();
  return {
    publish(e) {
      for (const listener of [...listeners]) {
        try {
          listener(e);
        } catch (error) {
          console.error('change listener failed', error);
        }
      }
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
