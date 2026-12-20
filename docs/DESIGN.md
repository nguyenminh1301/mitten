# Mitten - Design

This is the binding design. Agents stop and ask the owner before going against it.

Status: approved by the owner on 2026-12-13. Remaining open questions are listed in section 8.

## 1. Goal

A phone voice agent that checks in every day on adults receiving outpatient chemotherapy at home during winter, records how they are doing, and escalates fever and other red flags to the clinic triage line and the family caregiver, with a dashboard for the caregiver.

Built for the CodeTheCure Winter Hackathon, category 1 "Patient Experience & Support":

> Build a project that addresses a challenge faced by cancer patients during the winter months. Your solution should help patients stay safe, comfortable, or feel supported while navigating treatment-related side effects and colder weather.

### 1.1 The problem, in one paragraph

Between infusions, chemotherapy patients are home alone with side effects that change day to day. Winter adds two specific dangers. First, it is flu and respiratory virus season, and a fever while white blood cell counts are low after chemo (febrile neutropenia) is a medical emergency that needs a call to the oncology team right away. Second, some drugs, oxaliplatin above all, cause cold-triggered nerve pain, so cold air, cold drinks and cold surfaces become a daily hazard. Patients under-report, forget medication when exhausted, and wait too long to call. A short daily phone call needs no app, no smartphone skills and no typing, which suits tired and older patients.

### 1.2 Who it serves

- **Patient:** adult in the United States receiving outpatient chemotherapy, at home between infusions, in winter. Calls are in English from a US Twilio number.
- **Caregiver:** a family member who uses the dashboard. Alert calls to caregivers are recorded on the dashboard; in the demo they are not dialled, because the demo uses one phone number (see 2026-12-20).
- **Clinic:** represented in the demo by a triage-line message played in the same call; no second number.

All patients, caregivers and clinics are sample data. No real patient data is collected, stored or used.

## 2. Scope

### 2.1 In (MVP)

- **Outbound daily check-in call** at a scheduled time per patient, plus a "Call now" button.
- **Inbound demo line:** anyone (judges) who calls the public demo number talks to the agent as a seeded sample patient with call history, so the agent has "yesterday" to follow up on.
- **Hybrid conversation control:** the server tracks which check-in slots are still empty; the LLM talks naturally and fills slots through tools; the rules engine runs after every slot write.
- **Check-in slots:** identity confirmed, temperature, symptoms with 0-10 severity and trend, medication taken, cold exposure and cold-triggered tingling, sick contacts, free note.
- **Memory:** the agent opens with a follow-up on the previous call ("Yesterday you mentioned nausea, how is it today?").
- **Rules engine:** pure functions, thresholds from config, three levels (red, yellow, green). Every rule cites its clinical source.
- **Red flag action:** the agent stops the check-in, says plainly why, hands the call to the clinic triage line (in the demo, a message played in the same call), and records a caregiver alert call on the dashboard.
- **Emergency action:** chest pain, trouble breathing, new confusion, or a fall where the patient cannot get up or hit their head (by rule or emergency keyword): the agent tells the patient in fixed words to hang up and call 911 now, ends the call, and places the caregiver alert call. It does not transfer to the clinic and does not call 911 itself.
- **Yellow action:** automated alert call to the caregiver and a dashboard alert.
- **Missed calls:** retry after a configurable delay; a configurable number of misses becomes yellow.
- **Keep-warm guidance:** short, non-medical comfort reminders chosen from the patient's answers (for example gloves and warm drinks for cold-triggered tingling). Fixed wording, reviewed in advance, not generated freely.
- **Call summary:** structured record and short summary saved to the patient's journal after each call.
- **Caregiver dashboard (English):** patient overview, daily journal, symptom and temperature trend, alerts with "Mark handled", call schedule editing, "Call now", call detail with transcript.

### 2.2 Out

- Diagnosis, treatment advice, dose changes. The agent records and directs to the care team or 911, nothing more.
- Real patient data, EHR integration, clinician-facing workflows.
- Any claim of HIPAA compliance. The README states this is a prototype on sample data and what production would need.
- Multi-language calls, mobile app, user accounts and multi-tenant auth.
- Judges entering a phone number to be called (outbound to arbitrary numbers).

### 2.3 Safety boundaries (binding)

- The agent never diagnoses, never interprets a number as "fine", never suggests medication.
- The decision to escalate is made by the rules engine on structured data, never by the LLM's judgment.
- Emergency words (for example "can't breathe", "chest pain", "passing out", "can't get up", "hit my head") trigger the red path from a keyword guard that runs on every patient utterance, independent of the LLM.
- When in doubt the agent tells the patient to contact their care team.
- Safety lines (the red-flag script, "I can't give medical advice, please contact your care team") are fixed text, never generated by the LLM.
- Numbers heard by speech recognition (temperature, 0-10 severity) are read back to the patient for confirmation before the slot is written.
- Disclaimer read at the start of the first call and shown on the dashboard: this service does not replace the care team or 911.

## 3. Architecture

```
Twilio number ─(voice)─> ConversationRelay ─(WebSocket, text)─> Call server (Node.js + TypeScript)
                                                                 ├─ Session: per-call state, slot tracker
                                                                 ├─ Emergency keyword guard (every utterance)
                                                                 ├─ LLM adapter: gemini | deepseek | mock
                                                                 ├─ Tools: record_* → validate → store → rules
                                                                 ├─ Rules engine: config thresholds → red / yellow / green
                                                                 ├─ Actions: clinic triage message or 911 line, caregiver alert
                                                                 ├─ Scheduler: daily calls, retries on no-answer
                                                                 └─ HTTP: REST API + SSE for the dashboard, static dashboard build
SQLite: sample patients, care plans, calls, turns, observations, alerts, notification log, config
Dashboard (React + Vite, served by the same server)
```

### 3.1 Call flow (target 2-3 minutes)

```
Greeting + confirm right person (+ first-call disclaimer)
→ Follow-up on the previous call's open items
→ Temperature today (°F, the patient's unit; "didn't measure" is a valid answer)
→ Symptoms: present or not, 0-10, better/same/worse than yesterday
→ Medication: taken as planned or not
→ Cold: tingling or pain with cold, time outdoors, home warm enough
→ Sick contacts at home
→ Keep-warm reminder chosen from the answers
→ Read-back summary, goodbye
(At any step: red rule → stop, explain, clinic triage message; emergency → fixed 911 line; both end the call and raise a caregiver alert. Saying goodbye ends the call.)
```

### 3.2 Conversation control (hybrid)

- Each turn the server sends the LLM: system prompt with safety rules, the patient's context and previous-call open items, and the list of empty slots.
- The LLM may only change state through tools: `record_temperature`, `record_symptom`, `record_medication`, `record_cold_exposure`, `record_sick_contacts`, `record_note`, `record_identity` (right person or not), `decline_medical_advice` (plays the fixed "I can't give medical advice" line), `finish_call`.
- The server validates every tool call (ranges, units, enums), stores it, runs the rules engine, and returns the result to the LLM.
- If the LLM tries to finish with required slots empty, the server refuses and returns the missing slots.
- After the call, one structured summary pass writes the journal entry and the open items for tomorrow.

### 3.3 Rules engine

- Pure, synchronous functions: `(observations, history, config) → { level, ruleIds, reasons }`.
- Thresholds live in config and can be changed without code changes. Starting values (proposed, each with a cited source in the repo):
  - **Emergency (911 path):** trouble breathing; chest pain; new confusion; a fall where the patient cannot get up or hit their head (keyword guard).
  - **Red:** temperature at or above 100.4 °F (38.0 °C); bleeding that won't stop; unable to keep fluids down for a configured number of hours (the hour count is a product heuristic set in config, not medical guidance; no source gives a window).
  - **Yellow:** a symptom worse than the previous call by a configured margin or above a configured severity; medication missed on a configured number of consecutive days; cold-triggered tingling that limits daily activities; a configured number of missed calls in a row.
  - **Green:** everything else, journal only.
- Unit tests cover every rule and every threshold edge. This is the most-tested part of the codebase.

### 3.4 LLM providers

- One `LlmAdapter` interface; providers chosen by config, no code change. Gemini and DeepSeek share one OpenAI-compatible adapter (base URL, model and key name come from the profile).
- `LLM_PROFILE=dev` uses Gemini (free key) for almost all work; `LLM_PROFILE=showcase` uses DeepSeek for video recording and the judging deployment, if the latency check below allows it.
- A `mock` adapter replays scripted tool calls so tests and rule checks cost nothing.
- Before choosing the showcase provider, run the same scripted conversations through both and compare time to first token and correct-tool-call rate.

### 3.5 Data model (SQLite)

| Table | Holds |
|-------|-------|
| patients | sample patient, phone, time zone, regimen tags (for example `oxaliplatin`), demo persona flag |
| caregivers | name, phone, linked patient |
| care_plans | call time, retry policy, medications to confirm |
| calls | direction, status, start/end, outcome, level |
| turns | transcript lines per call |
| observations | slot values per call (typed, with unit) |
| alerts | level, rule ids, reasons, handled by/at |
| notifications | channel (voice, sms), to, message, status |
| config | thresholds and timings |

The database is seeded from fixture files on every boot, so a wiped disk only loses calls made since the last restart.

### 3.6 External services

| Service | Use | Cost |
|---------|-----|------|
| Twilio Voice + ConversationRelay | calls, speech-to-text, text-to-speech | per minute, owner's upgraded account |
| Twilio Voice (outbound) | "Call now" and scheduled check-ins to the demo patient's phone | per minute; international rates when that phone is outside the US |
| Twilio Messaging | optional SMS channel, off by default | needs US A2P 10DLC or toll-free verification, not done for the hackathon |
| Gemini API | default LLM | free tier, rate limited |
| DeepSeek API | showcase LLM | paid, approval per use |
| Render | hosting | Starter instance on the owner's credit |

## 4. Decisions

| Date | Decision | Why |
|------|----------|-----|
| 2026-12-13 | Category: Patient Experience & Support | Owner's choice |
| 2026-12-13 | Calls and dashboard 100% English, US sample patients, US Twilio numbers | Owner's choice; judges read English |
| 2026-12-13 | Target group: adults on outpatient chemotherapy | Owner's choice; sharp, well-sourced red-flag rules |
| 2026-12-13 | Red flag: transfer to clinic triage line plus caregiver alert | Owner's choice; matches US standard of calling the oncology team for fever |
| 2026-12-13 | Dashboard actions: mark alert handled, change call time, Call now | Owner's choice |
| 2026-12-13 | All thresholds and timings are config, not code; plan phases carry no fixed dates | Owner's rule |
| 2026-12-13 | Hybrid control: server-tracked slots, LLM fills them via tools, rules decide escalation | Owner's choice |
| 2026-12-13 | Gemini by default, DeepSeek only for video and judging deployment | Owner's choice |
| 2026-12-13 | Judges call in to a public demo number; no outbound to entered numbers | Owner's choice; no abuse or international cost risk |
| 2026-12-13 | Host on Render | Owner's choice |
| 2026-12-13 | New repository created inside the build period; no code copied from WarmCall or Porchlight | Build period starts at submission open; keeps the entry clearly original and separate from the Cosmo Hacks entry |
| 2026-12-13 | Submit as an individual student, not under yeumedevs | Rules exclude companies and professional organizations |
| 2026-12-13 | Temperature asked and stored in °F, converted to °C internally | US patients use Fahrenheit |
| 2026-12-13 | Dashboard served by the call server, one Render service | Lowest hosting cost |
| 2026-12-13 | Hosting: local + tunnel while developing; Render free tier with seed-on-boot and keep-alive while building; paid instance (Render credit) only for the judging window, asked separately | Owner has credit but wants to save |
| 2026-12-13 | Dashboard has no login; "Call now" dials only seeded demo numbers | Judges open it directly; no way to call arbitrary numbers |
| 2026-12-13 | Default tracked symptoms: fever, nausea/vomiting, fatigue, diarrhea, mouth sores, cold-triggered tingling | Common chemo side effects plus the winter-specific one |
| 2026-12-13 | Chest pain and trouble breathing → "call 911 now" and end the call; fever and other red rules → clinic transfer | US standard: those two are emergencies; a clinic transfer only loses time |
| 2026-12-14 | New confusion joins the 911 path with chest pain and trouble breathing | Owner's choice; ACS lists "New or worse confusion" under call 911 or go to the ER |
| 2026-12-13 | Video: an English-speaking friend plays the patient; patient and caregiver phones are the owner's US Twilio numbers answered in Twilio Dev Phone on screen | Real voice, calls visible on screen, no US handset or international charges |
| 2026-12-13 | Devpost page states that the product uses Gemini and DeepSeek as its LLMs; the repo still carries no AI authorship credit | The LLM is part of the product; no conflict with the owner's no-AI-attribution rule |
| 2026-12-13 | Product name: Mitten (was Mitten); tagline "Mitten — a warm daily call for people on chemo" | Owner's choice; warm, easy to say on a call, ties to the glove reminder for cold sensitivity |
| 2026-12-13 | Clinical sources as listed in section 8 | Judges include the OncoLink team; every rule must be sourced |
| 2026-12-13 | Caregiver alerts by automated voice call; SMS kept as an optional channel, off by default, documented as needing A2P registration | Unregistered US SMS is blocked; A2P approval is slow and uncertain for a hackathon |
| 2026-12-14 | Seed data: 5 sample patients (the people on the approved dashboard screens), 7 days of history each plus today | Owner's choice; matches the web design (was 3) |
| 2026-12-13 | Check-in tools add `record_identity` and `decline_medical_advice` | Wrong-person handling and the no-advice line go through tools the server checks |
| 2026-12-20 | One Twilio number (`TWILIO_PHONE_NUMBER`) plus the owner's own phone as the demo patient (`DEMO_PATIENT_PHONE`); the clinic triage line is a message in the same call and caregiver alert calls are recorded, not dialled. Replaces the 2026-12-13 rows on the triage number, caregiver voice alerts and Dev Phone | Owner's choice: setup with four numbers was too complex; same pattern as the owner's earlier Twilio project |
| 2026-12-20 | A fall where the patient cannot get up, or hit their head, joins the 911 path through the emergency keyword guard; saying goodbye or asking to hang up ends the call with a fixed line | First real test call: a reported fall raised no alert and the model improvised 911 advice, then repeated it after each goodbye. NIA advises calling 911 when you cannot get up after a fall |
| 2026-12-13 | One OpenAI-compatible adapter for Gemini and DeepSeek | Both expose the same streaming and tool-calling API; one code path to test |
| 2026-12-13 | The public demo number always plays the disclaimer, and demo-line calls never change the seeded history used for follow-ups | Every caller there is new; the seeded story stays the same for every judge |
| 2026-12-13 | Scheduler off by default (`SCHEDULER_ENABLED`); real Twilio calls and DeepSeek runs only with the owner's yes per run | Both cost money |
| 2026-12-13 | Chest pain, trouble breathing and new confusion cite ACS and CDC (section 8); the fluids hour window stays a config value labelled as a product heuristic | Judges include OncoLink; no source gives an hour window |

## 5. Hackathon constraints

From the Devpost page, read 2026-12-13. The Rules page lists only dates; there is no rule on pre-existing code, AI tool use, team size, repository visibility or video hosting.

- **Submissions open:** 2026-12-19 05:00 UTC (12:00 Asia/Saigon).
- **Submission deadline:** 2027-01-06 05:00 UTC (12:00 Asia/Saigon).
- **Judging:** 2027-01-06 05:00 UTC to 2027-01-10 22:00 UTC. The demo line and dashboard must stay up through this window.
- **Winners announced:** 2027-01-11 01:00 UTC.
- **Eligibility:** ages 13+, students only, companies excluded, excluded regions Brazil, Crimea, Cuba, Iran, North Korea, Quebec, Russia. Solo registration allowed (organizer site).
- **Submit:** abstract of at most 300 words, working demo/prototype, GitHub link to source code, demo video of at most 3 minutes.
- **Judging criteria:** Pain Point & Problem Relevance; Prototype & Technical Execution; Feasibility & Potential Impact; Alignment with Category. Organizer site: "judged on technical depth and impact".
- **Side prizes worth targeting:** Best UI Design, Best Project Video.
- Judges include the OncoLink team at Penn Medicine, so clinical claims must be accurate and sourced.

### 5.1 How the design answers each criterion

| Criterion | Evidence |
|-----------|----------|
| Pain point | Winter-specific dangers (fever in flu season after chemo, cold-triggered neuropathy) with cited sources |
| Technical execution | Live phone call, tool-driven slot filling, rules engine with tests, clinic handoff, caregiver alert on the dashboard, realtime dashboard |
| Feasibility and impact | Works on any phone, no app; cost per call shown; clear path to clinic use and what it would need |
| Category alignment | Safety, comfort and support between treatments, in cold weather |

## 6. Demo video outline (max 3 min)

1. **Problem (20 s):** one patient story, winter fever risk and cold-triggered tingling, with sources on screen.
2. **Routine call (60 s):** "Call now" on the dashboard, phone rings, agent follows up on yesterday, fills the check-in, gives a keep-warm reminder; journal updates live.
3. **Red flag (45 s):** patient reports 101 °F; agent stops, explains and hands over to the clinic triage-line message; the alert and the recorded caregiver alert call appear on the dashboard; caregiver marks it handled.
4. **How it works (35 s):** architecture diagram, rules engine and tests, safety boundaries.
5. **Try it (20 s):** demo number, dashboard link, what judges can say.

## 7. Risks

| Risk | Mitigation |
|------|-----------|
| Voice latency feels slow | Small fast model, short prompts, streaming, measured before the video |
| LLM skips questions or ends early | Server refuses `finish_call` with empty slots |
| LLM misses an emergency | Keyword guard independent of the LLM; rules on structured data |
| Gemini free tier rate limits during judging | Showcase profile, backoff, scripted fallback line |
| Render free tier sleeps or wipes disk | Seed on boot, keep-alive ping, paid plan only for judging |
| US SMS blocked without A2P registration | Caregiver alerts go by voice call; SMS channel kept off by default |
| Clinical inaccuracy in front of oncology judges | Every rule and reminder cites a source; no advice beyond "contact your care team" |
| Two voice-agent hackathons in the same window (Porchlight) | Separate repositories, no shared code, plan both workloads |

## 8. Clinical sources

| Rule or reminder | Source | Quote / content |
|---|---|---|
| Red: temperature ≥ 100.4 °F (38 °C) → contact the care team now | CDC, "Watch Out for Fever" (https://www.cdc.gov/cancer-preventing-infections/patients/fever.html) | "Call your doctor immediately if you have a temperature of 100.4ºF (38ºC) or higher." Also: fever may be the only sign of infection; check temperature when feeling warm, flushed, chilled or unwell. |
| Prompt to take temperature when the patient feels chilled or unwell | Same CDC page | As above |
| Cold-triggered tingling (oxaliplatin) and keep-warm reminders: room-temperature drinks, no ice, warm food and drinks, gloves for fridge/freezer, avoid drafts, extra layers outdoors | MD Anderson, "How to cope with cold sensitivity during chemotherapy" (https://www.mdanderson.org/cancerwise/2021/04/how-to-cope-with-cold-sensitivity-during-chemotherapy-oxaliplatin-drug.html) | Cold dysesthesia is "extreme sensitivity to cold"; not dangerous but can be painful; contact the care team if still struggling after trying the tips. |
| Oxaliplatin cold sensitivity, nursing perspective | ONS, "Outpatient oncology drug series: oxaliplatin hates the cold" (https://www.ons.org/news-and-views/outpatient-oncology-drug-series-oxaliplatin-hates-the-cold) | Secondary source, to read before citing |
| Emergency: chest pain → call 911 | American Cancer Society, "What to Do for Low Red Blood Cell Counts" (https://www.cancer.org/content/dam/cancer-org/cancer-control/en/what-to-do/what-to-do-for-low-blood-counts.pdf) | Under "Call 911 or go to the ER": "Chest pain or irregular heartbeat". |
| Emergency: trouble breathing → call 911 | American Cancer Society, "Chemotherapy Side Effects" (https://www.cancer.org/cancer/managing-cancer/treatment-types/chemotherapy/chemotherapy-side-effects.html); same ACS handout as above | Contact the team right away for "Shortness of breath or trouble breathing"; "If you're having trouble breathing, call 911 first." Handout: "Shortness of breath even when resting" under call 911. |
| Emergency: new confusion → call 911 | ACS handout above; CDC, "Cancer, Infection, and Sepsis" fact sheet (https://www.cdc.gov/sepsis/media/pdfs/cancer-infection-and-sepsis-fact-sheet-508.pdf) | ACS lists "New or worse confusion" under call 911 or go to the ER. CDC lists "Confusion" and "Shortness of breath" among sepsis signs: "Sepsis is a medical emergency, and you should be treated immediately", by the care team or the emergency room. Mitten follows ACS and uses the 911 path (decision of 2026-12-14). |
| Emergency: a fall where the patient cannot get up → call 911 | National Institute on Aging, "Falls and Fractures in Older Adults: Causes and Prevention" (https://www.nia.nih.gov/health/falls-and-falls-prevention/falls-and-fractures-older-adults-causes-and-prevention) | "If you are hurt or cannot get up on your own, ask someone for help or call 911." |
| Red: can't keep fluids down for N hours | MSK, "Managing Your Chemotherapy Side Effects" (https://www.mskcc.org/cancer-care/patient-education/managing-your-chemotherapy-side-effects) | "Can't drink liquids without vomiting". The page gives no hour window, so `fluidsNotKeptDownHours` (24) is a product heuristic in config, not medical guidance, and is labelled that way. |
| Yellow thresholds (severity jumps, missed medication, missed calls) | Product heuristics, not clinical rules; labelled as such in the README and on the dashboard | n/a |

The agent never gives the MD Anderson in-infusion ice-chip tip or any other treatment instruction; reminders are limited to warmth and comfort.

## 9. Open questions

None blocking. Name check: no health product named "Mitten" found in a quick web search on 2026-12-13; repeat on Devpost and app stores before submitting.
