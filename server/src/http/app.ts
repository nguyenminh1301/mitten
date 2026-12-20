import type http from 'node:http';
import { attachRelaySocket } from '../voice/relay-socket.js';
import type { VoiceDeps } from '../voice/deps.js';
import { voiceRoutes } from '../voice/webhooks.js';
import { callNowRoute } from './api-calls.js';
import { createBaseServer, healthRoute } from './server.js';

export function createHttpServer(deps: VoiceDeps, options: { delay?: (ms: number) => Promise<void> } = {}): http.Server {
  const server = createBaseServer([healthRoute, ...voiceRoutes(deps), callNowRoute(deps)]);
  attachRelaySocket(server, deps, options);
  return server;
}
