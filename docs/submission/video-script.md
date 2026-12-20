# Demo video script

Limit: 3:00. Each beat is planned 5 seconds shorter than its slot in the design, which leaves 25 seconds of slack.

Cast: an English-speaking friend plays Margaret Chen, 58, day 4 of her first oxaliplatin cycle. Margaret's phone is the owner's phone (`DEMO_PATIENT_PHONE`); the screen recording shows that phone next to the deployed dashboard. The LLM profile is the one chosen from the benchmark.

Mitten's own words are whatever it says live. The fixed lines are known in advance from `server/src/call/scripts.ts`.

| # | Time | Screen | Audio / on-screen text |
|---|------|--------|------------------------|
| 1 | 0:00–0:15 | Title card, then a photo-free slide with two cited lines | Voice-over: "Between chemo infusions, patients are home alone. In winter, a fever can mean a dangerous infection, and drugs like oxaliplatin make cold painful." On screen: "Fever of 100.4 °F or more: call your doctor immediately (CDC)" and "Oxaliplatin: extreme sensitivity to cold (MD Anderson)". |
| 2 | 0:15–1:10 | Dashboard Overview, press **Call now** on Margaret; split screen with the phone ringing; switch to **Live call** | Routine call. Mitten greets and confirms Margaret. Mitten follows up on yesterday's tingling. Margaret: "It's a bit better, maybe a 4." Mitten reads the 4 back; Margaret: "Yes." Temperature: "98.9." Medicines: "I took them." Cold: "My fingers tingle when I open the freezer." Sick contacts: "No one's sick." Mitten gives a keep-warm tip and says goodbye. Dashboard: check-in topics tick off live; the journal entry appears. |
| 3 | 1:10–1:50 | **Call now** again, Live call, then **Alerts** | Red flag. Margaret: "I feel hot and shivery. I just took it, it's 101." Mitten reads 101 back; Margaret: "Yes." Mitten stops, explains and plays the clinic triage message, then the call ends. Dashboard: the urgent alert "Fever 101 °F" appears with the caregiver alert to Daniel. Press **Mark handled**. |
| 4 | 1:50–2:20 | Architecture diagram from `docs/architecture.md`, then the test run in a terminal, then the safety list from the README | Voice-over: "The language model only talks and records answers through checked tools. A rules engine with cited thresholds decides when to escalate, and a keyword check on every sentence catches emergencies like chest pain or a fall." On screen: `npm test` passing. |
| 5 | 2:20–2:35 | Try page | Voice-over: "Call the demo line and be Margaret. Try saying: It's 101. My fingers tingle at the fridge. I have chest pain." On screen: the demo number, the dashboard link, "Sample data only. Mitten never replaces 911." |

## Before recording

- Restart the service on Render so the dashboard opens on the seeded week.
- Check that no phone number other than the demo line is readable on screen; the dashboard masks patient numbers.
- Do one rehearsal take of beat 2 and time it.

## After export

- Duration at most 3:00 on the exported file.
- Every beat is present; captions spell "Mitten" and "oxaliplatin" correctly.
