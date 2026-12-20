// Sends one check-in turn through the profile in LLM_PROFILE and prints what comes back.
// Usage: LLM_PROFILE=dev npm run llm:smoke -w server [-- --save-sse <path>] [--yes-paid]
import { readFileSync, writeFileSync } from 'node:fs';
import { parseAppConfig } from '../src/config/config.js';
import { createLlmAdapter, LLM_PROFILES, type LlmProfileName } from '../src/llm/select.js';
import { CHECK_IN_TOOLS } from '../src/llm/tools.js';

const args = process.argv.slice(2);
const profile = (process.env.LLM_PROFILE ?? 'dev') as LlmProfileName;
if (!LLM_PROFILES.includes(profile)) throw new Error(`LLM_PROFILE must be one of ${LLM_PROFILES.join(', ')}`);
if (profile === 'showcase' && !args.includes('--yes-paid')) {
  console.error('The showcase profile is a paid provider. Re-run with --yes-paid once the owner has approved the spend.');
  process.exit(1);
}
const savePath = args.includes('--save-sse') ? args[args.indexOf('--save-sse') + 1] : undefined;

const config = parseAppConfig(JSON.parse(readFileSync(new URL('../fixtures/config.json', import.meta.url), 'utf8')));
const captured: string[] = [];
const recordingFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (!savePath || !response.body) return response;
  const [mine, theirs] = response.body.tee();
  void new Response(mine).text().then((text) => captured.push(text));
  return new Response(theirs, { status: response.status, headers: response.headers });
};

const adapter = createLlmAdapter(profile, config, process.env, { fetchImpl: recordingFetch });
console.log(`Adapter: ${adapter.name}`);
for await (const event of adapter.streamTurn({
  messages: [
    { role: 'system', content: 'You are Mitten, a phone check-in assistant. Record every answer with the tools. For numbers, use patient_confirmed false first.' },
    { role: 'user', content: 'My temperature is 99.1 this morning.' },
  ],
  tools: CHECK_IN_TOOLS,
})) {
  if (event.type === 'text') console.log(`text: ${event.delta}`);
  if (event.type === 'tool_call') console.log(`tool_call: ${event.call.name} ${event.call.argumentsJson}`);
  if (event.type === 'done') console.log(`done: firstTokenMs=${event.firstTokenMs} usage=${JSON.stringify(event.usage)}`);
}
if (savePath) {
  await new Promise((resolve) => setTimeout(resolve, 50));
  writeFileSync(savePath, captured.join('').replace(/"id":"[^"]*"/g, '"id":"redacted"'));
  console.log(`Saved the raw stream to ${savePath}`);
}
