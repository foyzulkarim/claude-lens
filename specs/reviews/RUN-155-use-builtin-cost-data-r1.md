# Run report — 155-use-builtin-cost-data, run r1

**Verdict:** PASS

Reason: the gate passed for `HEAD`, and the last review has no open blocking finding. "The gate passed" means: the build, `npm run verify`, `npm run test:e2e` and all 107 criterion rows passed on commit `bc5ac8a`. After that commit, only files in `specs/` changed.

Plan: `specs/architecture/ARCH-155-use-builtin-cost-data.md`. Branch: `fix/155/use-builtin-cost-data`. Base: `origin/main` `e7869aa`. Nothing was pushed.

## 1. Items that need you

**`UNKNOWN` rows:** none. **Open operator rows:** none.

Before you open the pull request:

- Read decision 2 in part 2. It is the only change to data that older tests use.
- Do not write `Closes #155` in the pull request. This run is Part 1 of 3, and only the last pull request closes the issue (`specs/context/155.md:28`). Use `Refs #155`.
- The computed costs of users increase for 1-hour cache writes. The `migration` check recommends a sentence about this in the next `CHANGELOG.md` entry. It also applies to users with a custom "Cache write" price.

## 2. Decisions that agents made

| # | Task | Decision | Reason |
|---|------|----------|--------|
| 1 | T2 | The loss of each bust is calculated in `classifyStream`, not with a lookup in `callsById` | `callsById` uses the line `uuid`, which can be `""`. A bust can then get the durations of a different call |
| 2 | T4 | Line 9 of the shared fixture `11111111-….jsonl` changed: the repeated `msg_1` now has the same cache durations as its first line. Files Expected did not list this file | With an equal output count, the later line is final (R3.6), and a line with no durations uses the 5-minute price (R3.12). Three existing tests failed with the old fixture. The tests did not change |
| 3 | T6 | The mockup `specs/pages/settings.html` keeps the old label "Cache write" | Files Expected does not list it, and `specs/claude-lens-pages.md` is binding over the mockups |
| 4 | Review fix F2 | The shared line builders are in `server/ingest/transcript-lines.fixtures.ts`, not in `test/` | `AGENTS.md` keeps test source out of `test/` |
| 5 | Review fix F3 | The two #155 test groups moved to `server/ingest/pipeline.final-usage.test.ts` | `pipeline.test.ts` is then the same as at the merge base |

About decision 2: the judge accepted it as a result of R3.6 and R3.12. This is an inference, not a direct statement of the plan. One effect: these three tests no longer cover a repeated line that has no durations.

**Remote actions that an implementer named and did not run:** none. The verifiers ran `git fetch origin`, which only reads.

## 3. Review findings

**Open Critical, High or Medium findings:** none. **Manual findings:** none.

| Report | Verdict |
|--------|---------|
| `specs/reviews/CODE-REVIEW-PIPELINE-155-use-builtin-cost-data-2026-12-24-1612.md` | `FAIL`: 3 Medium (F1, F2, F3), 5 Low |
| `specs/reviews/CODE-REVIEW-PIPELINE-155-use-builtin-cost-data-2026-12-24-1638.md` | `PASS WITH FINDINGS`: F1, F2 and F3 resolved in `2b7f8da`, 1 new Low |

Low findings, all open:

| Report | ID | Place | Finding |
|--------|----|-------|---------|
| 1612 | F4 | `server/store/store.ts:151` | After a usage update, a call can lose its turn in `/api/metrics` and Cache Lab until the next recompute. It corrects itself |
| 1612 | F5 | `server/metrics/measures.ts:171` | `opusUncachedPrice` and `uncachedPrice` have the same formula body |
| 1612 | F6 | `server/ingest/parse-transcript.ts:430` | The `duplicate` case makes a long loop longer. Extract a helper |
| 1612 | F7 | `specs/gates.md:96` | The rule for the 1-hour share of rewritten tokens is not in this document |
| 1612 | F8 | `README.md:75` | The README does not say that a 1-hour write costs 2× the input price |
| 1638 | F1 | `server/ingest/transcript-lines.fixtures.ts:65` | The test helper `cacheWriteUsage` has no explicit return type |

**Product defects that agents saw outside this plan.** Nobody repaired them:

| Place | Defect |
|-------|--------|
| `client/src/pages/session-detail/format.ts:9` | "Drift" shows `<$0.01` for -$7.58 |
| `client/src/pages/cache-lab/InvalidationCostPanel.tsx:98` | The panel shows "No invalidations in range." and `$0.00` when the cost is unavailable |
| `client/src/pages/session-detail/CostTimeline.tsx:38`, `:238` | In the cumulative view, "Total cost" adds values that are already cumulative ($11.00, not $8.50) |

## 4. Tests, fixtures and bindings

**Changed tests and fixtures that the plan protects:**

- `client/src/pages/settings/PricingEditor.test.tsx`
- `server/cache/analysis.test.ts`
- `server/ingest/parse-transcript.test.ts`
- `server/ingest/pipeline.test.ts` (changed in the run, now the same as at the merge base)
- `server/ingest/warm-cache.test.ts`
- `server/metrics/measures.test.ts`
- `server/routes/cache-lab.test.ts`, `pricing.test.ts`, `session-detail.test.ts`, `turn-inspector.test.ts`
- `server/scorecard/fleet.test.ts`
- `server/store/store.test.ts`, `server/store/token-usage.test.ts`
- `test/fixtures/projects/-Users-demo-project-alpha/11111111-1111-4111-8111-111111111111.jsonl`, `test/fixtures/README.md`

The 1970 tests of the merge base also ran and passed on the new code. One expected value changed: the label "Cache write (5m)" (R5.1).

**Bindings made again:** 10. The first audit rejected each one, and the second audit passed each one: C1.1, C1.5, C1.6, C1.7, C3.2, C4.5, C5.4, C5.7, C6.1, C7.1. The script reports 0, because it counts only the bindings with a `Rebound:` line, and these have none.

**Operator rows with no negative control:** none, because the plan has no operator row.
**Accepted risks of the challenge log:** none. Each of the 45 rows is corrected, added or covered.

**Weak points of the approved checks.** The auditors gave these as suggestions. Each one is a wrong code that the check does not find:

| Check | Not covered |
|-------|-------------|
| C1.4 | Routing savings with a 1-hour count above the total |
| C1.6 | The unpriced list is checked with "contains" only |
| C2.1 | In start B, two errors that cancel each other |
| C2.4 | A range in which the unpriced call is not a bust |
| C2.6, C3.5 | The limit of the 1-hour part when a cache read costs more than 2× the input price |
| C3.1, C3.2 | The biggest lever with more than one event. All rewrites are 1M tokens, or exactly half of a write |
| C4.2, C5.7 | Code that takes the highest value of each token field separately |
| C4.3, C4.4 | A first line with no tools. A 1-hour line that a 5-minute line replaces |
| C4.5 | A later line in which all usage values are 0 |
| C5.1 | The API duration is not in `Expected`. A page that stays open during the change |
| C5.2, C5.3 | Only the output count is different between the lines |
| C5.4 | "Duplicates" only as a sum. The cut is a file replacement, not a cut of the same file |
| C5.5 | The final line is always in the sub-agent file |
| C5.6, C5.8 | C5.6 runs the ingest code, not the packaged CLI. C5.8 does not wait for a late cache save |
| C5.7 | One later read with 500 and then 200 output tokens |
| C6.1 | An added row, temporary messages, and an input that appears only after a click |
| C7.2 | Files with the name `*.fixtures.ts` are outside the file patterns |

The auditors did not agree about one topic: C1.1, C1.5 and C1.6 were rejected because they read only the API, and C1.2 passed with API reads only.

Text error only: the control `C6.1-fifth` in the bindings file says "34" steps, and the correct number is 33.

## 5. Judged rows

An agent judged these rows from text. They have no screenshot and no clip.

| Row | Status | Evidence |
|-----|--------|----------|
| C7.1 / N3.1 (the document has the final-usage rule) | `PASS` | `docs/claude-lens-architecture.md:224`, local copy `.qa-evidence/a-0017/C7.1-document.txt` |
| C7.1 / N3.2 (the document has the 1-hour price) | `PASS` | `docs/claude-lens-architecture.md:188`, the same local copy |
| C7.2 / N1.3 (no older test is weaker) | `PASS` | `.qa-evidence/a-0017/C7.2-changes.txt` |

The other rows of the last gate have 23 video clips in `.qa-evidence/a-0017/videos/2026-12-24_16-18-53-315-8171/default/clips/`. In some clips, the end of the spoken text is cut. The folder `.qa-evidence/` is local and is not in git.

## 6. Numbers

| Item | Number |
|------|--------|
| Tasks done | 7 of 7 |
| Attempts | 18 |
| Repair rounds | 0 |
| Gate runs | 2 (`a-0014`, `a-0017`), both passed with 109 of 109 rows |
| Reviews | 2 |
| Review fix rounds | 1 of 2 |
| Tests at the last gate | 2079 Vitest tests in 168 files, 45 + 4 Cypress tests |
| Bindings that an audit rejected | 10 of 35 |

| Subagents | Number | Model |
|-----------|--------|-------|
| Implementers | 8 | `opus` |
| Verifiers | 15 | `opus` |
| Audit agents | 45 | `opus` |
| Judges | 12 | 8 `sonnet`, 4 `opus` |
| Review checks | 22 | 5 `opus`, 17 `sonnet` |
| **Total** | **102** | |

## 7. Limits of the run

- The push hook cannot see a push, or a `gh pr create`, inside a script that an agent runs.
- A script cannot prove that an independent agent did a verification. This report gives the number of subagents.
- Nothing blocks network access. The run uses only the environments in "Verification Access".
