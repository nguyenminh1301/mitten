import type { CallDetailView } from '../api-types.js';
import { firstName, formatDuration, formatTime, relativeDay } from '../format.js';
import { useView } from '../live.js';
import { AppShell } from '../shell/AppShell.js';
import { Icon, PageHead, Panel } from '../ui/kit.js';
import { Load, UiLevelBadge } from './common.js';
import { Talk } from './Talk.js';

const HEARD_ICON: Record<string, string> = { Temperature: 'thermometer', Symptoms: 'activity', Medicines: 'pill', Cold: 'snowflake', 'Sick contacts': 'users' };

function stepLook(text: string): { blob: string; icon: string } {
  if (/911/.test(text)) return { blob: 'urgent', icon: 'octagon' };
  if (/Transferred/.test(text)) return { blob: 'urgent', icon: 'forward' };
  if (/answered/.test(text)) return { blob: 'blue', icon: 'phone-in' };
  if (/not placed/.test(text)) return { blob: 'sand', icon: 'phone-miss' };
  return { blob: 'ember', icon: 'phone-ring' };
}

export function CallDetailBody({ v, now }: { v: CallDetailView; now: Date }) {
  const p = v.header.patient;
  const tz = p.timeZone;
  const who = firstName(p.name);
  const when = `${relativeDay(v.call.startedAt, tz, now)} ${formatTime(v.call.startedAt, tz)}${v.call.durationSeconds !== null ? ` · ${formatDuration(v.call.durationSeconds)}` : ''}`;
  return (
    <>
      <PageHead title={`Call with ${who}`} eyebrow={when} eyebrowIcon="phone" crumb={{ to: `/patients/${encodeURIComponent(p.id)}`, label: p.name }}
        actions={<UiLevelBadge level={v.call.level} big />} />
      <div className="mt-grid">
        <div className="mt-col">
          <Panel title={`What ${who} said`}>
            <div className="mt-tiles">
              {v.heard.map((h) => (
                <div key={h.label} className={`mt-tile${h.level === 'urgent' ? ' mt-tile-urgent' : h.level === 'watch' ? ' mt-tile-watch' : ''}`}>
                  <p className="mt-tile-l"><Icon name={HEARD_ICON[h.label] ?? 'activity'} size={14} stroke={2.2} />{h.label}</p>
                  <p className="mt-tile-n">{h.value}</p>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Transcript">
            {v.transcript.length === 0 ? <p className="mt-small">No words were recorded on this call.</p> : <Talk lines={v.transcript} patientName={p.name} />}
          </Panel>
        </div>
        <div className="mt-col">
          <Panel title="What Mitten did">
            {v.actions.length === 0 ? <p className="mt-small">Logged in the journal. No calls to family.</p> : (
              <ul className="mt-steps">
                {v.actions.map((a, i) => {
                  const look = stepLook(a.text);
                  return (
                    <li key={i} className="mt-step"><span className={`mt-blob mt-blob-sm mt-blob-${look.blob}`}><Icon name={look.icon} size={18} stroke={2.2} /></span>
                      <div><b>{a.text}</b><small>{formatTime(a.at, tz)}</small></div></li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

export function CallDetail({ id }: { id: string }) {
  const view = useView<CallDetailView>(`/api/calls/${encodeURIComponent(id)}`, ['calls', 'turns', 'observations', 'alerts', 'notifications']);
  return <AppShell active="patients"><Load view={view}>{(v) => <CallDetailBody v={v} now={new Date()} />}</Load></AppShell>;
}
