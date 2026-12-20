# Mitten

A warm daily call for people on chemo.

Mitten phones adults on outpatient chemotherapy once a day during winter. It asks about temperature, side effects, medicines, cold exposure and sick contacts, writes the answers to a journal, and escalates fever and other red flags. A family caregiver follows everything on a web dashboard.

Prototype built for the CodeTheCure Winter Hackathon (category: Patient Experience & Support). It runs on sample data only. It is not a medical device and not HIPAA compliant.

## Why winter

Between infusions, patients are at home with side effects that change from day to day. Winter adds two risks:

- Flu season. A fever after chemotherapy can be the only sign of an infection, and the CDC tells patients: "Call your doctor immediately if you have a temperature of 100.4ºF (38ºC) or higher." ([CDC, Watch Out for Fever](https://www.cdc.gov/cancer-preventing-infections/patients/fever.html))
- Cold. Oxaliplatin and some other drugs cause cold-triggered nerve pain, so cold drinks, cold air and the freezer door become a daily problem. ([MD Anderson, How to cope with cold sensitivity during chemotherapy](https://www.mdanderson.org/cancerwise/2021/04/how-to-cope-with-cold-sensitivity-during-chemotherapy-oxaliplatin-drug.html))

A phone call needs no app, no smartphone and no typing, which suits tired and older patients.

## Try it

- Call the demo line: **+1 (442) 435-4943** (US, English). You play Margaret Chen, a sample patient on day 4 of her first oxaliplatin cycle.
- Open the dashboard: https://mitten-9zgs.onrender.com and watch the call appear under Live call.

Things to say on the call:

| Say | What Mitten does |
|-----|------------------|
| "It's 101." | Reads the number back, then plays the clinic triage message, ends the call and alerts the caregiver |
| "My fingers tingle at the fridge." | Gives keep-warm tips and alerts the caregiver |
| "I forgot my nausea pill." | Notes it in the journal |
| "I have chest pain." | Tells you to hang up and call 911 |

Sample data only. Use made-up details. Mitten never replaces 911.

## What it does

- **Daily check-in call.** Mitten calls at each patient's scheduled time (or when the caregiver presses Call now), confirms it is talking to the right person, follows up on what came up yesterday and fills six check-in topics.
- **Red flags.** A temperature of 100.4 °F or more, bleeding that will not stop or not keeping fluids down ends the check-in. Mitten says why, plays the clinic triage message and raises an urgent alert.
- **Emergencies.** Chest pain, trouble breathing, new confusion, or a fall where the patient cannot get up gets a fixed "hang up and call 911" line, and the call ends.
- **Watch items.** Worsening symptoms, missed medicine, cold tingling that limits daily life and missed calls raise a watch alert for the caregiver.
- **Keep-warm reminders.** Short fixed tips chosen from the answers, such as room-temperature drinks and gloves for the freezer.
- **Caregiver dashboard.** Today's calls, a live transcript, alerts with Mark handled, a journal and 7-day trends per patient, and the call schedule.

## Safety boundaries

- Mitten never diagnoses, never calls a number "fine" and never suggests medicine.
- The rules engine decides escalation from structured answers. The language model only talks and records answers through validated tools.
- A keyword check runs on every patient sentence before the model sees it, so emergency words take the 911 path even if the model misses them.
- Safety lines (911, clinic, "I can't give medical advice") are fixed text, never generated.
- Temperatures and 0 to 10 scores are read back for confirmation before they are saved.
- The first call starts with a disclaimer: Mitten does not replace the care team or 911.
- When the patient says goodbye or asks to hang up, Mitten ends the call with one fixed line.

## How it works

```
Phone ── Twilio Voice + ConversationRelay ── WebSocket (text) ── Mitten server (Node.js, TypeScript)
                                                                  ├─ Emergency keyword check
                                                                  ├─ Call session: check-in topics, tools
                                                                  ├─ Language model: Gemini or DeepSeek
                                                                  ├─ Rules engine: urgent / watch / okay
                                                                  ├─ Scheduler: daily calls and retries
                                                                  └─ REST API + live events for the dashboard
SQLite (rebuilt from sample data on every start)  ·  Dashboard: React + Vite, served by the same server
```

More detail, including the call flow, is in [docs/architecture.md](docs/architecture.md). Every clinical rule and its source is listed in [docs/clinical-sources.md](docs/clinical-sources.md). Watch-level thresholds and the fluids hour window are product rules, not medical guidance.

## Run it locally

Requires Node.js 24 or newer. No keys or phone numbers are needed to see the dashboard with sample data.

```bash
npm ci
npm run build
LLM_PROFILE=mock npm start   # dashboard at http://localhost:3000
```

Checks:

```bash
npm run lint
npm run typecheck
npm test
```

Configuration comes from environment variables. `.env.example` lists every name.

| Variable | What it does |
|----------|--------------|
| `LLM_PROFILE` | `mock` (no key), `dev` (Gemini) or `showcase` (DeepSeek) |
| `GEMINI_API_KEY`, `DEEPSEEK_API_KEY` | Read only by the profile that needs it |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Twilio REST calls and webhook signature checks |
| `TWILIO_PHONE_NUMBER` | The demo line and caller ID |
| `DEMO_PATIENT_PHONE` | Your phone, used as Margaret Chen for Call now |
| `PUBLIC_BASE_URL` | Public URL Twilio calls back to (on Render, the service URL is used when this is unset) |
| `DATABASE_PATH` | SQLite file |
| `SCHEDULER_ENABLED` | `true` turns on daily calls; anything else keeps them off |

## Phone setup

Mitten uses one Twilio number and one real phone:

- `TWILIO_PHONE_NUMBER`: the Twilio number. Callers dial it to reach the demo line, and every outbound call comes from it. In the Twilio Console, set its "A call comes in" webhook to `POST <service URL>/twilio/voice/inbound`.
- `DEMO_PATIENT_PHONE`: your own phone. Mitten treats it as the demo patient Margaret Chen, and Call now on the dashboard dials it. Calls to a phone outside the US need that country enabled in Twilio's Voice Geographic Permissions and are billed at international rates.

On a red flag the clinic triage line is a message played in the same call, and caregiver alert calls are recorded on the dashboard without being dialled. The other seeded people keep fictional numbers and are never called.

## Known limits

- Prototype on sample data. It is not HIPAA compliant. A clinic deployment would need telephony and hosting covered by a business associate agreement, staff accounts and an audit log, and clinician review of every rule.
- English only, US patients, temperatures in Fahrenheit.
- Caregiver alerts are voice calls. SMS is off, because US text messages need A2P 10DLC or toll-free registration.
- The database is rebuilt from sample data on every restart, so calls made since the last restart are lost.

## License

See [LICENSE](LICENSE).
