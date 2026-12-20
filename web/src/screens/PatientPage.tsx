import type { ReactNode } from 'react';
import type { PatientHeader } from '../api-types.js';
import { Link } from '../router.js';
import { AppShell, type NavKey } from '../shell/AppShell.js';
import { Face, Icon, LinkButton } from '../ui/kit.js';
import { UiLevelBadge } from './common.js';

export type PatientTab = 'journal' | 'trends' | 'schedule';
const TABS: Array<[PatientTab, string, string, string]> = [
  ['journal', 'Journal', 'book', ''], ['trends', 'Trends', 'chart', '/trends'], ['schedule', 'Call schedule', 'calendar', '/schedule'],
];

/** Back link, profile row and the Journal / Trends / Call schedule tabs. */
export function PatientHead({ header, active }: { header: PatientHeader; active: PatientTab }) {
  const p = header.patient;
  return (
    <>
      <div className="mt-head-text"><Link className="mt-crumb" to="/patients"><Icon name="left" size={16} stroke={2.4} />Patients</Link></div>
      <section className="mt-profile">
        <Face name={p.name} size={88} />
        <div className="mt-profile-text">
          <h1 className="mt-h1">{p.name}</h1>
          <p className="mt-small">{header.age} · chemo cycle {header.cycleNumber}, day {header.cycleDay} · {header.clinicName}</p>
        </div>
        <div className="mt-actions">
          <UiLevelBadge level={header.todayLevel} text={header.todayLabel} big />
          {header.callable && <LinkButton to="/call-now" icon="phone">Call now</LinkButton>}
        </div>
      </section>
      <nav className="mt-pilltabs" aria-label={p.name}>
        {TABS.map(([key, label, icon, suffix]) => (
          <Link key={key} className={key === active ? 'is-on' : ''} to={`/patients/${encodeURIComponent(p.id)}${suffix}`} aria-current={key === active ? 'page' : undefined}>
            <Icon name={icon} size={16} stroke={2.2} />{label}
          </Link>
        ))}
      </nav>
    </>
  );
}

export function PatientShell({ active, children }: { active: PatientTab; children: ReactNode }) {
  const nav: NavKey = active === 'schedule' ? 'schedule' : 'patients';
  return <AppShell active={nav}>{children}</AppShell>;
}
