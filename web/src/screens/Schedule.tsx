import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import type { CarePlan, PatientScheduleView } from '../api-types.js';
import { useView } from '../live.js';
import { Blob, Button, Face, Icon, Panel } from '../ui/kit.js';
import { Load } from './common.js';
import { PatientHead, PatientShell } from './PatientPage.js';

export type Draft = Pick<CarePlan, 'callTime' | 'retryDelayMinutes' | 'missedCallsBeforeAlert' | 'medications' | 'familySms'>;
const FIELD_ERRORS: Record<string, string> = {
  callTime: 'Pick a call time.', retryDelayMinutes: 'Pick one of the retry times.', missedCallsBeforeAlert: 'Pick one of the missed call counts.',
  medications: 'Check the medicine list.', familySms: 'Check the text message setting.',
};

export const draftOf = (p: CarePlan): Draft => ({
  callTime: p.callTime, retryDelayMinutes: p.retryDelayMinutes, missedCallsBeforeAlert: p.missedCallsBeforeAlert, medications: [...p.medications], familySms: p.familySms,
});
const minutes = (n: number) => (n % 60 === 0 && n >= 60 ? `${n / 60} ${n === 60 ? 'hour' : 'hours'}` : `${n} minutes`);

export function ScheduleForm({ v, onSave }: { v: PatientScheduleView; onSave: (d: Draft) => Promise<void> }) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(v.plan));
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newMed, setNewMed] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) setDraft(draftOf(v.plan));
  }, [v.plan, dirty]);
  const change = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setSaved(false);
    setError(null);
  };
  const full = draft.medications.length >= v.options.maxMedications;
  const add = () => {
    const name = newMed.trim();
    if (!name || full || draft.medications.some((m) => m.toLowerCase() === name.toLowerCase())) return;
    change({ medications: [...draft.medications, name] });
    setNewMed('');
  };
  const save = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      setDirty(false);
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError && e.body?.field ? (FIELD_ERRORS[e.body.field] ?? 'Could not save.') : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="mt-form">
      <div className="mt-field-row">
        <label className="mt-field"><span className="mt-label">Call every day at</span>
          <input className="mt-input" type="time" value={draft.callTime} onChange={(e) => change({ callTime: e.target.value })} /></label>
        <label className="mt-field"><span className="mt-label">No answer? Try again after</span>
          <select className="mt-select" value={draft.retryDelayMinutes} onChange={(e) => change({ retryDelayMinutes: Number(e.target.value) })}>
            {v.options.retryDelayMinutes.map((n) => <option key={n} value={n}>{minutes(n)}</option>)}
          </select></label>
        <label className="mt-field"><span className="mt-label">Call family after</span>
          <select className="mt-select" value={draft.missedCallsBeforeAlert} onChange={(e) => change({ missedCallsBeforeAlert: Number(e.target.value) })}>
            {v.options.missedCalls.map((n) => <option key={n} value={n}>{n} missed {n === 1 ? 'call' : 'calls'}</option>)}
          </select></label>
      </div>
      <div className="mt-field">
        <span className="mt-label">Medicines Mitten asks about</span>
        <div className="mt-chips">
          {draft.medications.length === 0 && <span className="mt-small">None yet.</span>}
          {draft.medications.map((m) => (
            <span key={m} className="mt-med"><span>{m}</span>
              <button type="button" aria-label={`Remove ${m}`} onClick={() => change({ medications: draft.medications.filter((x) => x !== m) })}><Icon name="x" size={14} stroke={2.6} /></button>
            </span>
          ))}
        </div>
        <div className="mt-addrow">
          <label className="mt-sr" htmlFor="newmed">Add a medicine</label>
          <input id="newmed" className="mt-input" placeholder={full ? `Up to ${v.options.maxMedications} medicines` : 'Add a medicine'} value={newMed} disabled={full} maxLength={60}
            onChange={(e) => setNewMed(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
          <Button kind="ghost" icon="plus" onClick={add} disabled={full || !newMed.trim()}>Add</Button>
        </div>
      </div>
      <div>
        <div className="mt-switchrow">
          <span className="mt-switchrow-text"><b>Text messages too</b><small>Optional. Off unless you turn it on.</small></span>
          <button type="button" className="mt-switch" role="switch" aria-checked={draft.familySms} aria-label="Text messages too" onClick={() => change({ familySms: !draft.familySms })} />
        </div>
      </div>
      <div className="mt-savebar">
        {error && <span className="mt-error" role="alert">{error}</span>}
        {!error && saved && <span className="mt-pill mt-pill-done" role="status"><Icon name="check" size={14} stroke={2.6} />Saved</span>}
        {!error && dirty && <span className="mt-small" role="status">Unsaved changes</span>}
        <Button onClick={() => void save()} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save schedule'}</Button>
      </div>
    </div>
  );
}

export function ScheduleBody({ v, onSave }: { v: PatientScheduleView; onSave: (d: Draft) => Promise<void> }) {
  return (
    <>
      <PatientHead header={v.header} active="schedule" />
      <div className="mt-grid">
        <Panel title="Daily call"><ScheduleForm v={v} onSave={onSave} /></Panel>
        <div className="mt-col">
          <Panel title="Who Mitten calls">
            <ul className="mt-rows">
              {v.whoMittenCalls.map((c) => (
                <li key={`${c.role}-${c.name}`} className="mt-line">
                  {c.role === 'clinic' ? <Blob level="blue" icon="hospital" /> : <Face name={c.name} size={40} />}
                  <span className="mt-row-text"><b>{c.name}</b><small>{c.detail} · {c.phoneDisplay}</small></span>
                  <span className="mt-pill mt-pill-next">{c.role === 'clinic' ? 'Urgent' : c.priority === 1 ? 'First' : 'Backup'}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}

export function Schedule({ id }: { id: string }) {
  const path = `/api/patients/${encodeURIComponent(id)}/schedule`;
  const view = useView<PatientScheduleView>(path, ['care_plans'], id);
  const save = async (d: Draft) => {
    await api.put<PatientScheduleView>(path, d);
    view.reload();
  };
  return <PatientShell active="schedule"><Load view={view}>{(v) => <ScheduleBody v={v} onSave={save} />}</Load></PatientShell>;
}
