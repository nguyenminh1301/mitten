import twilio from 'twilio';

export interface PlaceCallInput { to: string; from: string; url: string; statusCallback: string; timeoutSeconds: number }
export type TwimlCallInput = Omit<PlaceCallInput, 'url'> & { twiml: string };
export interface TelephonyClient {
  placeCall(input: PlaceCallInput): Promise<{ sid: string }>;
  placeTwimlCall(input: TwimlCallInput): Promise<{ sid: string }>;
}

/** Twilio's limit on inline TwiML in a Call create request. */
export const MAX_INLINE_TWIML = 4000;
const STATUS_EVENTS = ['initiated', 'ringing', 'answered', 'completed'];

export function createTwilioClient(env: NodeJS.ProcessEnv): TelephonyClient {
  let client: ReturnType<typeof twilio> | null = null;
  const get = () => {
    if (!client) {
      const sid = env.TWILIO_ACCOUNT_SID?.trim();
      const token = env.TWILIO_AUTH_TOKEN?.trim();
      if (!sid || !token) throw new Error('Missing TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN');
      client = twilio(sid, token);
    }
    return client;
  };
  return {
    async placeCall(input) {
      const call = await get().calls.create({
        to: input.to, from: input.from, url: input.url, statusCallback: input.statusCallback,
        statusCallbackEvent: STATUS_EVENTS, timeout: input.timeoutSeconds,
      });
      return { sid: call.sid };
    },
    async placeTwimlCall(input) {
      if (input.twiml.length > MAX_INLINE_TWIML) throw new Error(`TwiML is ${input.twiml.length} characters, over the ${MAX_INLINE_TWIML} limit`);
      const call = await get().calls.create({
        to: input.to, from: input.from, twiml: input.twiml, statusCallback: input.statusCallback,
        statusCallbackEvent: STATUS_EVENTS, timeout: input.timeoutSeconds,
      });
      return { sid: call.sid };
    },
  };
}

/** Records calls instead of placing them; `failNext` makes the next call throw. */
export function createFakeTelephony(): TelephonyClient & { calls: Array<PlaceCallInput | TwimlCallInput>; failNext: boolean } {
  let n = 0;
  const fake = {
    calls: [] as Array<PlaceCallInput | TwimlCallInput>,
    failNext: false,
    placeCall(input: PlaceCallInput) {
      return fake.record(input);
    },
    placeTwimlCall(input: TwimlCallInput) {
      if (input.twiml.length > MAX_INLINE_TWIML) return Promise.reject(new Error('TwiML over the limit'));
      return fake.record(input);
    },
    record(input: PlaceCallInput | TwimlCallInput) {
      if (fake.failNext) {
        fake.failNext = false;
        return Promise.reject(new Error('fake telephony failure'));
      }
      fake.calls.push(input);
      n += 1;
      return Promise.resolve({ sid: `CA${String(n).padStart(32, '0')}` });
    },
  };
  return fake;
}
