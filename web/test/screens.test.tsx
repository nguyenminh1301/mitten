import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type {
  AlertView, CallDetailView, CallPickRow, LiveCallView, OverviewView, PatientJournalView, PatientListRow, PatientScheduleView, PatientTrendsView,
} from '../src/api-types.js';
import { AlertsBody } from '../src/screens/Alerts.js';
import { CallDetailBody } from '../src/screens/CallDetail.js';
import { CALL_ERRORS, CallNowDialog } from '../src/screens/CallNow.js';
import { JournalBody } from '../src/screens/Journal.js';
import { LiveCallBody } from '../src/screens/LiveCall.js';
import { OverviewBody } from '../src/screens/Overview.js';
import { PatientsBody } from '../src/screens/Patients.js';
import { ScheduleBody } from '../src/screens/Schedule.js';
import { dayLabels, TempChart, TrendsBody } from '../src/screens/Trends.js';
import { TryItBody } from '../src/screens/TryIt.js';
import alertsOpen from './fixtures/alerts-open.json' with { type: 'json' };
import callDetail from './fixtures/call-detail.json' with { type: 'json' };
import callPicks from './fixtures/call-picks.json' with { type: 'json' };
import overview from './fixtures/overview.json' with { type: 'json' };
import patients from './fixtures/patients.json' with { type: 'json' };
import journal from './fixtures/walter-journal.json' with { type: 'json' };
import schedule from './fixtures/walter-schedule.json' with { type: 'json' };
import trends from './fixtures/walter-trends.json' with { type: 'json' };

// Fixtures are real API answers captured from the seeded server.
const now = new Date((overview as OverviewView).kpis.nextCallAt ?? '2026-12-20T15:00:00Z');
const noop = async () => {};

function clean(html: string) {
  expect(html).not.toMatch(/undefined|NaN|\[object Object\]|null/);
  return html;
}

const live: LiveCallView = {
  callId: 'c-live', patient: { id: 'ruth-alvarez', name: 'Ruth Alvarez', firstName: 'Ruth', timeZone: 'America/New_York' }, trigger: 'scheduled', status: 'in_progress',
  startedAt: '2026-12-20T14:30:00Z', caregiverFirstName: 'Sofia',
  transcript: [
    { speaker: 'agent', text: 'Good morning, Ruth. Have you taken your temperature today?', at: '2026-12-20T14:30:05Z', slotNote: null, flaggedRule: null },
    { speaker: 'patient', text: 'Yes, it says 98.6.', at: '2026-12-20T14:30:12Z', slotNote: 'Temperature noted: 98.6 °F', flaggedRule: null },
    { speaker: 'agent', text: 'Thank you. Any nausea, pain or tingling today?', at: '2026-12-20T14:30:20Z', slotNote: null, flaggedRule: null },
  ],
  slots: [{ slot: 'temperature', state: 'done', value: '98.6 °F' }, { slot: 'symptoms', state: 'asking', value: null }, { slot: 'medication', state: 'next', value: null }],
};

describe('screens render real API data', () => {
  it('overview', () => {
    const html = clean(renderToStaticMarkup(<OverviewBody o={overview as OverviewView} now={now} elapsed="0:00" />));
    expect(html).toContain('Needs you');
    expect(html).toContain('Joe Okafor');
    expect(html).not.toContain('mt-hero');
    const withLive = renderToStaticMarkup(<OverviewBody o={{ ...(overview as OverviewView), live }} now={now} elapsed="2:14" />);
    expect(withLive).toContain('Mitten is on a call with Ruth Alvarez');
    expect(withLive).toContain('2:14');
  });

  it('live call', () => {
    const html = clean(renderToStaticMarkup(<LiveCallBody call={live} elapsed="1:05" />));
    expect(html).toContain('Temperature noted: 98.6 °F');
    expect(html).toContain('Asking now');
    expect(html).toContain('alerts Sofia');
    expect(html).toContain('Ruth is answering');
    const sys = renderToStaticMarkup(<LiveCallBody call={{ ...live, transcript: [{ speaker: 'system', text: 'Identity confirmed', at: live.startedAt, slotNote: 'Identity confirmed', flaggedRule: null }] }} elapsed="0:10" />);
    expect(sys.match(/Identity confirmed/g)).toHaveLength(1);
    const flagged = renderToStaticMarkup(<LiveCallBody call={{ ...live, transcript: [{ ...live.transcript[1]!, flaggedRule: 'red.fever' }] }} elapsed="1:05" />);
    expect(flagged).toContain('Warning sign heard');
  });

  it('alerts with the level legend and an empty state', () => {
    const alerts = alertsOpen as AlertView[];
    const html = clean(renderToStaticMarkup(<AlertsBody alerts={alerts} tab="open" openCount={alerts.length} now={now} onTab={() => {}} onDone={() => {}} pending={new Set()} error={null} />));
    expect(html).toContain(`Open · ${alerts.length}`);
    expect(html).toContain('Watch levels are product rules, not medical guidance.');
    expect(html.match(/>Done</g)).toHaveLength(alerts.length);
    const empty = renderToStaticMarkup(<AlertsBody alerts={[]} tab="handled" openCount={0} now={now} onTab={() => {}} onDone={() => {}} pending={new Set()} error={null} />);
    expect(empty).toContain('Nothing handled yet');
  });

  it('patients and schedule picker', () => {
    const rows = patients as PatientListRow[];
    const html = clean(renderToStaticMarkup(<PatientsBody rows={rows} now={now} />));
    expect(html).toContain('5 people on daily calls');
    for (const r of rows) expect(html).toContain(r.patient.name);
    const pick = renderToStaticMarkup(<PatientsBody rows={rows} now={now} mode="schedule" />);
    expect(pick).toContain('/patients/walter-brooks/schedule');
  });

  it('journal, trends and schedule', () => {
    const j = clean(renderToStaticMarkup(<JournalBody v={journal as PatientJournalView} now={now} />));
    expect(j).toContain('Walter Brooks');
    expect(j).toContain('aria-current="page"');
    expect(j).toContain('Linda');
    const t = clean(renderToStaticMarkup(<TrendsBody v={trends as PatientTrendsView} />));
    expect(t).toContain('fever line at 100.4 °F');
    expect(t).toContain('Nausea');
    const s = clean(renderToStaticMarkup(<ScheduleBody v={schedule as PatientScheduleView} onSave={noop} />));
    expect(s).toContain('Save schedule');
    expect(s).toContain('Riverside Oncology');
  });

  it('call detail', () => {
    const html = clean(renderToStaticMarkup(<CallDetailBody v={callDetail as CallDetailView} now={now} />));
    expect(html).toContain('Call with Walter');
    expect(html).toContain('100.8 °F');
    expect(html).toContain('Transferred to the clinic line');
  });

  it('call now lists only callable, idle people as choices', () => {
    const picks = callPicks as CallPickRow[];
    const html = renderToStaticMarkup(<CallNowDialog picks={picks} onCall={noop} onClose={() => {}} />);
    expect(html.match(/<input[^>]*disabled=""/g)?.length ?? 0).toBe(picks.filter((p) => !p.callable || p.busy).length);
    expect(Object.keys(CALL_ERRORS)).toEqual(expect.arrayContaining(['cooldown', 'call_in_progress', 'no_demo_number']));
  });

  it('try it page states', () => {
    const off = renderToStaticMarkup(<TryItBody demo={{ demoNumberDisplay: null }} />);
    expect(off).toContain('The demo line is not set up yet.');
    for (const line of ["It&#x27;s 101.", 'My fingers tingle at the fridge.', 'I forgot my nausea pill.', 'I have chest pain.']) expect(off).toContain(line);
    expect(off).toContain('Sample data only. Use made-up details. Mitten never replaces 911.');
    expect(off).toContain('US · English');
    const on = renderToStaticMarkup(<TryItBody demo={{ demoNumberDisplay: '(555) 010-0199' }} />);
    expect(on).toContain('href="tel:5550100199"');
  });
});

describe('temperature chart', () => {
  it('labels days and marks a fever point', () => {
    expect(dayLabels(7, true)).toEqual(['6d ago', '5d', '4d', '3d', '2d', 'Yest.', 'Today']);
    const html = renderToStaticMarkup(<TempChart points={[98.4, null, 99, 100.8]} threshold={100.4} phone={false} />);
    expect(html).toContain('above the 100.4 °F fever line');
    expect(html).toContain('100.8°');
    expect(html.match(/<polyline/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<TempChart points={[null, null]} threshold={100.4} phone />)).toContain('No temperatures yet');
  });
});
