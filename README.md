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
