// Unit tests never reach a provider: any fetch to a host other than localhost fails.
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
    return Promise.reject(new Error(`Network access to ${url.hostname} is blocked in tests`));
  }
  return realFetch(input, init);
}) as typeof fetch;
