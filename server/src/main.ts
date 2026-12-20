import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemClock } from './clock.js';
import { loadConfig } from './db/config-store.js';
import { rebuildDatabase } from './db/seed.js';
import { createEventBus } from './events.js';
import { createHttpServer } from './http/app.js';
import { createLlmAdapter, type LlmProfileName } from './llm/select.js';
import { createMissedCallEvents } from './scheduler/missed-calls.js';
import { createScheduler } from './scheduler/scheduler.js';
import { createCaregiverCallNotifier } from './voice/alert-call.js';
import { noCallEvents, type VoiceDeps } from './voice/deps.js';
import { placeCheckInCall } from './voice/outbound.js';
import { createTwilioClient } from './voice/telephony.js';

const port = Number(process.env.PORT ?? 3000);
const fixturesDir = fileURLToPath(new URL('../fixtures', import.meta.url));
const databasePath = process.env.DATABASE_PATH ?? fileURLToPath(new URL('../data/mitten.db', import.meta.url));
const profile = (process.env.LLM_PROFILE ?? 'mock') as LlmProfileName;

if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
const db = rebuildDatabase(databasePath, fixturesDir, systemClock, process.env);
const config = loadConfig(db);
// Fail at boot, not on the first call, when the selected profile has no key.
createLlmAdapter(profile, config, process.env);

const events = createEventBus();
const deps: VoiceDeps = {
  db, config, clock: systemClock, env: process.env, events,
  telephony: createTwilioClient(process.env),
  llmFactory: () => createLlmAdapter(profile, config, process.env),
  callEvents: noCallEvents,
};
deps.callEvents = createMissedCallEvents({ db, config, clock: systemClock, notifier: createCaregiverCallNotifier(deps), events });

// The scheduler places real, paid calls; it runs only when the owner turns it on.
if (process.env.SCHEDULER_ENABLED === 'true') {
  createScheduler({ db, config, clock: systemClock, placeCall: (patientId, trigger) => placeCheckInCall(deps, patientId, trigger) }).start();
  console.log('Scheduler on');
}

const server = createHttpServer(deps);
server.on('error', (error) => {
  console.error(`Server could not listen on port ${port}:`, error.message);
  process.exit(1);
});
server.listen(port, () => {
  console.log(`Mitten server listening on port ${port} (LLM profile ${profile}); dashboard at http://localhost:${port}/`);
});
