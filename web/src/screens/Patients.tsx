import type { PatientListRow } from '../api-types.js';
import { formatTime, relativeDay } from '../format.js';
import { useView } from '../live.js';
import { Link } from '../router.js';
import { AppShell, type NavKey } from '../shell/AppShell.js';
import { Face, Icon, LinkButton, PageHead, Panel, Pill } from '../ui/kit.js';
import { Load, UiLevelBadge } from './common.js';

function nextCall(r: PatientListRow, now: Date): string {
  if (r.onCallNow) return 'Now';
  if (!r.nextCallAt) return 'Not planned';
  return `${relativeDay(r.nextCallAt, r.patient.timeZone, now)} ${formatTime(r.nextCallAt, r.patient.timeZone)}`;
}

function Today({ r }: { r: PatientListRow }) {
  if (r.onCallNow) return <Pill state="live">On a call</Pill>;
  return <UiLevelBadge level={r.todayLevel} text={r.todayLabel} />;
}

export function PatientsBody({ rows, now, mode = 'patients' }: { rows: PatientListRow[]; now: Date; mode?: 'patients' | 'schedule' }) {
  const href = (r: PatientListRow) => mode === 'schedule' ? `/patients/${r.patient.id}/schedule` : r.onCallNow ? '/live' : `/patients/${r.patient.id}`;
  const sub = (r: PatientListRow) => `${r.age} · chemo cycle ${r.cycleNumber}, day ${r.cycleDay}`;
  return (
    <>
      <PageHead
        title={mode === 'schedule' ? 'Call schedule' : 'Patients'}
        eyebrow={mode === 'schedule' ? 'Pick a patient to change their daily call' : `${rows.length} ${rows.length === 1 ? 'person' : 'people'} on daily calls`}
        eyebrowIcon={mode === 'schedule' ? 'calendar' : 'users'}
        actions={<LinkButton to="/call-now" icon="phone">Call now</LinkButton>}
      />
      <Panel>
        <table className="mt-table desk-only">
          <thead><tr><th scope="col">Patient</th><th scope="col">Today</th><th scope="col">Next call</th><th scope="col">Family contact</th><th scope="col"><span className="mt-sr">Open</span></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.patient.id}>
                <td><Link className="mt-who" to={href(r)}><Face name={r.patient.name} size={40} /><span><b>{r.patient.name}</b><small>{sub(r)}</small></span></Link></td>
                <td><Today r={r} /></td>
                <td className="mt-tnum">{nextCall(r, now)}</td>
                <td>{r.familyContact ?? '–'}</td>
                <td><Link className="mt-link" to={href(r)}>Open<Icon name="right" size={16} stroke={2.4} /></Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="mt-rows phone-only">
          {rows.map((r) => {
            const next = nextCall(r, now);
            return (
              <li key={r.patient.id}><Link className="mt-line" to={href(r)}><Face name={r.patient.name} size={44} />
                <span className="mt-row-text"><b>{r.patient.name}</b><small>{next === 'Now' ? 'On a call now' : `Next call ${next.charAt(0).toLowerCase()}${next.slice(1)}`}</small></span>
                <Today r={r} /></Link></li>
            );
          })}
        </ul>
      </Panel>
    </>
  );
}

export function Patients({ mode = 'patients' }: { mode?: 'patients' | 'schedule' }) {
  const view = useView<PatientListRow[]>('/api/patients', ['calls', 'alerts', 'care_plans', 'observations']);
  const active: NavKey = mode === 'schedule' ? 'schedule' : 'patients';
  return <AppShell active={active}><Load view={view}>{(rows) => <PatientsBody rows={rows} now={new Date()} mode={mode} />}</Load></AppShell>;
}
