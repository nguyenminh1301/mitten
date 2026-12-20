import type { LiveCallView } from '../api-types.js';
import { firstName, formatTime } from '../format.js';
import { useView } from '../live.js';
import { AppShell } from '../shell/AppShell.js';
import { EMPTY_ART } from '../ui/art.js';
import { EmptyState, Face, Icon, Level, LinkButton, PageHead, Panel } from '../ui/kit.js';
import { Load } from './common.js';
import { useElapsed } from './Overview.js';
import { Talk } from './Talk.js';

const SLOT_STATE_WORD = { asking: 'Asking now', next: 'Next' } as const;

export function LiveCallBody({ call, elapsed }: { call: LiveCallView; elapsed: string }) {
  const flagged = call.transcript.find((l) => l.flaggedRule);
  const last = call.transcript[call.transcript.length - 1];
  const who = firstName(call.patient.name);
  const family = call.caregiverFirstName;
  return (
    <>
      <PageHead title="Live call" crumb={{ to: '/', label: 'Overview' }} />
      <section className="mt-callbar" aria-label="Call in progress">
        <Face name={call.patient.name} size={64} />
        <div className="mt-callbar-text">
          <p className="mt-person-name">{call.patient.name}</p>
          <p className="mt-small">{call.trigger === 'inbound' ? 'Demo line call' : 'Daily check-in'} · started {formatTime(call.startedAt, call.patient.timeZone)}</p>
        </div>
        <div className="mt-wave" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</div>
        <span className="mt-clock"><span className="mt-live-dot" />Live <span className="mt-tnum">{elapsed}</span></span>
      </section>
      <div className="mt-grid">
        <Panel title="What they are saying">
          {call.transcript.length === 0 ? <p className="mt-small">Waiting for {who} to answer.</p>
            : <Talk lines={call.transcript} patientName={call.patient.name} typing={last?.speaker === 'agent'} />}
        </Panel>
        <div className="mt-col">
          {flagged ? (
            <Panel className="mt-panel-urgent">
              <div className="mt-vstack">
                <span><Level level="urgent" text="Warning sign heard" big /></span>
                <p className="mt-small" style={{ color: 'var(--ink)' }}>{flagged.slotNote ?? flagged.text}</p>
              </div>
            </Panel>
          ) : (
            <Panel className="mt-panel-okay">
              <div className="mt-vstack">
                <span><Level level="okay" text="No warning signs" big /></span>
                <p className="mt-small" style={{ color: 'var(--ink)' }}>
                  If {who} reports a warning sign, Mitten transfers {who} to the clinic{family ? ` and calls ${family}` : ''}.
                </p>
              </div>
            </Panel>
          )}
          <Panel title="Check-in">
            <ul>
              {call.slots.map((s) => (
                <li key={s.slot} className="mt-check">
                  {s.state === 'done' && <span className="mt-tick mt-tick-done"><Icon name="check" size={16} stroke={3} /></span>}
                  {s.state === 'asking' && <span className="mt-tick mt-tick-now"><span className="mt-live-dot" /></span>}
                  {s.state === 'next' && <span className="mt-tick mt-tick-next" />}
                  <span className="mt-check-l">{slotLabel(s.slot)}</span>
                  <span className={s.state === 'done' ? undefined : 'mt-small'} style={{ fontWeight: 700 }}>{s.state === 'done' ? (s.value ?? 'Done') : SLOT_STATE_WORD[s.state]}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}

const SLOT_WORD: Record<string, string> = {
  identity: 'Identity', temperature: 'Temperature', symptoms: 'Symptoms', medication: 'Medicines', cold_exposure: 'Cold', sick_contacts: 'Sick contacts',
};
const slotLabel = (slot: string) => SLOT_WORD[slot] ?? slot;

export function LiveCall() {
  const view = useView<LiveCallView | null>('/api/live', ['calls', 'turns', 'observations', 'alerts']);
  const elapsed = useElapsed(view.data?.startedAt ?? null);
  return (
    <AppShell active="live">
      <Load view={view}>
        {(call) => call ? <LiveCallBody call={call} elapsed={elapsed} /> : (
          <>
            <PageHead title="Live call" crumb={{ to: '/', label: 'Overview' }} />
            <Panel>
              <EmptyState art={EMPTY_ART} title="No call right now" text="When Mitten is on a call, you can follow it here as it happens.">
                <LinkButton to="/call-now" icon="phone">Call now</LinkButton>
              </EmptyState>
            </Panel>
          </>
        )}
      </Load>
    </AppShell>
  );
}
