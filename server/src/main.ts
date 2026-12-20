import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemClock } from './clock.js';
import { rebuildDatabase } from './db/seed.js';
import { createBaseServer, healthRoute } from './http/server.js';

const port = Number(process.env.PORT ?? 3000);
const fixturesDir = fileURLToPath(new URL('../fixtures', import.meta.url));
const databasePath = process.env.DATABASE_PATH ?? fileURLToPath(new URL('../data/mitten.db', import.meta.url));

if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
rebuildDatabase(databasePath, fixturesDir, systemClock, process.env);

const server = createBaseServer([healthRoute]);
server.on('error', (error) => {
  console.error(`Server could not listen on port ${port}:`, error.message);
  process.exit(1);
});
server.listen(port, () => {
  console.log(`Mitten server listening on port ${port}`);
});
