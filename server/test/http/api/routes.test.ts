import http from 'node:http';
import { afterEach, describe, expect, test } from 'vitest';
import { listAlerts } from '../../../src/db/alerts.js';
import { listCallsBetween } from '../../../src/db/calls.js';
import { getCarePlan } from '../../../src/db/patients.js';
import { close, listen, voiceHarness } from '../../voice/voice-harness.js';

let h: ReturnType<typeof voiceHarness>;
afterEach(() => close(h.server));

const json = async (res: Response) => (await res.json()) as Record<string, unknown>;

describe('dashboard routes', () => {
  test('every GET route returns its view as json', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const callId = listCallsBetween(h.db, 'walter-brooks', '0000', '9999').at(-1)?.id ?? '';
    const routes: Array<[string, number]> = [
      ['/api/overview', 200], ['/api/live', 200], ['/api/alerts?status=open', 200], ['/api/alerts?status=handled', 200], ['/api/patients', 200],
      ['/api/patients/ruth-alvarez/journal', 200], ['/api/patients/ruth-alvarez/trends', 200], ['/api/patients/ruth-alvarez/schedule', 200],
      [`/api/calls/${callId}`, 200], ['/api/call-picks', 200], ['/api/demo', 200],
      ['/api/patients/nobody/journal', 404], ['/api/calls/nope', 404],
    ];
    for (const [path, status] of routes) {
      const res = await fetch(`${base}${path}`);
      expect(res.status, path).toBe(status);
      expect(res.headers.get('content-type'), path).toContain('application/json');
    }
  });
  test('marking an alert handled sets the viewer name and publishes', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const open = listAlerts(h.db, { openOnly: true })[0];
    const res = await fetch(`${base}/api/alerts/${open?.id}/handled`, { method: 'POST' });
    expect(await json(res)).toMatchObject({ handledBy: 'Sam Rivera' });
    expect(h.published).toContainEqual({ topic: 'alerts', patientId: open?.patientId, alertId: open?.id });
    const again = await fetch(`${base}/api/alerts/${open?.id}/handled`, { method: 'POST' });
    expect(again.status).toBe(200);
    expect(h.published.filter((p) => p.alertId === open?.id)).toHaveLength(1);
    expect((await fetch(`${base}/api/alerts/nope/handled`, { method: 'POST' })).status).toBe(404);
  });
  test('schedule update validates and returns the field on error', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const bad = await fetch(`${base}/api/patients/ruth-alvarez/schedule`, { method: 'PUT', body: JSON.stringify({ retryDelayMinutes: 45 }) });
    expect(bad.status).toBe(400);
    expect(await json(bad)).toEqual({ error: 'invalid', field: 'retryDelayMinutes' });
  });
  test('schedule update takes effect for the scheduler without restart', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const res = await fetch(`${base}/api/patients/ruth-alvarez/schedule`, { method: 'PUT', body: JSON.stringify({ callTime: '07:15', ignored: true }) });
    expect(((await json(res)).plan as { callTime: string }).callTime).toBe('07:15');
    expect(getCarePlan(h.db, 'ruth-alvarez').callTime).toBe('07:15');
    expect(h.published).toContainEqual({ topic: 'care_plans', patientId: 'ruth-alvarez' });
  });
  test('call now refuses a patient without a demo number', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    const res = await fetch(`${base}/api/calls`, { method: 'POST', body: JSON.stringify({ patientId: 'ana-silva' }) });
    expect(res.status).toBe(409);
    expect(await json(res)).toEqual({ error: 'no_demo_number' });
  });
});

describe('event stream', () => {
  function openStream(base: string): Promise<{ chunks: string[]; req: http.ClientRequest; res: http.IncomingMessage }> {
    return new Promise((resolve) => {
      const req = http.get(`${base}/api/events`, (res) => {
        const chunks: string[] = [];
        res.setEncoding('utf8');
        res.on('data', (c: string) => chunks.push(c));
        resolve({ chunks, req, res });
      });
    });
  }
  const waitFor = async (check: () => boolean) => { for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 10)); };

  test('event stream sends change events and heartbeats', async () => {
    h = voiceHarness();
    h.config.dashboard.sseHeartbeatSeconds = 0.05;
    const base = await listen(h.server);
    const s = await openStream(base);
    expect(s.res.headers['content-type']).toContain('text/event-stream');
    await waitFor(() => s.chunks.join('').includes('retry: 3000'));
    h.events.publish({ topic: 'alerts', patientId: 'ruth-alvarez', alertId: 'a1' });
    await waitFor(() => s.chunks.join('').includes('event: change') && s.chunks.join('').includes(': ping'));
    const text = s.chunks.join('');
    expect(text).toContain('data: {"topic":"alerts","patientId":"ruth-alvarez","alertId":"a1"}');
    expect(text).toContain(': ping');
    s.req.destroy();
  });
  test('unsubscribes when the client disconnects', async () => {
    h = voiceHarness();
    const base = await listen(h.server);
    let listeners = 0;
    const original = h.events.subscribe.bind(h.events);
    h.events.subscribe = (fn) => {
      listeners += 1;
      const off = original(fn);
      return () => { listeners -= 1; return off(); };
    };
    const s = await openStream(base);
    await waitFor(() => listeners === 1);
    s.req.destroy();
    await waitFor(() => listeners === 0);
    expect(listeners).toBe(0);
  });
});
