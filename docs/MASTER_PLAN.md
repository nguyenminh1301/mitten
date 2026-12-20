# Mitten - Master Plan

Spec: `docs/DESIGN.md` (binding). Phases run in order; Due is left empty on purpose (owner's rule: no fixed dates). Each phase gets a detailed plan in `.workspace/plans/phase-NN-<name>_plan.md`, written with `superpowers:writing-plans` when the phase starts.

Hard external dates (from the hackathon schedule, not plan dates): build period opens 2026-12-19 12:00 Asia/Saigon; submission closes 2027-01-06 12:00 Asia/Saigon; the demo must stay up until judging ends 2027-01-11 05:00 Asia/Saigon.

Before the build period (no repo, no code): design approved, UI design system and every screen approved (Claude Design), 300-word abstract drafted.

| Phase | Name | Due | Done when |
|-------|------|-----|-----------|
| 00 | setup | | New repo created inside the build period from the owner's agent kit (`SETUP.md`), `develop` branch, DESIGN.md and this plan copied in, CI runs lint + typecheck + tests on an empty Node/TS server and an empty Vite app |
| 01 | rules-engine | | Pure `evaluate(observations, history, config)` returns red / emergency / yellow / green with rule ids and reasons; every rule and every threshold edge from DESIGN.md 3.3 and section 8 has a unit test; thresholds come only from config |
| 02 | data-and-seed | | SQLite schema from DESIGN.md 3.5; fixtures for 5 sample patients × 7 days of history; database rebuilt from fixtures on every boot; repository functions tested |
| 03 | llm-adapter | | `LlmAdapter` interface with gemini, deepseek and mock adapters selected by `LLM_PROFILE`; tool schema for all `record_*` tools and `finish_call`; mock adapter replays scripted conversations in tests |
| 04 | call-session | | Session state with slot tracker, server-side validation of every tool call, rules run after each write, `finish_call` refused while required slots are empty, emergency keyword guard on every utterance, number read-back before writing temperature and severity; end-to-end session tests run on the mock adapter with no network |
| 05 | twilio-voice | | ConversationRelay WebSocket endpoint, inbound demo line bound to the demo persona, outbound "Call now", clinic triage-line message in the same call on red, "call 911 now" script and hang-up on emergency, caregiver alert call, fixed safety lines; verified with real calls between the owner's Twilio numbers in Dev Phone |
| 06 | scheduler | | Daily calls at each patient's configured time, retry after the configured delay, configured number of misses raises yellow; tested with a fake clock |
| 07 | dashboard | | Approved screens built in React + Vite from the approved design system; REST + SSE live updates; patient overview, journal, trends (°F), alerts with Mark handled, schedule editing, Call now (seeded numbers only), call detail with transcript, judges' "try it" view; served by the call server |
| 08 | llm-benchmark | | Same scripted conversations run through Gemini and DeepSeek; time to first token and correct-tool-call rate recorded in the repo; showcase provider chosen (DeepSeek spend asked first) |
| 09 | deploy | | One Render free web service, seed on boot, `/health` with an external keep-alive ping, Twilio webhooks pointed at it, a full call works against the deployed URL |
| 10 | submission | | README (setup, architecture, safety boundaries, sources, "prototype on sample data, not HIPAA", SMS needs A2P), video recorded per DESIGN.md 6 (max 3 min), abstract final (max 300 words), Devpost page states Gemini and DeepSeek as the product's LLMs, name re-checked on Devpost, submitted before the deadline |
| 11 | judging-window | | Paid Render instance switched on with owner's credit (asked first), demo line and dashboard checked daily until judging ends, then switched back |

## Order notes

- 01 to 04 need no Twilio and no paid API: they run on the mock adapter, so most logic is done and tested before the first real call.
- 07 can start in parallel with 04 once 02's data shapes exist, since the screens are already designed.
- 08 must finish before the video in 10.
