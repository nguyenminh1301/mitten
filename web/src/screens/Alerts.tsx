import { useState } from 'react';
import { api } from '../api.js';
import type { AlertView } from '../api-types.js';
import { formatTime, relativeDay } from '../format.js';
import { useView } from '../live.js';
import { AppShell } from '../shell/AppShell.js';
import { EMPTY_ART } from '../ui/art.js';
import { Blob, Button, EmptyState, LinkButton, PageHead, Panel } from '../ui/kit.js';
import { Load, NotifyPill } from './common.js';

type Tab = 'open' | 'handled';

function whatMittenDid(a: AlertView): string {
  if (a.isEmergency) return 'Told to call 911';
  if (a.title === 'Missed calls') return 'Tried again later';
  return a.level === 'urgent' ? 'Sent to the clinic line' : 'Logged for the care team';
}

export function AlertRow({ a, now, onDone, busy }: { a: AlertView; now: Date; onDone?: () => void; busy?: boolean }) {
  const notify = a.notifications.find((n) => n.channel === 'voice');
  const tz = a.patient.timeZone;
  return (
    <li className="mt-need">
      <Blob level={a.level} />
      <div>
        <p className="mt-need-title">{a.patient.name} · {a.title}</p>
        <p className="mt-need-meta">
          {relativeDay(a.createdAt, tz, now)} {formatTime(a.createdAt, tz)} · {whatMittenDid(a)}
          {a.handledBy && a.handledAt ? ` · Handled by ${a.handledBy}` : ''}
        </p>
      </div>
      <div className="mt-need-side">
        {notify && <NotifyPill n={notify} timeZone={tz} />}
        {a.callId
          ? <LinkButton to={`/calls/${a.callId}`} kind="ghost" small>View call</LinkButton>
          : <LinkButton to={`/patients/${a.patient.id}`} kind="ghost" small>Open journal</LinkButton>}
        {onDone && <Button small icon="check" onClick={onDone} disabled={busy}>Done</Button>}
      </div>
    </li>
  );
}

export function AlertsBody({ alerts, tab, openCount, now, onTab, onDone, pending, error }: {
  alerts: AlertView[]; tab: Tab; openCount: number; now: Date; onTab: (t: Tab) => void; onDone: (id: string) => void; pending: ReadonlySet<string>; error: string | null;
}) {
  const seg = (
    <div className="mt-seg" role="group" aria-label="Show alerts">
      <button type="button" className={tab === 'open' ? 'is-on' : ''} aria-pressed={tab === 'open'} onClick={() => onTab('open')}>Open · {openCount}</button>
      <button type="button" className={tab === 'handled' ? 'is-on' : ''} aria-pressed={tab === 'handled'} onClick={() => onTab('handled')}>Handled</button>
    </div>
  );
  return (
    <>
      <PageHead title="Alerts" eyebrow="Today" eyebrowIcon="bell" actions={seg} />
      <div className="mt-grid">
        <Panel>
          {error && <p className="mt-error" role="alert">{error}</p>}
          {alerts.length === 0 ? (
            <EmptyState art={EMPTY_ART} title={tab === 'open' ? 'All clear' : 'Nothing handled yet'}
              text={tab === 'open' ? 'Nothing needs you right now.' : 'Alerts you mark as done show up here.'} />
          ) : (
            <ul className="mt-need-stack">
              {alerts.map((a) => (
                <AlertRow key={a.id} a={a} now={now} busy={pending.has(a.id)} onDone={tab === 'open' ? () => onDone(a.id) : undefined} />
              ))}
            </ul>
          )}
        </Panel>
        <div className="mt-col">
          <Panel title="What each level does">
            <ul className="mt-rows">
              <li className="mt-line"><Blob level="urgent" /><span className="mt-row-text"><b>Urgent</b><small>Mitten transfers to the clinic and calls family.</small></span></li>
              <li className="mt-line"><Blob level="watch" /><span className="mt-row-text"><b>Watch</b><small>Mitten gives tips and calls family.</small></span></li>
              <li className="mt-line"><Blob level="okay" /><span className="mt-row-text"><b>OK</b><small>Logged in the journal. No call.</small></span></li>
            </ul>
            <p className="mt-small" style={{ marginTop: 12 }}>Watch levels are product rules, not medical guidance.</p>
          </Panel>
        </div>
      </div>
    </>
  );
}

export function Alerts() {
  const [tab, setTab] = useState<Tab>('open');
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const view = useView<AlertView[]>(`/api/alerts?status=${tab}`, ['alerts', 'notifications']);
  const open = useView<AlertView[]>('/api/alerts?status=open', ['alerts']);
  const openCount = (open.data ?? []).filter((a) => !hidden.has(a.id)).length;

  async function done(id: string) {
    setError(null);
    setPending((s) => new Set(s).add(id));
    setHidden((s) => new Set(s).add(id));
    try {
      await api.post(`/api/alerts/${encodeURIComponent(id)}/handled`);
      view.reload();
      open.reload();
    } catch {
      setHidden((s) => { const n = new Set(s); n.delete(id); return n; });
      setError('Could not mark that alert as done. Please try again.');
    } finally {
      setPending((s) => { const n = new Set(s); n.delete(id); return n; });
    }
  }

  return (
    <AppShell active="alerts">
      <Load view={view}>
        {(alerts) => (
          <AlertsBody alerts={tab === 'open' ? alerts.filter((a) => !hidden.has(a.id)) : alerts} tab={tab} openCount={openCount} now={new Date()}
            onTab={setTab} onDone={(id) => void done(id)} pending={pending} error={error} />
        )}
      </Load>
    </AppShell>
  );
}
