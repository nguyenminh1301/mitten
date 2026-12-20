import type http from 'node:http';
import type { EventBus } from '../../events.js';

const RETRY_MS = 3000;
const SECOND_MS = 1000;

/** Streams change events as Server-Sent Events, with a heartbeat comment; unsubscribes when the client leaves. */
export function streamEvents(req: http.IncomingMessage, res: http.ServerResponse, bus: EventBus, heartbeatSeconds: number): void {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no',
  });
  res.write(`retry: ${RETRY_MS}\n\n`);
  const unsubscribe = bus.subscribe((e) => res.write(`event: change\ndata: ${JSON.stringify(e)}\n\n`));
  const heartbeat = setInterval(() => res.write(': ping\n\n'), heartbeatSeconds * SECOND_MS);
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(heartbeat);
    unsubscribe();
  };
  req.on('close', stop);
  res.on('close', stop);
}
