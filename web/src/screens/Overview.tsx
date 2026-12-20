import { useEffect, useState } from 'react';
import type { OverviewView } from '../api-types.js';
import { firstName, formatElapsed, formatTime, greeting, relativeDay } from '../format.js';
import { useView } from '../live.js';
import { Link } from '../router.js';
import { AppShell } from '../shell/AppShell.js';
import { HERO_ART } from '../ui/art.js';
import { Blob, Chips, Face, Icon, LinkButton, PageHead, Panel, Pill, topicIcon } from '../ui/kit.js';
import { Load, NotifyPill, UiLevelBadge, whatMittenDid } from './common.js';

const ALL = ['calls', 'turns', 'observations', 'alerts', 'notifications', 'care_plans'] as const;

export function useElapsed(startedAt: string | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt ? formatElapsed((now - Date.parse(startedAt)) / 1000) : '0:00';
}

export function OverviewBody({ o, now, elapsed }: { o: OverviewView; now: Date; elapsed: string }) {
  const live = o.live;
  const nextTz = o.upNext?.patient.timeZone ?? 'UTC';
  return (
    <>
      <PageHead title={`${greeting(now)}, ${firstName(o.viewerName)}`} eyebrow="Today" eyebrowIcon="sun" actions={<LinkButton to="/call-now" icon="phone">Call now</LinkButton>} />
      {live && (
        <section className="mt-hero" aria-label="Call in progress">
          <div className="mt-hero-in">
            <span className="mt-glass-chip"><span className="mt-live-dot" />Live now <span className="mt-tnum">{elapsed}</span></span>
            <h2>Mitten is on a call with {live.patient.name}</h2>
            <p>{live.trigger === 'inbound' ? 'A demo line call.' : `The ${formatTime(live.startedAt, live.patient.timeZone)} check-in.`} {live.transcript.some((l) => l.flaggedRule) ? 'A warning sign came up.' : 'No warning signs so far.'}</p>
            <div className="mt-hero-actions">
              <LinkButton to="/live" kind="white" icon="phone-call">Open live call</LinkButton>
              <LinkButton to="/alerts" kind="glass" icon="bell">View alerts</LinkButton>
            </div>
          </div>
          <div className="mt-hero-art" dangerouslySetInnerHTML={{ __html: HERO_ART }} />
        </section>
      )}
      <section className="mt-kpis" aria-label="Today in numbers">
        <div className="mt-kpi"><p className="mt-kpi-l"><Icon name="phone" size={16} stroke={2.2} />Calls done</p><p className="mt-kpi-n mt-tnum">{o.kpis.callsDone} <small>of {o.kpis.callsPlanned}</small></p></div>
        <div className="mt-kpi"><p className="mt-kpi-l"><Icon name="bell" size={16} stroke={2.2} />Open alerts</p><p className="mt-kpi-n mt-tnum">{o.kpis.openAlerts}</p></div>
        <div className="mt-kpi"><p className="mt-kpi-l"><Icon name="phone-ring" size={16} stroke={2.2} />Family calls</p><p className="mt-kpi-n mt-tnum">{o.kpis.familyCallsRinging} <small>ringing</small></p></div>
        <div className="mt-kpi"><p className="mt-kpi-l"><Icon name="clock" size={16} stroke={2.2} />Next call</p>
          <p className="mt-kpi-n mt-tnum">{o.kpis.nextCallAt ? <>{formatTime(o.kpis.nextCallAt, nextTz).replace(/ [AP]M$/, '')} <small>{formatTime(o.kpis.nextCallAt, nextTz).slice(-2)}</small></> : '–'}</p></div>
      </section>
      <div className="mt-grid">
        <div className="mt-col">
          <Panel title="Needs you" link={{ to: '/alerts', label: 'All alerts' }}>
            {o.needsYou.length === 0 ? <p className="mt-small">Nothing needs you right now.</p> : (
              <ul>
                {o.needsYou.map((a) => {
                  const notify = a.notifications.find((n) => n.channel === 'voice');
                  return (
                    <li key={a.id} className="mt-need">
                      <Blob level={a.level} />
                      <div>
                        <p className="mt-need-title">{a.patient.name} · {a.title}</p>
                        <p className="mt-need-meta">{formatTime(a.createdAt, a.patient.timeZone)} · {whatMittenDid(a)}</p>
                      </div>
                      <div className="mt-need-side">
                        {notify && <NotifyPill n={notify} timeZone={a.patient.timeZone} />}
                        {a.callId
                          ? <LinkButton to={`/calls/${a.callId}`} kind="ghost" small>View call</LinkButton>
                          : <LinkButton to={`/patients/${a.patient.id}`} kind="ghost" small>Open journal</LinkButton>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title="Today's calls" link={{ to: '/patients', label: 'All patients' }}>
            <table className="mt-table desk-only">
              <thead><tr><th scope="col">Patient</th><th scope="col">Time</th><th scope="col">Result</th><th scope="col"><span className="mt-sr">Open</span></th></tr></thead>
              <tbody>
                {o.today.map((r) => {
                  const href = r.state === 'live' ? '/live' : r.callId && r.state === 'done' ? `/calls/${r.callId}` : `/patients/${r.patient.id}`;
                  return (
                    <tr key={r.patient.id}>
                      <td><Link className="mt-who" to={href}><Face name={r.patient.name} size={36} /><span><b>{r.patient.name}</b><small>Chemo day {r.cycleDay}</small></span></Link></td>
                      <td className="mt-tnum">{formatTime(r.time, r.patient.timeZone)}</td>
                      <td><RowResult state={r.state} level={r.level} time={r.time} now={now} /></td>
                      <td><Link className="mt-link" to={href}>Open<Icon name="right" size={16} stroke={2.4} /></Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <ul className="mt-rows phone-only">
              {o.today.map((r) => {
                const href = r.state === 'live' ? '/live' : r.callId && r.state === 'done' ? `/calls/${r.callId}` : `/patients/${r.patient.id}`;
                return (
                  <li key={r.patient.id}><Link className="mt-line" to={href}><Face name={r.patient.name} size={40} />
                    <span className="mt-row-text"><b>{r.patient.name}</b><small>{formatTime(r.time, r.patient.timeZone)}</small></span>
                    <RowResult state={r.state} level={r.level} time={r.time} now={now} /><Icon name="right" size={18} stroke={2.2} className="ic-go" /></Link></li>
                );
              })}
            </ul>
          </Panel>
        </div>
        <div className="mt-col">
          <Panel title="Up next">
            {o.upNext ? (
              <>
                <div className="mt-person"><Face name={o.upNext.patient.name} size={64} /><div>
                  <p className="mt-person-name">{o.upNext.patient.name}</p>
                  <p className="mt-small">{relativeDay(o.upNext.at, o.upNext.patient.timeZone, now)} at {formatTime(o.upNext.at, o.upNext.patient.timeZone)} · chemo day {o.upNext.cycleDay}</p>
                </div></div>
                <div className="mt-vstack">
                  <p className="mt-notes">{o.upNext.followUps.length > 0 ? `Mitten will ask about ${o.upNext.followUps.join(' and ')}.` : 'Mitten will run the usual check-in.'}</p>
                  <Chips items={o.upNext.topics.map((t) => ({ icon: topicIcon(t), label: t }))} />
                  {o.upNext.callable && <LinkButton to="/call-now" kind="ghost" icon="phone" block>{`Call ${firstName(o.upNext.patient.name)} now`}</LinkButton>}
                </div>
              </>
            ) : <p className="mt-small">No more calls today.</p>}
          </Panel>
          <Panel title="Family alert calls">
            {o.familyCalls.length === 0 ? <p className="mt-small">No family calls today.</p> : (
              <ul className="mt-rows">
                {o.familyCalls.map((n) => (
                  <li key={n.id} className="mt-line"><Face name={n.caregiverName} size={36} />
                    <span className="mt-row-text"><b>{n.caregiverName}</b><small>{n.relationship}</small></span><NotifyPill n={n} timeZone={n.timeZone} short /></li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

function RowResult({ state, level, time, now }: { state: string; level: OverviewView['today'][number]['level']; time: string; now: Date }) {
  if (state === 'live') return <Pill state="live">Live</Pill>;
  if (state === 'ringing') return <Pill state="ringing">Ringing</Pill>;
  if (state === 'up_next') return <Pill state="next">Up next</Pill>;
  if (state === 'none') return <Pill state="next">{Date.parse(time) > now.getTime() ? 'Later' : 'Not called yet'}</Pill>;
  return <UiLevelBadge level={level} />;
}

export function Overview() {
  const view = useView<OverviewView>('/api/overview', ALL);
  const elapsed = useElapsed(view.data?.live?.startedAt ?? null);
  return <AppShell active="overview"><Load view={view}>{(o) => <OverviewBody o={o} now={new Date()} elapsed={elapsed} />}</Load></AppShell>;
}
