import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api.js';
import type { CallPickRow } from '../api-types.js';
import { firstName } from '../format.js';
import { useView } from '../live.js';
import { navigate } from '../router.js';
import { Button, Face, Icon, LinkButton } from '../ui/kit.js';
import { Load } from './common.js';
import { Overview } from './Overview.js';

export const CALL_ERRORS: Record<string, string> = {
  cooldown: 'Mitten called this person a moment ago. Please wait a minute before calling again.',
  call_in_progress: 'This person is already on a call.',
  no_demo_number: 'This is a sample patient with no real phone number.',
  unknown_patient: 'This patient is no longer on the list.',
  telephony_failed: 'The phone service did not take the call. Please try again.',
};

export function CallNowDialog({ picks, onCall, onClose }: { picks: CallPickRow[]; onCall: (id: string) => Promise<void>; onClose: () => void }) {
  const firstOk = picks.find((p) => p.callable && !p.busy)?.patient.id ?? null;
  const [pick, setPick] = useState<string | null>(firstOk);
  const [placed, setPlaced] = useState<CallPickRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const chosen = picks.find((p) => p.patient.id === pick) ?? null;
  const call = async () => {
    if (!chosen) return;
    setSending(true);
    setError(null);
    try {
      await onCall(chosen.patient.id);
      setPlaced(chosen);
    } catch (e) {
      setError(e instanceof ApiError ? (CALL_ERRORS[e.body?.error ?? ''] ?? 'Could not start the call.') : 'Could not start the call.');
    } finally {
      setSending(false);
    }
  };
  return (
    <section className="mt-dialog" role="dialog" aria-modal="true" aria-labelledby="cn-h">
      {placed ? (
        <div className="mt-calling" role="status">
          <span className="mt-ringface"><Face name={placed.patient.name} size={88} /></span>
          <p className="mt-person-name" id="cn-h">Calling {placed.patient.name}</p>
          <p className="mt-small">You will see the call on the overview.</p>
          <div className="mt-actions" style={{ justifyContent: 'center', width: '100%' }}>
            <Button kind="ghost" onClick={() => setPlaced(null)}>Pick someone else</Button>
            <LinkButton to="/">Back to overview</LinkButton>
          </div>
        </div>
      ) : (
        <div className="mt-vstack">
          <div className="mt-panel-head" style={{ margin: 0 }}>
            <h2 id="cn-h" className="mt-h3">Who should Mitten call?</h2>
            <button type="button" className="mt-iconbtn" aria-label="Close" onClick={onClose}><Icon name="x" size={20} stroke={2.4} /></button>
          </div>
          <fieldset style={{ margin: 0, padding: 0, border: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <legend className="mt-sr">Who to call</legend>
            {picks.map((p) => {
              const off = !p.callable || p.busy;
              const on = p.patient.id === pick;
              return (
                <label key={p.patient.id} className={`mt-pick${on ? ' is-on' : ''}${off ? ' is-disabled' : ''}`}>
                  <input type="radio" name="who" checked={on} disabled={off} onChange={() => setPick(p.patient.id)} />
                  <Face name={p.patient.name} size={44} />
                  <span className="mt-row-text"><b>{p.patient.name}</b><small>{p.note}</small></span>
                  {on && <span style={{ color: 'var(--primary)' }}><Icon name="circle-check" size={24} stroke={2.4} /></span>}
                </label>
              );
            })}
          </fieldset>
          {!firstOk && <p className="mt-small">No one can be called right now. Sample patients have no real phone number.</p>}
          {error && <p className="mt-error" role="alert">{error}</p>}
          <div className="mt-actions" style={{ justifyContent: 'flex-end' }}>
            <Button kind="ghost" onClick={onClose}>Cancel</Button>
            <Button icon="phone" onClick={() => void call()} disabled={!chosen || sending}>{chosen ? `Call ${firstName(chosen.patient.name)}` : 'Call'}</Button>
          </div>
        </div>
      )}
    </section>
  );
}

export function CallNow() {
  const view = useView<CallPickRow[]>('/api/call-picks', ['calls']);
  const scrim = useRef<HTMLDivElement>(null);
  const close = () => navigate('/');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    scrim.current?.querySelector<HTMLElement>('input:not([disabled]), button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [view.data !== null]);
  const placeCall = async (patientId: string) => {
    await api.post('/api/calls', { patientId });
  };
  return (
    <>
      <Overview />
      <div className="mt-scrim" ref={scrim} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <Load view={view}>{(picks) => <CallNowDialog picks={picks} onCall={placeCall} onClose={close} />}</Load>
      </div>
    </>
  );
}
