import type { DemoView } from '../api-types.js';
import { useView } from '../live.js';
import { TabBar } from '../shell/AppShell.js';
import { TRY_ART } from '../ui/art.js';
import { Icon, LevelShape, LinkButton, type LevelName } from '../ui/kit.js';

const TRIES: Array<[LevelName, string, string]> = [
  ['urgent', "It's 101.", 'Plays the clinic line message and alerts family'],
  ['watch', 'My fingers tingle at the fridge.', 'Gives keep-warm tips and alerts family'],
  ['okay', 'I forgot my nausea pill.', 'Notes it in the journal'],
  ['urgent', 'I have chest pain.', 'Tells you to hang up and call 911'],
];

export function TryItBody({ demo }: { demo: DemoView | null }) {
  const number = demo?.demoNumberDisplay ?? null;
  return (
    <div className="mt-public">
      <header className="mt-pubbar"><img src="/logos/mitten-lockup.svg" alt="Mitten" /><LinkButton to="/" kind="ghost" small>Open dashboard</LinkButton></header>
      <main className="mt-pubmain">
        <section className="mt-try-hero">
          <div className="mt-vstack" style={{ gap: 18 }}>
            <h1>Try Mitten by phone</h1>
            <p>Call and play a patient on chemo. Mitten checks in like it would at home.</p>
            <div className="mt-actions">
              {number
                ? <a className="mt-btn mt-btn-primary mt-btn-lg" href={`tel:${number.replace(/[^\d+]/g, '')}`}><Icon name="phone" size={22} stroke={2.2} />{number}</a>
                : <p className="mt-small">The demo line is not set up yet.</p>}
              <span className="mt-small">US · English</span>
            </div>
          </div>
          <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: TRY_ART }} />
        </section>
        <section className="mt-vstack" style={{ gap: 16 }}>
          <h2 className="mt-h3">Try saying</h2>
          <ul className="mt-try-grid">
            {TRIES.map(([lv, say, what]) => (
              <li key={say} className="mt-say-card"><q>{say}</q><p className={`mt-result mt-result-${lv}`}><LevelShape level={lv} size={16} /><span>{what}</span></p></li>
            ))}
          </ul>
        </section>
        <p className="mt-small">Sample data only. Use made-up details. Mitten never replaces 911.</p>
      </main>
    </div>
  );
}

export function TryIt() {
  const view = useView<DemoView>('/api/demo', []);
  return (
    <div className="mt-app mt-app-public">
      <div className="mt-main"><TryItBody demo={view.data} /></div>
      <TabBar active="demo" />
    </div>
  );
}
