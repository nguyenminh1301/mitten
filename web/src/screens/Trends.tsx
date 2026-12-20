import type { PatientTrendsView } from '../api-types.js';
import { useView } from '../live.js';
import { Icon, Panel } from '../ui/kit.js';
import { Load } from './common.js';
import { PatientHead, PatientShell } from './PatientPage.js';

const SEQ: Record<number, [string, string]> = {
  0: ['var(--surface-sunken)', 'var(--ink-muted)'], 1: ['var(--seq-1)', 'var(--ink)'], 2: ['var(--seq-1)', 'var(--ink)'], 3: ['var(--seq-2)', 'var(--ink)'],
  4: ['var(--seq-2)', 'var(--ink)'], 5: ['var(--seq-3)', 'var(--ink)'], 6: ['var(--seq-4)', '#FFFFFF'], 7: ['var(--seq-5)', '#FFFFFF'],
};
const cellColor = (v: number): [string, string] => SEQ[Math.min(7, Math.max(0, Math.round(v)))] ?? SEQ[7]!;

export function dayLabels(n: number, long: boolean): string[] {
  return Array.from({ length: n }, (_, i) => {
    const back = n - 1 - i;
    if (back === 0) return 'Today';
    if (back === 1) return long ? 'Yest.' : '1d';
    return long && i === 0 ? `${back}d ago` : `${back}d`;
  });
}

/** Temperature line with the fever line; the y range grows to fit the readings. */
export function TempChart({ points, threshold, phone }: { points: Array<number | null>; threshold: number; phone: boolean }) {
  const [W, H, l, r, t, b] = phone ? [330, 230, 34, 44, 22, 28] : [640, 240, 44, 64, 16, 30];
  const vals = points.filter((v): v is number => v !== null);
  const lo = Math.floor(Math.min(98, ...vals));
  const hi = Math.max(101.2, ...vals.map((v) => v + 0.4));
  const n = points.length;
  const x = (i: number) => l + (i * (W - l - r)) / Math.max(1, n - 1);
  const y = (v: number) => t + ((hi - v) / (hi - lo)) * (H - t - b);
  const labels = dayLabels(n, !phone);
  const grid: number[] = [];
  for (let v = lo; v <= Math.floor(hi); v++) grid.push(v);
  const segments: string[][] = [[]];
  points.forEach((v, i) => {
    if (v === null) segments.push([]);
    else segments[segments.length - 1]!.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  });
  const lastIdx = points.length - 1 - [...points].reverse().findIndex((v) => v !== null);
  const last = vals.length > 0 ? points[lastIdx] ?? null : null;
  const first = vals[0];
  const label = vals.length === 0 ? 'No temperatures yet'
    : `Temperature over the last ${n} days, from ${first!.toFixed(1)} to ${last!.toFixed(1)} °F${last! >= threshold ? `, above the ${threshold} °F fever line` : ''}`;
  return (
    <svg className={`mt-chart ${phone ? 'phone-only' : 'desk-only'}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {grid.map((v) => (
        <g key={v}>
          <line x1={l} x2={W - r} y1={y(v)} y2={y(v)} stroke="var(--chart-grid)" strokeWidth={1} />
          <text x={l - 8} y={y(v) + 4} textAnchor="end">{v}°</text>
        </g>
      ))}
      <line x1={l} x2={W - r} y1={y(threshold)} y2={y(threshold)} stroke="var(--chart-threshold)" strokeWidth={2} strokeDasharray="6 5" />
      <text x={W - r + 8} y={y(threshold) + 4} style={{ fill: 'var(--urgent)' }}>Fever</text>
      {segments.filter((s) => s.length > 1).map((s, i) => (
        <polyline key={i} points={s.join(' ')} fill="none" stroke="var(--chart-line)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {points.map((v, i) => (
        <g key={i}>
          {v !== null && (
            <circle cx={x(i)} cy={y(v)} r={v >= threshold ? 7 : 5} fill={v >= threshold ? 'var(--urgent-solid)' : 'var(--chart-line)'} stroke="var(--surface)" strokeWidth={2}>
              <title>{`${labels[i]}: ${v.toFixed(1)} °F`}</title>
            </circle>
          )}
          <text x={x(i)} y={H - 6} textAnchor="middle">{labels[i]}</text>
        </g>
      ))}
      {last !== null && last >= threshold && (
        <text x={x(lastIdx)} y={y(last) - 14} textAnchor="middle" style={{ fill: 'var(--urgent)', fontSize: 13 }}>{last.toFixed(1)}°</text>
      )}
    </svg>
  );
}

export function TrendsBody({ v }: { v: PatientTrendsView }) {
  const short = dayLabels(v.days.length, false);
  const long = dayLabels(v.days.length, true);
  const strip = (label: string, marks: Array<'yes' | 'no' | 'none'>) => (
    <div className="mt-strip"><span>{label}</span>
      {marks.map((m, i) => m === 'yes'
        ? <i key={i} className="is-yes" title={`${long[i]}: yes`}><Icon name="check" size={13} stroke={3} /></i>
        : <i key={i} className={m === 'no' ? 'is-no' : 'is-none'} title={`${long[i]}: ${m === 'no' ? 'no' : 'no data'}`} />)}
    </div>
  );
  return (
    <>
      <PatientHead header={v.header} active="trends" />
      <div className="mt-grid">
        <div className="mt-col">
          <Panel title="Temperature">
            <p className="mt-panel-sub" style={{ marginBottom: 12 }}>Last {v.days.length} days · fever line at {v.feverThresholdF} °F</p>
            <TempChart points={v.temperature.map((d) => d.valueF)} threshold={v.feverThresholdF} phone={false} />
            <TempChart points={v.temperature.map((d) => d.valueF)} threshold={v.feverThresholdF} phone />
          </Panel>
          <Panel title="Symptoms">
            <p className="mt-panel-sub" style={{ marginBottom: 12 }}>0 is none, 10 is worst. Darker is worse.</p>
            <div className="mt-sevgrid" role="table" aria-label="Symptoms, 0 to 10">
              <div role="row" style={{ display: 'contents' }}>
                <span className="mt-sev-l mt-sev-h" role="columnheader" />
                {short.map((d) => <span key={d} className="mt-sev-h" role="columnheader">{d}</span>)}
              </div>
              {v.symptoms.map((s) => (
                <div key={s.name} role="row" style={{ display: 'contents' }}>
                  <span className="mt-sev-l" role="rowheader">{s.name}</span>
                  {s.values.map((val, i) => {
                    if (val === null) return <span key={i} role="cell" className="mt-sev-none" title={`${s.name} ${long[i]}: not asked`}>–</span>;
                    const [bg, fg] = cellColor(val);
                    return <span key={i} role="cell" title={`${s.name} ${long[i]}: ${val} of 10`} style={{ background: bg, color: fg }}>{val}</span>;
                  })}
                </div>
              ))}
            </div>
          </Panel>
        </div>
        <div className="mt-col">
          <Panel title="Calls and medicines">
            <div className="mt-vstack">
              {strip('Answered', v.calls.map((c) => (c === 'answered' ? 'yes' : c === 'missed' ? 'no' : 'none')))}
              {strip('Medicines', v.medicines.map((m) => (m === 'taken' ? 'yes' : m === 'missed' ? 'no' : 'none')))}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

export function Trends({ id }: { id: string }) {
  const view = useView<PatientTrendsView>(`/api/patients/${encodeURIComponent(id)}/trends`, ['calls', 'observations', 'care_plans'], id);
  return <PatientShell active="trends"><Load view={view}>{(v) => <TrendsBody v={v} />}</Load></PatientShell>;
}
