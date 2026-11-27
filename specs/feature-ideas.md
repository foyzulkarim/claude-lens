# Claude Lens — Feature Ideas Backlog

> **Status:** capture only. Brainstormed 2026-10-16. Nothing here is implemented, scheduled, filed or decided. Every follow-up question has a captured *leaning* (📌 owner, 🤖 Claude), not a decision.
>
> **How to promote an idea:** `/plan-requirements` → `specs/requirements/REQ-<slug>.md` → `/create-issue` → add a task to `specs/claude-lens-plan.md`.
>
> **Scope:** none of these duplicate an existing `#P6-*`, `#P7-*` or `#P8-*` task. All of them respect the standing constraints (local-first, no DB, no native modules, loopback only, never `0` for an unavailable value). One open decision (§1, D-1) covers how any AI feature may call a model.

**How each idea is laid out**

- **What:** the feature in one or two sentences.
- **Why users care:** the feeling or job it serves.
- **Data:** where the signal comes from, and its tier (🟢 exact · 🟡 estimated · 🔴 unavailable without extra capture).
- **Merged from:** the earlier draft IDs this entry combines (full map in Appendix D).
- **Follow-up questions:** open points to settle before requirements.

**Order:** decisions first, then foundations, then user-facing themes. Within a theme, ideas that need nothing new come before ideas with dependencies.

---

## Contents

1. [Decisions needed first](#1-decisions-needed-first)
2. [Foundations](#2-foundations)
3. [Coming back daily](#3-coming-back-daily)
4. [Memory: my sessions become my knowledge](#4-memory-my-sessions-become-my-knowledge)
5. [Growth and rewards](#5-growth-and-rewards)
6. [Foresight and prevention](#6-foresight-and-prevention)
7. [Deeper cost and workflow insight](#7-deeper-cost-and-workflow-insight)
8. [AI that stays out of the way](#8-ai-that-stays-out-of-the-way)
9. [Wellbeing (opt-in)](#9-wellbeing-opt-in)
- [Appendix A: Data sources the app doesn't use yet](#appendix-a-data-sources-the-app-doesnt-use-yet)
- [Appendix B: Claude Code mods, background and risks](#appendix-b-claude-code-mods-background-and-risks)
- [Appendix C: Brainstorm notes worth keeping](#appendix-c-brainstorm-notes-worth-keeping)
- [Appendix D: Old ID → new ID map](#appendix-d-old-id--new-id-map)

## Index

| ID | Idea | Needs | Size |
|---|---|---|---|
| **D-1…D-5** | Decisions needed first (leanings captured, none decided) | owner | — |
| 2.1 | Bug-fix pass and trust checks | — | M |
| 2.2 | Schema drift detector | — | S |
| 2.3 | Human session titles | — | S |
| 2.4 | Ingest the unused transcript signals | — | M |
| 2.5 | Read the rest of `~/.claude` | D-3 | M |
| 2.6 | Claude Lens capture mod | D-2, D-3, D-5 | L |
| 3.1 | Morning edition (since-last-visit feed) | 2.1 | M |
| 3.2 | Standup notes | D-1 | S–M |
| 3.3 | Pick up where you left off | 2.3 | M |
| 3.4 | Lens inside Claude Code | 2.6 or #P8-3 | M |
| 3.5 | Weekly and monthly recaps | 2.1, #P6-7 | M |
| 4.1 | Déjà vu: "you solved this before" | D-1, D-3 | M |
| 4.2 | Things I learned this week | D-1, D-3 | M |
| 4.3 | Session highlight reels | D-1 | M |
| 4.4 | Project memoir | D-1 | M |
| 4.5 | On this day | — | S |
| 5.1 | Personal records and achievements | 2.1 | S–M |
| 5.2 | Quality streaks | gates | S |
| 5.3 | Weekly rings, Lens score, me vs. past me | — | M |
| 5.4 | Working-style portrait | D-1 | M |
| 5.5 | Skill tree | 2.4 | M |
| 5.6 | Goals and weekly experiments | #P8-1 | M |
| 5.7 | The fork in the road (coaching) | D-1, #P6-3 | M |
| 5.8 | The playbook that writes itself | D-1 | M |
| 5.9 | Opt-in peer comparison | #P8-6, #P8-7 | L |
| 6.1 | Today's forecast | 7.5 | M |
| 6.2 | Plan limits and plan fit | 2.6 for observed limits | S–M |
| 6.3 | In-the-moment warnings | 2.6 | M |
| 6.4 | Budget guard | 3.4 | M |
| 7.1 | Pull-request cost accounting | 2.4 | S–M |
| 7.2 | Sub-agent economics | 2.4 | S |
| 7.3 | Autonomy profile and permission friction | 2.4, 2.6 | M |
| 7.4 | Slash-command and skill cost | 2.4 | M |
| 7.5 | Task-type dimension | D-1 | M |
| 7.6 | My setup and what it costs | 2.5 | M |
| 7.7 | Exact context-baseline breakdown | 2.6 | M |
| 7.8 | Root-causing "unknown" cache busts | 2.6, 7.7 | M |
| 7.9 | Compaction analyzer | — | S |
| 7.10 | Hidden waste: interruptions and API errors | 2.4 / 2.6 | S |
| 7.11 | Tool latency and reliability | 2.6 | S–M |
| 7.12 | Real timing: wall, active, API | 2.4 / 2.6 | S–M |
| 7.13 | Lines changed for everyone | 2.4 / 2.5 | M |
| 7.14 | Outcome signals: did it finish what it planned? | 2.5 | M |
| 7.15 | Parallel work view | 2.4 | M |
| 7.16 | What-if repricer | — | M |
| 8.1 | Self-labelling charts | D-1 | M |
| 8.2 | Ask by pointing | D-1 | M |
| 9.1 | Frustration map and "take a break" | D-1, D-3 | M |

---

## Leanings so far (Q&A, 2026-10-16)

> **Nothing here is decided.** These are captured leanings, to revisit when an idea is promoted to requirements.
> - 📌 = owner's leaning from the Q&A.
> - 🤖 = Claude's pick, made when the rest of the Q&A was delegated.
>
> Each idea below carries its leaning in place.

| Question | Leaning | By |
|---|---|---|
| D-1: how AI features call a model | Mixed: MCP / mod commands by default; `claude -p` only as an opt-in with a budget cap | 📌 |
| D-2: where mod traces go | One file per session, rewritten at turn end | 📌 |
| D-3: text access | Local reading OK; sending to a model is per-feature opt-in with a preview; the mod records no text | 📌 |
| D-4: engagement guardrails | Adopt; logging in the plan is deferred until promotion | 📌 |
| D-5: mods policy | Optional upgrade; `capture/` kept as fallback | 📌 |
| 2.1: bug pass | One-week dogfood, then gate number bugs before section 3/5 work | 📌 |
| Roadmap fit | A new **Phase 9** for this backlog, leaving Phases 6–8 intact; foundations (2.x) may jump into the current stage. Re-sequence later. Nothing written to the plan yet. | 📌 |
| First theme after foundations | **Coming back daily** (3.1 / 3.2 / 3.3) | 📌 |
| 3.1 edition window | Since last visit, minimum one day | 📌 |
| 3.2 standup scope | All projects, grouped, cost hidden | 📌 |
| 3.3 open-loop detection | Rule signals first, AI later | 📌 |
| 3.3 resume buttons | Copy the command; terminal launching later | 📌 |
| D-5 version floor | None: degrade per feature, 🔴 when a signal is missing | 📌 |
| 2.1 trust checks | Visible to users in Data Health | 📌 |
| 2.2 drift detector | Data Health card only | 📌 |
| 2.3 titles | `custom-title` > `ai-title` > first prompt > ID | 📌 |
| 2.4 signal ingest | Per feature, when promoted | 📌 |
| 3.4 in-session defaults | Answer line + end-of-session line on; rest opt-in; mod-less fallback via `capture/` | 📌 |
| 3.5 recap value | Measured facts only, no hours-saved | 📌 |
| 4.1 déjà vu v1 | Error-signature match, dashboard first | 📌 |
| 4.2 learnings | Weekly digest + Markdown export | 📌 |
| 5.1 achievements | ~10 curated, fixed in code | 📌 |
| 5.3 Lens score | Visible formula, equal weights | 📌 |
| 5.6 goal judging | Minimum ~10 sessions AND 7 days vs. prior period | 📌 |
| 5.8 playbook target | Project CLAUDE.md default, user picks, diff first | 📌 |
| 5.9 peers | Team roll-up only, no community data | 📌 |
| 9.1 frustration map | Keep: opt-in, dashboard-only | 📌 |
| 3.1 insight pool | Fixed pool; "less like this" demotes | 🤖 |
| 3.2 formats | Plain text + Markdown | 🤖 |
| 3.3 stale loops | Auto-archive after 14 days, recoverable | 🤖 |
| 4.3 / 4.4 / 4.5 | Rule-based chapters; memoir on demand; on-this-day in edition only | 🤖 |
| 5.2 streaks | One combined streak (2 of 3 ring metrics) | 🤖 |
| 5.4 portrait | ~6 fixed archetypes with visible thresholds | 🤖 |
| 5.7 coaching | On request + one "fork of the week" | 🤖 |
| 6.1 forecast | Same project + similar opening, labelled naive | 🤖 |
| 6.2 plan prices | User-entered only | 🤖 |
| 6.3 warnings | All off; offered once after the user loses money to that pattern | 🤖 |
| 6.4 budget guard | Soft warn default; hard block opt-in, fails open | 🤖 |
| 7.3 allow-rule suggestions | `.claude/settings.local.json`; never destructive patterns | 🤖 |
| 7.4 skill run boundary | Invocation → next user prompt | 🤖 |
| 7.5 task types | Rule-based first, editable tags | 🤖 |
| 7.12 default clock | Active time for rates, wall time for timelines | 🤖 |
| 7.15 background agents | Read-only; copyable stop command | 🤖 |
| 8.1 chart labels | Anomalies only, ≤3 per chart | 🤖 |
| 8.2 filter box | Keep; visible editable query, never a conversation | 🤖 |
| Other follow-ups | Answered in place under each idea | 🤖 |

---

## 1. Decisions needed first

These cut across many ideas. Each one is the owner's call, to be made when the first dependent idea is promoted. Options are listed with tradeoffs; current leanings are marked.

### D-1. How may AI features call a model?

> 📌 **Owner leaning (2026-10-16): mixed.** User-triggered AI features go through MCP or `/lens` mod commands, so they run in the user's own session. Background features (e.g. the morning edition) may use `claude -p` only as an explicit opt-in with a budget cap. This refines Phase 8 thesis #2 rather than replacing it.

> 🤖 **Claude's pick (delegated):** if Phase 8's decision is revisited, record it as a *refinement* (route C added, route B opt-in) rather than a reversal, so the "no LLM client in the server" spirit stays intact.

Phase 8's recorded thesis says *"AI features ship without an LLM dependency in the server. The user's own Claude Code is the model"*, with MCP as the route. Three routes fit "the user's own Claude Code is the model":

| | **A. MCP only** (current decision) | **B. Server runs `claude -p`** (opt-in) | **C. Mod commands** (`$.model.*` inside the session) |
|---|---|---|---|
| Who starts it | user, inside their session | Claude Lens, in the background | user, via `/lens …` or a mod button |
| Works without an active session | no | yes (batch, precomputed) | no |
| What leaves the machine | only what the user asks about | excerpts Claude Lens chooses, sent to Anthropic (which already saw them) | same as A |
| Cost | user's own turn | new usage created by Claude Lens; needs caps and labelling | user's own turn |
| Portability | any MCP client | needs `claude` CLI on PATH, signed in | Claude Code only, mod-capable versions |
| README "nothing leaves your machine" | holds | needs rewording | holds |

**Affects:** 3.2, 4.1–4.4, 5.4, 5.7, 5.8, 7.5, 8.1, 8.2, 9.1.

**Follow-up questions**
- Did the Phase 8 decision intend to forbid *any* server-initiated model call, or only in-process API clients with a bring-your-own key?
- Is a mixed answer acceptable, e.g. route A/C by default, with route B as an explicit opt-in for background features like the morning edition?

### D-2. Where does a capture mod write its traces?

> 📌 **Owner leaning (2026-10-16): one file per session, rewritten at each `turn.complete`.** It mirrors how transcripts and the C/B/L files work, so the existing discovery/tailer pipeline reuses as-is and the server stays read-only. Accepted tradeoff: the in-flight turn is lost if a session crashes.

> 🤖 **Claude's pick (delegated):** no loopback write endpoint for now; the server stays strictly read-only.

`$.fs.write` replaces a whole file (no append, not atomic, 4 MiB per file). `$.store` holds 4 MiB in total, shared across all sessions on the machine.

| Option | Upside | Downside |
|---|---|---|
| One small file per turn | simple, crash-safe | many files; discovery cost |
| Buffer, rewrite one file per session at `turn.complete` | one file per session, like transcripts | data lost if the session dies mid-turn |
| POST to a running Claude Lens on loopback, fall back to files | live, no file churn | Claude Lens's first write endpoint, so a new untrusted-input surface |

**Follow-up question:** is adding a loopback write endpoint acceptable under `AGENTS.md`'s untrusted-input rules, or should the server stay strictly read-only?

### D-3. Which features may read prompt and answer *text*?

> 📌 **Owner leaning (2026-10-16):** reading text locally is fine for any feature. Sending any excerpt to a model is a per-feature opt-in, with a preview of exactly what is sent. The capture mod records no text, only sizes, IDs, hashes and timings.

> 🤖 **Claude's pick (delegated):** the user sees the exact excerpt before any send, every time (no "don't ask again" for sends).

Several ideas (4.1 déjà vu, 4.2 learnings, 9.1 frustration map, 2.5 `~/.claude` side-data, any model-backed summary) need conversation **content**, not just numbers. Full-text search already reads prompts locally.

**Follow-up questions**
- Is reading text locally fine for every feature, or should each content-reading feature be its own opt-in?
- If D-1 allows a model call, may text excerpts be sent? Should the user see exactly what is sent before it goes?
- Should the capture mod ever record text, or only sizes, IDs, hashes and timings? (The draft assumes the latter.)

### D-4. Engagement guardrails

> 📌 **Owner leaning (2026-10-16): adopt these rules.** Whether to log them in the plan's decisions log as binding is deferred until this backlog is promoted. Nothing has been written to the plan.

Proposed rules for every "come back" feature (sections 3 and 5):
1. Measure success as useful insights seen per visit, not time spent in the app.
2. Never reward spending more, more sessions or more tokens. Reward efficiency and craft only.
3. No fake urgency, no guilt copy, no notifications by default. Every nudge can be turned off.
4. Every celebrated number passes the trust checks in 2.1 and links to its evidence.
5. Everything stays on the machine.

**Follow-up question:** are these the right rules, and should they be recorded in the plan's decisions log so they're binding?

### D-5. Minimum Claude Code version and mods policy

> 📌 **Owner leaning (2026-10-16): mods are an optional upgrade.** The capture mod is optional premium source "M". `capture/` stays as the fallback for older Claude Code versions and for orgs that disable mods. **No version floor.** Transcript features work on any Claude Code version. Each newer signal lights up only when present and shows 🔴 otherwise.

Mods need Claude Code 2.1.287 or later (third-party reports; the official reference covers v2.1.290+), and organisations can switch them off.

**Follow-up questions**
- Should Claude Lens support mods as an optional upgrade only, with `capture/` kept as the fallback?
- What's the oldest Claude Code version Claude Lens should keep supporting?

---

## 2. Foundations

Enabling work: little user-visible value on its own, but most later ideas depend on it.

### 2.1 Bug-fix pass and trust checks

> 📌 **Owner leaning (2026-10-16):** trust-check results are visible to users, as a "Numbers reconcile ✓/✗" section in Data Health.

> 📌 **Owner leaning (2026-10-16): one-week dogfood, then gate.** Use the app daily on real data for a week and file every defect. Bugs in *numbers* must be fixed before any section 3/5 feature starts; cosmetic bugs can trail.

> 🤖 **Claude's pick (delegated):** there is no known-bug list to start from yet. The dogfood week *creates* it, so start from scratch.

- **What:** a deliberate quality pass before new features. The owner reports noticeable bugs; zero open GitHub issues reflects what's been *filed*, not what exists.
  - Use the app daily on real data for a week, walking every page, filter and permalink combination.
  - File each defect with `/create-issue` (bug shape), with repro steps.
  - Every fix adds a regression test against a synthetic fixture.
  - **Trust checks:** headline numbers must reconcile with their source, e.g. Dashboard spend = sum of session spend for the same range and filters. These could be shown as Data Health assertions.
- **Why users care:** one wrong number in a "new personal record!" card or a shared recap costs more trust than the feature earns.
- **Rule of thumb:** no engagement feature ships while a number it displays has an open bug.
- **Merged from:** §0.
- **Follow-up questions**
  - Is there already an informal list of known bugs to start from?
  - Should trust-check results be visible to users (Data Health), or developer-only?
  - Time-box: one week of dogfooding, or until a bug count threshold?

### 2.2 Schema drift detector

> 📌 **Owner leaning (2026-10-16):** a Data Health card only, showing names and counts per version. No issue drafts, no notifications.

- **What:** when a new Claude Code version writes a line type or field the parser has never seen, Data Health flags it: "3 new fields since CC 2.1.210, first seen 2026-10-12", with counts per version.
- **Why users care:** numbers stay correct as Claude Code changes; for the owner, it automates the "re-run `survey-fields.py` each release" chore.
- **Data:** parser-level counts of unrecognised `type`/`subtype` values and top-level keys, keyed by `version`. Key names and counts only, never values.
- **Merged from:** F1.
- **Follow-up question:** should drift also open a GitHub issue draft automatically, or stay a Data Health card?

### 2.3 Human session titles

> 📌 **Owner leaning (2026-10-16):** `custom-title` wins. If it's missing, fall back to `ai-title`, then the first prompt, then the session ID.

- **What:** show "Fix tailer partial-line bug" instead of a session UUID everywhere: Sessions, Dashboard, leaderboards, feeds.
- **Why users care:** every page becomes readable. This is the smallest high-value item in the backlog.
- **Data:** `ai-title` and `custom-title` lines Claude Code already writes. The parser ignores them today. 🟢
- **Merged from:** H7.
- **Follow-up question:** when both exist, should a user-set `custom-title` always win over `ai-title`?

### 2.4 Ingest the unused transcript signals

> 📌 **Owner leaning (2026-10-16):** parse each signal only when the first feature that needs it is promoted, with its own fixtures.

- **What:** parse the transcript line types that are in the corpus but unused (full table in Appendix A): `pr-link`, `agent-name`, `permission-mode`, `turn_duration`, `stop_hook_summary`, `api_error`, `local_command`, `away_summary`, `worktree-state`, edit diffs in `toolUseResult`, `compactMetadata`.
- **Why users care:** unlocks most of section 7 at 🟢 with no extra setup.
- **Data:** transcripts only. 🟢
- **Merged from:** the "Why these" table and the signals behind A–E.
- **Follow-up question:** add all signals in one parser change, or one per feature as each is promoted?

### 2.5 Read the rest of `~/.claude`

> 🤖 **Claude's pick (delegated):** yes, each new root becomes a configurable scan root, and each source gets a `survey-fields.py` pass before any feature relies on it.

- **What:** read-only ingest of local Claude Code state beyond transcripts:
  - `tasks/<session>`: task lists
  - `plans/`: plan-mode files
  - `file-history/<session>/<hash>@vN`: versioned file snapshots
  - setup files: `settings.json`, `plugins/installed_plugins.json`, `skills/`, `agents/`, `output-styles/`
- **Why users care:** enables outcome signals (7.14), lines changed (7.13) and the setup page (7.6).
- **Data:** observed on the owner's machine with CC 2.1.301. All untrusted input: parse defensively, count malformed files in Data Health, show key names and counts, never file contents.
- **Merged from:** H13, part of H12.
- **Follow-up questions**
  - Should each new root be a configurable scan root, like transcript roots are?
  - Add these to `survey-fields.py` first, so field meanings are evidenced before features rely on them?

### 2.6 Claude Lens capture mod

> 🤖 **Claude's pick (delegated):** one plugin with two separately enabled parts: **trace** (on when installed) and **display** (3.4 defaults). Prove "no text" both ways: a test asserting no string field exceeds an ID/hash length, and the published `claude plugin validate --json` output in the README.

- **What:** a Claude Code mod (in-process plugin) that records live per-request traces as a new optional premium source, "M", next to C/B/L. Full trace list is in Appendix A.
- **Why users care:** one install upgrades many values that are 🔴 or 🟡 today to 🟢 observed: API latency and throughput, true context %, observed plan-limit usage and reset times, exact turn boundaries, interrupted turns, permission waits, and the exact makeup of each request's context.
- **Relationship to existing work:**
  - It does everything today's `capture/` statusline and Stop hook do. Keep `capture/` as the fallback for older versions and for orgs that disable mods.
  - The rule that field names change in lockstep with `server/ingest/parse-premium.ts` applies here too.
  - Mods are plugins, so this is the natural core of #P8-5 (plugin package), and #P8-4 (`install-capture`) could install it.
- **Ground rules:** observation hooks pass events through with O(1) work and defer writes. A failing Lens hook never affects the session (fail open). It records no text (see D-3).
- **Merged from:** I0.
- **Follow-up questions:** see D-2, D-3, D-5. Also:
  - Should trace writing and in-session display (3.4) ship as one mod or two separately-enabled parts?
  - How is the "records no text" promise proven: a test, published `claude plugin validate --json` output, or both?

---

## 3. Coming back daily

The core problem, in the owner's words: *"even though I am the owner, I don't feel the urge to visit claude-lens every day, not even weekly."* Three causes:

- **No trigger:** nothing says there's something new to see.
- **Nothing changes:** totals look almost the same day to day.
- **Effort:** run `npx`, wait, find the tab.

This section borrows the Hook model (trigger → action → variable reward → investment) used by Instagram, Duolingo, Strava and GitHub, within the D-4 guardrails.

### 3.1 Morning edition

> 📌 **Owner leaning (2026-10-16):** "new" means everything since the last visit, but never less than the last day.

> 🤖 **Claude's pick (delegated):** start with a fixed insight pool. "Less like this" demotes an insight type; it never learns toward more time spent.

- **What:** the dashboard opens on a one-screen "front page" about *your* work since your last visit:
  - what you shipped
  - what's still open
  - new records, levers and grade changes
  - one insight of the day, picked from a rotating pool and never repeated until the pool runs out
  - one suggestion for today

  It shows an unread count in the tab title while the app is running. With nothing new, it says "All caught up" instead of padding.
- **Why users care:** a reason to open it with morning coffee; every visit might hold something new.
- **Data:** existing engines plus #P8-1 levers; last-seen time in the local store. Prose needs D-1; a numbers-only version doesn't.
- **Merged from:** G2, G3, H5 (prose), J "morning edition".
- **Follow-up questions**
  - Should "since last visit" be by calendar day, or by actual last visit?
  - Is the insight-of-the-day pool fixed, or should it learn from "less like this" (8, principle 5)?

### 3.2 Standup notes

> 📌 **Owner leaning (2026-10-16):** default scope is all projects, grouped by project, with cost hidden (a toggle shows it).

> 🤖 **Claude's pick (delegated):** plain text and Markdown first; Slack formatting later if asked for.

- **What:** one-click "Yesterday / Today / Blocked" notes written from your sessions, e.g. "Yesterday: finished the tailer fix (PR #131), started the Cache Lab TTL chart. Blocked: flaky E2E on live updates."
- **Why users care:** saves real effort every working day. Practical utility is the strongest daily pull.
- **Data:** session titles (2.3), PR links, open loops (3.3). Prose needs D-1.
- **Merged from:** J "standup notes".
- **Follow-up questions**
  - Per project, or across all projects?
  - Should it include cost, or is cost irrelevant in a standup?
  - Output formats: plain text, Markdown, Slack?

### 3.3 Pick up where you left off

> 📌 **Owner leaning (2026-10-16):**
> - **Detection:** "unfinished" is found by rule signals first (open task items, edits with no commit/PR, abrupt end: interrupted last turn or failing last command), and each flag shows its reason. Model judgement is added later via the D-1 route.
> - **Buttons:** Resume/Fork copy the command (with `cd` into the project). OS terminal launching is a later enhancement.

> 🤖 **Claude's pick (delegated):** open loops auto-archive after 14 days without activity, and stay recoverable from an "archived loops" list.

- **What:**
  - **Open loops:** sessions that ended mid-task ("you were about to add tests for the poller, 3 days ago").
  - **Launcher buttons:** Resume (`claude --resume`), Fork ("retry from a clean branch", `--fork-session`) and Open PR session (`--from-pr`). The dashboard becomes a better `/resume` picker, with search, cost and grades.
  - **"Where I left off" packs:** a short state summary (recent decisions, known traps) to paste into a new session or hand to a teammate.
- **Why users care:** unfinished things nag at people; this turns the nag into an actionable list.
- **Data:** transcripts, task lists (2.5), PR links (2.4). Detecting "unfinished" well may need D-1.
- **Merged from:** H8, J "open loops", J "where-I-left-off packs".
- **Follow-up questions**
  - How is "unfinished" decided without a model: open task items, no commit, abrupt end?
  - Launch a terminal, or only copy the command? Terminal launching is OS-specific.
  - Should a loop auto-close after N days, or wait for the user to dismiss it?

### 3.4 Lens inside Claude Code

> 📌 **Owner leaning (2026-10-16):** 
> - **On by default:** the line under each answer and the end-of-session line. Pane, band, toasts, status segment and OS notifications are opt-in.
> - **Mod-less fallback is required:** a status-line segment and an end-of-session line through the existing `capture/` statusline/Stop hook, reading a precomputed `insights.json`.

- **What:** bring insights to where the user already is.
  - **Line under each answer:** "this turn $0.42 · cache 93% · ctx 41%".
  - **End-of-session line:** "This session: $1.84, cache 91% (your best this week). 1 lever found."
  - **Toasts** for real events: new record, budget threshold, "session graded, open to reveal".
  - **Side pane:** the live session (cost, cache hit, ctx %, plan-limit bars, levers firing now), with a link to the dashboard.
  - **Band above the prompt:** the insight of the day, with a digit hotkey to open it.
  - **Status-line segment:** "🔭 2 new insights".
  - **Optional OS notification:** at most daily, big events only.
  - **Sealed grades:** the session grade stays hidden until you open it, which gives a small reward and a link back to the evidence.
- **Why users care:** the trigger arrives without leaving the terminal.
- **Data:** a mod render side (2.6), or a statusline/Stop hook reading a precomputed `insights.json` from the headless report (#P8-3) for users without mods.
- **Merged from:** G1, G9, I5.
- **Follow-up questions**
  - Which of these are on by default? The draft says only the answer line.
  - Does a mod-less fallback (statusline + Stop hook) need to exist, or is mods-only acceptable (D-5)?

### 3.5 Weekly and monthly recaps

> 📌 **Owner leaning (2026-10-16):** measured facts only: PRs closed, sessions, $, and lines changed (🟡) once 7.13 exists. No "human-equivalent hours".

- **What:** an automatic recap card each Monday and month-end, plus a year-end "Lens Wrapped":
  - spend, top project, best session, new records, rings closed
  - savings from goals
  - value framed humanly, e.g. "Claude wrote ~4,200 lines and helped close 11 PRs for $96", labelled as an estimate

  Screenshot-friendly by design.
- **Why users care:** a reason to look back; something worth sharing.
- **Data:** existing engines; doubles as the shareable artifact for #P6-7 and outreach for #P6-8.
- **Merged from:** G8, J "value, framed humanly".
- **Follow-up questions**
  - Should "lines written" count only once 7.13 exists, or be omitted until then?
  - Is any comparison to "human-equivalent hours" acceptable, or too speculative to show?

---

## 4. Memory: my sessions become my knowledge

All of these need conversation content (D-3), and most need a model to summarise (D-1).

### 4.1 Déjà vu: "you solved this before"

> 📌 **Owner leaning (2026-10-16):** the first version matches normalised error signatures, with no model involved. It's shown on Session Detail and in the morning edition. In-session display comes later via 3.4.

- **What:** when a new session hits a problem that looks like an old one, a quiet card appears beside it: "You hit this `ECONNRESET` in the ingest tests on Aug 12; here's how you fixed it."
- **Why users care:** past sessions become a personal Stack Overflow only you have. The first time it fires, the user is hooked.
- **Data:** prompt and error text across sessions; similarity matching.
- **Merged from:** J "déjà vu".
- **Follow-up questions**
  - Should it surface in the dashboard only, or inside Claude Code too (3.4)?
  - Can similarity be done well without a model, e.g. by matching error signatures, as a first version?

### 4.2 Things I learned this week

> 📌 **Owner leaning (2026-10-16):** a weekly digest card plus Markdown export. Spaced-repetition cards only if the digest gets used.

- **What:** every time you asked Claude to *explain* something, it's collected into a short weekly "learnings" digest, optionally turned into a few review cards shown again a week later.
- **Why users care:** people learn a lot in sessions and forget most of it.
- **Merged from:** J "things I learned".
- **Follow-up questions**
  - Is spaced repetition in scope, or is the digest enough?
  - Should learnings be exportable, e.g. to Markdown notes?

### 4.3 Session highlight reels

> 🤖 **Claude's pick (delegated):** chapter boundaries come from rules first (gate flags, tool-mix shifts, cache events, long idle gaps). Chapter *names* come only via the D-1 route.

- **What:** any long session shown as chapters on a scrubbable timeline, e.g. "the setup → the bug hunt (9 turns in a loop) → the breakthrough → the cleanup". Short "what was done / what's unfinished" summaries on demand.
- **Why users care:** expensive sessions become stories worth reading instead of a table of turns.
- **Data:** turn structure, gates and cache events (exist today); chapter naming needs D-1.
- **Merged from:** H6, J "highlight reel".
- **Follow-up question:** can chapter boundaries be found without a model (gate flags, tool-mix shifts, cache events), with names added only when D-1 allows?

### 4.4 Project memoir

> 🤖 **Claude's pick (delegated):** on demand only, so no background model usage.

- **What:** an auto-written history of each project: milestones, turning points, what each feature cost, the hardest bug.
- **Why users care:** material for blog posts, performance reviews and READMEs, and a record of *why* things are the way they are.
- **Data:** sessions, PR links (7.1), titles (2.3).
- **Merged from:** J "project memoir".
- **Follow-up question:** generate it continuously, or only when asked?

### 4.5 On this day

> 🤖 **Claude's pick (delegated):** morning edition (3.1) only; no dedicated spot.

- **What:** "A year ago today you started claude-lens V1, a 640-line Express server."
- **Why users care:** small, nostalgic, unexpectedly delightful for a dev tool.
- **Data:** session dates and titles. 🟢, no model needed.
- **Merged from:** J "on this day".
- **Follow-up question:** where does it live: morning edition (3.1) only, or its own spot?

---

## 5. Growth and rewards

Rewards go to good habits, never to spending more (D-4).

### 5.1 Personal records and achievements

> 📌 **Owner leaning (2026-10-16):** a small fixed set (~10) of curated habit achievements, shipped in code and versioned. Each one is reviewed against D-4.

> 🤖 **Claude's pick (delegated):** records are kept globally and per project; achievements are global.

- **What:** the Dashboard's static records strip becomes dated **events** ("New PR: best weekly cache hit, 94%, beating 91% from Aug"), plus achievements for habits:
  - 7 sessions in a row without edit-without-verify failures
  - first week with zero model-switch cache busts
  - CLAUDE.md under budget

  Unlocked badges show on a small profile panel.
- **Why users care:** Strava-style personal bests; progress made visible.
- **Data:** records strip, gates, cache scorecard. 🟢
- **Merged from:** G4.
- **Follow-up questions**
  - Which achievements ship first, and who defines them: fixed in code, or configurable?
  - Do records reset per project, or only globally?

### 5.2 Quality streaks

> 🤖 **Claude's pick (delegated):** one combined streak. A day counts when it meets the bar on at least 2 of the 3 ring metrics (5.3). Avoids streak overload.

- **What:** count days that met a quality bar (waste under X%, gate pass rate ≥ Y, verified edits), not days the app was opened. Days without Claude Code use don't break it. One automatic "freeze" per week. A broken streak is shown neutrally.
- **Why users care:** Duolingo-style momentum without guilt.
- **Merged from:** G5.
- **Follow-up question:** one streak, or one per habit?

### 5.3 Weekly rings, Lens score, and me vs. past me

> 📌 **Owner leaning (2026-10-16):** the Lens score is an equal-weight average of the three rings, and its formula is shown in an info modal.

> 🤖 **Claude's pick (delegated):** targets are auto-suggested from the user's own trailing 4-week median, and the user can edit them.

- **What:**
  - **Three weekly rings** with user-adjustable targets: Cache (hit rate), Craft (gate pass rate), Thrift (waste under budget).
  - **One Lens score** with a trend arrow.
  - **Comparison against your own history only**, e.g. "bug fixes take 30% fewer turns than in July".
- **Why users care:** a single number to check; rings explain it; progress without leaderboard pressure.
- **Data:** existing thresholds in Settings; per-task-type comparison needs 7.5.
- **Merged from:** G6, J "me vs. past me".
- **Follow-up questions**
  - How is the Lens score weighted, and is the formula shown to users?
  - Should targets auto-suggest from the user's own history?

### 5.4 Working-style portrait

> 🤖 **Claude's pick (delegated):** fixed archetypes (~6), each defined by measurable thresholds shown to the user. Free-form prose only via D-1.

- **What:** an evolving profile of *how* you work with Claude, e.g. "Planner: 20% of turns planning, 3× fewer retries" or "Sprinter". It changes month to month and is shareable, like a personality type.
- **Why users care:** something new to discover about yourself; identity.
- **Data:** gates, tool mix, permission mode, turn structure. Naming may need D-1.
- **Merged from:** J "portrait".
- **Follow-up question:** fixed archetypes defined in advance, or free-form descriptions?

### 5.5 Skill tree

> 🤖 **Claude's pick (delegated):** a curated capability list, versioned in code. The drift detector (2.2) flags new Claude Code capabilities for review.

- **What:** a map of Claude Code capabilities (plan mode, subagents, worktrees, hooks, mods, skills) showing which you use well, which you've never tried, and which your own data suggests would help, e.g. "You often re-explain the project at session start; a CLAUDE.md section would save that." Branches unlock as you adopt them.
- **Why users care:** progression, and learning the tool better.
- **Data:** permission mode, sidechains, worktree state, skill and command usage (2.4).
- **Merged from:** J "skill tree".
- **Follow-up question:** who maintains the capability list as Claude Code adds features (ties to 2.2)?

### 5.6 Goals and weekly experiments

> 📌 **Owner leaning (2026-10-16):** a goal is judged only after a minimum number of sessions (~10) **and** days (7), compared with the previous equal period. Until then it shows "not enough data yet".

> 🤖 **Claude's pick (delegated):** show activity level next to every verdict, and normalise per session, so a quiet week can't pass as a success.

- **What:**
  - **Goals:** turn any lever or recommendation into a tracked goal with a baseline, then measure whether it worked: "You trimmed CLAUDE.md on Oct 3; baseline cache writes are down 18k tokens/session, about $9 saved since."
  - **Weekly experiment:** the tool proposes one small change ("start each session in plan mode this week"); next week it shows the result against your baseline.
  - **"Fix this" hand-off:** from a lever, open a Claude Code session the *user* starts, with the fix as the prompt, in a new worktree and plan mode. Claude Lens never runs it itself.
- **Why users care:** proves the tool paid for itself; you come back to see the result.
- **Data:** #P8-1 levers, #P6-5 cards, local store for goals.
- **Merged from:** G7, H9, J "one experiment a week".
- **Follow-up questions**
  - How long does a goal or experiment run before it's judged: fixed week, or until enough sessions?
  - How are confounders shown (e.g. a quiet week looks "cheaper")?

### 5.7 The fork in the road (coaching)

> 🤖 **Claude's pick (delegated):** on request only, plus at most one "fork of the week" in the morning edition.

- **What:** for an expensive or gate-failing session, point at the turn where it went wrong and sketch a better path, including a better *opening* prompt: "this session spent 9 turns finding the file; naming `server/ingest/tailer.ts` up front would have skipped them."
- **Why users care:** learning from your own mistakes, without blame.
- **Data:** gate evidence (#P6-3), turn structure; needs D-1.
- **Merged from:** H3, J "fork in the road".
- **Follow-up question:** should it run for every flagged session, or only when the user asks?

### 5.8 The playbook that writes itself

> 📌 **Owner leaning (2026-10-16):** promoted rules default to the project's CLAUDE.md, with user-level as an option. The user chooses each time, always after seeing a diff.

> 🤖 **Claude's pick (delegated):** a pattern is "proven" when it shows a consistent effect across ≥10 sessions in ≥2 weeks, with the evidence linked.

- **What:** patterns that prove themselves in your data ("sessions where you name the file up front cost half as much") collect into a personal playbook.
  - Promote any item into CLAUDE.md or a skill with one click.
  - Your best prompts are offered as reusable templates or skills.
  - A setup audit compares CLAUDE.md, skills and agents with observed behaviour and proposes a diff.

  Nothing is applied without the user's click.
- **Why users care:** the tool makes your *other* tool better.
- **Data:** gates, E1/E2 results, baseline weight, skill usage (7.4); needs D-1.
- **Merged from:** H4, J "playbook", J "save as a skill".
- **Follow-up questions**
  - Where do promoted rules go: user-level CLAUDE.md, project CLAUDE.md, or the user's choice each time?
  - What evidence threshold makes a pattern "proven"?

### 5.9 Opt-in peer comparison

> 📌 **Owner leaning (2026-10-16):** team roll-up only, through deliberately shared #P8-6/#P8-7 exports. **No community data collection.**

- **What:** "your cache hit rate is better than 70% of users who opted in", or a comparison against a team roll-up.
- **Why users care:** social comparison is the strongest engagement lever.
- **Data:** only via redacted aggregate export (#P8-6) and roll-up (#P8-7), or a published anonymised percentile file.
- **Merged from:** G10.
- **Follow-up questions**
  - Is any community data collection acceptable under the local-first promise, even opt-in?
  - Team-only first, community later?

---

## 6. Foresight and prevention

The tool knows what's coming and speaks up while it can still help.

### 6.1 Today's forecast

> 🤖 **Claude's pick (delegated):** until task types exist, "similar" means same project with a similar opening (first-turn tools and prompt length), labelled as a naive estimate.

- **What:** "You're starting a large refactor in a big repo; similar sessions have cost about $8 and 2 hours. Your plan window resets at 3 pm." A weather report for your day.
- **Data:** history by project and task type (7.5); plan limits (6.2).
- **Merged from:** J "today's forecast".
- **Follow-up question:** how is "similar session" defined before task types exist?

### 6.2 Plan limits and plan fit

> 🤖 **Claude's pick (delegated):** plan prices are user-entered only, clearly labelled. No shipped defaults that could go stale.

- **What:**
  - **Observed plan-limit usage and reset times:** the Dashboard's subscription tracker today is "estimated until first observed limit event".
  - **Limit planning:** "At this pace you'll hit your weekly limit Thursday; moving the refactor to Friday after the reset keeps you under."
  - **Plan-fit calculator:** "at API prices your last 30 days would cost $612; your plan is $200."
- **Data:** mod `$.session.usage().rateLimits` (`percentUsed`, `resetsAt`) for 🟢 observed (2.6); `api_error` 429s as a transcript-only signal; plan price is user-entered in Settings.
- **Merged from:** D1, J "plan-limit planning", I (`rateLimits`), part of C2.
- **Follow-up question:** should plan prices be user-entered only, clearly labelled, or ship as defaults?

### 6.3 In-the-moment warnings

> 🤖 **Claude's pick (delegated):** all off by default. Each warning is *offered* once, right after the user has lost money to that pattern ("You lost $3.10 to cache expiry this week. Turn on TTL warnings?"). "At most once" means once per session per warning type.

- **What:** warnings shown once, gently, at the point of decision:
  - **Pattern warning:** "this session is following the same pattern as your three most expensive ones."
  - **Model-switch warning:** "switching model will rewrite ~80k cached tokens (≈ $0.30)."
  - **Cache TTL warning:** "cache expires in 30 s", the main cause of TTL-lapse busts.
  - **Compaction advisory:** what compaction will cost against carrying on.
- **Rules:** warn only; never change the model, effort or prompt silently, even though mods allow it.
- **Data:** mod events (`turn.step`, `session.compact`, idle timing) via 2.6; K2 classifier logic.
- **Merged from:** I6, J "early warnings".
- **Follow-up question:** which warnings are on by default, and how is "at most once" enforced?

### 6.4 Budget guard

> 🤖 **Claude's pick (delegated):** the soft warning is the default. The hard block exists as an explicit opt-in and always fails open.

- **What:** warn at a soft daily or monthly budget when a prompt is submitted; optionally block at a hard limit. Fails open: a broken guard never blocks work.
- **Data:** mod `prompt.submit` (2.6), or a `UserPromptSubmit` settings hook reading `insights.json` for mod-less users.
- **Merged from:** H11, I6 (budget).
- **Follow-up question:** should a hard block ever be offered, or is a warning enough?

---

## 7. Deeper cost and workflow insight

Mostly new **dimensions and measures** for the existing metrics engine, the cheapest kind of feature in this codebase. Each new dimension automatically appears in Explore, filters, permalinks and (after #P7-1) MCP.

### 7.1 Pull-request cost accounting

> 🤖 **Claude's pick (delegated):** yes. #P8-9 uses PR as the attribution key when present, falling back to `gitBranch`.

- **What:** "this PR cost $4.20 across 3 sessions and 2 branches." A `pr` dimension and a PR leaderboard on Projects.
- **Data:** `pr-link` (`prNumber`, `prUrl`). 🟢, with 🟡 back-fill by branch for sessions before the PR existed.
- **Merged from:** B1.
- **Follow-up question:** should this feed #P8-9 (GitHub Action) as its attribution key instead of `gitBranch`?

### 7.2 Sub-agent economics

> 🤖 **Claude's pick (delegated):** observability only for now; gate coverage for sidechains stays deferred in `gates.md`.

- **What:** cost, turns, cache hit and failure rate per named sub-agent and the model it ran on; sidechain share of spend over time.
- **Data:** `agent-name`, `isSidechain`, `agentId` 🟢; mod `agent.spawn` (model, teammate) and `$.agent.list()` statuses for outcomes (2.6).
- **Merged from:** B2, I (`agent.spawn`).
- **Follow-up question:** should this extend into gates (`gates.md` defers "sidechain gate coverage")?

### 7.3 Autonomy profile and permission friction

> 🤖 **Claude's pick (delegated):** suggested rules default to `.claude/settings.local.json` (personal, uncommitted). Destructive patterns (`rm -r`, `git push --force`, `git reset --hard`, …) are never suggested.

- **What:**
  - **Autonomy profile:** spend, gate pass rate and edit-without-verify rate by permission mode (default, plan, acceptEdits, bypass).
  - **Permission friction:** "You approved 212 prompts this week, about 38 minutes of waiting. 71% were `Bash(npm test)` and `Bash(npm run verify)`; two allow rules would remove them." Output is a *suggested* rule, never applied automatically.
- **Data:** `permission-mode` lines and fields 🟢; permission decisions and wait time from mod `tool.check` and `tool.call` (2.6).
- **Merged from:** B3, I2.
- **Follow-up question:** should suggested allow rules go to project or user settings, and should safety-sensitive commands be excluded from suggestions?

### 7.4 Slash-command and skill cost

> 🤖 **Claude's pick (delegated):** a run spans from the invocation to the next *user* prompt.

- **What:** "what does `/review` cost me per run?" p50/p90 cost per slash command and skill invocation, trend over time, and skills never used.
- **Data:** `local_command` lines and Skill tool calls 🟢; mod `command.run` and `skill.prompt` (source, plugin) for exact boundaries.
- **Merged from:** B4, I (`command.run`).
- **Follow-up question:** where does a skill run end: at the next user prompt, or at the next skill? Needs a decision.

### 7.5 Task-type dimension

> 🤖 **Claude's pick (delegated):** yes. Rule-based first (branch prefixes like `fix/` and `feat/`, keywords in title/prompt), editable as tags. The model refines it later via D-1.

- **What:** label each session as bug fix / feature / refactor / docs / exploration / ops, enabling "cost per bug fix vs. per feature". Labels are editable and stored as tags.
- **Data:** session title and first prompt; classification needs D-1.
- **Merged from:** H2.
- **Follow-up question:** is a rule-based first version (keywords, branch names) acceptable while D-1 is open?

### 7.6 My setup and what it costs

> 🤖 **Claude's pick (delegated):** yes. The `capture/` hook health check also stays in Data Health.

- **What:** one page listing everything installed, each with its measured cost:
  - plugins, MCP servers, skills, agents, hooks, output styles and mods
  - cost signals: baseline weight, tool-result tokens, hook time and errors, invocation cost, cache busts caused

  It includes a config-change timeline overlaid on the baseline-weight trend, so "baseline grew 18k the week I added that MCP server" has an actual cause.
- **Data:** setup files (2.5); MCP tool-name prefixes and `stop_hook_summary` hook timings 🟢; mod `plugin.register` (`e.uses`) for other mods (2.6).
- **Merged from:** B5, C1, H12, I8.
- **Follow-up question:** should hook overhead also stay in Data Health as a health check on `capture/` itself?

### 7.7 Exact context-baseline breakdown

> 🤖 **Claude's pick (delegated):** show exact character counts, with 🟡 token estimates beside them, calibrated against the first cache write where possible.

- **What:** "Every request carried 23.4k tokens before your prompt: system 8.9k · CLAUDE.md 3.8k · MCP tool descriptions 7.1k (github 5.2k, 31 tools loaded upfront) · skills index 1.9k · reminders 1.7k."
- **Data:** mod `prompt.compose` sections, `tool.describe` (incl. whether deferred), `skill.prompt`, `prompt.attachment` (2.6). Character counts are exact; tokens are 🟡 unless calibrated against the session's first cache write.
- **Merged from:** I1.
- **Follow-up question:** is a 🟡 token estimate acceptable here, or should only character counts be shown?

### 7.8 Root-causing "unknown" cache busts

> 🤖 **Claude's pick (delegated):** per-request section hashes plus a short per-session history (last ~20 requests), so the UI can name *which* section changed. Never the text.

- **What:** hash each section of the request context per request. When K2 sees a cache-creation spike it can't explain, name the section that changed, and so the mod or setting that changed it.
- **Why users care:** shrinks K2's "unknown" bucket; catches mods that bust your cache every turn (the mods docs warn this happens).
- **Data:** 2.6 + 7.7.
- **Merged from:** I7.
- **Follow-up question:** store hashes only per request, or keep a short history to show *what* changed?

### 7.9 Compaction analyzer

> 🤖 **Claude's pick (delegated):** build it anyway as a small panel; it's cheap. Validate on synthetic fixtures until real data accumulates.

- **What:** per compaction: trigger (manual/auto), tokens before → after, the cache bust it caused, turns since the previous one. Fleet view: compactions per week and their cost.
- **Data:** `compactMetadata` (`trigger`, `preTokens`, `postTokens`), already parsed for flags. 🟢
- **Merged from:** C3.
- **Follow-up question:** only 2 compactions in the survey corpus; is there enough real data to design this well?

### 7.10 Hidden waste: interrupted turns and API errors

> 🤖 **Claude's pick (delegated):** API errors start as a Data Health card plus an input to the plan-limit tracker (6.2). Interrupted turns become a #P8-1 lever.

- **What:**
  - **Interrupted turns:** spend on turns you stopped, and what tends to precede an interruption.
  - **API errors and retries:** rate limits, overloads and auth errors, retries, and backoff time ("you lost 14 minutes to retries this week").

  Both become #P8-1 levers.
- **Data:** mod `turn.complete.isAborted` (2.6); `api_error` (`retryAttempt`, `maxRetries`, `retryInMs`) 🟢.
- **Merged from:** I4, C2.
- **Follow-up question:** only 3 `api_error` rows in the survey; a Data Health card, or a full panel?

### 7.11 Tool latency and reliability

> 🤖 **Claude's pick (delegated):** yes. Report tool execution time and permission wait time separately.

- **What:** exact p50/p95 duration and error rate per tool and per MCP server; slowest Bash commands; retried tools. "Which MCP server makes my sessions slow?"
- **Data:** mod `tool.call` timing and `isError` (2.6).
- **Merged from:** I3.
- **Follow-up question:** should tool time exclude time waiting on permission prompts (7.3)?

### 7.12 Real timing: wall, active and API time

> 🤖 **Claude's pick (delegated):** active time for rate measures ($/hour, tokens/hour); wall time in session headers and timelines.

- **What:** three honest clocks per turn and session:
  - **Wall time:** from `turn_duration`.
  - **Active time:** wall time minus away periods.
  - **API time:** around each model request.

  $/hour and tokens/hour use active time, and TTL-lapse busts are shown against real away periods.
- **Data:** `turn_duration` and `away_summary` 🟢; mod `turn.step` timing for API latency and throughput (2.6).
- **Merged from:** A2, E2, I (`turn.step`).
- **Follow-up question:** which clock is the default for duration-based measures?

### 7.13 Lines changed for everyone

> 🤖 **Claude's pick (delegated):** run the `--distinct-values` survey first, as a hard prerequisite.

- **What:** lines added and removed per turn and session, so `$/1k-lines`, Δlines and `$/line` stop being 🔴 for non-premium users.
- **Data:** edit diffs in `toolUseResult` (`structuredPatch`, `oldString`/`newString`); `file-history` snapshots as a second source (2.5). 🟡: counts edits made, not what was committed. The premium lines-changed file stays the 🟢 upgrade.
- **Merged from:** A1, H13 (file-history).
- **Follow-up question:** the survey example shows `structuredPatch: []`. Confirm non-empty diffs are common (`survey-fields.py --distinct-values`) before committing.

### 7.14 Outcome signals: did it finish what it planned?

> 🤖 **Claude's pick (delegated):** yes. Recorded as future evidence for the deferred gate P2.

- **What:**
  - **Planned vs. completed** task items per session: a "finished what it planned" rate.
  - **Plan-mode documents linked to sessions:** cost of planning vs. executing.
- **Why users care:** an honest outcome signal that cost data lacks.
- **Data:** `tasks/` and `plans/` (2.5).
- **Merged from:** H13 (tasks, plans).
- **Follow-up question:** could this feed the deferred gate P2 (plan overhead)?

### 7.15 Parallel work view

> 🤖 **Claude's pick (delegated):** read-only. Show a copyable `claude stop <id>` command, never a stop button.

- **What:**
  - **Lanes:** concurrent sessions per worktree on the Sessions timeline, with throughput and cost per lane: "is running 3 lanes faster, or just 3× the spend?"
  - **Background agents:** what's running now and what it's costing, with a link to logs. Stopping one goes through `claude stop` with explicit confirmation.
- **Data:** `worktree-state` 🟢; `claude agents` output.
- **Merged from:** E1, H10.
- **Follow-up question:** should Claude Lens ever offer a "stop" action, or stay read-only?

### 7.16 What-if repricer

> 🤖 **Claude's pick (delegated):** inside lever cards first ("fixing this saves ~$X"); a standalone what-if tool in Explore later.

- **What:** replay history under a hypothetical ("all Sonnet instead of Opus", "1h cache TTL instead of 5m", "no mid-session model switches") and show the delta vs. actual, by project. Gives levers a "what would fixing this save?" number.
- **Caveat:** a pricing counterfactual only; it can't account for quality or turn-count changes.
- **Merged from:** D2.
- **Follow-up question:** should results be shown alongside levers (#P8-1), or as their own tool?

---

## 8. AI that stays out of the way

The AI acts as editor, librarian and coach, **never a chat window**.

**Principles**
1. **Ambient, not conversational.** Output appears where you'd look anyway: a headline, a margin note, a chapter title, a feed card.
2. **Pointing, not typing.** Select a chart region or click a turn; the explanation appears beside it.
3. **Every sentence has a receipt.** Anything the AI writes links to the sessions and turns it came from. No evidence, no sentence.
4. **Quiet by default.** At most one unprompted suggestion a day.
5. **Learns your taste.** Every AI card has "useful / not useful / less like this", tuned for usefulness, not time spent.
6. **Editorial voice.** A colleague's notes ("Tuesday's spike was the Fastify migration"), not a bot ("Great question!").
7. **Easy to ignore, easy to undo.** Every AI feature can be turned off; nothing changes your setup without your click.

**Follow-up question:** should these principles be recorded in the plan's decisions log, like the D-4 guardrails?

> 🤖 **Claude's pick (delegated):** keep them here until the backlog is promoted, then log them together with D-4.

### 8.1 Self-labelling charts

> 🤖 **Claude's pick (delegated):** label anomalies only, at most ~3 labels per chart, with the rest behind a "show all notes" toggle.

- **What:** spikes and dips get small automatic notes: Tuesday's spike says "migration to Fastify", last week's dip says "vacation". Charts explain themselves without being asked.
- **Why users care:** the most invisible AI on the list, and possibly the most useful.
- **Data:** session titles and content around the anomaly; needs D-1 for good labels.
- **Merged from:** J "self-labelling charts".
- **Follow-up question:** label only anomalies, or every notable point? How many labels before a chart gets noisy?

### 8.2 Ask by pointing

> 🤖 **Claude's pick (delegated):** keep the plain-language filter box. It produces a visible, editable query and never a conversation, so it fits "never a chat".

- **What:** select any chart region or turn to get a short "why" card beside it. Where typing is unavoidable, a plain-language **filter** box ("which project's cache hit dropped most since September?") produces a visible, editable query that the existing engine answers. The model only writes the query, so it can't make up numbers.
- **Data:** the existing `MetricsQuery` contract; needs D-1.
- **Merged from:** H1, J principle "pointing, not typing".
- **Follow-up question:** is the plain-language filter box acceptable under "never a chat", or should it be dropped in favour of pointing only?

---

## 9. Wellbeing (opt-in)

### 9.1 Frustration map and "take a break"

> 📌 **Owner leaning (2026-10-16):** kept. Opt-in and off by default, rule-based detection first, shown in the dashboard only, never inside Claude Code.

> 🤖 **Claude's pick (delegated):** detection never sends text anywhere (D-3), even when model routes exist.

- **What:**
  - **Frustration map:** prompts that read as frustrated ("still broken", "no!!", repeated corrections) mapped against time of day and session length: "After 10 pm your sessions cost 2× and fail checks 3× more often."
  - **"Take a break":** when a session is looping and frustration is rising, a quiet suggestion to step away.
- **Why users care:** the tool cares about the person, not just the bill.
- **Rules:** off by default, never shared, never phrased as judgement.
- **Data:** prompt text (D-3); good detection likely needs D-1.
- **Merged from:** J "mood and wellbeing".
- **Follow-up questions**
  - Is this too personal for the product's tone, even opt-in?
  - Should "take a break" appear only in the dashboard, or also inside Claude Code (3.4)?

---

## Appendix A: Data sources the app doesn't use yet

### A.1 Transcript line types the app ignores (survey corpus)

| Line type (data-model §) | n | Carries | Used by |
|---|---|---|---|
| `pr-link` (§3.16) | 20 | `prNumber`, `prUrl` | 7.1, 3.3, 4.4 |
| `agent-name` (§3.13) | 123 | sub-agent / session name | 7.2 |
| `permission-mode` (§3.8), `permissionMode` | 811 / 467 | default / plan / acceptEdits / bypass | 7.3, 5.5 |
| `system/turn_duration` (§3.10) | 492 | `durationMs`, `messageCount` | 7.12 |
| `system/stop_hook_summary` (§3.9) | 546 | `hookInfos[].command`, `durationMs`, `hookErrors`, `preventedContinuation` | 7.6 |
| `system/api_error` (§3.20) | 3 | `error`, `retryAttempt`, `maxRetries`, `retryInMs` | 7.10, 6.2 |
| `system/local_command` (§3.15) | 63 | slash-command invocations | 7.4 |
| `system/away_summary` (§3.14) | 94 | idle / away periods | 7.12 |
| `worktree-state` (§3.17) | 18 | attached worktree | 7.15 |
| `toolUseResult.structuredPatch` / `oldString` / `newString` | 907 / 712 | edit diffs | 7.13 |
| `system/compact_boundary.compactMetadata` (§3.21) | 2 | `trigger`, `preTokens`, `postTokens` | 7.9 |
| `ai-title`, `custom-title` | — | session titles | 2.3 |

### A.2 Traces a capture mod can collect (official mods docs)

| Event / API | Gives | Used by |
|---|---|---|
| `turn.step` → `result.usage` (`input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, `model`), `e.agentId`, `serverToolUses` | per-request usage plus wall time and time to first token | 7.12, 6.3 |
| `turn.start` / `turn.complete` (`turnId`, `durationMs`, `usage`, `isAborted`) | exact turn boundaries, interruptions | 7.10, 3.4 |
| `tool.call` (result `isError` / `deny`) | exact tool time and outcome | 7.11 |
| `tool.check` (`allow` / `ask` / `deny`, `agentId`) | permission decisions and waits | 7.3 |
| `session.measure`, `$.session.usage()` → `{ startedAt, context: { tokens, window, percent }, rateLimits: [{ kind, percentUsed, resetsAt }], cost }` | true ctx %, observed plan limits, cost | 6.2, 3.4 |
| `prompt.compose`, `prompt.context`, `prompt.attachment`, `tool.describe`, `skill.prompt` | exact request-context composition | 7.7, 7.8 |
| `agent.spawn`, `$.agent.list()` | sub-agent model and outcome | 7.2 |
| `command.run` | slash-command runs | 7.4 |
| `session.compact`, `session.end` (`reason`) | compaction timing; why a session ended | 7.9, 6.3 |
| `plugin.register` (`e.uses`) | other mods and what they use | 7.6 |
| `classic.*` (stdin JSON incl. `transcript_path`) | settings-hook events in process | joins traces to transcripts |

### A.3 Other local Claude Code state (`~/.claude`, CC 2.1.301)

`tasks/`, `plans/`, `file-history/`, `history.jsonl`, `settings.json`, `plugins/installed_plugins.json`, `skills/`, `agents/`, `output-styles/`. See 2.5.

### A.4 The `claude` CLI as an action surface

`--resume`, `--fork-session`, `--from-pr`, `-w` (worktree), `--bg` with `claude agents` / `logs` / `stop`, `claude mcp list`, `claude plugin`. Headless model calls (`-p` with `--tools ""`, `--model`, `--max-budget-usd`, `--json-schema`, `--no-session-persistence`) only if D-1 allows route B.

---

## Appendix B: Claude Code mods, background and risks

**What mods are.** Claude Code plugins with a JavaScript/TypeScript hooks module that runs inside the Claude Code process.
- **Events:** `on(event, matcher?, ($, e, next) => …)` hooks can observe, rewrite or answer events.
- **UI:** a mod can draw a side pane, a band above the prompt, toasts, transcript log lines, a line under each answer and the status line, and can redraw existing sites (spinner, `TurnDuration`).
- **Tooling:** `claude plugin validate` checks a mod; `claude plugin test` tests it.
- **Release:** third-party reports say mods went public and on by default in Claude Code 2.1.287 (2026-10-01).

**Risks**
- **API churn:** the GitHub types can lag the installed build. Pin a minimum version; test with `claude plugin test` in CI.
- **Availability:** orgs can disable mods (`allowManagedModsOnly`, `disableAllHooks`). Mod-sourced values need the "🔴 unavailable, never 0" treatment.
- **Trust:** `tool.call` and `prompt.submit` access is powerful. Request the smallest `uses` set, publish it, and keep observation and guards separately enabled.
- **Unverified details:** release date and version come from third-party write-ups; several fields require v2.1.29x. Re-check against the installed build's types before requirements.

**Sources**
- Official: [reference](https://code.claude.com/docs/en/plugins/mods/reference) · [events](https://code.claude.com/docs/en/plugins/mods/events) · [interface](https://code.claude.com/docs/en/plugins/mods/interface)
- Community: [Better Stack](https://betterstack.com/community/guides/ai/claude-code-mods.md) · [The New Stack](https://thenewstack.io/anthropic-claude-code-mods-plugins/) · [Capital & Compute: monitoring mods](https://capitalandcompute.net/blog/claude-code-mods-for-monitoring-a-session/) · [Capital & Compute: dashboard mods](https://capitalandcompute.net/blog/claude-code-dashboard-mods/) · [Kanaries tutorial](https://docs.kanaries.net/topics/AICoding/claude-code-mods)

---

## Appendix C: Brainstorm notes worth keeping

**What users want answered.** Totals say what was spent. Users actually want to know:
1. What did I get done, and what did I leave hanging?
2. Have I solved this before?
3. Am I getting better at working with AI?
4. Was it worth it?
5. What's about to happen?

Sections 3–6 map onto these.

**The three that would pull the brainstormer back as a user** (a personal view, not a roadmap ranking):
- standup notes + open loops (3.2, 3.3)
- déjà vu (4.1)
- self-labelling charts + highlight reels (8.1, 4.3)

**Cheapest starting points** (dependency, not preference): 2.3 session titles and 2.4 signal ingest need no decisions; 3.1 and 5.1 need only the bug pass (2.1).

---

## Appendix D: Old ID → new ID map

Earlier drafts of this file used section IDs §0, A–J. Where one new entry absorbed several, all old IDs point to it.

| Old | New | | Old | New |
|---|---|---|---|---|
| §0 | 2.1 | | H1 | 8.2 |
| A1 | 7.13 | | H2 | 7.5 |
| A2 | 7.12 | | H3 | 5.7 |
| B1 | 7.1 | | H4 | 5.8 |
| B2 | 7.2 | | H5 | 3.1 |
| B3 | 7.3 | | H6 | 4.3 |
| B4 | 7.4 | | H7 | 2.3 |
| B5 | 7.6 | | H8 | 3.3 |
| C1 | 7.6 | | H9 | 5.6 |
| C2 | 7.10, 6.2 | | H10 | 7.15 |
| C3 | 7.9 | | H11 | 6.4 |
| D1 | 6.2 | | H12 | 7.6, 2.5 |
| D2 | 7.16 | | H13 | 2.5, 7.13, 7.14 |
| E1 | 7.15 | | H open question | D-1 |
| E2 | 7.12 | | I0 | 2.6 |
| F1 | 2.2 | | I1 | 7.7 |
| G1 | 3.4 | | I2 | 7.3 |
| G2 | 3.1 | | I3 | 7.11 |
| G3 | 3.1 | | I4 | 7.10 |
| G4 | 5.1 | | I5 | 3.4 |
| G5 | 5.2 | | I6 | 6.3, 6.4 |
| G6 | 5.3 | | I7 | 7.8 |
| G7 | 5.6 | | I8 | 7.6 |
| G8 | 3.5 | | I9 | D-1 (route C) |
| G9 | 3.4 | | I design questions | D-2, D-3, D-5 |
| G10 | 5.9 | | G guardrails | D-4 |
| | | | J items | 3.x, 4.x, 5.x, 6.x, 8.x, 9.1 |
