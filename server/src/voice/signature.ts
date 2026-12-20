import twilio from 'twilio';

/** Checks Twilio's X-Twilio-Signature against the exact URL Twilio requested. */
export function isValidTwilioRequest(authToken: string, signature: string | undefined, url: string, params: Record<string, string>): boolean {
  if (!signature) return false;
  return twilio.validateRequest(authToken, signature, url, params);
}
