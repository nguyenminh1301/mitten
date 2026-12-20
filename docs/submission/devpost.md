# Devpost text

Category: Patient Experience & Support. Side prizes to tick if the form offers them: Best UI Design, Best Project Video.

## Inspiration

Between chemotherapy infusions, patients spend most of their days at home, alone with side effects that change from one day to the next. Winter makes this harder. It is flu season, and the CDC tells chemo patients to call their doctor immediately at a temperature of 100.4 °F or more. Drugs like oxaliplatin also make cold drinks, cold air and the freezer door painful. Many patients wait too long to call, because they are tired or unsure whether a symptom matters. A daily phone call needs no app and no typing.

## What it does

Mitten calls each patient once a day. In about three minutes it confirms who it is talking to, follows up on what came up yesterday, and asks about temperature, symptoms with a 0 to 10 score, medicines, cold sensitivity and sick contacts. It reads numbers back before saving them and ends with a keep-warm tip chosen from the answers.

A fever, bleeding that won't stop or not keeping fluids down stops the check-in: Mitten plays the clinic triage message and raises an urgent alert for the family caregiver. Chest pain, trouble breathing, new confusion or a fall where the patient cannot get up gets a fixed "hang up and call 911" line.

The caregiver dashboard shows today's calls, a live transcript, alerts, each patient's journal and 7-day trends, and the call schedule.

## How we built it

- Twilio Voice and ConversationRelay for the phone call, speech-to-text and text-to-speech.
- A Node.js and TypeScript server that runs the call session, the rules engine and the scheduler, and serves the dashboard.
- Gemini and DeepSeek as the product's language models, behind one adapter. Gemini is used for development and test calls; DeepSeek is the showcase model if the benchmark shows it is fast enough on calls.
- SQLite, rebuilt from sample data on every start.
- React and Vite for the dashboard.
- Hosted on Render.

The language model never decides escalation. It only talks and records answers through tools that the server validates. A rules engine with cited thresholds (CDC, American Cancer Society, MD Anderson, Memorial Sloan Kettering, National Institute on Aging) decides the level, and a keyword check on every patient sentence catches emergency words before the model sees them.

Built solo.

## Challenges

- Keeping a natural conversation while the server, not the model, decides what still needs asking and when to escalate.
- Speech recognition gets numbers wrong, so every temperature and score is read back before it counts.
- In the first real test call, the tester reported a fall. No rule covered it, so the model improvised, and it kept repeating the 911 advice after the tester said goodbye. That led to two fixes: a deterministic goodbye check that ends the call, and a fall rule on the 911 path, sourced from the National Institute on Aging.

## Accomplishments

- A full check-in call on a real phone, with the dashboard updating while the call runs.
- Every clinical rule cites a public source, and the rules have the most tests in the codebase.

## What we learned

Safety in a voice agent comes from what the model is not allowed to decide. Fixed lines, server-side checks and read-backs do more than any prompt.

## What's next

A clinic would need clinicians to review every threshold, telephony and hosting covered by a business associate agreement, staff accounts with an audit log, and a link to its own triage line. Other languages and text-message alerts (after US A2P registration) come after that.

## Prototype notice

Mitten runs on sample data only. It is not a medical device and not HIPAA compliant.

---

## Name check (for the owner; remove before pasting)

Searched the web and Devpost on 2026-12-20 for health products named "Mitten". Found no health or cancer product with that name. Devpost has an unrelated project called "mini mittens". App Store and Google Play were not searched yet; do that before submitting.
