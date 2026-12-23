# Changelog

All notable changes to this project are recorded here.

## Unreleased

### Added

- Docs: submission drafts in `docs/submission/`: the 300-word abstract, the demo video script and the Devpost text.
- Docs: README with the demo line, safety boundaries, quick start and known limits, and `docs/architecture.md` with the call flow, conversation control and rules engine.
- Calls: a fall where the patient cannot get up, or hit their head, takes the 911 path (fixed line, end of call, caregiver alert), citing the National Institute on Aging.
- Agent workflow: rules, workspace, Git policy checks, secret scan and CI.
- Server and web npm workspaces with a `/health` endpoint, linted, type-checked, tested and built in CI.
- Rules engine that grades a check-in as emergency, red, yellow or green from structured answers, with config thresholds and a cited source for every clinical rule.
- SQLite schema, repositories, zoned-time helpers and a validated configuration file.
- Five seeded sample patients with a week of check-in history, rebuilt from fixtures on every server start.
- LLM layer: one streaming adapter for the OpenAI-compatible Gemini and DeepSeek endpoints, a scripted mock adapter, the check-in tool schema and `LLM_PROFILE` selection.
- Check-in building blocks: slot tracking, tool-call validation, an emergency keyword guard, fixed safety lines, keep-warm reminders, call summaries and the system prompt.
- Check-in call session that reads numbers back before storing them, runs the rules after every answer, refuses to finish with questions left, and escalates to the clinic triage line or the 911 script with a caregiver alert.
- Phone calls over Twilio ConversationRelay: inbound demo line, outbound check-ins and Call now for seeded numbers only, transfer to the triage line on a red flag, hang-up after the 911 line, and caregiver alert calls with a cooldown.
- Scheduler for daily check-in calls at each patient's local time, with a retry after the care plan's delay and one yellow alert after the patient's number of missed calls in a row; off unless `SCHEDULER_ENABLED=true`.
- Dashboard API: read models for every screen, alert handling, schedule editing, a live Server-Sent Events stream and static serving of the built dashboard.
- Dashboard shell and live overview: sidebar and phone tab bar, the Mitten design system, and an overview that updates from the live stream.
- Dashboard screens: live call, alerts with Done, patients, journal, trends, call schedule editing, call detail, Call now and the public Try it page.
- Render hosting: a root `start` script, Node 24 pinned in `.node-version`, and Twilio webhook URLs that fall back to the Render service URL when `PUBLIC_BASE_URL` is unset.
- LLM benchmark: 20 scripted check-in probes, a runner that records time to first token and correct tool calls per provider, and the rule that picks the showcase provider (`npm run bench -w server`).

### Changed

- Sample data: the demo patient is now Gloria Bennett, with her son Marcus Bennett as caregiver and a new cartoon face for each; her age, treatment and history stay the same.
- Phone setup uses one Twilio number (`TWILIO_PHONE_NUMBER`) and the owner's phone as the demo patient (`DEMO_PATIENT_PHONE`): a red flag plays the clinic triage-line message in the same call instead of dialling a second number, and the triage-line webhook is removed.

### Removed

- Two generated SQLite side files with sample data are no longer tracked; the server creates its data folder on start.
- LLM: the DeepSeek profile and the provider benchmark; every call uses Gemini on its free tier, and `DEEPSEEK_API_KEY` is no longer read.

### Fixed

- A model request that is slow or refused is sent once more and the first answer wins, so one stalled request no longer ends the patient's call. The limit for a whole reply is now 12 seconds instead of 8.
- When Gemini records two answers in one reply, both are saved; before, the second was glued onto the first and both were lost.
- Calls: Mitten ends the call right after its closing line. It used to wait for every word said during the whole call, so a long call stayed open for over a minute after the goodbye.
- Calls: when the patient says goodbye or asks to hang up or end the call, Mitten says one fixed closing line and ends the call, instead of asking the model again; the model is also told it cannot call anyone, so it no longer offers to call for help.
- Dashboard: the live call page shows "No call right now" when no call is running, instead of a blank page.
- Dashboard: the try page, alert legend and live call screen say that Mitten alerts family and plays the clinic line message, matching what the one-number demo does.
- Dashboard: transcripts no longer repeat each stored answer, seeded answers follow the patient line that gave them, today's calls are in time order, open alerts list urgent first, alert notes use the same wording on every screen, and call summaries no longer say both "tingling" and "no cold tingling".
