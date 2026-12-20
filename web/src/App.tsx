import { matchRoute, usePathname } from './router.js';
import { Alerts } from './screens/Alerts.js';
import { CallDetail } from './screens/CallDetail.js';
import { CallNow } from './screens/CallNow.js';
import { Journal } from './screens/Journal.js';
import { LiveCall } from './screens/LiveCall.js';
import { NotFound } from './screens/NotFound.js';
import { Overview } from './screens/Overview.js';
import { Patients } from './screens/Patients.js';
import { Schedule } from './screens/Schedule.js';
import { Trends } from './screens/Trends.js';
import { TryIt } from './screens/TryIt.js';

const TITLES: Record<string, string> = {
  overview: 'Overview', live: 'Live call', alerts: 'Alerts', patients: 'Patients', callnow: 'Call now', try: 'Try the demo', 'schedule-home': 'Call schedule',
  journal: 'Journal', trends: 'Trends', schedule: 'Call schedule', call: 'Call', notfound: 'Page not found',
};

export function App() {
  const route = matchRoute(usePathname());
  if (typeof document !== 'undefined') document.title = `${TITLES[route.name] ?? 'Mitten'} · Mitten`;
  switch (route.name) {
    case 'overview': return <Overview />;
    case 'live': return <LiveCall />;
    case 'alerts': return <Alerts />;
    case 'patients': return <Patients />;
    case 'schedule-home': return <Patients mode="schedule" />;
    case 'callnow': return <CallNow />;
    case 'try': return <TryIt />;
    case 'journal': return <Journal key={route.id} id={route.id} />;
    case 'trends': return <Trends key={route.id} id={route.id} />;
    case 'schedule': return <Schedule key={route.id} id={route.id} />;
    case 'call': return <CallDetail key={route.id} id={route.id} />;
    case 'notfound': return <NotFound />;
  }
}
