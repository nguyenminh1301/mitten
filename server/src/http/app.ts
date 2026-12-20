import type http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createEventBus, type EventBus } from '../events.js';
import { attachRelaySocket } from '../voice/relay-socket.js';
import type { VoiceDeps } from '../voice/deps.js';
import { voiceRoutes } from '../voice/webhooks.js';
import { dashboardRoutes } from './api/routes.js';
import { callNowRoute } from './api-calls.js';
import { createBaseServer, healthRoute } from './server.js';
import { createStaticHandler } from './static.js';

export const WEB_DIST = fileURLToPath(new URL('../../../web/dist', import.meta.url));

export function createHttpServer(deps: VoiceDeps, options: { delay?: (ms: number) => Promise<void>; webDist?: string } = {}): http.Server {
  // Keep the same deps object: callers may replace callEvents after the server is built.
  if (!deps.events || !('subscribe' in deps.events)) deps.events = createEventBus();
  const withEvents = deps as VoiceDeps & { events: EventBus };
  const server = createBaseServer(
    [healthRoute, ...voiceRoutes(withEvents), callNowRoute(withEvents), ...dashboardRoutes(withEvents)],
    createStaticHandler(options.webDist ?? WEB_DIST),
  );
  attachRelaySocket(server, withEvents, options);
  return server;
}
