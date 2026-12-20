import type { ReactNode } from 'react';
import type { AlertView, LiveCallView } from '../api-types.js';
import { useView } from '../live.js';
import { Link } from '../router.js';
import { Face, Icon } from '../ui/kit.js';

export type NavKey = 'overview' | 'live' | 'alerts' | 'patients' | 'schedule' | 'demo';
interface NavItem { key: NavKey; label: string; icon: string; to: string; extra?: 'live' | 'count' }

const NAV: Array<[string, NavItem[]]> = [
  ['Today', [
    { key: 'overview', label: 'Overview', icon: 'house', to: '/' },
    { key: 'live', label: 'Live call', icon: 'phone-call', to: '/live', extra: 'live' },
    { key: 'alerts', label: 'Alerts', icon: 'bell', to: '/alerts', extra: 'count' },
  ]],
  ['People', [{ key: 'patients', label: 'Patients', icon: 'users', to: '/patients' }]],
  ['Setup', [
    { key: 'schedule', label: 'Call schedule', icon: 'calendar', to: '/schedule' },
    { key: 'demo', label: 'Try the demo', icon: 'sparkles', to: '/try' },
  ]],
];
const TABS: NavItem[] = [
  { key: 'overview', label: 'Overview', icon: 'house', to: '/' },
  { key: 'live', label: 'Live', icon: 'phone-call', to: '/live', extra: 'live' },
  { key: 'alerts', label: 'Alerts', icon: 'bell', to: '/alerts', extra: 'count' },
  { key: 'patients', label: 'Patients', icon: 'users', to: '/patients' },
  { key: 'demo', label: 'Demo', icon: 'sparkles', to: '/try' },
];

export const VIEWER = { name: 'Sam Rivera', role: 'Caregiver', clinic: 'Riverside Oncology' };

function useNavState() {
  const alerts = useView<AlertView[]>('/api/alerts?status=open', ['alerts']);
  const live = useView<LiveCallView | null>('/api/live', ['calls']);
  return { openCount: alerts.data?.length ?? 0, isLive: !!live.data };
}

export function TabBar({ active }: { active: NavKey }) {
  const { openCount, isLive } = useNavState();
  return (
    <nav className="mt-tabbar" aria-label="Main menu">
      {TABS.map((t) => (
        <Link key={t.key} className={`mt-tabbtn${t.key === active ? ' is-active' : ''}`} to={t.to} aria-current={t.key === active ? 'page' : undefined}>
          <span className="mt-tab-ic"><Icon name={t.icon} size={22} /></span>{t.label}
          {t.extra === 'live' && isLive && <span className="mt-live-dot" aria-label="Call in progress" />}
          {t.extra === 'count' && openCount > 0 && <span className="mt-badge" aria-label={`${openCount} open`}>{openCount}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function AppShell({ active, children }: { active: NavKey; children: ReactNode }) {
  const { openCount, isLive } = useNavState();
  return (
    <div className="mt-app">
      <aside className="mt-side" aria-label="Main menu">
        <Link className="mt-brand" to="/"><img src="/logos/mitten-lockup.svg" alt="Mitten" /><span>{VIEWER.clinic}</span></Link>
        <nav>
          {NAV.map(([group, items]) => (
            <div key={group} className="mt-navgroup" style={{ marginBottom: 18 }}>
              <p className="mt-navlabel">{group}</p>
              {items.map((item) => (
                <Link key={item.key} className={`mt-navlink${item.key === active ? ' is-active' : ''}`} to={item.to} aria-current={item.key === active ? 'page' : undefined}>
                  <Icon name={item.icon} size={20} />
                  <span className="mt-grow">{item.label}</span>
                  {item.extra === 'live' && isLive && <span className="mt-live-dot" aria-label="Call in progress" />}
                  {item.extra === 'count' && openCount > 0 && <span className="mt-navcount" aria-label={`${openCount} open`}>{openCount}</span>}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-sidefoot"><Face name="Sam" size={36} /><div><b>{VIEWER.name}</b><small>{VIEWER.role}</small></div></div>
      </aside>
      <header className="mt-topbar">
        <Link to="/"><img src="/logos/mitten-lockup.svg" alt="Mitten" /></Link>
        <Face name="Sam" size={36} />
      </header>
      <main className="mt-main"><div className="mt-wrap">{children}</div></main>
      <TabBar active={active} />
    </div>
  );
}
