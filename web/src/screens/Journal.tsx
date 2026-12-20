import type { JournalEntry, PatientJournalView } from '../api-types.js';
import { formatTime, relativeDay } from '../format.js';
import { useView } from '../live.js';
import { Blob, Chips, Face, LinkButton, Panel, topicIcon } from '../ui/kit.js';
import { Load, NotifyPill } from './common.js';
import { PatientHead, PatientShell } from './PatientPage.js';

function EntryBlob({ e }: { e: JournalEntry }) {
  if (e.level === 'urgent' || e.level === 'watch' || e.level === 'okay') return <Blob level={e.level} />;
  return <Blob level="sand" icon={e.level === 'missed' ? 'phone-miss' : 'phone'} />;
}

export function JournalBody({ v, now }: { v: PatientJournalView; now: Date }) {
  const tz = v.header.patient.timeZone;
  const id = encodeURIComponent(v.header.patient.id);
  return (
    <>
      <PatientHead header={v.header} active="journal" />
      <div className="mt-grid">
        <Panel title="Daily calls">
          {v.entries.length === 0 ? <p className="mt-small">No calls yet.</p> : (
            <ul>
              {v.entries.map((e) => (
                <li key={e.callId} className="mt-need">
                  <EntryBlob e={e} />
                  <div>
                    <p className="mt-need-title mt-journal-text">{e.summary || (e.level === 'missed' ? 'Missed call.' : 'Call finished.')}</p>
                    <p className="mt-need-meta">{relativeDay(e.startedAt, tz, now)} · {formatTime(e.startedAt, tz)}</p>
                  </div>
                  <div className="mt-need-side">
                    {e.level !== 'missed' && <LinkButton to={`/calls/${encodeURIComponent(e.callId)}`} kind="ghost" small>View call</LinkButton>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <div className="mt-col">
          <Panel title="Next call">
            <div className="mt-vstack">
              {v.nextCall?.at
                ? <p className="mt-person-name">{relativeDay(v.nextCall.at, tz, now)}, {formatTime(v.nextCall.at, tz)}</p>
                : <p className="mt-person-name">Not planned</p>}
              {v.nextCall && <Chips items={v.nextCall.topics.map((t) => ({ icon: topicIcon(t), label: t }))} />}
              <LinkButton to={`/patients/${id}/schedule`} kind="ghost" icon="calendar" block>Change schedule</LinkButton>
            </div>
          </Panel>
          <Panel title="Family">
            {v.family.length === 0 ? <p className="mt-small">No family contact yet.</p> : (
              <ul className="mt-rows">
                {v.family.map((f, i) => (
                  <li key={f.name} className="mt-line"><Face name={f.name} size={40} />
                    <span className="mt-row-text"><b>{f.name}</b><small>{f.relationship}{i === 0 ? ' · first alert call' : ''}</small></span>
                    {f.lastAlertCall && <NotifyPill n={f.lastAlertCall} timeZone={tz} short />}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

export function Journal({ id }: { id: string }) {
  const view = useView<PatientJournalView>(`/api/patients/${encodeURIComponent(id)}/journal`, ['calls', 'alerts', 'notifications', 'care_plans'], id);
  return <PatientShell active="journal"><Load view={view}>{(v) => <JournalBody v={v} now={new Date()} />}</Load></PatientShell>;
}
