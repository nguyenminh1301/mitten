import type { ReactNode } from 'react';
import type { NotificationView, UiLevel } from '../api-types.js';
import { formatTime } from '../format.js';
import { EmptyState, Level, Pill, type LevelName } from '../ui/kit.js';

export function Loading() {
  return <p className="mt-loading" role="status">Loading…</p>;
}

export function LoadError({ error }: { error: Error }) {
  return <EmptyState title="Could not load this page" text={`Please try again in a moment. (${error.message})`} />;
}

/** Shows a view once it loads, or the loading and error states. */
export function Load<T>({ view, children }: { view: { data: T | null; error: Error | null; loading: boolean }; children: (data: T) => ReactNode }) {
  if (view.error && view.data === null) return <LoadError error={view.error} />;
  if (view.data === null) return view.loading ? <Loading /> : null;
  return <>{children(view.data)}</>;
}

export function UiLevelBadge({ level, text, big }: { level: UiLevel; text?: string; big?: boolean }) {
  if (level === 'urgent' || level === 'watch' || level === 'okay') return <Level level={level as LevelName} text={text} big={big} />;
  if (level === 'missed') return <Pill state="none">{text ?? 'Missed'}</Pill>;
  if (level === 'handled') return <Pill state="answered">{text ?? 'Handled'}</Pill>;
  return <Pill state="next">{text ?? 'No call yet'}</Pill>;
}

/** Family alert call status as a pill. */
export function NotifyPill({ n, timeZone }: { n: NotificationView; timeZone: string }) {
  const first = n.caregiverName.split(' ')[0] ?? n.caregiverName;
  switch (n.status) {
    case 'answered': return <Pill state="answered">{`${first} answered ${formatTime(n.at, timeZone).replace(/ [AP]M$/, '')}`}</Pill>;
    case 'ringing': case 'queued': return <Pill state="ringing">{`Calling ${first}`}</Pill>;
    case 'noanswer': return <Pill state="none">No answer</Pill>;
    case 'failed': return <Pill state="none">Call failed</Pill>;
    case 'skipped': return <Pill state="next">Not called</Pill>;
  }
}
