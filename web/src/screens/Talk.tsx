import type { TranscriptLineView } from '../api-types.js';
import { Agent, Face, Icon } from '../ui/kit.js';

function eventIcon(line: TranscriptLineView): string {
  if (line.flaggedRule?.startsWith('emergency')) return 'octagon';
  if (/transfer/i.test(line.text)) return 'forward';
  if (/temperature/i.test(line.slotNote ?? '')) return 'thermometer';
  if (/medicine/i.test(line.slotNote ?? '')) return 'pill';
  return 'check';
}

/** The call transcript as chat bubbles, with stored answers as small event lines. */
export function Talk({ lines, patientName, typing = false }: { lines: TranscriptLineView[]; patientName: string; typing?: boolean }) {
  const first = patientName.split(' ')[0] ?? patientName;
  return (
    <ul className="mt-talk">
      {lines.map((line, i) => {
        const items = [];
        if (line.speaker === 'system') {
          items.push(<li key={i} className="mt-event"><Icon name={eventIcon(line)} size={14} stroke={2.2} />{line.text}</li>);
        } else {
          const them = line.speaker === 'patient';
          items.push(
            <li key={i} className={`mt-say${them ? ' is-them' : ''}`}>
              {them ? <Face name={patientName} size={32} /> : <Agent size={32} />}
              <div><small>{them ? first : 'Mitten'}</small><p>{line.text}</p></div>
            </li>,
          );
        }
        if (line.slotNote && line.speaker !== 'system') items.push(<li key={`${i}-n`} className="mt-event"><Icon name={eventIcon(line)} size={14} stroke={2.2} />{line.slotNote}</li>);
        return items;
      })}
      {typing && (
        <li className="mt-say is-them"><Face name={patientName} size={32} />
          <div><small>{first}</small><span className="mt-typing" aria-label={`${first} is answering`}><i /><i /><i /></span></div></li>
      )}
    </ul>
  );
}
