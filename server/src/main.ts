import { createBaseServer, healthRoute } from './http/server.js';

const port = Number(process.env.PORT ?? 3000);
const server = createBaseServer([healthRoute]);
server.on('error', (error) => {
  console.error(`Server could not listen on port ${port}:`, error.message);
  process.exit(1);
});
server.listen(port, () => {
  console.log(`Mitten server listening on port ${port}`);
});
