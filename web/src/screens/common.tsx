import type { ReactNode } from 'react';
import type { AlertView, NotificationView, UiLevel } from '../api-types.js';
import { formatTime } from '../format.js';
import { EmptyState, Level, Pill, type LevelName } from '../ui/kit.js';

export function Loading() {
  return <p className="mt-loading" role="status">Loading…</p>;
}

export function LoadError({ error }: { error: Error }) {
  return <EmptyState title="Could not load this page" text={`Please try again in a moment. (${error.message})`} />;
}

/**
 * Shows a view once it loads, or the loading and error states.
 * A loaded answer can itself be null (no live call), so the screen gets it and shows its own empty state.
 */
export function Load<T>({ view, children }: { view: { data: T | null; error: Error | null; loading: boolean }; children: (data: T) => ReactNode }) {
  if (view.error && view.data === null) return <LoadError error={view.error} />;
  if (view.data === null && view.loading) return <Loading />;
  return <>{children(view.data as T)}</>;
}

export function UiLevelBadge({ level, text, big }: { level: UiLevel; text?: string; big?: boolean }) {
  if (level === 'urgent' || level === 'watch' || level === 'okay') return <Level level={level as LevelName} text={text} big={big} />;
  if (level === 'missed') return <Pill state="none">{text ?? 'Missed'}</Pill>;
  if (level === 'handled') return <Pill state="answered">{text ?? 'Handled'}</Pill>;
  return <Pill state="next">{text ?? 'No call yet'}</Pill>;
}

/** What Mitten did about an alert, in a few words. */
export function whatMittenDid(a: AlertView): string {
  if (a.isEmergency) return 'Told to call 911';
  if (a.title === 'Missed calls') return 'Tried again later';
  if (a.level === 'urgent') return 'Sent to the clinic line';
  return a.title.startsWith('Tingling') ? 'Shared keep-warm tips' : 'Logged for the care team';
}

/** Family alert call status as a pill; `short` leaves out the name where the row already shows it. */
export function NotifyPill({ n, timeZone, short = false }: { n: NotificationView; timeZone: string; short?: boolean }) {
  const first = n.caregiverName.split(' ')[0] ?? n.caregiverName;
  switch (n.status) {
    case 'answered': return <Pill state="answered">{`${short ? 'Answered' : `${first} answered`} ${formatTime(n.at, timeZone).replace(/ [AP]M$/, '')}`}</Pill>;
    case 'ringing': case 'queued': return <Pill state="ringing">{short ? 'Calling' : `Calling ${first}`}</Pill>;
    case 'noanswer': return <Pill state="none">No answer</Pill>;
    case 'failed': return <Pill state="none">Call failed</Pill>;
    case 'skipped': return <Pill state="next">Not called</Pill>;
  }
}
