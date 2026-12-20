# Mitten

A daily phone check-in for adults on outpatient chemotherapy at home in winter, with fever and red-flag escalation and a caregiver dashboard.

Prototype built for the CodeTheCure Winter Hackathon. It runs on sample data only; it is not a medical device and not HIPAA compliant.

## Layout

| Path | What it holds |
|------|---------------|
| `server/` | Call server (Node.js, TypeScript): HTTP, voice relay, rules engine, scheduler |
| `web/` | Caregiver dashboard (Vite, React) |
| `docs/DESIGN.md` | Binding design |
| `docs/MASTER_PLAN.md` | Phase order |

## Development

Requires Node.js 24 or newer.

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm run dev -w server   # http://localhost:3000/health
```

Configuration comes from environment variables; `.env.example` lists the names.

## Phone setup

Mitten uses one Twilio number and one real phone:

- `TWILIO_PHONE_NUMBER`: the Twilio number. Callers dial it to reach the demo line, and every outbound call comes from it. In the Twilio Console, set its "A call comes in" webhook to `POST <service URL>/twilio/voice/inbound`.
- `DEMO_PATIENT_PHONE`: your own phone. Mitten treats it as the demo patient Margaret Chen, and "Call now" on the dashboard dials it. Calls to a phone outside the US need that country enabled in Twilio's Voice Geographic Permissions and are billed at international rates.

On a red flag the clinic triage line is a message played in the same call, and caregiver alert calls are recorded on the dashboard without being dialled. The other seeded people keep fictional numbers and are never called.
