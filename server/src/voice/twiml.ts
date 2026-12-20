import type { AppConfig } from '../config/config.js';

export function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>';

function attrs(values: Record<string, string | null | undefined>): string {
  return Object.entries(values)
    .filter((entry): entry is [string, string] => entry[1] !== null && entry[1] !== undefined && entry[1] !== '')
    .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
    .join('');
}

export function conversationRelayTwiml(input: {
  wsUrl: string; actionUrl: string; welcomeGreeting: string; greetingInterruptible: boolean;
  params: Record<string, string>; voice: AppConfig['voice']; hints: string[];
}): string {
  const relay = attrs({
    url: input.wsUrl,
    welcomeGreeting: input.welcomeGreeting,
    welcomeGreetingInterruptible: input.greetingInterruptible ? 'any' : 'none',
    language: input.voice.language,
    ttsProvider: input.voice.ttsProvider,
    voice: input.voice.voice,
    transcriptionProvider: input.voice.transcriptionProvider,
    hints: input.hints.join(','),
  });
  const params = Object.entries(input.params).map(([name, value]) => `<Parameter${attrs({ name, value })}/>`).join('');
  return `${XML_HEAD}<Response><Connect${attrs({ action: input.actionUrl })}><ConversationRelay${relay}>${params}</ConversationRelay></Connect></Response>`;
}

export function dialTwiml(to: string, callerId: string): string {
  return `${XML_HEAD}<Response><Dial${attrs({ callerId })}>${escapeXml(to)}</Dial></Response>`;
}

export function hangupTwiml(sayFirst?: string): string {
  const say = sayFirst ? `<Say>${escapeXml(sayFirst)}</Say>` : '';
  return `${XML_HEAD}<Response>${say}<Hangup/></Response>`;
}

export function sayTwiml(text: string, loop: number): string {
  return `${XML_HEAD}<Response><Say${attrs({ loop: String(loop) })}>${escapeXml(text)}</Say></Response>`;
}
