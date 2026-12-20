import type { Patient } from '../db/patients.js';
import type { CheckInObservations, SymptomReport } from '../domain.js';
import { fahrenheitToCelsius } from '../rules/units.js';
import { SYMPTOM_WORDS } from './scripts.js';

function symptomPhrase(s: SymptomReport): string {
  const parts = [SYMPTOM_WORDS[s.name]];
  if (s.severity !== null) parts.push(`${s.severity} out of 10`);
  if (s.trend === 'worse') parts.push('worse than before');
  if (s.trend === 'better') parts.push('better than before');
  return parts.join(' ');
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Dashboard summary (one line per filled slot) and open items for the next call's follow-up. */
export function summarizeCall(o: CheckInObservations, _patient: Patient): { summary: string; openItems: string[] } {
  const lines: string[] = [];
  const openItems: string[] = [];
  if (o.temperature) {
    if (o.temperature.measured && o.temperature.valueF !== null) {
      lines.push(`Temperature ${o.temperature.valueF.toFixed(1)} °F (${fahrenheitToCelsius(o.temperature.valueF).toFixed(1)} °C).`);
    } else {
      lines.push('Temperature not measured.');
      openItems.push('temperature not measured');
    }
  }
  const present = o.symptoms.filter((s) => s.present);
  if (o.symptomsAsked && present.length === 0) lines.push('No symptoms reported.');
  for (const s of present) {
    const trend = s.trend ? `, ${s.trend}` : '';
    lines.push(`${capital(SYMPTOM_WORDS[s.name])}${s.severity !== null ? ` ${s.severity}/10` : ''}${trend}.`);
    if (s.name !== 'cold_tingling') openItems.push(symptomPhrase(s));
  }
  if (o.medication) {
    if (o.medication.taken) lines.push('Medication taken.');
    else {
      lines.push(o.medication.missed.length > 0 ? `Missed: ${o.medication.missed.join(', ')}.` : 'Medication missed.');
      openItems.push('missed medication');
    }
  }
  const cold = o.coldExposure;
  if (cold) {
    // A tingling score already reported as a symptom is not repeated, so the summary never says both "tingling 4/10" and "no cold tingling".
    const parts = present.some((s) => s.name === 'cold_tingling') ? [] : [cold.tingling ? 'cold tingling' : 'no cold tingling'];
    if (cold.limitsDailyActivities) parts.push('limits daily activities');
    if (cold.minutesOutdoors !== null) parts.push(`${cold.minutesOutdoors} min outdoors`);
    if (cold.homeWarmEnough === false) parts.push('home not warm enough');
    if (parts.length > 0) lines.push(`${capital(parts.join(', '))}.`);
    if (cold.tingling) openItems.push(cold.limitsDailyActivities ? 'cold tingling that limits daily activities' : 'cold tingling');
  }
  if (o.sickContacts) {
    lines.push(o.sickContacts.present ? 'Sick contact at home.' : 'No sick contacts.');
    if (o.sickContacts.present) openItems.push('someone sick at home');
  }
  for (const note of o.notes) lines.push(`Note: ${note}`);
  return { summary: lines.join('\n'), openItems };
}

/** What the agent says back at the end of the call: the facts, without judging any value. */
export function closingReadBack(o: CheckInObservations): string {
  const facts: string[] = [];
  if (o.temperature?.measured && o.temperature.valueF !== null) facts.push(`a temperature of ${o.temperature.valueF.toFixed(1)} degrees`);
  else if (o.temperature) facts.push('no temperature taken today');
  const present = o.symptoms.filter((s) => s.present);
  if (present.length > 0) facts.push(...present.map(symptomPhrase));
  else if (o.symptomsAsked) facts.push('no new symptoms');
  if (o.medication) facts.push(o.medication.taken ? 'your medicines taken' : 'missed medicines');
  if (o.coldExposure?.tingling) facts.push(o.coldExposure.limitsDailyActivities ? 'tingling that gets in the way of your day' : 'some tingling in the cold');
  if (o.sickContacts?.present) facts.push('someone sick around you');
  if (facts.length === 0) return '';
  const list = facts.length === 1 ? facts[0] : `${facts.slice(0, -1).join(', ')} and ${facts.at(-1)}`;
  return `Here's what I noted today: ${list}.`;
}
