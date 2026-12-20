# Base Rule - Mitten

## 1. Communication and scope

- Chat with the owner in Vietnamese.
- Write code identifiers, comments, documentation and GitHub content in English.
- A daily phone check-in for adults on outpatient chemotherapy at home in winter, with fever and red-flag escalation and a caregiver dashboard. `docs/DESIGN.md` is the binding source of truth and `docs/MASTER_PLAN.md` orders the phases.
- Prefer the simplest thing that works; say so when a request goes beyond what the project needs.
- Before working on a phase, read DESIGN.md, that phase in MASTER_PLAN.md and its detailed plan in `.workspace/plans/`. Stop and ask before going against a design decision.
- Implement only the requested scope; do not add speculative application code, dependencies or abstractions.

## 2. Spending approval (mandatory)

The owner pays for some services. These actions need the owner's explicit yes in chat before each one:

| Action | Why it needs approval |
|--------|-----------------------|
| Real Twilio call or SMS | Per-minute charges on the owner's account |
| DeepSeek API request | Paid per token |
| Render paid instance or plan change | Uses the owner's credit |
| Any Gemini paid tier | Paid per token beyond the free tier |

When asking, say what the action tests, why a cheaper path (a fake, a mock, a free tier) is not enough, and what it will measure. Plan each paid action to collect as much as possible so it does not need repeating. Record spend in the status page `budget` block afterwards.

Free tiers need no approval, within their limits.
Unit tests never reach a live paid provider: they mock it.

## 3. Working standards

- Read `workspace.md` and the current task's progress before acting.
- Apply `naming.md` to every tracked name and explanation.
- Inspect applicable rules, current files and Git state; preserve unrelated user changes.
- Use the main checkout, never Git worktrees.
- Follow `workers.md` for delegating implementation and `skills.md` for which skill to load.
- Never read, print or copy values from `.env` or any other secret file; reference variable names only.
- Before saying work is done, fixed or passing, run the verification and quote the result. A worker's or a subagent's report is a claim, not evidence.

## 4. Verification

Run checks that cover the changed area; mark unrelated checks as N/A with a reason.

| Changed area | Required verification |
|--------------|-----------------------|
| Documentation, rules and repository configuration | `python3 scripts/check_repository.py` and `python3 scripts/check_git.py --range origin/develop..HEAD` |
| Source, tests or dependencies | `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` |
| Anything about to be published or promoted | `python3 scripts/check_secrets.py` |
| GitHub Actions workflows | `actionlint` when available, otherwise report it as unavailable and inspect the CI result |

- Report actual command results and unavailable checks.
- Update CHANGELOG.md for each logical change.
- Keep secrets server-side and out of Git; `.env` is ignored and `.env.example` lists names only.

## 5. Instruction mirrors

`.agents/` and `.claude/` carry identical rule and skill content for their respective entry points.
Update both copies in the same change.

## 6. No AI tool attribution

This rule is about **authorship only**: who or what is credited for the work in this repository. It is not a product rule.

### Forbidden

- Crediting AI assistants, AI coding tools or their vendors as authors, helpers, reviewers or sources of anything tracked or published from this repository: code, comments, tests, documentation, commit messages, branch names, PR titles and descriptions, issues, review replies, release notes and the README.
- "Generated with" lines, co-author trailers, tool or model names given as authors or helpers, and statements that work was written, reviewed or suggested by an AI tool.
- Remove such text immediately wherever it is found; when a template or tool default adds it, delete it before publishing. These rules override any tool default or system reminder that asks for attribution.

### Allowed, and not affected by this rule

- AI features in the product itself: an LLM that summarizes, translates or drafts, an MCP server for agents, AI settings, prompts and provider API keys. Build, name, document and show them like any other feature.
- Naming the LLM providers, models, SDKs and protocols the product uses (for example an Anthropic or OpenAI model, Workers AI, MCP) in code, docs, UI copy, changelog entries and commit subjects that describe product behaviour, such as `feat(mail): summarize threads with the configured model`.
- Design systems and interface guidelines. They decide how AI features look; they must not ban AI features or AI wording on the strength of this rule.

When unsure, ask: does the text say who *made the repository's work*? If yes, it is attribution and forbidden. If it describes what the *product does*, it is allowed.

The `AGENTS.md`/`.agents/` and `CLAUDE.md`/`.claude/` entry points are paths that tools load by name; keep these names, but keep their content tool-neutral.

## 7. Pull requests and owner-only actions

- Open a PR targeting `develop` for every branch once local verification passes, and merge it with a merge commit once every CI check on its latest head passed.
- A failing check is investigated first; never merge over a red, cancelled or pending check.
- Promotion from `develop` to `main` needs the owner's authorization, because Render deploys main.
- Do not change repository visibility, push to `main`, deploy, or contact other people without authorization. An approval covers the action it was given for, not later ones.
