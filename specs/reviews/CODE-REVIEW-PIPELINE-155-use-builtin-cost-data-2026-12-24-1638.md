# Review Report

## Metadata

| Field | Value |
|-------|-------|
| **Review Mode** | Pipeline: ARCH-155-use-builtin-cost-data (`auto`, later review after the fix of F1, F2 and F3) |
| **Target** | specs/architecture/ARCH-155-use-builtin-cost-data.md, branch `fix/155/use-builtin-cost-data` |
| **Date** | 2026-12-24 16:38 |
| **Diff** | `git diff 36c8885..HEAD` (HEAD = `ecf3be2`), for each check |
| **Tech Stack** | TypeScript (strict), Node.js >=22, Fastify server, React 19 + Vite client (wouter, TanStack Query, ECharts), Vitest, Testing Library, Cypress, Biome. No database |
| **Checks Run** | `task-completion`, `requirement-coverage`, `test-coverage`, `code-quality`, `typescript-strictness`, `runtime-behavior`, `async-patterns`, `error-handling` |
| **Checks Skipped** | `security` — only test files and `specs/` files changed; no user-facing surface; `performance` — tests only; `documentation` — tests and a pure move of test code only; `config-dependencies` — no configuration or dependency change; `react-patterns` — no React file changed; `express-patterns` — no route or middleware change; `database-patterns` — the project has no database; `migration` — internal-only change; `accessibility` — no UI file changed |
| **Files Changed** | 13 |
| **Lines Changed** | +1679 / -805 |

## Review Process

- [x] Preflight checks passed
- [x] Diff gathered (13 files, 2699 lines)
- [x] Tech stack detected: TypeScript (strict), Node.js >=22, Fastify server, React 19 + Vite client (wouter, TanStack Query, ECharts), Vitest, Testing Library, Cypress, Biome. No database
- [x] Context read (CLAUDE.md, AGENTS.md)
- [x] Checks selected by the `auto` rules
- [x] 8 checks dispatched: `task-completion`, `requirement-coverage`, `test-coverage`, `code-quality`, `typescript-strictness`, `runtime-behavior`, `async-patterns`, `error-handling`
- [x] Results collected and deduplicated
- [x] Report compiled
- [x] Verdict determined
- [x] Report saved with save-report.sh

## Verdict: PASS WITH FINDINGS

**Open blocking findings:** none
**Required checks with no usable report:** none

The three Medium findings of the earlier report are resolved. The change since that review is only in test files and `specs/` files. One new Low finding is a suggestion for a test helper.

### Finding Counts

| Category | 🔴 | 🟠 | 🟡 | 💭 | ⚠️ |
|----------|-----|-----|-----|-----|-----|
| Task Completion | 0 | 0 | 0 | 0 | 0 |
| Requirement Coverage | 0 | 0 | 0 | 0 | 0 |
| Test Coverage & Quality | 0 | 0 | 0 | 0 | 0 |
| Code Quality & Conventions | 0 | 0 | 0 | 0 | 0 |
| TypeScript Strictness | 0 | 0 | 0 | 1 | 0 |
| Runtime Behavior | 0 | 0 | 0 | 0 | 0 |
| Async Patterns | 0 | 0 | 0 | 0 | 0 |
| Error Handling & Observability | 0 | 0 | 0 | 0 | 0 |
| **Total** | **0** | **0** | **0** | **1** | **0** |

## Prioritized Action Items

### Must Fix (🔴 Critical / 🟠 High)

None.

### Should Address (🟡 Medium)

None.

### Nice to Have (💭 Low)

- **F1** — `server/ingest/transcript-lines.fixtures.ts:65` — The exported test helper `cacheWriteUsage` has no explicit return type. The other two exported functions of the file have one. (Found by `typescript-strictness` #1.)

## Manual Checks Required

None.

---

## Open findings of the earlier report

Earlier report: `specs/reviews/CODE-REVIEW-PIPELINE-155-use-builtin-cost-data-2026-12-24-1612.md`

- F1 — resolved. `server/ingest/pipeline.final-usage.test.ts:360` reads `turns[0].cost` as `turn`, and `:359` reads `timeline[0].cost` as `call`. The test asserts both, before and after the later read. Confirmed by `task-completion` and `requirement-coverage`. (`task-completion` gives the lines `:304` and `:305`. The correct lines are `:359` and `:360`.)
- F2 — resolved. The shared builders are in `server/ingest/transcript-lines.fixtures.ts`, and each test file that the finding names uses them. Confirmed by `code-quality`.
- F3 — resolved. The two #155 groups are in `server/ingest/pipeline.final-usage.test.ts`, and `pipeline.test.ts` is the same as at the merge base `e7869aa`. Confirmed by `code-quality`.

The Low findings F4 to F8 of the earlier report were not examined again in this review.

---

## Task Completion

**Verification Plan (tdd: T1–T6 · checklist: T7):** 110/110 items verified. This is a later review: the diff is `36c8885..HEAD`, which has only test files and `specs/` files. No product file changed. Tests were read statically and not run. "Gate" is run a-0017 in `specs/qa/QA-RESULTS-155-use-builtin-cost-data.md`, commit `bc5ac8a`: 107 check rows, plus the build row and the suite row, all `PASS`. Between `bc5ac8a` and HEAD, only `specs/` files changed.

| # | Item | Status | Evidence |
|---|------|--------|----------|
| 1 | T5.4: session cost **and turn cost** after a later read (was F1) | ✅ Verified | `server/ingest/pipeline.final-usage.test.ts:305` reads `detail.json().turns[0].cost` as `turn`. `:304` reads `timeline[0].cost` as `call`. "updates each cost that was already read" asserts all five values: 0.00002, then 0.01. Gate C5.1 / E3.6 `PASS` |
| 2 | T1.1–T1.3, T1.7–T1.10, T1.13–T1.20, T1.22, T1.23 | ✅ Verified | `server/metrics/measures.test.ts`: only the line builder changed. It gives the same line fields as before, and no expected value changed. Gate C1.2, C1.3, C1.4, C1.7 `PASS` |
| 3 | T1.4, T1.12, guard "session cost is the sum of the call costs" | ✅ Verified | Moved to `pipeline.final-usage.test.ts`, "session cost with 1-hour cache writes (#155)": still asserts 8, 13 and `costObserved` 0.42 |
| 4 | T1.5, T1.6 | ✅ Verified | `server/routes/session-detail.test.ts` asserts `timeline[0].cost` 8. `server/routes/turn-inspector.test.ts` asserts `waterfall.calls[0].cost` 8. Both use the shared `WRITE_1H_LINES` |
| 5 | T1.11, T1.21 | ✅ Verified | `server/routes/pricing.test.ts`: exact key sets, cost 0 and `unpricedModels` are unchanged |
| 6 | T2.1 | ✅ Verified | `server/routes/cache-lab.test.ts`: `economics.actualCost` 8 |
| 7 | T2.2–T2.11 + guard | ✅ Verified | `server/cache/analysis.test.ts`, "cache write durations (#155)": no assertion changed. The line `uuid` is now `u-<id>`, and the tests find the event by `messageId`, so this has no effect. The test for lines with no `uuid` (Decision 1) still removes it |
| 8 | T5.1–T5.3, T5.5–T5.29, "read order" resilience case, version guard | ✅ Verified | All moved to `pipeline.final-usage.test.ts`. A comparison of the old block with the new file shows changes only in the setup and helper code and in the F1 assertion. No test was removed or renamed |
| 9 | T1 split and loss guards, T3, T4, T5 store and cache guards, T6 | ✅ Verified | Not in this diff. Verified in the earlier review. Gate C3.1–C3.5, C4.1–C4.6, C5.6, C6.1 `PASS` on `bc5ac8a` |
| 10 | T7.1, T7.2 (document) | ✅ Verified | The document is not in this diff. Gate C7.1 / N3.1, N3.2 `PASS` |
| 11 | T7.3, T7.4 (`verify`, `test:e2e`) | ✅ Verified | Gate C7.2 / N1.1: exit code 0, 168 files, 2079 tests. Gate C7.2 / N1.2: exit code 0, 45 and 4 tests |
| 12 | T7.5 (no weaker test) | ✅ Verified | `git diff --quiet e7869aa HEAD -- server/ingest/pipeline.test.ts` finds no difference. Gate C7.2 / N1.3 `PASS`: the same 1970 tests of the merge base ran and passed |

**Change Footprint Adherence:**

| ARCH Footprint Row | In Diff? | Notes |
|--------------------|----------|-------|
| All 14 "Modified" production rows | ✅ not in this diff | Expected for a later review. The earlier review verified each row, and no production file changed after it |
| Touched-not-changed: `server/ingest/tailer.ts`, `server/ingest/pipeline.ts` | ✅ untouched | T5.2, T5.5, T5.7 and T5.9 tests exist in the new file (🛑 static only — not run) |
| Touched-not-changed: `server/cache/classifier.ts` | ✅ untouched | AC1; gate C3.4 `PASS` |
| Touched-not-changed: `server/store/reconcile-premium.ts` | ✅ untouched | T5.23 test asserts `apiMs` 5200 and `costObserved` 0.42 (🛑 static only — not run) |
| Touched-not-changed: `server/store/derive-session.ts`, `server/session-detail/projector.ts`, `server/turn-inspector/projector.ts` | ✅ untouched | T1.4, T1.5, T1.6 and T5.4 tests. T5.4 now also protects the turn cost of the Session Detail projector (🛑 static only — not run) |
| (outside Files Expected) `server/ingest/transcript-lines.fixtures.ts` | ✅ accepted | TASKS `## Decisions` row 4 names it. Only test files import it, so the bundle from `server/cli.ts` does not include it |
| (outside Files Expected) `server/ingest/pipeline.final-usage.test.ts` | ✅ accepted | TASKS `## Decisions` row 5 names it |
| (run files) `specs/qa/**`, `specs/reviews/**`, `specs/tasks/**` | ✅ accepted | Results, report, state record and the new Decisions rows |

**Areas of Impact (M/H risk):**

| Area | Risk | Callout addressed? | Regression-guard tests? |
|------|------|--------------------|------------------------|
| Each page that shows a computed cost or a loss | M | ✅ No product change since the earlier review | 🛑 static only — T1.4–T1.6, T1.9, T1.10, T2.1 and T5.4 exist + assert |
| Store and live updates | H | ✅ No product change since the earlier review | 🛑 static only — T5.22–T5.24 exist + assert after the move. The object guard and the "unknown call" test in `store.test.ts` are unchanged |
| Cache Lab with an unpriced model | M | ✅ No product change since the earlier review | 🛑 static only — T2.6 and the guard exist + assert `null` |

**Scope:** ✅ Respected — no file under "Must NOT modify" differs from the merge base `e7869aa`. `server/cli.ts` is also unchanged.
**ARCH Decisions:** ✅ Followed — A1 to A10 are not affected by this diff.

**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ All requirements verified.
**Files reviewed:** all 13 files of the Changed list

### Observations

F1 — resolved: `server/ingest/pipeline.final-usage.test.ts:305` reads `turns[0].cost` as `turn`, and `:304` keeps `timeline[0].cost` as `call`. The test expects 0.00002 before and 0.01 after the later read, for both. Fix commit `2b7f8da`. Gate C5.1 / E3.6 is `PASS` on `bc5ac8a`.

`specs/tasks/TASKS-155-use-builtin-cost-data.md`, Evidence row T7.3 — it gives 167 test files, the count before the fix round. The current gate row C7.2 / N1.1 gives 168. The gate row is the evidence that applies, so no change is necessary.

### Coverage Checklist
- [x] `server/ingest/pipeline.final-usage.test.ts` — T1.4, T1.12, sum guard ✅, T5.1–T5.29 ✅, T5.4 turn cost (F1) ✅, moved tests complete ✅, Decision 5 ✅ → no issues
- [x] `server/ingest/pipeline.test.ts` — identical to the merge base ✅ → no issues
- [x] `server/ingest/transcript-lines.fixtures.ts` — same line content as the replaced builders ✅, synthetic data ✅, not in the production bundle ✅, Decision 4 ✅ → no issues
- [x] `server/metrics/measures.test.ts` — T1 price scenarios, assertions unchanged ✅ → no issues
- [x] `server/cache/analysis.test.ts` — T2.2–T2.11, guard, Decision 1 test ✅ → no issues
- [x] `server/routes/cache-lab.test.ts` — T2.1 ✅ → no issues
- [x] `server/routes/pricing.test.ts` — T1.11, T1.21 ✅ → no issues
- [x] `server/routes/session-detail.test.ts`, `server/routes/turn-inspector.test.ts` — T1.5, T1.6 ✅ → no issues
- [x] `specs/tasks/TASKS-155-use-builtin-cost-data.md` — Decisions rows 4 and 5 agree with the diff ✅, each task `done` ✅ → no issues
- [x] `specs/qa/QA-RESULTS-155-use-builtin-cost-data.md` — run a-0017 complete, all rows `PASS`, no `PENDING-OPERATOR` row ✅ → no issues
- [x] `specs/reviews/CODE-REVIEW-PIPELINE-155-use-builtin-cost-data-2026-12-24-1612.md`, `specs/reviews/RUN-155-use-builtin-cost-data.state.json` — run files ✅ → no issues
- [x] Change Footprint rows — no production file in this diff ✅
- [x] Must NOT modify (`derive-session.ts`, both `projector.ts`, `classifier.ts`, `classifier.test.ts`, `engine.test.ts`, `tailer.ts`, `pipeline.ts`, `reconcile-premium.ts`) — no difference from the merge base ✅
- [x] Areas of Impact (M, H, M) — guard tests exist after the move ✅

---

## Requirement Coverage

**Suite run:** *(not executed. Static analysis only: tests were audited for assertion content, not run)*

**Criteria:** 106/106 covered · 0 weak · 0 uncovered · 0 manual · 0 pending operator

**Mechanical pass**
- Each of the 106 criterion rows (105 in the REQ, plus AC1) is claimed by a `(verifies …)` tag in TASKS.
- The last complete results section is run `a-0017`, station B, commit `bc5ac8a`. It has 107 criterion rows, plus `build` and `suite`, and all are `PASS`. No row is `FAIL`, `UNKNOWN` or `PENDING-OPERATOR`.
- Only `specs/` files changed between `bc5ac8a` and HEAD, so these results apply to the code at HEAD.
- The diff since `36c8885` changes no production file.

"Run" is 🛑 static only for each test cited below. The ID in brackets is the task check, `PASS` in `a-0017`.

Short names:
- `measures` = `server/metrics/measures.test.ts`
- `analysis` = `server/cache/analysis.test.ts`
- `fleet` = `server/scorecard/fleet.test.ts`
- `parse` = `server/ingest/parse-transcript.test.ts`
- `final` = `server/ingest/pipeline.final-usage.test.ts`
- `pricing` = `server/routes/pricing.test.ts`
- `editor` = `client/src/pages/settings/PricingEditor.test.tsx`

| Req | Criterion (abridged) | Test evidence | Run | Status |
|-----|----------------------|---------------|-----|--------|
| R1.1 | 1M 1-hour → $8.00 | `measures:305` [C1.1] | 🛑 | ✅ Covered |
| R1.2 | 1M 5-minute → $5.00 | `measures:316` [C1.2] | 🛑 | ✅ Covered |
| R1.3 | 400k/600k → $6.80 | `measures:317` [C1.2] | 🛑 | ✅ Covered |
| R1.4 | session cost $8.00 | `final:90` [C1.1] | 🛑 | ✅ Covered |
| R1.5 | Session Detail call cost $8.00 | `server/routes/session-detail.test.ts:80` [C1.1] | 🛑 | ✅ Covered |
| R1.6 | Turn Inspector call cost $8.00 | `server/routes/turn-inspector.test.ts:113` [C1.1] | 🛑 | ✅ Covered |
| R1.7 | Cache Lab actual cost $8.00 | `server/routes/cache-lab.test.ts:100` [C2.1] | 🛑 | ✅ Covered |
| R1.8 | custom input 3 → 1-hour $6.00 | `measures:346` [C1.3] | 🛑 | ✅ Covered |
| R1.9 | custom write 1 → 5-minute $1.00 | `measures:354` [C1.3] | 🛑 | ✅ Covered |
| R1.10 | routing savings $4.00 | `measures:849` [C1.4] | 🛑 | ✅ Covered |
| R1.11 | cache savings $3.80 | `measures:688` [C1.4] | 🛑 | ✅ Covered |
| R1.12 | no new price field | `pricing:134`, exact key sets [C1.3] | 🛑 | ✅ Covered |
| R1.13 | reported cost unchanged | `final:107`, $0.42 [C1.5] | 🛑 | ✅ Covered |
| R2.1 | 1-hour bust $7.80 | `analysis:353` [C2.2] | 🛑 | ✅ Covered |
| R2.2 | 5-minute bust $4.80 | `analysis:354` [C2.3] | 🛑 | ✅ Covered |
| R2.3 | waste, 1-hour $7.80 | `fleet`, "prices a 1-hour rewrite at the 1-hour price": tokens and cost [C3.1] | 🛑 | ✅ Covered |
| R2.4 | Net -$4.00 | `analysis:332` [C2.2] | 🛑 | ✅ Covered |
| R2.5 | Lost to busts $7.80, first write excluded | `analysis:332`, also `bustCount` 1 [C2.2] | 🛑 | ✅ Covered |
| R2.6 | mixed bust $6.60 | `analysis:355` [C2.3] | 🛑 | ✅ Covered |
| R2.7 | waste, 5-minute $4.80 | `fleet`, "prices a 5-minute rewrite at the 5-minute price" [C3.1] | 🛑 | ✅ Covered |
| R2.8 | Saved by cache $3.80 | `analysis:332` [C2.2] | 🛑 | ✅ Covered |
| R3.1 | 1 then 500 → 500 | `parse:247` [C4.1] | 🛑 | ✅ Covered |
| R3.2 | call count 1 | `parse:247`, helper asserts length 1 [C4.1] | 🛑 | ✅ Covered |
| R3.3 | Duplicates +1 on Data Health | `parse:257`, health snapshot [C4.1] | 🛑 | ✅ Covered |
| R3.4 | 20 input tokens | `parse:269` [C4.2] | 🛑 | ✅ Covered |
| R3.5 | 500 then 200 → 500 | `parse:251` [C4.2] | 🛑 | ✅ Covered |
| R3.6 | tie → later line | `parse:275` [C4.2] | 🛑 | ✅ Covered |
| R3.7 | never 501 | `parse:247`, exact 500 [C4.1] | 🛑 | ✅ Covered |
| R3.8 | time of first line | `parse:291` [C4.1] | 🛑 | ✅ Covered |
| R3.9 | tool uses of first line | `parse:295` [C4.3] | 🛑 | ✅ Covered |
| R3.10 | cost $8.01 | `parse:307` [C4.4] | 🛑 | ✅ Covered |
| R3.11 | 1, 500, 200 → 500 | `parse:281` [C4.2] | 🛑 | ✅ Covered |
| R3.12 | cost $5.01 | `parse:326` [C4.4] | 🛑 | ✅ Covered |
| R3.13 | three lines add 2 on Data Health | `parse:257` asserts the parser count of 2; the Data Health value is in [C4.2] | 🛑 | ✅ Covered (test and task check) |
| R4.1 | old cache entry not used | `final:562`; `server/ingest/warm-cache.test.ts`, "rejects an entry of version 3…" [C5.6] | 🛑 | ✅ Covered |
| R4.2 | no user action | `final:562`, no delete and no setting change [C5.6] | 🛑 | ✅ Covered |
| R4.3 | second start → 500 | `final:562`, second run has 1 cache hit [C5.6] | 🛑 | ✅ Covered |
| R5.1 | exact label "Cache write (5m)" | `editor`, "…(#155 R5.1)" [C6.1] | 🛑 | ✅ Covered |
| R5.2 | no 1-hour input | `editor`, "…(#155 R5.2)": exact list of 4 inputs [C6.1] | 🛑 | ✅ Covered |
| N1.1 | `npm run verify` exit 0 | row `C7.2 / N1.1`: PASS, commit `bc5ac8a` | — | ✅ Covered (task check) |
| N1.2 | `npm run test:e2e` exit 0 | row `C7.2 / N1.2`: PASS, commit `bc5ac8a` | — | ✅ Covered (task check) |
| N1.3 | existing tests not weaker | row `C7.2 / N1.3`: PASS (judged after the test move). `pipeline.test.ts` has no difference from the merge base `e7869aa` | — | ✅ Covered (task check) |
| N2.1 | test for reproduction 1 | `measures:305` [C1.7] | 🛑 | ✅ Covered |
| N2.2 | test for reproduction 2 | `parse:247` [C4.6] | 🛑 | ✅ Covered |
| N2.3 | test for no durations | `measures:336` [C1.7] | 🛑 | ✅ Covered |
| N3.1 | doc: final-usage rule | row `C7.1 / N3.1`: PASS; `docs/claude-lens-architecture.md:224` has all three statements | — | ✅ Covered (task check) |
| N3.2 | doc: 1-hour price | row `C7.1 / N3.2`: PASS; `docs/claude-lens-architecture.md:188` has all three statements | — | ✅ Covered (task check) |
| E1.1 | no durations → $5.00 | `measures:336` [C1.2] | 🛑 | ✅ Covered |
| E1.2 | bust, no durations → $4.80 | `analysis:356` [C2.3] | 🛑 | ✅ Covered |
| E1.3 | no 1-hour count → $5.00 | `measures:325` [C1.2] | 🛑 | ✅ Covered |
| E2.1 | below total → $6.80 | `measures:318` [C1.2] | 🛑 | ✅ Covered |
| E2.2 | 1.5M 1-hour → $8.00 | `measures:319` [C1.2] | 🛑 | ✅ Covered |
| E2.3 | negative → $5.00 | `measures:320` [C1.2] | 🛑 | ✅ Covered |
| E2.4 | no 5-minute count → $6.80 | `measures:321` [C1.2] | 🛑 | ✅ Covered |
| E2.5 | total 0 → $0 | `measures:322` [C1.2] | 🛑 | ✅ Covered |
| E2.6 | above total → $6.80 | `measures:323` [C1.2] | 🛑 | ✅ Covered |
| E2.7 | text count → $5.00 | `measures:324` [C1.2] | 🛑 | ✅ Covered |
| E2.8 | bust, 1.5M 1-hour → $7.80 | `analysis:357` [C2.3] | 🛑 | ✅ Covered |
| E2.9 | bust, above total → $6.60 | `analysis:359` [C2.3] | 🛑 | ✅ Covered |
| E2.10 | fraction → $6.8000015 | `measures:326` [C1.2] | 🛑 | ✅ Covered |
| E3.1 | later read → 500 | `final:280` [C5.1] | 🛑 | ✅ Covered |
| E3.2 | later read → count 1 | `final:280` [C5.1] | 🛑 | ✅ Covered |
| E3.3 | first line from cache → 500 | `final:297`, asserts 1 cache hit [C5.2] | 🛑 | ✅ Covered |
| E3.4 | same update message | `final:311` [C5.1] | 🛑 | ✅ Covered |
| E3.5 | session cost $0.01 | `final:332`, before and after [C5.1] | 🛑 | ✅ Covered |
| E3.6 | turn cost $0.01 | `final:360` reads `turns[0].cost`; `:371` and `:374` assert $0.00002, then $0.01 [C5.1] | 🛑 | ✅ Covered (was 🟡, F1) |
| E3.7 | later read → $8.01 | `final:380` [C5.7] | 🛑 | ✅ Covered |
| E3.8 | later read, tie → 20 input | `final:411` [C5.7] | 🛑 | ✅ Covered |
| E3.9 | two lines in one later read → 500 | `final:416` [C5.7] | 🛑 | ✅ Covered |
| E3.10 | later, no stop reason → 300 | `final:422` [C5.7] | 🛑 | ✅ Covered |
| E3.11 | usage arrives later → 500 | `final:428` [C5.7] | 🛑 | ✅ Covered |
| E3.12 | later line without usage → 10 input | `final:436` [C5.7] | 🛑 | ✅ Covered |
| E3.13 | time, model, tools, turn, position stay | `final:646`, all five asserted [C5.1] | 🛑 | ✅ Covered |
| E3.14 | metrics and Cache Lab $0.00002 → $0.01 | `final:332` [C5.1] | 🛑 | ✅ Covered |
| E3.15 | same message for a copy | `final:311`, third read [C5.1] | 🛑 | ✅ Covered |
| E3.16 | reported cost unchanged | `final:621` [C5.1] | 🛑 | ✅ Covered |
| E3.17 | restart after a later read | `final:590`, count and tokens [C5.8] | 🛑 | ✅ Covered |
| E4.1 | no stop reason → 300 | `parse:286` [C4.2] | 🛑 | ✅ Covered |
| E5.1 | first line read again → 500 | `final:451`, `:460` [C5.3] | 🛑 | ✅ Covered |
| E5.2 | shorter file, both lines → 500 | `final:496` [C5.4] | 🛑 | ✅ Covered |
| E5.3 | second read, tie → 20 input | `final:506` [C5.4] | 🛑 | ✅ Covered |
| E5.4 | cut to first line → 1 | `final:512` [C5.4] | 🛑 | ✅ Covered |
| E5.5 | Duplicates 1 and 0 after a cut | `final:496`, `:512` [C5.4] | 🛑 | ✅ Covered |
| E5.6 | later read after a cut → 1 call, 500 | `final:518` [C5.4] | 🛑 | ✅ Covered |
| E5.7 | cut before or after stop → 1 | `final:603`, both moments [C5.8] | 🛑 | ✅ Covered |
| E6.1 | unpriced → $0 | `pricing:157` [C1.6] | 🛑 | ✅ Covered |
| E6.2 | in unpriced list | `pricing:157` [C1.6] | 🛑 | ✅ Covered |
| E6.3 | loss unavailable, not $0 | `analysis:368`; `fleet`, "keeps the estimate unavailable, not $0…" [C2.4, C3.3] | 🛑 | ✅ Covered |
| E7.1 | half of a mixed write → $3.30 | `fleet`, "gives the rewritten half of a mixed write…" [C3.2] | 🛑 | ✅ Covered |
| E7.2 | 300,000 and $3.30 | `fleet`, "gives the 5-minute part the remainder…" [C3.2] | 🛑 | ✅ Covered |
| E7.3 | 500,000 and $3.90 | `fleet`, "limits a 1-hour count above the total…" [C3.2] | 🛑 | ✅ Covered |
| E7.4 | 166,666.5 and $2.8999995 | `fleet`, "does not round the rewritten 1-hour part" [C3.2] | 🛑 | ✅ Covered |
| E8.1 | later line without usage → 500 | `parse`, "keeps the usage when a later line has no usage record" [C4.5] | 🛑 | ✅ Covered |
| E8.2 | 0 output is usage data | `parse`, "treats 0 output tokens as usage data" [C4.5] | 🛑 | ✅ Covered |
| E8.3 | first line without usage → 500 | `parse`, "uses the first usage record that arrives…" [C4.5] | 🛑 | ✅ Covered |
| E8.4 | both without usage → 1 call, 0 tokens | `parse`, "counts one call with 0 tokens…" [C4.5] | 🛑 | ✅ Covered |
| E8.5 | no output count is usage data | `parse`, "treats a usage record with no output count…" [C4.5] | 🛑 | ✅ Covered |
| E9.1 | sub-agent file → 500 | `final:286` [C5.5] | 🛑 | ✅ Covered |
| E9.2 | call count 1 | `final:286`, `:544` [C5.5] | 🛑 | ✅ Covered |
| E9.3 | sub-agent line without usage → 10 input | `final:442` [C5.5] | 🛑 | ✅ Covered |
| E9.4 | values of the line read first | `final:529`, `:544`: time, tools and thread in both orders [C5.5] | 🛑 | ✅ Covered |
| E9.5 | final line cut from the other file → 1 | `final:472` [C5.4] | 🛑 | ✅ Covered |
| E10.1 | loss $0 | `analysis:374` [C2.5] | 🛑 | ✅ Covered |
| E10.2 | bust $2.40 | `analysis:381` [C2.6] | 🛑 | ✅ Covered |
| E10.3 | waste $2.40 | `fleet`, "limits the loss of each part to zero on its own" [C3.5] | 🛑 | ✅ Covered |
| AC1 | bust and scorecard rules unchanged | row `C3.4 / AC1`: PASS. `git diff --numstat e7869aa HEAD`: `engine.ts` is 5 added, 0 removed; the classifier has no change | — | ✅ Covered (task check) |

**Orphan tests:** none. The moved tests keep their names and their criteria.

**Orphan files:** none. `server/ingest/transcript-lines.fixtures.ts` traces to N2 and TASKS Decision 4. `server/ingest/pipeline.final-usage.test.ts` traces to TASKS Decision 5.

**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ Every criterion is covered by an existing test with semantically matching assertions, or by a `PASS` task check result where no test can assert it (static-only audit: tests were not executed).
**Files reviewed:** the 9 changed test and fixture files, the unchanged tests cited above, and the REQ, TASKS and QA-RESULTS files.

### Observations

F1 — resolved: `server/ingest/pipeline.final-usage.test.ts:360` now reads `detail.json().turns[0].cost` as `turn`, and keeps `timeline[0].cost` as `call`. `each()` requires both values, $0.00002 before the later read (`:371`) and $0.01 after it (`:374`). `buildTurns` in `server/session-detail/projector.ts` calculates the turn cost separately from the grouped turns, so the test now guards that path. Row `C5.1 / E3.6` is also `PASS` at `bc5ac8a`.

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
- [x] REQ E3.1 to E3.17: 17/17 ✅ (E3.6 was F1, now resolved)
- [x] REQ E4.1: 1/1 ✅
- [x] REQ E5.1 to E5.7: 7/7 ✅
- [x] REQ E6.1 to E6.3: 3/3 ✅
- [x] REQ E7.1 to E7.4: 4/4 ✅
- [x] REQ E8.1 to E8.5: 5/5 ✅
- [x] REQ E9.1 to E9.5: 5/5 ✅
- [x] REQ E10.1 to E10.3: 3/3 ✅
- [x] ARCH AC1 ✅
- [x] `server/ingest/pipeline.final-usage.test.ts` — moved assertions compared with `36c8885`: none lost, one added (turn cost) ✅
- [x] `server/ingest/pipeline.test.ts` — same as the merge base `e7869aa` ✅
- [x] `server/ingest/transcript-lines.fixtures.ts` — the builders give the token counts, model, times and absent fields that the criteria need ✅
- [x] `server/cache/analysis.test.ts`, `server/metrics/measures.test.ts`, `server/routes/{cache-lab,pricing,session-detail,turn-inspector}.test.ts` — only line building changed; expected values are the same ✅
- [x] `specs/tasks/TASKS-155-use-builtin-cost-data.md` — each criterion is claimed by a case tag ✅
- [x] `specs/qa/QA-RESULTS-155-use-builtin-cost-data.md` — last complete section `a-0017`, all rows PASS ✅, no code change after `bc5ac8a` ✅

---

## Test Coverage & Quality
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0

| Changed test or fixture | Change | Result | Reason |
|-------------------------|--------|--------|--------|
| `client/src/pages/settings/PricingEditor.test.tsx` | Two tests added; the field label "Cache write" is now "Cache write (5m)"; `within` imported | ✅ Not weaker | Label of criterion R5.1. The value typed and the save flow did not change |
| `server/cache/analysis.test.ts` | Tests added; the only removed line is an import that was extended; the line builder now uses `assistantUsageLine` | ✅ Not weaker | Decision 1 (added test) and Decision 4 (shared builder) |
| `server/ingest/parse-transcript.test.ts` | Additions only | ✅ Not weaker | No line removed |
| `server/ingest/pipeline.test.ts` | No net change from the approval commit | ✅ Not weaker | Decision 5. The #155 groups moved to `pipeline.final-usage.test.ts`. The assertions there are the same, plus the turn-cost assertion |
| `server/ingest/warm-cache.test.ts` | One test added; `readFile` added to an import | ✅ Not weaker | No assertion removed |
| `server/metrics/measures.test.ts` | Tests added; the line builder now uses `assistantUsageLine` | ✅ Not weaker | Decision 4. The usage fields are the same |
| `server/routes/cache-lab.test.ts` | Test added; its inline lines are now `WRITE_1H_LINES` | ✅ Not weaker | Decision 4. The token and duration values are the same |
| `server/routes/pricing.test.ts` | Tests added; the line builder now uses `assistantUsageLine` | ✅ Not weaker | Decision 4. Session, model and usage values are the same |
| `server/routes/session-detail.test.ts` | Test added; imports extended; uses the shared fixture | ✅ Not weaker | Decision 4. The expected cost is still 8 |
| `server/routes/turn-inspector.test.ts` | Test added; imports extended; uses the shared fixture | ✅ Not weaker | Decision 4. The expected cost is still 8 |
| `server/scorecard/fleet.test.ts` | Tests added; the only removed line is an import that was extended | ✅ Not weaker | No assertion removed |
| `server/store/store.test.ts` | Additions only | ✅ Not weaker | No line removed |
| `server/store/token-usage.test.ts` | New in the run; a later task added the `selectFinalUsage` tests and extended an import | ✅ Not weaker | No earlier assertion changed |
| `test/fixtures/projects/-Users-demo-project-alpha/11111111-1111-4111-8111-111111111111.jsonl` | The repeated `msg_1` line now has the `cache_creation` durations (5m 300, 1h 0) | ✅ Not weaker | Decision 2 (R3.6, R3.12). The token counts did not change |
| `test/fixtures/README.md` | The text now says the repeated `message.id` has the same usage | ✅ Not weaker | Decision 2. It describes the fixture change |

**Result:** ✅ No findings.
**Files reviewed:** the 15 files in the table, `server/ingest/pipeline.final-usage.test.ts`, `server/ingest/transcript-lines.fixtures.ts`

### Coverage Checklist
- [x] `server/ingest/pipeline.final-usage.test.ts` — moved tests and assertions match the version at `36c8885` ✅, turn and call cost assertions ✅, pipelines and temporary folders cleaned after each test ✅, waits use a 5000 ms limit and no fixed sleep ✅
- [x] `server/ingest/pipeline.test.ts` — no net change from the approval commit ✅
- [x] `server/ingest/transcript-lines.fixtures.ts` — synthetic data only ✅, builder keeps the values of the replaced inline lines ✅
- [x] `server/cache/analysis.test.ts`, `server/metrics/measures.test.ts`, `server/routes/{cache-lab,pricing,session-detail,turn-inspector}.test.ts` — no assertion or case weakened ✅
- [x] Other files of `Changed tests` — history since `b16bf3de` checked for weakening ✅
- [x] Production files — the diff since `36c8885` changes no production file ✅
- [x] Not done: I did not run the tests. This review is from the code and the git history only.

---

## Code Quality & Conventions
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/ingest/transcript-lines.fixtures.ts`, `server/ingest/pipeline.final-usage.test.ts`, `server/ingest/pipeline.test.ts`, `server/cache/analysis.test.ts`, `server/metrics/measures.test.ts`, `server/routes/cache-lab.test.ts`, `server/routes/pricing.test.ts`, `server/routes/session-detail.test.ts`, `server/routes/turn-inspector.test.ts`

### Observations
- F2 — resolved: `WRITE_1H_LINES` and the line builders are now only in `server/ingest/transcript-lines.fixtures.ts:34-80`. The two route tests import them, and `analysis.test.ts`, `measures.test.ts`, `cache-lab.test.ts`, `pricing.test.ts` and `pipeline.final-usage.test.ts` use the shared builders.
- F3 — resolved: the two #155 `describe` blocks are in `server/ingest/pipeline.final-usage.test.ts` (665 lines). `git diff --quiet e7869aa HEAD -- server/ingest/pipeline.test.ts` exits 0, so `pipeline.test.ts` is the same as at that commit (633 lines).
- `server/ingest/transcript-lines.fixtures.ts:2` — the header says that a change to the transcript shape needs one edit. Some tests still build their own assistant lines, for example `parse-transcript.test.ts:24` and `pipeline.test.ts:31`, so the statement is stronger than the code.

### Coverage Checklist
- [x] `server/ingest/transcript-lines.fixtures.ts` — naming ✅, file naming and location ✅, typed parameters ✅, test and production separation ✅ → no issues
- [x] `server/ingest/pipeline.final-usage.test.ts` — naming ✅, structure ✅, file size ✅, duplication ✅ (the temporary-folder and pipeline setup is a second copy, below the limit of 3 for this pattern), imports ✅
- [x] `server/ingest/pipeline.test.ts` — same as at `e7869aa` ✅ → no issues
- [x] `server/cache/analysis.test.ts`, `server/metrics/measures.test.ts` — shared builder reused ✅, imports ✅
- [x] `server/routes/cache-lab.test.ts`, `pricing.test.ts`, `session-detail.test.ts`, `turn-inspector.test.ts` — duplication removed ✅, imports ✅
- Not in scope: the `specs/` files (not production or test code)

I did not run tests, typecheck or lint.

---

## TypeScript Strictness
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 1 · ⚠️ 0

### Findings

| # | Severity | File | Line | Issue | Recommendation |
|---|----------|------|------|-------|----------------|
| 1 | 💭 Low | `server/ingest/transcript-lines.fixtures.ts` | 65 | The exported `cacheWriteUsage` has no explicit return type. The other two exported functions in the file have one (`: string`). Rated Low, not Medium, because it is a test-only helper and the inferred type is exact. | Add a named return type, for example a `CacheWriteUsage` interface with the four token fields and `cache_creation`. |

### Review Comments

1. `server/ingest/transcript-lines.fixtures.ts:65`: I noticed that `cacheWriteUsage` relies on inference, but `promptLine` and `assistantUsageLine` declare their return types. Would a named type help to keep the usage shape explicit at the export? For example:
   ```ts
   export interface CacheWriteUsage {
     input_tokens: number;
     output_tokens: number;
     cache_read_input_tokens: number;
     cache_creation_input_tokens: number;
     cache_creation: { ephemeral_5m_input_tokens: number; ephemeral_1h_input_tokens: number };
   }
   export function cacheWriteUsage(duration: "5m" | "1h"): CacheWriteUsage {
   ```
   What do you think?

### Coverage Checklist
`npx tsc --noEmit -p server/tsconfig.json` exited with code 0.

- [x] `server/ingest/transcript-lines.fixtures.ts`: `any` ✅, assertions ✅, `!` ✅, `@ts-` ✅, export return types ⚠️ → Finding #1
- [x] `server/ingest/pipeline.final-usage.test.ts`: `any` ✅ (none written; `response.json()` values go straight into assertions), `as const` only ✅, `!` ✅, `@ts-` ✅, index access has defaults or `?.` ✅
- [x] `server/ingest/pipeline.test.ts`: the change removes tests and adjusts an import; no new typing ✅
- [x] `server/cache/analysis.test.ts`: the change uses the shared builder; no new `any`, assertion or `!` ✅
- [x] `server/metrics/measures.test.ts`: the change uses the shared builder ✅
- [x] `server/routes/cache-lab.test.ts`: the change uses the shared fixtures ✅
- [x] `server/routes/pricing.test.ts`: the change uses the shared builder ✅
- [x] `server/routes/session-detail.test.ts`: the change uses the shared fixtures ✅
- [x] `server/routes/turn-inspector.test.ts`: the change uses the shared fixtures ✅

### Tracing Notes
- `assistantUsageLine` (`server/ingest/transcript-lines.fixtures.ts`): callers are in `analysis.test.ts`, `measures.test.ts`, `pricing.test.ts`, `pipeline.final-usage.test.ts` and `WRITE_1H_LINES`. Test-only, not a hot path. It defines the line shape that these tests share. Its callee is `JSON.stringify` only.
- `cacheWriteUsage` (same file): the callers seen are `WRITE_1H_LINES` and `pipeline.final-usage.test.ts`. Test-only. Its result goes into the `usage: object | null` parameter.

---

## Runtime Behavior
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/cache/analysis.test.ts`, `server/ingest/pipeline.final-usage.test.ts`, `server/ingest/pipeline.test.ts`, `server/ingest/transcript-lines.fixtures.ts`, `server/metrics/measures.test.ts`, `server/routes/cache-lab.test.ts`, `server/routes/pricing.test.ts`, `server/routes/session-detail.test.ts`, `server/routes/turn-inspector.test.ts`

### Coverage Checklist
- [x] `server/cache/analysis.test.ts` — shared-object mutation ✅, event-loop blocking ✅ → no issues
- [x] `server/ingest/pipeline.final-usage.test.ts` — timer and pipeline cleanup ✅ (`afterEach` stops each tracked pipeline before it removes the folders), Fastify app close ✅ (`try`/`finally`), sync I/O ✅ → no issues
- [x] `server/ingest/pipeline.test.ts` — removal of the moved blocks and their imports ✅ (only the first 150 diff lines read), cleanup ✅ → no issues
- [x] `server/ingest/transcript-lines.fixtures.ts` — shared mutable export `WRITE_1H_LINES` ✅ (the users I read only spread it or pass it to the parser), imported only by test files ✅, prototype pollution ✅ → no issues
- [x] `server/metrics/measures.test.ts` — reference and value behavior ✅ → no issues
- [x] `server/routes/cache-lab.test.ts` — shared fixture use ✅ → no issues
- [x] `server/routes/pricing.test.ts` — shared fixture use ✅ → no issues
- [x] `server/routes/session-detail.test.ts` — shared fixture use ✅ → no issues
- [x] `server/routes/turn-inspector.test.ts` — shared fixture use ✅ → no issues

### Tracing Notes
- `assistantUsageLine`, `promptLine`, `cacheWriteUsage` (`server/ingest/transcript-lines.fixtures.ts`): the callers are the test files above, and calls are one-time in each test. Each call returns a new string or object, so no state is shared between tests.
- `ingestSession`, `start`, `runWithCache` (`server/ingest/pipeline.final-usage.test.ts`): each pipeline they start goes through `track()`, so its timers stop after the test, also after a failed assertion.

---

## Async Patterns
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/ingest/pipeline.final-usage.test.ts`, `server/ingest/pipeline.test.ts`, `server/ingest/transcript-lines.fixtures.ts`, `server/cache/analysis.test.ts`, `server/metrics/measures.test.ts`, `server/routes/cache-lab.test.ts`, `server/routes/pricing.test.ts`, `server/routes/session-detail.test.ts`, `server/routes/turn-inspector.test.ts`

### Coverage Checklist
- [x] `server/ingest/pipeline.final-usage.test.ts` — missing `await` / unhandled rejections ✅, sequential awaits (independent setup and `inject` calls in test code, nothing worth changing) ✅, race conditions between the poller and the assertions ✅, cleanup order (`stop` before `rm`, `app.close` in `finally`) ✅, Promise constructor use ✅ → no issues (read from the code; tests not run)
- [x] `server/ingest/pipeline.test.ts` — the change removes moved tests and their imports ✅ → no issues
- [x] `server/ingest/transcript-lines.fixtures.ts` — synchronous builders only ✅ → not applicable
- [x] `server/cache/analysis.test.ts`, `server/metrics/measures.test.ts` — the change is synchronous ✅ → no issues
- [x] `server/routes/cache-lab.test.ts`, `pricing.test.ts`, `session-detail.test.ts`, `turn-inspector.test.ts` — the change only uses the shared builders; the changed `await app.inject` calls remain awaited ✅ → no issues

### Tracing Notes
- `readLines` / `waitFor` (`server/ingest/pipeline.final-usage.test.ts`): all callers await them; test-only. In the cut cases I checked, the expected raw line count differs from the count before the write, so the wait does not pass on the old state.
- `runWithCache` / `observedCache` (same file): all callers await. `Tailer.initialRead` (`server/ingest/tailer.ts`) calls `save` before the pipeline settles, so `saved()` includes it.
- `startIngest` / `whenSettled` / `stop` (`server/ingest/pipeline.ts`): `start` awaits `whenSettled`; `afterEach` stops every tracked pipeline, also after a failed assertion. It matters because these tests use real timers and files.

---

## Error Handling & Observability
**Counts:** 🔴 0 · 🟠 0 · 🟡 0 · 💭 0 · ⚠️ 0
**Result:** ✅ No findings.
**Files reviewed:** `server/ingest/pipeline.final-usage.test.ts`, `server/ingest/transcript-lines.fixtures.ts`, `server/ingest/pipeline.test.ts`, `server/cache/analysis.test.ts`, `server/metrics/measures.test.ts`, `server/routes/cache-lab.test.ts`, `server/routes/pricing.test.ts`, `server/routes/session-detail.test.ts`, `server/routes/turn-inspector.test.ts`. The diff changes no production service, middleware or logging code. The four `specs/` files are out of scope.

### Coverage Checklist
- [x] `server/ingest/pipeline.final-usage.test.ts`: pipeline and temp directory cleanup on a failed assertion (`afterEach`) ✅, `app.close()` in `finally` ✅, bounded async waits (`waitUntil` with a timeout) ✅, no swallowed errors ✅
- [x] `server/ingest/pipeline.test.ts`: `afterEach` cleanup is still in place after the tests moved out ✅ → no issues
- [x] `server/ingest/transcript-lines.fixtures.ts`: pure builders, with no async code, try/catch or logging → no issues
- [x] `server/cache/analysis.test.ts`: the change only uses the shared builder → no issues
- [x] `server/metrics/measures.test.ts`: the change only uses the shared builder → no issues
- [x] `server/routes/cache-lab.test.ts`: the change only uses the shared fixture → no issues
- [x] `server/routes/pricing.test.ts`: the change only uses the shared builder → no issues
- [x] `server/routes/session-detail.test.ts`: the change only uses the shared fixture → no issues
- [x] `server/routes/turn-inspector.test.ts`: the change only uses the shared fixture → no issues

---

Checks that were not run:

- `security` — only test files and `specs/` files changed; no user-facing surface.
- `performance` — tests only.
- `documentation` — tests and a pure move of test code only.
- `config-dependencies` — no configuration or dependency change.
- `react-patterns` — no React file changed.
- `express-patterns` — no route or middleware change.
- `database-patterns` — the project has no database.
- `migration` — internal-only change.
- `accessibility` — no UI file changed.

## Resolution

| Finding | Resolution | Reason | Commit |
|---------|------------|--------|--------|

---
*Generated by Review — 2026-12-24 16:38*
