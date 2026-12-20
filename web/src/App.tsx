import { matchRoute, usePathname } from './router.js';
import { NotFound } from './screens/NotFound.js';
import { Overview } from './screens/Overview.js';

export function App() {
  const route = matchRoute(usePathname());
  if (route.name === 'overview') return <Overview />;
  return <NotFound />;
}
