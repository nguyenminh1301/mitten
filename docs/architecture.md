# Architecture

Mitten is one Node.js service. It answers Twilio's voice webhooks, runs each call over a ConversationRelay WebSocket, stores everything in SQLite and serves the caregiver dashboard.

```mermaid
flowchart LR
  phone[Patient's phone] -->|voice| twilio[Twilio Voice + ConversationRelay]
  twilio -->|webhooks| http[HTTP routes]
  twilio <-->|WebSocket, text| relay[Relay socket]
  subgraph server[Mitten server]
    http
    relay --> guard[Emergency keyword check]
    guard --> session[Call session]
    session <-->|streaming, tools| llm[Language model adapter: Gemini, DeepSeek or mock]
    session --> rules[Rules engine]
    rules --> actions[Clinic message, 911 line, caregiver alert]
    scheduler[Scheduler] --> twilio
    api[REST API + live events]
  end
  session --> db[(SQLite)]
  api --> db
  dashboard[Caregiver dashboard, React + Vite] --> api
```

## Call flow

A check-in takes two to three minutes:

1. Greeting, and a check that Mitten is talking to the right person. The first call, and every call to the demo line, starts with the disclaimer that Mitten does not replace the care team or 911.
2. A follow-up on what was left open after the previous call.
3. Temperature today, in Fahrenheit. "I didn't take it" is a valid answer.
4. Symptoms, each with a 0 to 10 score and whether it is better, the same or worse.
5. Medicines taken as planned or not.
6. Cold: tingling or pain with cold, time outdoors, whether home is warm enough.
7. Sick contacts at home.
8. Keep-warm reminders chosen from the answers, a read-back of what was saved, and goodbye.

At any point:

- A red rule stops the check-in. Mitten says why, plays the clinic triage message, ends the call and raises an urgent alert.
- An emergency (by rule or by keyword) gets the fixed "hang up and call 911" line, ends the call and raises an emergency alert.
- When the patient says goodbye or asks to hang up, Mitten says one fixed line and ends the call.

## Conversation control

The server, not the model, keeps track of the check-in:

- Before each model turn the server sends the system prompt with the safety rules, the patient's context, yesterday's open items and the list of topics still empty.
- The model changes state only through tools: `record_identity`, `record_temperature`, `record_symptom`, `record_medication`, `record_cold_exposure`, `record_sick_contacts`, `record_note`, `decline_medical_advice` and `finish_call`.
- The server validates every tool call (ranges, units, allowed values), stores it, runs the rules engine and returns the result to the model.
- A temperature or a 0 to 10 score is read back to the patient by the server before it is saved.
- `finish_call` is refused while topics are still empty; the server returns the missing ones.
- After the call, a summary pass writes the journal entry and the open items for tomorrow.

## Rules engine

The rules are pure functions, `(observations, history, config) → { level, ruleIds, reasons }`, with every threshold in `server/fixtures/config.json`. Levels are emergency, red, yellow and green; the dashboard shows them as 911, urgent, watch and okay. [clinical-sources.md](clinical-sources.md) lists each rule with its source. The rules have the most tests in the codebase (`server/test/rules`).

## Language models

One OpenAI-compatible adapter serves both providers; the profile picks the base URL, model and key name.

| Profile | Provider | Use |
|---------|----------|-----|
| `mock` | Scripted replies | Tests and running without keys |
| `dev` | Gemini | Development and test calls |
| `showcase` | DeepSeek | Video recording and the judging window, if the benchmark allows it |

`npm run bench -w server -- --profile dev` runs the same scripted conversations through a provider and reports time to first token and the share of correct tool calls.

## Data

SQLite holds patients, caregivers, care plans, calls, transcript turns, observations, alerts and caregiver notifications. The database is rebuilt from the files in `server/fixtures/` on every start, so the demo always opens on the same sample week.
