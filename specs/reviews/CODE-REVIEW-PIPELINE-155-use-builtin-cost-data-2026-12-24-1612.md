# Review Report

## Metadata

| Field | Value |
|-------|-------|
| **Review Mode** | Pipeline: ARCH-155-use-builtin-cost-data (`auto`, first review) |
| **Target** | specs/architecture/ARCH-155-use-builtin-cost-data.md, branch `fix/155/use-builtin-cost-data` |
| **Date** | 2026-12-24 16:12 |
| **Diff** | `git diff e7869aa...HEAD` (HEAD = `36c8885`), for each check |
| **Tech Stack** | TypeScript (strict), Node.js >=22, Fastify server, React 19 + Vite client (wouter, TanStack Query, ECharts), Vitest, Testing Library, Cypress, Biome. No database |
| **Checks Run** | `task-completion`, `requirement-coverage`, `security`, `runtime-behavior`, `error-handling`, `async-patterns`, `performance`, `migration`, `test-coverage`, `typescript-strictness`, `react-patterns`, `accessibility`, `code-quality`, `documentation` |
| **Checks Skipped** | `config-dependencies` — no configuration or dependency change in the diff; `express-patterns` — the server uses Fastify, and no route or middleware changed; `database-patterns` — the project has no database |
| **Files Changed** | 37 |
| **Lines Changed** | +5774 / -102 |

## Review Process

- [x] Preflight checks passed
- [x] Diff gathered (37 files, 6622 lines)
- [x] Tech stack detected: TypeScript (strict), Node.js >=22, Fastify server, React 19 + Vite client (wouter, TanStack Query, ECharts), Vitest, Testing Library, Cypress, Biome. No database
- [x] Context read (CLAUDE.md, AGENTS.md)
- [x] Checks selected by the `auto` rules
- [x] 14 checks dispatched: `task-completion`, `requirement-coverage`, `security`, `runtime-behavior`, `error-handling`, `async-patterns`, `performance`, `migration`, `test-coverage`, `typescript-strictness`, `react-patterns`, `accessibility`, `code-quality`, `documentation`
- [x] Results collected and deduplicated
- [x] Report compiled
- [x] Verdict determined
- [x] Report saved with save-report.sh

## Verdict: FAIL

**Open blocking findings:** F1 F2 F3
**Required checks with no usable report:** none

No check found a defect in the product code that blocks. The three Medium findings are all in test files: one missing assertion of the turn cost, repeated test data, and one large test file. Five Low findings are suggestions.

### Finding Counts

The checks `task-completion` and `requirement-coverage` reported the same finding (F1). The table counts it one time, under Task Completion.

| Category | 🔴 | 🟠 | 🟡 | 💭 | ⚠️ |
|----------|-----|-----|-----|-----|-----|
| Task Completion | 0 | 0 | 1 | 0 | 0 |
| Requirement Coverage | 0 | 0 | 0 | 0 | 0 |
| Security | 0 | 0 | 0 | 0 | 0 |
| Runtime Behavior | 0 | 0 | 0 | 1 | 0 |
| Error Handling & Observability | 0 | 0 | 0 | 0 | 0 |
| Async Patterns | 0 | 0 | 0 | 0 | 0 |
| Performance | 0 | 0 | 0 | 0 | 0 |
| Migration & Breaking Changes | 0 | 0 | 0 | 0 | 0 |
| Test Coverage & Quality | 0 | 0 | 0 | 0 | 0 |
| TypeScript Strictness | 0 | 0 | 0 | 0 | 0 |
| React / Next.js Patterns | 0 | 0 | 0 | 0 | 0 |
| Accessibility | 0 | 0 | 0 | 0 | 0 |
| Code Quality & Conventions | 0 | 0 | 2 | 2 | 0 |
| Documentation | 0 | 0 | 0 | 2 | 0 |
| **Total** | **0** | **0** | **3** | **5** | **0** |

## Prioritized Action Items

### Must Fix (🔴 Critical / 🟠 High)

None.

### Should Address (🟡 Medium)

- **F1** — `server/ingest/pipeline.test.ts:732` — T5.4 (verifies E3.6) requires the cost of turn 1 after a later read. The test reads `timeline[0].cost`, which is the cost of a call. No automated test asserts `turns[0].cost`. The product is correct today (gate row C5.1 / E3.6 is `PASS`). Fix: read `detail.json().turns[0].cost` for `turn`, and optionally keep `timeline[0].cost` as `call`. (Found by `task-completion` #1 and `requirement-coverage` #1.)
- **F2** — `server/routes/turn-inspector.test.ts:61` — `WRITE_1H_SESSION` and `WRITE_1H_LINES` are exact copies of `server/routes/session-detail.test.ts:61`. Other tests build the same line by hand: `analysis.test.ts:284`, `measures.test.ts:108`, `pipeline.test.ts:401`, `cache-lab.test.ts`, `pricing.test.ts`. Fix: add one test helper, for example `test/transcript-lines.ts` with `assistantUsageLine({ id, timestamp, model, usage })`, and use it in these files. At minimum, share `WRITE_1H_LINES` between the two route tests. (Found by `code-quality` #1.)
- **F3** — `server/ingest/pipeline.test.ts:492` — The diff grows the file from 633 to 1289 lines, and the new block has its own helpers. Fix: move the two `#155` describe blocks to a colocated file, for example `pipeline.final-usage.test.ts`. (Found by `code-quality` #2.)

### Nice to Have (💭 Low)

- **F4** — `server/store/store.ts:151` — `updateUsage` replaces the call in `state.calls`, but `state.turns` keeps the old object until the debounced `recompute`. In that window, a call can lose its turn in `/api/metrics` and Cache Lab. It corrects itself at the next flush. (Found by `runtime-behavior` #1.)
- **F5** — `server/metrics/measures.ts:171` — `opusUncachedPrice` and `uncachedPrice` have the same formula body. Extract `uncachedCost(usage, rate)`. (Found by `code-quality` #3.)
- **F6** — `server/ingest/parse-transcript.ts:430` — The `duplicate` case makes a long loop longer. Extract `mergeRepeatedUsage(…)`. (Found by `code-quality` #4.)
- **F7** — `specs/gates.md:96` — The document does not have the rule for the 1-hour share of rewritten tokens. (Found by `documentation` #1.)
- **F8** — `README.md:75` — The README does not say that a 1-hour cache write costs 2× the input price. (Found by `documentation` #2.)

## Manual Checks Required

None.

---

## Task Completion

**Verification Plan (tdd: T1–T6 · checklist: T7):** 109/110 items verified. Tests were read statically and not run. "Gate" is run a-0014 in `specs/qa/QA-RESULTS-155-use-builtin-cost-data.md`, commit `c99adda`: 107 rows, all `PASS`. Only `specs/` files changed between `c99adda` and HEAD.

| # | Item | Status | Evidence |
|---|------|--------|----------|
| 1 | T1.1–T1.3, T1.13–T1.20, T1.22, T1.23 (price of one call by its durations) | ✅ Verified | `server/metrics/measures.test.ts`, "priceCall — cache write durations (#155)": starts from a transcript line and asserts each expected cost |
| 2 | T1.4 + guard "session cost is the sum of the call costs" | ✅ Verified | `server/ingest/pipeline.test.ts`, "session cost with 1-hour cache writes (#155)": asserts 8 and 13 |
| 3 | T1.5, T1.6 (Session Detail, Turn Inspector) | ✅ Verified | `server/routes/session-detail.test.ts` asserts `timeline[0].cost` 8; `server/routes/turn-inspector.test.ts` asserts `waterfall.calls[0].cost` 8 |
| 4 | T1.7, T1.8 (custom prices) | ✅ Verified | `measures.test.ts`, "with a custom price": asserts 6 and 1 |
| 5 | T1.9, T1.10 (savings) | ✅ Verified | `measures.test.ts`: `routingSavingsComputed` 4, `cacheSavingsComputed` 3.8 |
| 6 | T1.11, T1.21 (no new field; unpriced model) | ✅ Verified | `server/routes/pricing.test.ts`: exact key sets; cost 0 and `unpricedModels` |
| 7 | T1.12 (reported cost) | ✅ Verified | `pipeline.test.ts`: `costObserved` 0.42 |
| 8 | T1 guards: loss function, total of 0 or less | ✅ Verified | `measures.test.ts` "rewriteLoss (#155 A3)": 4.8 and 7.8; `server/store/token-usage.test.ts`: `{-100, 0}` |
| 9 | T2.1 (actual cost by route) | ✅ Verified | `server/routes/cache-lab.test.ts`: `economics.actualCost` 8 |
| 10 | T2.2–T2.11 + guard (unpriced call in range) | ✅ Verified | `server/cache/analysis.test.ts`, "cache write durations (#155)": asserts each loss, net, savings and `null` value |
| 11 | T3.1–T3.4, T3.6–T3.9 + guard | ✅ Verified | `server/scorecard/fleet.test.ts`, "priceWasteEntry with both cache-write prices (#155 T3)": asserts tokens, `rewritten1hTokens` and `costEstimate` |
| 12 | T3.5 / AC1 (rules do not change) | ✅ Verified | `classifier.ts`, `classifier.test.ts` and `engine.test.ts` are not in the diff; `engine.ts` numstat is 5 added, 0 removed. Gate C3.4 / AC1 `PASS` |
| 13 | T4.1–T4.17 + 4 guards | ✅ Verified | `server/ingest/parse-transcript.test.ts`, "final usage of repeated lines (#155)"; `token-usage.test.ts`, "selectFinalUsage (#155 A6)" |
| 14 | T5.1–T5.3, T5.5–T5.29 | ✅ Verified | `pipeline.test.ts`, "final usage across reads, files and restarts (#155)": one or more matching assertions for each scenario |
| 15 | T5.4 (session cost **and turn cost** after a later read) | ❌ Partial | Session cost is asserted. The value named `turn` is the cost of a call (`pipeline.test.ts:732`), and no assertion reads the turn cost. The behavior is proved by gate C5.1 / E3.6 `PASS` (`turns[0].cost` 0.00002, then 0.01) |
| 16 | T5 resilience (unknown call; read order) | ✅ Verified | `server/store/store.test.ts` "ignores an update for a call that a reset removed…"; `pipeline.test.ts` "…when its file is read first" |
| 17 | T5 guards (version only; earlier call object) | ✅ Verified | `pipeline.test.ts` and `server/ingest/warm-cache.test.ts` (version 3 rejected, same entry loads with the current version); `store.test.ts` "does not change the call object that it gave before the update" |
| 18 | T6.1, T6.2 + guard | ✅ Verified | `client/src/pages/settings/PricingEditor.test.tsx`: exact label, value `5`, four named inputs, no 1-hour input; the save test asserts the full `CUSTOM` rate |
| 19 | T7.1, T7.2 (document) | ✅ Verified | `docs/claude-lens-architecture.md:224`, `:188`; Evidence rows T7.1, T7.2; gate C7.1 / N3.1, N3.2 `PASS` |
| 20 | T7.3, T7.4 (`verify`, `test:e2e`) | ✅ Verified | Evidence rows with exit code 0; gate C7.2 / N1.1 (167 files, 2079 tests), N1.2 `PASS` |
| 21 | T7.5 (no weaker test) | ✅ Verified | Removed test lines are only imports and the "Cache write" label query; gate C7.2 / N1.3 `PASS` |

**Change Footprint Adherence:**

| ARCH Footprint Row | In Diff? | Notes |
|--------------------|----------|-------|
| Modified: `server/store/token-usage.ts` | ✅ | `splitCacheWrite` (T1), `selectFinalUsage` (T4, "Also touches") |
| Modified: `server/metrics/measures.ts` | ✅ | Three formulas share `cacheWriteCost`; `rewriteLoss` exported; comment corrected |
| Modified: `shared/pricing-contract.ts` | ✅ | Comment only |
| Modified: `server/cache/analysis.ts` | ✅ | Uses `priceCall`, `uncachedPrice`, `rewriteLoss` |
| Modified: `shared/cache-lab-contract.ts` | ✅ | Comment only |
| Modified: `server/scorecard/engine.ts` | ✅ | Added lines only |
| Modified: `server/scorecard/fleet.ts` | ✅ | matches |
| Modified: `shared/scorecard-contract.ts` | ✅ | `rewritten1hTokens` |
| Modified: `server/ingest/parse-transcript.ts` | ✅ | Final usage in one read; `usageUpdates` |
| Modified: `shared/types.ts` | ✅ | Optional `usageMissing` |
| Modified: `server/store/store.ts` | ✅ | Both state creation sites changed; comment corrected |
| Modified: `server/ingest/warm-cache.ts` | ✅ | Version 3 → 4 |
| Modified: `client/src/pages/settings/PricingEditor.tsx` | ✅ | One label |
| Modified: `docs/claude-lens-architecture.md` | ✅ | Two rules |
| Touched-not-changed: `server/ingest/tailer.ts` | ✅ untouched | T5.2 test exists (🛑 static only — not run) |
| Touched-not-changed: `server/ingest/pipeline.ts` | ✅ untouched | T5.5, T5.7, T5.9 tests exist (🛑 static only) |
| Touched-not-changed: `server/cache/classifier.ts` | ✅ untouched | AC1; existing tests unchanged (🛑 static only) |
| Touched-not-changed: `server/store/reconcile-premium.ts` | ✅ untouched | T5.23 test asserts `apiMs` 5200 and `costObserved` 0.42 (🛑 static only) |
| Touched-not-changed: `server/store/derive-session.ts` | ✅ untouched | T1.4, the sum guard, and the session part of T5.4 (🛑 static only) |
| Touched-not-changed: `server/session-detail/projector.ts` | ✅ untouched | T1.5 test (🛑 static only) |
| Touched-not-changed: `server/turn-inspector/projector.ts` | ✅ untouched | T1.6 test (🛑 static only) |
| (outside Files Expected) `test/fixtures/projects/-Users-demo-project-alpha/11111111-1111-4111-8111-111111111111.jsonl`, `test/fixtures/README.md` | ✅ accepted | TASKS `## Decisions` row 2 names both files and gives the reason |
| (run files) `specs/**` | ✅ accepted | Plan, context, bindings, results and state files of the run |

**Areas of Impact (M/H risk):**

| Area | Risk | Callout addressed? | Regression-guard tests? |
|------|------|--------------------|------------------------|
| Each page that shows a computed cost or a loss | M | ✅ One split feeds all formulas; no second copy of a price formula remains | 🛑 static only — T1.4–T1.6, T1.9, T1.10, T2.1 exist + assert |
| Store and live updates | H | ✅ Only the usage changes, on a copy at the same position; unknown calls are ignored | 🛑 static only — T4.8, T4.9, T5.22–T5.24, the resilience tests and the object guard exist + assert |
| Cache Lab with an unpriced model | M | ✅ `actualCostFor` keeps the `lookupRate` check before `priceCall` | 🛑 static only — T2.6 and the guard exist + assert `null` |

**Scope:** ✅ Respected — no file under "Must NOT modify" is in the diff. No price field was added, `server/cli.ts` and the plan checkboxes are unchanged, and the duplicate counters are unchanged.
**ARCH Decisions:** ✅ Followed — A1 to A10. T2 calculates the event loss in `classifyStream` and not with `callsById`. This changes an Implementation Note, not an ARCH decision. `## Decisions` row 1 records it, and a test covers it.

**Counts:** 🔴 0 · 🟠 0 · 🟡 1 · 💭 0 · ⚠️ 0

### Findings

| # | Severity | File | Line | Issue | Recommendation |
|---|----------|------|------|-------|----------------|
| 1 | 🟡 Medium | `server/ingest/pipeline.test.ts` | 732 | T5.4 (verifies E3.6) requires that the cost of **turn 1** in `GET /api/sessions/:id` is $0.01 after the later read. The test sets `turn: detail.json().timeline[0].cost`, which is the cost of a **call**. The turn cost is a separate calculation (`server/session-detail/projector.ts:380-394`, field `turns[].cost`), and no assertion reads it. A regression in only the turn total after a usage update passes this test. The product is correct today: gate C5.1 / E3.6 is `PASS` with `turns[0].cost` 0.01. The gap is in the permanent suite only | Read `detail.json().turns[0].cost` for `turn`. Optionally keep `timeline[0].cost` under the name `call` |

### Review Comments

**#1 — `server/ingest/pipeline.test.ts:732`**
I noticed that `turn` in the `costs()` helper reads `timeline[0].cost`, and each `timeline` item is one call. T5.4 asks for the cost of turn 1, which the projector calculates separately in `turns[].cost`. The gate run proved the turn cost one time, but the permanent suite does not protect it. Would it make sense to assert both?

```ts
call: detail.json().timeline[0].cost,
turn: detail.json().turns[0].cost,
```

`each()` then needs `call: value` too. What do you think?

### Coverage Checklist
- [x] `server/store/token-usage.ts`, `server/store/token-usage.test.ts` — A1 ✅, A6 ✅, T1/T4 guards ✅ → no issues
- [x] `server/metrics/measures.ts`, `server/metrics/measures.test.ts` — three formulas ✅, A3 ✅, comment ✅, T1 scenarios ✅ → no issues
- [x] `shared/pricing-contract.ts`, `shared/cache-lab-contract.ts` — comment only ✅ → no issues
- [x] `server/routes/session-detail.test.ts`, `server/routes/turn-inspector.test.ts`, `server/routes/pricing.test.ts`, `server/routes/cache-lab.test.ts` — T1.5, T1.6, T1.11, T1.21, T2.1 ✅ → no issues
- [x] `server/cache/analysis.ts`, `server/cache/analysis.test.ts` — A2 ✅, A3 ✅, T2.2–T2.11 ✅, guard ✅, Decision 1 ✅ → no issues
- [x] `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`, `shared/scorecard-contract.ts`, `server/scorecard/fleet.test.ts` — A4 ✅, AC1 ✅, T3 scenarios ✅ → no issues
- [x] `server/ingest/parse-transcript.ts`, `shared/types.ts`, `server/ingest/parse-transcript.test.ts` — A5 ✅, A7 ✅, counters unchanged ✅, T4 scenarios ✅ → no issues
- [x] `server/store/store.ts`, `server/store/store.test.ts` — A8 ✅, A9 ✅, both state sites ✅, comment ✅ → no issues
- [x] `server/ingest/warm-cache.ts`, `server/ingest/warm-cache.test.ts` — A10 ✅ → no issues
- [x] `server/ingest/pipeline.test.ts` — T1.4, T1.12 ✅, T5.1–T5.3, T5.5–T5.29 ✅, T5.4 ⚠️ → Finding #1
- [x] `client/src/pages/settings/PricingEditor.tsx`, `client/src/pages/settings/PricingEditor.test.tsx` — T6.1, T6.2, guard ✅ → no issues
- [x] `docs/claude-lens-architecture.md` — T7.1, T7.2 ✅ → no issues
- [x] `test/fixtures/**` — outside Files Expected, accepted by Decision 2 ✅ → no issues
- [x] `specs/tasks/TASKS-155-use-builtin-cost-data.md` — each task `done` ✅, T7 Evidence block has all 5 rows ✅ → no issues
- [x] Must NOT modify (`derive-session.ts`, both `projector.ts`, `classifier.ts`, `classifier.test.ts`, `engine.test.ts`, `tailer.ts`, `pipeline.ts`, `reconcile-premium.ts`) — not in the diff ✅
- [x] Areas of Impact (M, H, M) — callouts and guard tests ✅

---

## Requirement Coverage

**Suite run:** *(not executed. This is static analysis only: tests were audited for assertion content, not run)*

**Criteria:** 105/106 covered · 1 weak (automated test only; the task check proves it) · 0 uncovered · 0 manual · 0 pending operator

**Mechanical pass**
- Each of the 106 criterion rows (105 in the REQ, plus AC1) is claimed by a `(verifies …)` case tag in TASKS and by a `Verifies:` line in the QA plan.
- The last complete results section is run `a-0014`, station B, commit `c99adda`. Its 107 criterion rows, plus `build` and `suite`, are all `PASS`. There is no `FAIL`, `UNKNOWN` or `PENDING-OPERATOR` row.
- `git diff --stat c99adda HEAD` shows changes in `specs/` only, so those results apply to the code at HEAD (`36c8885`).
- Each changed production file traces to a requirement through the ARCH footprint.

"Run" is 🛑 static only for each test cited below. The task check in brackets is a `PASS` row of `a-0014`.

Short names: `measures` = `server/metrics/measures.test.ts`, `analysis` = `server/cache/analysis.test.ts`, `fleet` = `server/scorecard/fleet.test.ts`, `parse` = `server/ingest/parse-transcript.test.ts`, `pipeline` = `server/ingest/pipeline.test.ts`, `pricing` = `server/routes/pricing.test.ts`, `editor` = `client/src/pages/settings/PricingEditor.test.tsx`.

| Req | Criterion (abridged) | Test evidence | Run | Status |
|-----|----------------------|---------------|-----|--------|
| R1.1 | 1M 1-hour → $8.00 | `measures:312`, from a transcript line [C1.1] | 🛑 | ✅ Covered |
| R1.2 | 1M 5-minute → $5.00 | `measures:323` [C1.2] | 🛑 | ✅ Covered |
| R1.3 | 400k/600k → $6.80 | `measures:324` [C1.2] | 🛑 | ✅ Covered |
| R1.4 | session cost $8.00 | `pipeline:462` [C1.1] | 🛑 | ✅ Covered |
| R1.5 | Session Detail call cost $8.00 | `server/routes/session-detail.test.ts:110` [C1.1] | 🛑 | ✅ Covered |
| R1.6 | Turn Inspector call cost $8.00 | `server/routes/turn-inspector.test.ts:143` [C1.1] | 🛑 | ✅ Covered |
| R1.7 | Cache Lab actual cost $8.00 | `server/routes/cache-lab.test.ts:99` [C2.1] | 🛑 | ✅ Covered |
| R1.8 | custom input 3 → 1-hour $6.00 | `measures:353` [C1.3] | 🛑 | ✅ Covered |
| R1.9 | custom write 1 → 5-minute $1.00 | `measures:361` [C1.3] | 🛑 | ✅ Covered |
| R1.10 | routing savings $4.00 | `measures:856` [C1.4] | 🛑 | ✅ Covered |
| R1.11 | cache savings $3.80 | `measures:695` [C1.4] | 🛑 | ✅ Covered |
| R1.12 | no new price field | `pricing:133`, exact key sets of config, `rate`, `defaultRate` [C1.3] | 🛑 | ✅ Covered |
| R1.13 | reported cost unchanged | `pipeline:476`, $0.42 [C1.5] | 🛑 | ✅ Covered |
| R2.1 | 1-hour bust $7.80 | `analysis:359` [C2.2] | 🛑 | ✅ Covered |
| R2.2 | 5-minute bust $4.80 | `analysis:360` [C2.3] | 🛑 | ✅ Covered |
| R2.3 | waste, 1-hour $7.80 | `fleet:253`, tokens and cost [C3.1] | 🛑 | ✅ Covered |
| R2.4 | Net -$4.00 | `analysis:338` [C2.2] | 🛑 | ✅ Covered |
| R2.5 | Lost to busts $7.80, first write excluded | `analysis:338`, also `bustCount` 1 [C2.2] | 🛑 | ✅ Covered |
| R2.6 | mixed bust $6.60 | `analysis:361` [C2.3] | 🛑 | ✅ Covered |
| R2.7 | waste, 5-minute $4.80 | `fleet:260` [C3.1] | 🛑 | ✅ Covered |
| R2.8 | Saved by cache $3.80 | `analysis:338` [C2.2] | 🛑 | ✅ Covered |
| R3.1 | 1 then 500 → 500 | `parse:247` [C4.1] | 🛑 | ✅ Covered |
| R3.2 | call count 1 | `parse:247`, helper asserts length 1 [C4.1] | 🛑 | ✅ Covered |
| R3.3 | Duplicates +1 on Data Health | `parse:257`, result and health snapshot [C4.1] | 🛑 | ✅ Covered |
| R3.4 | 20 input tokens | `parse:269` [C4.2] | 🛑 | ✅ Covered |
| R3.5 | 500 then 200 → 500 | `parse:251` [C4.2] | 🛑 | ✅ Covered |
| R3.6 | tie → later line | `parse:275` [C4.2] | 🛑 | ✅ Covered |
| R3.7 | never 501 | `parse:247`, exact 500 [C4.1] | 🛑 | ✅ Covered |
| R3.8 | time of first line | `parse:291` [C4.1] | 🛑 | ✅ Covered |
| R3.9 | tool uses of first line | `parse:295` [C4.3] | 🛑 | ✅ Covered |
| R3.10 | cost $8.01 | `parse:307` [C4.4] | 🛑 | ✅ Covered |
| R3.11 | 1, 500, 200 → 500 | `parse:281` [C4.2] | 🛑 | ✅ Covered |
| R3.12 | cost $5.01 | `parse:326` [C4.4] | 🛑 | ✅ Covered |
| R3.13 | three lines add 2 on Data Health | `parse:257` asserts the parser count; the Data Health value is in [C4.2] | 🛑 | ✅ Covered (test and task check) |
| R4.1 | old cache entry not used | `pipeline:934`, `server/ingest/warm-cache.test.ts:242`; [C5.6] uses an entry that the previous version wrote | 🛑 | ✅ Covered |
| R4.2 | no user action | `pipeline:934`, no delete and no setting change before the start [C5.6] | 🛑 | ✅ Covered |
| R4.3 | second start → 500 | `pipeline:934`, second run with 1 cache hit [C5.6] | 🛑 | ✅ Covered |
| R5.1 | exact label "Cache write (5m)" | `editor:145` [C6.1] | 🛑 | ✅ Covered |
| R5.2 | no 1-hour input | `editor:151`, exact list of 4 inputs [C6.1] | 🛑 | ✅ Covered |
| N1.1 | `npm run verify` exit 0 | row `C7.2 / N1.1`: PASS; TASKS T7.3 evidence | — | ✅ Covered (task check) |
| N1.2 | `npm run test:e2e` exit 0 | row `C7.2 / N1.2`: PASS; TASKS T7.4 evidence | — | ✅ Covered (task check) |
| N1.3 | existing tests not weaker | row `C7.2 / N1.3`: PASS (judged). The diff agrees: the only changed line in an existing test body is the R5.1 label | — | ✅ Covered (task check) |
| N2.1 | test for reproduction 1 | `measures:312` [C1.7] | 🛑 | ✅ Covered |
| N2.2 | test for reproduction 2 | `parse:247` [C4.6] | 🛑 | ✅ Covered |
| N2.3 | test for no durations | `measures:343` [C1.7] | 🛑 | ✅ Covered |
| N3.1 | doc: final-usage rule | row `C7.1 / N3.1`: PASS; all three statements at `docs/claude-lens-architecture.md:224` | — | ✅ Covered (task check) |
| N3.2 | doc: 1-hour price | row `C7.1 / N3.2`: PASS; all three statements at `docs/claude-lens-architecture.md:188` | — | ✅ Covered (task check) |
| E1.1 | no durations → $5.00 | `measures:343` [C1.2] | 🛑 | ✅ Covered |
| E1.2 | bust, no durations → $4.80 | `analysis:362` [C2.3] | 🛑 | ✅ Covered |
| E1.3 | no 1-hour count → $5.00 | `measures:332` [C1.2] | 🛑 | ✅ Covered |
| E2.1 | below total → $6.80 | `measures:325` [C1.2] | 🛑 | ✅ Covered |
| E2.2 | 1.5M 1-hour → $8.00 | `measures:326` [C1.2] | 🛑 | ✅ Covered |
| E2.3 | negative → $5.00 | `measures:327` [C1.2] | 🛑 | ✅ Covered |
| E2.4 | no 5-minute count → $6.80 | `measures:328` [C1.2] | 🛑 | ✅ Covered |
| E2.5 | total 0 → $0 | `measures:329` [C1.2] | 🛑 | ✅ Covered |
| E2.6 | above total → $6.80 | `measures:330` [C1.2] | 🛑 | ✅ Covered |
| E2.7 | text count → $5.00 | `measures:331` [C1.2] | 🛑 | ✅ Covered |
| E2.8 | bust, 1.5M 1-hour → $7.80 | `analysis:363` [C2.3] | 🛑 | ✅ Covered |
| E2.9 | bust, above total → $6.60 | `analysis:365` [C2.3] | 🛑 | ✅ Covered |
| E2.10 | fraction → $6.8000015 | `measures:333` [C1.2] | 🛑 | ✅ Covered |
| E3.1 | later read → 500 | `pipeline:653` [C5.1] | 🛑 | ✅ Covered |
| E3.2 | later read → count 1 | `pipeline:653` [C5.1] | 🛑 | ✅ Covered |
| E3.3 | first line from cache → 500 | `pipeline:670`, asserts 1 cache hit [C5.2] | 🛑 | ✅ Covered |
| E3.4 | same update message | `pipeline:684` [C5.1] | 🛑 | ✅ Covered |
| E3.5 | session cost $0.01 | `pipeline:705`, before and after [C5.1] | 🛑 | ✅ Covered |
| E3.6 | **turn** cost $0.01 | `pipeline:705` reads `timeline[0].cost`, which is the call cost. Row `C5.1 / E3.6`: PASS on `turns[0].cost = 0.01` | 🛑 | 🟡 Decayed trace: the task check proves it, but no automated test asserts the turn cost |
| E3.7 | later read → $8.01 | `pipeline:752` [C5.7] | 🛑 | ✅ Covered |
| E3.8 | later read, tie → 20 input | `pipeline:783` [C5.7] | 🛑 | ✅ Covered |
| E3.9 | two lines in one later read → 500 | `pipeline:788` [C5.7] | 🛑 | ✅ Covered |
| E3.10 | later, no stop reason → 300 | `pipeline:794` [C5.7] | 🛑 | ✅ Covered |
| E3.11 | usage arrives later → 500 | `pipeline:800` [C5.7] | 🛑 | ✅ Covered |
| E3.12 | later line without usage → 10 input | `pipeline:808` [C5.7] | 🛑 | ✅ Covered |
| E3.13 | time, model, tools, turn, position stay | `pipeline:1018`, all five asserted [C5.1] | 🛑 | ✅ Covered |
| E3.14 | metrics and Cache Lab $0.00002 → $0.01 | `pipeline:705` [C5.1] | 🛑 | ✅ Covered |
| E3.15 | same message for a copy | `pipeline:684`, third read [C5.1] | 🛑 | ✅ Covered |
| E3.16 | reported cost unchanged | `pipeline:993` [C5.1] | 🛑 | ✅ Covered |
| E3.17 | restart after a later read | `pipeline:962` [C5.8] | 🛑 | ✅ Covered |
| E4.1 | no stop reason → 300 | `parse:286` [C4.2] | 🛑 | ✅ Covered |
| E5.1 | first line read again → 500 | `pipeline:823`, `:832` [C5.3] | 🛑 | ✅ Covered |
| E5.2 | shorter file, both lines → 500 | `pipeline:868` [C5.4] | 🛑 | ✅ Covered |
| E5.3 | second read, tie → 20 input | `pipeline:878` [C5.4] | 🛑 | ✅ Covered |
| E5.4 | cut to first line → 1 | `pipeline:884` [C5.4] | 🛑 | ✅ Covered |
| E5.5 | Duplicates 1 and 0 after a cut | `pipeline:868`, `:884` [C5.4] | 🛑 | ✅ Covered |
| E5.6 | later read after a cut → 1 call, 500 | `pipeline:890` [C5.4] | 🛑 | ✅ Covered |
| E5.7 | cut before or after stop → 1 | `pipeline:975`, both moments [C5.8] | 🛑 | ✅ Covered |
| E6.1 | unpriced → $0 | `pricing:156` [C1.6] | 🛑 | ✅ Covered |
| E6.2 | in unpriced list | `pricing:156` [C1.6] | 🛑 | ✅ Covered |
| E6.3 | loss unavailable, not $0 | `analysis:374`, `fleet:279` [C2.4, C3.3] | 🛑 | ✅ Covered |
| E7.1 | half of a mixed write → $3.30 | `fleet:267` [C3.2] | 🛑 | ✅ Covered |
| E7.2 | 300,000 and $3.30 | `fleet:295` [C3.2] | 🛑 | ✅ Covered |
| E7.3 | 500,000 and $3.90 | `fleet:307` [C3.2] | 🛑 | ✅ Covered |
| E7.4 | 166,666.5 and $2.8999995 | `fleet:319` [C3.2] | 🛑 | ✅ Covered |
| E8.1 | later line without usage → 500 | `parse:341` [C4.5] | 🛑 | ✅ Covered |
| E8.2 | 0 output is usage data | `parse:347` [C4.5] | 🛑 | ✅ Covered |
| E8.3 | first line without usage → 500 | `parse:353` [C4.5] | 🛑 | ✅ Covered |
| E8.4 | both without usage → 1 call, 0 tokens | `parse:361` [C4.5] | 🛑 | ✅ Covered |
| E8.5 | no output count is usage data | `parse:366` [C4.5] | 🛑 | ✅ Covered |
| E9.1 | sub-agent file → 500 | `pipeline:659` [C5.5] | 🛑 | ✅ Covered |
| E9.2 | call count 1 | `pipeline:659`, `:916` [C5.5] | 🛑 | ✅ Covered |
| E9.3 | sub-agent line without usage → 10 input | `pipeline:814` [C5.5] | 🛑 | ✅ Covered |
| E9.4 | values of the line read first | `pipeline:901`, `:916`: time, tools, thread in both orders [C5.5] | 🛑 | ✅ Covered |
| E9.5 | final line cut from the other file → 1 | `pipeline:844` [C5.4] | 🛑 | ✅ Covered |
| E10.1 | loss $0 | `analysis:380` [C2.5] | 🛑 | ✅ Covered |
| E10.2 | bust $2.40 | `analysis:387` [C2.6] | 🛑 | ✅ Covered |
| E10.3 | waste $2.40 | `fleet:286` [C3.5] | 🛑 | ✅ Covered |
| AC1 | bust and scorecard rules unchanged | row `C3.4 / AC1`: PASS. Checked with `git diff --numstat e7869aa HEAD`: `engine.ts` is 5 added, 0 removed; the classifier and the two test files have no change | — | ✅ Covered (task check) |

**Orphan tests:** none. New tests with no criterion ID trace to an ARCH decision (A1, A3 to A8) or to TASKS Decision 1 (`analysis:396`).

**Orphan files:** none. The fixture and `test/fixtures/README.md` trace to TASKS Decision 2 (R3.6, R3.12).

**Counts:** 🔴 0 · 🟠 0 · 🟡 1 · 💭 0 · ⚠️ 0

### Findings

| # | Severity | File | Line | Issue | Recommendation |
|---|----------|------|------|-------|----------------|
| 1 | 🟡 Medium | `server/ingest/pipeline.test.ts` | 732 | Decayed trace for E3.6 (confidence: High). TASKS T5.4 says that the test verifies "the cost of turn 1 in `GET /api/sessions/:id`". The test names its value `turn`, but it reads `timeline[0].cost`, which is the call cost. The turn cost is `turns[0].cost`, and `buildTurns` calculates it separately from the grouped turns (`server/session-detail/projector.ts:379-394`). No automated test asserts the turn cost after a later read. The behavior itself is proven once by task check row `C5.1 / E3.6` (PASS at `c99adda`), so this is a regression-guard gap and not a defect | Read `detail.json().turns[0].cost` for `turn`. Optionally keep `timeline[0].cost` under the name `call` |

### Review Comments

**Finding 1, `server/ingest/pipeline.test.ts:732`**

I noticed that the `turn` value in "updates each cost that was already read" comes from `timeline[0].cost`. That is the cost of the call, and E3.6 is about the cost of the turn. Session Detail calculates the two on different paths: the timeline prices each call, and `buildTurns` adds up the grouped turns. If the turn path kept an old usage after a later read, this test would still pass. The task check did read `turns[0].cost` and got $0.01, so the behavior is correct today. Only the permanent guard is missing. Would it make sense to change it like this?

```ts
call: detail.json().timeline[0].cost,
turn: detail.json().turns[0].cost,
```

`each()` then needs the `call` key too. What do you think?

### Coverage Checklist

- [x] Suite run: not executed (static only)
- [x] REQ R1.1 to R1.13: 13/13 ✅
- [x] REQ R2.1 to R2.8: 8/8 ✅
- [x] REQ R3.1 to R3.13: 13/13 ✅
- [x] REQ R4.1 to R4.3: 3/3 ✅
- [x] REQ R5.1, R5.2: 2/2 ✅
- [x] REQ N1.1 to N1.3, N2.1 to N2.3, N3.1, N3.2: 8/8 ✅
- [x] REQ E1.1 to E1.3: 3/3 ✅
- [x] REQ E2.1 to E2.10: 10/10 ✅
- [x] REQ E3.1 to E3.5 ✅, E3.6 ⚠️ → Finding #1, E3.7 to E3.17 ✅
- [x] REQ E4.1: 1/1 ✅
- [x] REQ E5.1 to E5.7: 7/7 ✅
- [x] REQ E6.1 to E6.3: 3/3 ✅
- [x] REQ E7.1 to E7.4: 4/4 ✅
- [x] REQ E8.1 to E8.5: 5/5 ✅
- [x] REQ E9.1 to E9.5: 5/5 ✅
- [x] REQ E10.1 to E10.3: 3/3 ✅
- [x] ARCH AC1 ✅
- [x] `specs/tasks/TASKS-155-use-builtin-cost-data.md`: each criterion claimed by a case tag ✅, T7 (`checklist`) has an evidence row for each item ✅
- [x] `specs/qa/QA-155-use-builtin-cost-data.md`: each criterion claimed by a `Verifies:` line ✅
- [x] `specs/qa/QA-RESULTS-155-use-builtin-cost-data.md`: last complete section `a-0014`, all rows PASS ✅, no code change after `c99adda` ✅
- [x] Changed test files (13): assertion bodies read against their criteria ✅, `pipeline.test.ts` ⚠️ → Finding #1
- [x] Changed production files: orphan analysis ✅. A search for `cacheCreate` price use in `server/`, `client/src/`, `shared/` and `scripts/` found no price formula outside `measures.ts` ✅

---

## Security
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/ingest/parse-transcript.ts`, `server/ingest/warm-cache.ts`, `server/store/store.ts`, `server/store/token-usage.ts`, `server/metrics/measures.ts`, `server/cache/analysis.ts`, `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`, `client/src/pages/settings/PricingEditor.tsx`, `shared/types.ts`, `shared/pricing-contract.ts`, `shared/scorecard-contract.ts`, `shared/cache-lab-contract.ts`. Added lines of `specs/**`, `docs/**`, `test/fixtures/**` and `*.test.ts(x)`: pattern search for secrets and personal data only, not a full read.

### Coverage Checklist
- [x] `server/ingest/parse-transcript.ts` — untrusted JSONL: duplicate-line fields pass the existing type guards (`toNum`, `toOptionalNum`, `isRecord`) ✅, message IDs from the transcript are `Map`/`Set` keys, so no prototype pollution ✅, at most one `usageUpdates` entry per message ID in each read ✅, no transcript content in logs ✅ → no issues
- [x] `server/ingest/warm-cache.ts` — version 3 entries are rejected as a cache miss, not a throw ✅, cache file path is still a hash of the source path (no path traversal) ✅, no new logging ✅ → no issues
- [x] `server/store/store.ts` — an update for an unknown message ID is ignored ✅, an update changes only `usage` and `usageMissing` of a call in the same session ✅ → no issues
- [x] `server/store/token-usage.ts` — 1-hour count limited to 0..total, and a non-finite or non-number value gives 0 ✅ → no issues
- [x] `server/metrics/measures.ts` — no dynamic code ✅, custom rates still go through `isValidPricingTable` in `server/routes/config.ts:69` (finite, >= 0; not changed) ✅ → no issues
- [x] `server/cache/analysis.ts` — arithmetic only, no new input path or error output ✅ → no issues
- [x] `server/scorecard/engine.ts` — division by `create` is reached only when `create > 0` ✅ → no issues
- [x] `server/scorecard/fleet.ts` — arithmetic only ✅ → no issues
- [x] `client/src/pages/settings/PricingEditor.tsx` — static label text only, no HTML rendering of user content ✅ → no issues
- [x] `shared/*.ts` (4 files) — the new fields (`usageMissing`, `rewritten1hTokens`) hold no sensitive data ✅ → no issues
- [x] HTTP surface (auth, CORS, security headers, cookies, rate limits, error responses) — the diff changes no route handler, app setup, dependency manifest or CI file; only route tests changed ✅ → not applicable
- [x] `test/fixtures/**` — synthetic `/Users/demo` paths and a placeholder session UUID ✅, no secrets ✅ → no issues
- [x] `*.test.ts(x)` — pattern search: no secrets, no real home paths ✅ → no issues
- [x] `specs/**`, `docs/**` — pattern search: no credentials, no user name or home path, only placeholder session UUIDs ✅, `.env.qa.local` is named but not included, and it is git-ignored (`.gitignore:11`) ✅ → no issues

---

## Runtime Behavior
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 1 · ⚠️ 0

### Findings

| # | Severity | File | Line | Issue | Recommendation |
|---|----------|------|------|-------|----------------|
| 1 | 💭 Low | `server/store/store.ts` | 151 | `updateUsage` replaces the element in `state.calls` with a copy, but `state.turns` keeps the old object until the debounced `recompute`. `listTurns` recomputes only when `state.session` is null. In that window, `/api/metrics` and Cache Lab join calls to turns by object reference (`server/metrics/engine.ts:60-66`, `server/cache/analysis.ts:698-703`). So a call that was already joined to its turn temporarily loses it: `gateStatus` becomes unknown and `turnIndex` is not set. It corrects itself at the next flush. Each new duplicate line restarts the 300 ms debounce. | Either accept this and note it in the `updateUsage` comment, or set `state.session = null` when the usage is replaced, so that the next read recomputes. |

### Review Comments

**1. `server/store/store.ts:151`**
I noticed that the copy in `updateUsage` leaves `state.turns` pointing to the previous object until the debounced recompute. A fleet read in that window cannot join this call to its turn. The effect is short and corrects itself. Would it make sense to mark the session stale when the usage changes?

```ts
state.calls[position] = { ...call, usage, usageMissing };
state.session = null; // next listTurns/listSessions recomputes
```

What do you think?

### Coverage Checklist
- [x] `server/store/store.ts`: reference mutation (copy-on-update) → Finding #1; position map correctness with reset and reconcile ✅; event-loop blocking ✅
- [x] `server/store/token-usage.ts`: reference vs value ✅, prototype pollution ✅
- [x] `server/ingest/parse-transcript.ts`: in-place mutation of parsed objects (before emit only) ✅; `Map` keyed by message ID, not a plain object ✅; per-read retention ✅
- [x] `server/ingest/warm-cache.ts`: version bump ✅; `usageUpdates` is not serialized, but the only save path is the initial read with fresh `seen`, so it produces none ✅
- [x] `server/metrics/measures.ts`: hot-path cost (one small split per call) ✅
- [x] `server/cache/analysis.ts`: pricing now runs for every classified event, not only filtered events (O(n), cheap) ✅
- [x] `server/scorecard/engine.ts`: division by `create` is safe because `create <= 0` returns earlier ✅
- [x] `server/scorecard/fleet.ts`: no runtime issues ✅
- [x] `shared/*.ts`, `client/src/pages/settings/PricingEditor.tsx`: type, comment and label changes only ✅
- [x] Changed test files: no runtime-behavior concerns in scope. I did not examine them line by line.

### Tracing Notes
- `updateUsage` (`server/store/store.ts`): called by `Store.applyRecords` for repeated calls and `usageUpdates`; hot during ingest; O(1). It determines which object fleet reads see.
- `Store.applyRecords` (`server/store/store.ts`): called by `pipeline.ts` `onRecords`, which the tailer invokes (callback errors are caught); hot path; marks the session dirty.
- `parseTranscriptLines` (`server/ingest/parse-transcript.ts`): called by `Tailer.readGrowth` (`tailer.ts:236`); hot path; mutates only objects that it has not yet emitted.
- `selectFinalUsage` (`server/store/token-usage.ts`): called by the parser and `updateUsage`; returns a reference to one of its inputs. The store's `usage === call.usage` check depends on this.
- `Tailer.initialRead` / `rereadFromStart` (`server/ingest/tailer.ts`): one time per file, or after a truncation; chunked replay works with `usageUpdates`.
- `Store.listCalls` / `listTurns` (`server/store/store.ts`): called by the metrics and Cache Lab routes; per request; source of the window in Finding #1.

---

## Error Handling & Observability
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/ingest/parse-transcript.ts`, `server/ingest/warm-cache.ts`, `server/store/store.ts`, `server/store/token-usage.ts`, `server/cache/analysis.ts`, `server/metrics/measures.ts`, `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`

### Observations
- `server/ingest/warm-cache.ts:145` — `serializeEntry` does not write `usageUpdates`, although `WarmCacheEntry` includes the field. No loss occurs now, because only the first read (empty `seen`) is saved. A later caller that saves a subsequent read would lose the final usage with no error.
- `server/ingest/tailer.ts:82` — This behavior predates the diff. A cache hit sets `offset = file.size`, also when the saved read stopped before a partial last line. If that line later completes, it is read from the middle and counted as malformed. With this change, that line can hold the final usage of a call. I did not reproduce this.

### Coverage Checklist
- [x] `server/ingest/parse-transcript.ts` — error propagation of duplicate and missing-usage lines ✅, no new try/catch or logging ✅ → no issues
- [x] `server/ingest/warm-cache.ts` — schema version rejects old entries as safe misses ✅, save/load error handling unchanged ✅ → see Observations
- [x] `server/store/store.ts` — silent ignore of an unknown message ID is intentional, documented, and restored by the replay ✅ → no issues
- [x] `server/store/token-usage.ts` — absent and non-finite 1-hour counts degrade to 0 as documented ✅ → no issues
- [x] `server/cache/analysis.ts` — a model with no price still gives `null`, not 0 ✅ → no issues
- [x] `server/metrics/measures.ts` — no new error paths ✅ → no issues
- [x] `server/scorecard/engine.ts` — the division by `create` is after the `create <= 0` return ✅ → no issues
- [x] `server/scorecard/fleet.ts` — a model with no price still gives `null` and `unavailable` ✅ → no issues

---

## Async Patterns
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/ingest/parse-transcript.ts`, `server/ingest/warm-cache.ts`, `server/store/store.ts`, `server/store/token-usage.ts`, `server/cache/analysis.ts`, `server/metrics/measures.ts`, `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`, `client/src/pages/settings/PricingEditor.tsx`, `server/ingest/pipeline.test.ts`, `server/ingest/warm-cache.test.ts`, `server/routes/{cache-lab,pricing,session-detail,turn-inspector}.test.ts`, `client/src/pages/settings/PricingEditor.test.tsx`. The other changed tests had no added async lines (checked with a search of the added lines). I did not run any tests.

### Coverage Checklist
- [x] `server/ingest/parse-transcript.ts`: change is synchronous ✅; `known.usage` is changed only inside one synchronous parse ✅
- [x] `server/store/store.ts`: update ordering across queued reads, resets and chunked replay ✅; copy-on-update does not change the object that a pending warm-cache save holds ✅
- [x] `server/ingest/warm-cache.ts`: only the schema version changed ✅; `usageUpdates` is not serialized, but the only cached read starts at offset 0 with an empty `seen` set, so it has none ✅
- [x] `server/store/token-usage.ts`, `server/cache/analysis.ts`, `server/metrics/measures.ts`, `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`, `client/.../PricingEditor.tsx`: no async code in the change ✅
- [x] `server/ingest/pipeline.test.ts`: promises are awaited ✅; `waitFor` conditions on `rawLines` differ from the earlier state in the reset tests that I traced ✅; `saved()` covers the initial-read saves ✅; `afterEach` stops pipelines after a failure ✅
- [x] `server/ingest/warm-cache.test.ts`, route tests, `PricingEditor.test.tsx`: added async calls are awaited ✅

### Tracing Notes
- `Tailer.initialRead` / `readGrowth` (`server/ingest/tailer.ts`): called through `enqueue` for each file, which catches task errors and runs reads of one file in order. Hot path. The warm-cache `save` is deliberately not awaited and has a `.catch`.
- `Tailer.rereadFromStart` (`server/ingest/tailer.ts`): called by `onFileReset` in `pipeline.ts`, wrapped in `track()`. Occasional. It yields between chunks, so later chunks can send usage updates for calls from earlier chunks.
- `parseTranscriptLines` (`server/ingest/parse-transcript.ts`): called synchronously by `readGrowth`. Hot path.
- `Store.applyRecords` / `updateUsage` (`server/store/store.ts`): called synchronously by `onRecords`. Hot path. An update for a call removed by a reset is ignored, and the queued replay supplies it again.
- `createWarmCache().save` / `load` (`server/ingest/warm-cache.ts`): `save` catches its own errors, and `loadFromCache` catches `load` errors. It serializes after an `await`, which is why the store's copy-on-update matters.

---

## Performance
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/cache/analysis.ts`, `server/ingest/parse-transcript.ts`, `server/ingest/warm-cache.ts`, `server/metrics/measures.ts`, `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`, `server/store/store.ts`, `server/store/token-usage.ts`

### Observations
- `server/cache/analysis.ts:194` — Cache Lab now prices every classified cache write in the full history, not only the filtered events. This is one constant-time step per event, so the added cost is linear and should be very small (not measured).
- `server/ingest/warm-cache.ts:36` — The change to schema version 4 makes the first start after the upgrade parse all transcripts again. This happens one time and is intentional. I did not run a benchmark.

### Coverage Checklist
- [x] `server/store/store.ts` — duplicate lookup is a constant-time Map access ✅, the Map holds one entry per stored call and `resetSession` clears it ✅, a call is copied only for a repeated reading ✅ → no issues
- [x] `server/ingest/parse-transcript.ts` — the lookup map and `usageUpdates` live for one read, with at most one entry per message ID ✅, constant-time work per line ✅ → no issues
- [x] `server/store/token-usage.ts` — constant-time helpers with no collections ✅ → no issues
- [x] `server/metrics/measures.ts` — constant-time price formulas, one small temporary object per priced call ✅ → no issues
- [x] `server/cache/analysis.ts` — no new nested loops ✅, pricing moved into stream classification, still linear ✅ → no issues (see Observations)
- [x] `server/scorecard/engine.ts` — one constant-time split per classified call ✅ → no issues
- [x] `server/scorecard/fleet.ts` — constant-time price per entry ✅ → no issues
- [x] `server/ingest/warm-cache.ts` — version constant only ✅ → no issues (see Observations)

---

## Migration & Breaking Changes
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/ingest/warm-cache.ts` (with `server/ingest/tailer.ts` for context), `server/ingest/parse-transcript.ts`, `server/store/store.ts`, `server/store/token-usage.ts`, `server/metrics/measures.ts`, `server/cache/analysis.ts`, `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`, `shared/types.ts`, `shared/pricing-contract.ts`, `shared/scorecard-contract.ts`, `shared/cache-lab-contract.ts`, `client/src/pages/settings/PricingEditor.tsx`, `docs/claude-lens-architecture.md`

### Observations
- `server/metrics/measures.ts:112` — A saved custom `cacheCreate` price now applies only to 5-minute writes. 1-hour writes cost 2x the custom `input`, so these users see different costs with no settings change. This is intentional (REQ-155) and the editor label now says "(5m)". The next `CHANGELOG.md` release entry should state it, together with the rise in computed costs.

### Coverage Checklist
- [x] `server/ingest/warm-cache.ts` — schema version 3 → 4 rejects old entries, which are rebuilt from the transcripts, so no migration step is needed ✅. `usageUpdates` is not serialized, but the cache is saved only after the first full read, where no update can occur ✅
- [x] `shared/types.ts` — `ApiCall.usageMissing` is optional and additive ✅
- [x] `shared/scorecard-contract.ts` — `rewritten1hTokens` is a new field. No field is removed or renamed ✅. `package.json` publishes only `dist` and a `bin`, so no external type consumer is visible ✅
- [x] `shared/pricing-contract.ts`, `shared/cache-lab-contract.ts` — comment changes only. Saved price settings keep the same shape ✅
- [x] `server/ingest/parse-transcript.ts` — the `duplicate` variant and `usageUpdates` are additive ✅
- [x] `server/store/store.ts` — `appliedMessageIds` changes from Set to Map, and it is private and in memory only ✅
- [x] `server/store/token-usage.ts`, `server/metrics/measures.ts` — new exports only, and no export is removed ✅
- [x] `server/cache/analysis.ts` — the removed functions were module-private ✅. The response shape is unchanged ✅
- [x] `server/scorecard/engine.ts`, `server/scorecard/fleet.ts` — the response change is additive ✅
- [x] `client/src/pages/settings/PricingEditor.tsx` — label change only. No route or URL change ✅
- [x] `docs/claude-lens-architecture.md` — states the new price rule and final-usage rule ✅
- [x] Database migrations, env vars, event schemas, routes — no change in the diff ✅

---

## Test Coverage & Quality
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0

| Changed test or fixture | Change | Result | Reason |
|-------------------------|--------|--------|--------|
| `client/src/pages/settings/PricingEditor.test.tsx` | 2 tests added; label query "Cache write" → "Cache write (5m)"; `within` imported | ✅ Not weaker | The new label is the R5.1 value |
| `server/cache/analysis.test.ts` | Tests added; only an import line replaced | ✅ Not weaker | Decision 1 in TASKS, for the no-`uuid` case |
| `server/ingest/parse-transcript.test.ts` | Tests added only | ✅ Not weaker | New cases |
| `server/ingest/pipeline.test.ts` | Tests added; only an import line replaced | ✅ Not weaker | New cases |
| `server/ingest/warm-cache.test.ts` | Version-3 rejection test added; `readFile` imported | ✅ Not weaker | New case |
| `server/metrics/measures.test.ts` | Tests added only | ✅ Not weaker | New cases |
| `server/routes/cache-lab.test.ts` | Test added only | ✅ Not weaker | New case |
| `server/routes/pricing.test.ts` | Tests added only | ✅ Not weaker | New cases |
| `server/routes/session-detail.test.ts` | Test added; imports changed | ✅ Not weaker | New case |
| `server/routes/turn-inspector.test.ts` | Test added; imports changed | ✅ Not weaker | New case |
| `server/scorecard/fleet.test.ts` | Tests added; `rewritten1hTokens: 0` added to the factory; an import changed | ✅ Not weaker | New required field |
| `server/store/store.test.ts` | Tests added only | ✅ Not weaker | New cases |
| `server/store/token-usage.test.ts` | New file in this range; the T4 commit added cases and replaced one import line | ✅ Not weaker | New cases |
| `test/fixtures/projects/-Users-demo-project-alpha/11111111-1111-4111-8111-111111111111.jsonl` | The repeated `msg_1` line (`u-9`) now has the same `cache_creation` durations as the first line (300 / 0) | ✅ Not weaker | Decision 2 in TASKS. Both lines now match, and no assertion changed. The case where the final line has no durations has its own test in `parse-transcript.test.ts` ("does not keep the durations of the first line…") |
| `test/fixtures/README.md` | "a duplicated `message.id`" → "with the same usage" | ✅ Not weaker | Describes the fixture change (Decision 2) |

**Result:** ✅ No findings.
**Files reviewed:** the 15 changed tests and fixtures above. The production files they cover: `PricingEditor.tsx`, `cache/analysis.ts`, `ingest/parse-transcript.ts`, `ingest/warm-cache.ts`, `metrics/measures.ts`, `scorecard/engine.ts`, `scorecard/fleet.ts`, `store/store.ts`, `store/token-usage.ts`, and `shared/` (contracts and types).

### Observations
- `server/ingest/warm-cache.ts:187` — `serializeEntry` does not write the new `usageUpdates` field. This looks safe, because the tailer saves only a first full read, which starts with no seen IDs. No test protects that condition.
- `server/ingest/tailer.ts:41` — no new test makes a sibling replay put the first and final lines of one call in different 4 MB chunks. The general later-read tests exercise the same store path.
- `server/ingest/parse-transcript.ts:430` — no test has repeated lines for two different earlier calls in one later read.
- `server/store/store.ts:145` — no test starts from a cached call with `usageMissing: true` and then reads its usage.

### Coverage Checklist
I did not run the tests. This review read the code and the diff only.
- [x] `server/store/token-usage.ts` — split limits ✅, final-usage selection ✅, bad or absent counts ✅
- [x] `server/metrics/measures.ts` — 1-hour, mixed and custom prices ✅, no-cache and all-Opus comparisons ✅, loss limited per duration ✅
- [x] `server/cache/analysis.ts` — economics ✅, loss for each duration case ✅, unpriced model stays unavailable ✅, lines with no `uuid` ✅
- [x] `server/scorecard/engine.ts`, `fleet.ts` — 1-hour share ✅, no rounding ✅, bad durations ✅, unpriced model ✅
- [x] `server/ingest/parse-transcript.ts` — repeated lines in one read ✅, usage updates across reads ✅, missing usage ✅
- [x] `server/store/store.ts` — reset then replay ✅, no mutation of the earlier call object ✅, cut, restart and sub-agent paths ✅ (through `pipeline.test.ts`)
- [x] `server/ingest/warm-cache.ts` — old version rejected ✅
- [x] `client/src/pages/settings/PricingEditor.tsx` — label ✅, no 1-hour input ✅
- [x] `shared/` — types and comments only, with no separate tests needed ✅
- [x] Test quality — specific values asserted ✅, waits use conditions and not fixed sleeps ✅, temporary folders isolate the tests ✅

---

## TypeScript Strictness
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `client/src/pages/settings/PricingEditor.tsx`, `server/cache/analysis.ts`, `server/ingest/parse-transcript.ts`, `server/ingest/warm-cache.ts`, `server/metrics/measures.ts`, `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`, `server/store/store.ts`, `server/store/token-usage.ts`, `shared/cache-lab-contract.ts`, `shared/pricing-contract.ts`, `shared/scorecard-contract.ts`, `shared/types.ts`. The changed test files got only a pattern scan of added lines for `any`, casts, `!` and `@ts-`.

I did not run the typecheck. This result comes from reading the code.

### Observations
- `server/ingest/warm-cache.ts:35` — `WarmCacheEntry = ParseTranscriptResult` now includes `usageUpdates`, but `serializeEntry` and `deserializeEntry` do not keep it, and the type does not show this. It is safe now: only `initialRead` saves (`tailer.ts:89-93`), it starts with an empty `seen` set, so repeated lines merge into calls of the same read. `Omit<ParseTranscriptResult, "usageUpdates">` alone would not enforce this, so a short comment is enough.
- `server/ingest/parse-transcript.ts:436` — `known` can be a `UsageUpdate`, which does not declare `usageMissing`. The `UsageReading` map type permits the write, and the value written there is `undefined` or false, so there is no runtime effect.

### Coverage Checklist
- [x] `server/ingest/parse-transcript.ts` — any/casts/`!`/ts-ignore ✅, `duplicate` union member ✅, explicit return types ✅
- [x] `server/store/store.ts` — `Map.get` and index access handle `undefined` ✅, casts/`!` ✅
- [x] `server/store/token-usage.ts` — exported return types ✅, optional and non-finite `cacheCreate1h` handled ✅
- [x] `server/metrics/measures.ts` — exported return types ✅, `lookupRate` result checked ✅
- [x] `server/cache/analysis.ts` — nullable returns handled ✅, casts/`!` ✅
- [x] `server/scorecard/engine.ts` — division by `create` is after the `create <= 0` return ✅
- [x] `server/scorecard/fleet.ts` — required `rewritten1hTokens`, built in `engine.ts` ✅, `null` cost for an unpriced model ✅
- [x] `server/ingest/warm-cache.ts` — version bump for old entries ✅, serialized shape ✅ (see Observations)
- [x] `shared/*.ts` — new field types ✅ (the other contract changes are comments)
- [x] `client/src/pages/settings/PricingEditor.tsx` — label text only ✅
- [x] Changed tests — one DOM cast, `as HTMLTableRowElement` (`PricingEditor.test.tsx:153`), which is acceptable in a test ✅

### Tracing Notes
- `parseTranscriptLines` (`server/ingest/parse-transcript.ts`) — caller: `Tailer.readGrowth`, which passes the result on to the store and, on the first read, the warm cache. Hot path. It decides what `usageUpdates` holds.
- `selectFinalUsage` (`server/store/token-usage.ts`) — callers: the parser and `updateUsage`, both use the result. Hot path on repeated lines.
- `Store.applyRecords` / `updateUsage` (`server/store/store.ts`) — caller: `ingest/pipeline.ts:162`, synchronous. Hot path. The positions in the map index into `calls`.
- `splitCacheWrite` / `rewriteLoss` (`token-usage.ts`, `measures.ts`) — callers: the price formulas, Cache Lab and the scorecard. Hot path. They share the duration split.
- `priceWasteEntry` (`server/scorecard/fleet.ts`) — callers: `routes/scorecard.ts:121` and `fleet.ts:234`, both use the view. Runs per request.
- `classifyCall` (`server/scorecard/engine.ts`) — caller: `computeScorecard`, used at `store.ts:831`. It produces `rewritten1hTokens`.

---

## React / Next.js Patterns
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `client/src/pages/settings/PricingEditor.tsx`, `client/src/pages/settings/PricingEditor.test.tsx`, `shared/cache-lab-contract.ts`, `shared/pricing-contract.ts`, `shared/scorecard-contract.ts`, `shared/types.ts`

### Coverage Checklist
- [x] `client/src/pages/settings/PricingEditor.tsx` — hooks rules ✅, stale closures ✅, unstable references ✅, derived state ✅ → no issues. The only change is one label string in the module-level `RATE_FIELDS` constant.
- [x] `client/src/pages/settings/PricingEditor.test.tsx` — hooks rules ✅ → no issues
- [x] `shared/cache-lab-contract.ts`, `shared/pricing-contract.ts` — comment-only changes, no React behaviour → no issues
- [x] `shared/scorecard-contract.ts`, `shared/types.ts` — new fields; a search of `client/src` and `cypress` found no code that builds or reads `rewritten1hTokens` or `usageMissing` → no issues
- [x] Changed `server/**/*.ts` files — out of scope (no React or Next.js code)
- Hydration mismatches, server/client boundaries and Next.js routing do not apply, because this stack is a Vite SPA without Next.js.

### Tracing Notes
- `PricingEditor` (`client/src/pages/settings/PricingEditor.tsx`): used by `client/src/pages/Settings.tsx:21`, and also by `PricingEditor.stories.tsx` and `PricingEditor.test.tsx`. It is a client component, not under `pages/` or `app/` in the Next.js sense. It renders occasionally (Settings page). `RATE_FIELDS` supplies both the column header and each input's `aria-label`, so the new label changes both. A search of `client/src` and `cypress` found no remaining reference to the old accessible name outside the updated test.

---

## Accessibility
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `client/src/pages/settings/PricingEditor.tsx` (the only UI component change: the label "Cache write" is now "Cache write (5m)"). `PricingEditor.test.tsx` is test-only and was skipped.

### Observations
- `client/src/pages/settings/PricingEditor.tsx:21` — Some screen readers can read "5m" as "5 metres" or "5 M" instead of "5 minutes". This is not verified with a screen reader.
- `client/src/pages/settings/PricingEditor.tsx:348` — Not part of this diff: the "model name" text input has only a `placeholder`, with no `<label>` or `aria-label` (WCAG 3.3.2).

### Coverage Checklist
- [x] `client/src/pages/settings/PricingEditor.tsx` — form labels ✅ (the header and each input `aria-label` come from the same `label` value, so the accessible name includes the visible column text, WCAG 2.5.3), ARIA ✅, keyboard unchanged ✅, semantic HTML unchanged ✅, heading hierarchy unchanged ✅, color contrast (no color change) ✅, live regions unchanged ✅ → no issues

---

## Code Quality & Conventions
**Counts:** 🔴 0 · 🟠 0 · 🟡 2 · 💭 2 · ⚠️ 0

### Findings

| # | Severity | File | Line | Issue | Recommendation |
|---|----------|------|------|-------|----------------|
| 1 | 🟡 Medium | `server/routes/turn-inspector.test.ts` | 61 | `WRITE_1H_SESSION` and `WRITE_1H_LINES` (about 30 lines) are copied exactly from `session-detail.test.ts:61`. The same synthetic assistant line with a `cache_creation` block is also built by hand in `analysis.test.ts:284`, `measures.test.ts:108`, `pipeline.test.ts:401`, `cache-lab.test.ts` and `pricing.test.ts`. A change to the transcript shape needs many edits. | Add one test helper, for example `test/transcript-lines.ts` with `assistantUsageLine({ id, timestamp, model, usage })`, and use it in these files. At minimum, share `WRITE_1H_LINES` between the two route tests. |
| 2 | 🟡 Medium | `server/ingest/pipeline.test.ts` | 492 | The diff grows the file from 633 to 1289 lines. The new "final usage across reads, files and restarts" block has its own helpers and is independent of the rest of the file. | Move the two `#155` describe blocks to a colocated file, for example `pipeline.final-usage.test.ts`. |
| 3 | 💭 Low | `server/metrics/measures.ts` | 171 | `opusUncachedPrice` and `uncachedPrice` (line 154) have the same formula body with a different rate. This diff had to edit both in the same way. The duplication existed before. | Extract `uncachedCost(usage: TokenUsage, rate: ModelRate): number` and call it from both. |
| 4 | 💭 Low | `server/ingest/parse-transcript.ts` | 430 | The `duplicate` case adds merge logic and two state containers to the already long dispatch loop of `parseTranscriptLines`. | Extract `mergeRepeatedUsage(readingByMessageId, usageUpdates, parsed)`. The switch case then has two lines. |

### Observations
- `server/cache/analysis.ts:275` — `computeTtlMix` still splits writes from the raw `cacheCreate5m` and `cacheCreate1h`, but prices now use `splitCacheWrite`. If the durations are above the total, the TTL panel and the dollar values show different splits. The function is not changed by this diff, and it keeps an "unknown" bucket that `splitCacheWrite` does not have.
- `server/store/store.ts:146` — the file is more than 1,100 lines and this diff adds to it. `updateUsage` could move next to `selectFinalUsage` if it takes the calls array and the position map instead of `SessionState`.

### Review Comments

**1 — test line builders**
I noticed that `WRITE_1H_SESSION` and `WRITE_1H_LINES` are the same in `turn-inspector.test.ts` and `session-detail.test.ts`, and several other tests build a similar line by hand. Would one shared helper make sense? A change to the usage shape would then need one edit:
```ts
export function assistantUsageLine(id: string, model: string, usage: Record<string, unknown>): string
```
What do you think?

**2 — `pipeline.test.ts` size**
I noticed that this file is now about twice its earlier size (633 to 1289 lines). The final-usage block has its own helpers, so it could move to `pipeline.final-usage.test.ts` with no change to the tests. Thoughts?

**3 — uncached price formula**
This diff edited `uncachedPrice` and `opusUncachedPrice` in the same way. Would a shared `uncachedCost(usage, rate)` be useful?
```ts
return rate ? uncachedCost(call.usage, rate) : null;
```
What do you think?

**4 — duplicate case**
Would it make sense to move the merge of a repeated line into a small helper? The loop would then only dispatch:
```ts
case "duplicate":
  result.duplicateCount++;
  mergeRepeatedUsage(readingByMessageId, usageUpdates, parsed);
  break;
```
Thoughts?

### Coverage Checklist
- [x] `server/store/token-usage.ts` — naming ✅, structure ✅, duplication ✅ → no issues
- [x] `server/store/store.ts` — naming ✅, structure ✅, file size (observation), layer boundaries ✅
- [x] `server/ingest/parse-transcript.ts` — naming ✅, function size ⚠️ → Finding #4, types ✅
- [x] `server/ingest/warm-cache.ts` — comments ✅ → no issues
- [x] `server/cache/analysis.ts` — duplication removed ✅, imports ✅, TTL split (observation)
- [x] `server/metrics/measures.ts` — shared formula ✅, duplication ⚠️ → Finding #3
- [x] `server/scorecard/engine.ts`, `server/scorecard/fleet.ts` — reuse of the canonical helpers ✅ → no issues
- [x] `shared/cache-lab-contract.ts`, `shared/pricing-contract.ts`, `shared/scorecard-contract.ts`, `shared/types.ts` — type boundaries and comments ✅ → no issues
- [x] `client/src/pages/settings/PricingEditor.tsx` and `.test.tsx` — naming ✅ → no issues
- [x] `docs/claude-lens-architecture.md` — consistent with the code ✅
- [x] `server/routes/turn-inspector.test.ts`, `session-detail.test.ts`, `cache-lab.test.ts`, `pricing.test.ts`, `server/cache/analysis.test.ts`, `server/metrics/measures.test.ts` — duplication ⚠️ → Finding #1
- [x] `server/ingest/pipeline.test.ts` — duplication ⚠️ → Finding #1, file size ⚠️ → Finding #2
- [x] `server/ingest/parse-transcript.test.ts`, `server/ingest/warm-cache.test.ts`, `server/scorecard/fleet.test.ts`, `server/store/store.test.ts`, `server/store/token-usage.test.ts` — readability ✅, test and production separation ✅ → no issues
- [ ] `test/fixtures/README.md`, `test/fixtures/projects/-Users-demo-project-alpha/11111111-1111-4111-8111-111111111111.jsonl` — not examined (one-line data and docs changes, no code-quality check applies)

---

## Documentation
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 2 · ⚠️ 0

### Findings

| # | Severity | File | Line | Issue | Recommendation |
|---|----------|------|------|-------|----------------|
| 1 | 💭 Low | `specs/gates.md` | 96 | The scorecard ledger now carries `rewritten1hTokens`: rewritten tokens take the same 1-hour share as the whole write, not rounded (`server/scorecard/engine.ts:115-117`). `gates.md` describes the decomposition without this rule. The rule is in the ARCH doc and code comments, and the field is described in `shared/scorecard-contract.ts`. `CLAUDE.md` makes `gates.md` the owner of these algorithms and evidence contracts, and issue specs get archived out of the repo. | Add one bullet after the `rewritten` rule: `rewritten1h = rewritten × write1h / cacheCreate` (not rounded); the rest is 5-minute. Each part is priced at its own write price minus the cache-read price, with each part limited to zero. |
| 2 | 💭 Low | `README.md` | 75 | The README says computed $ comes "from the configured pricing table". The 1-hour write price is now not a table value: it is 2× the input price, also for a custom price. The label "Cache write (5m)" does not tell a user with custom prices what 1-hour writes cost. Only the architecture doc (line 188) and code comments say it. | Append: "1-hour cache writes are priced at 2× the model's input price; the table's cache-write price applies to 5-minute writes." |

### Observations
- `specs/claude-lens-pages.md:17` — "computed $ = tokens × P" is now a simplification, because the 1-hour price is derived from P's input price.

### Review Comments

**1 (`specs/gates.md:96`)**: I noticed the 1-hour share of `rewritten` is new scorecard behaviour, but `gates.md` does not mention it. Since this file owns the decomposition rules, would it make sense to add it here? For example: "`rewritten1h = rewritten × write1h / cacheCreate`, not rounded; the remainder is 5-minute." What do you think?

**2 (`README.md:75`)**: Would it make sense to say how 1-hour writes are priced? A user who sets a custom cache-write price may expect it to apply to all writes. One sentence would cover it: "1-hour cache writes cost 2× the input price; the cache-write price applies to 5-minute writes." Thoughts?

### Coverage Checklist
- [x] `docs/claude-lens-architecture.md` — final-usage rule matches `selectFinalUsage` and the store ✅, cache-write price rule matches `measures.ts` ✅
- [x] `server/store/token-usage.ts` — comments on the new exports ✅
- [x] `server/store/store.ts` — "why" comments on the position map and copy-on-update ✅
- [x] `server/ingest/parse-transcript.ts` — comments on the duplicate and `usageUpdates` paths ✅
- [x] `server/ingest/warm-cache.ts` — version bump reason documented ✅
- [x] `server/metrics/measures.ts` — old 5-minute-rate comment corrected ✅, `rewriteLoss` documented ✅
- [x] `server/cache/analysis.ts` — header and function comments updated ✅
- [x] `server/scorecard/engine.ts`, `server/scorecard/fleet.ts` — comments ✅, algorithm spec ⚠️ → Finding #1
- [x] `shared/types.ts`, `shared/pricing-contract.ts`, `shared/cache-lab-contract.ts`, `shared/scorecard-contract.ts` — field docs accurate ✅
- [x] `client/src/pages/settings/PricingEditor.tsx` — label ✅, user documentation ⚠️ → Finding #2
- [x] `test/fixtures/README.md` and the fixture `.jsonl` — "same usage" claim matches both `msg_1` lines ✅
- [x] Changed test files — no documentation needed ✅
- [x] `specs/` pipeline artifacts — issue working docs, accuracy not audited beyond the ARCH and REQ statements used above
- [x] `CHANGELOG.md`, `CLAUDE.md` — no update needed (the changelog history shows release-time updates; no new contributor pattern) ✅

---

Checks that were not run:

- `config-dependencies` — no configuration or dependency change in the diff.
- `express-patterns` — the server uses Fastify, and no route or middleware changed.
- `database-patterns` — the project has no database.

## Resolution

| Finding | Resolution | Reason | Commit |
|---------|------------|--------|--------|
| F1 | fix | The test reads `turns[0].cost` as `turn`, and `timeline[0].cost` as `call`. With a turn cost that does not update, the test fails | 2b7f8da |
| F2 | fix | `server/ingest/transcript-lines.fixtures.ts` has the shared builders, and each test file that the finding names uses them. It is not in `test/`, because `AGENTS.md` keeps test source out of that folder | 2b7f8da |
| F3 | fix | The two #155 groups are in `server/ingest/pipeline.final-usage.test.ts`. `pipeline.test.ts` is the same as at the merge base | 2b7f8da |

---
*Generated by Review — 2026-12-24 16:12*
