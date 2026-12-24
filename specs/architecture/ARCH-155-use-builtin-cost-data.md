# Architecture: Correct the computed cost (issue #155, Part 1)

> **Date:** 2026-12-24
> **Issue:** #155
> **Requirements source:** specs/requirements/REQ-155-use-builtin-cost-data.md
> **Tasks:** specs/tasks/TASKS-155-use-builtin-cost-data.md
> **Type:** bugfix

_Lightweight ARCH: `/generate-tasks` made it from the REQ. There was no Phase 2._

## Architecture Summary

One function splits each cache write into a 5-minute part and a 1-hour part, and each price formula uses that split. The 1-hour price is always calculated as 2× the input price of the model, so no saved price and no API price field changes. A second function selects the final usage of a call that has repeated transcript lines. The parser uses it for the lines of one read, and the store uses it for later reads and for a second file of the session. Only the usage of the call changes: its time, model, tools and position stay those of its first line.

## Change Footprint

_Production files only. Each task lists its test files under "Test File(s)"._

### New files / modules

| Path | Purpose | Pattern reference |
|------|---------|-------------------|

### Modified files / modules

| Path | What changes here |
|------|-------------------|
| `server/store/token-usage.ts` | Gets two pure functions: split a cache write into its 5-minute and 1-hour parts, and select the final usage of two lines. Today it has only `emptyUsage` and `addUsage` (`token-usage.ts:3`, `:16`) |
| `server/metrics/measures.ts` | `priceUsage` (`:124`), `uncachedPrice` (`:142`) and `opusUncachedPrice` (`:159`) use the split. Gets one exported function for the loss of rewritten tokens. The comment at `:19-24` says that 1-hour writes use the 5-minute rate; correct it |
| `shared/pricing-contract.ts` | Comment only: `cacheCreate` (`:19-20`) is the price of 5-minute writes, and the 1-hour price is calculated |
| `server/cache/analysis.ts` | `bustLossFor` (`:216`), `actualCostFor` (`:228`) and `uncachedCostFor` (`:248`) use the functions of `measures.ts` |
| `shared/cache-lab-contract.ts` | Comment only: the loss formula at `:176-178` uses the two write prices |
| `server/scorecard/engine.ts` | `classifyCall` (`:74`) fills the new entry field |
| `server/scorecard/fleet.ts` | `priceWasteEntry` (`:124`) uses the two write prices |
| `shared/scorecard-contract.ts` | `CacheCreationEntry` (`:28`) gets the field `rewritten1hTokens` |
| `server/ingest/parse-transcript.ts` | A repeated line (`:331`) no longer loses its usage. The parser selects the final usage inside one read, and reports the usage of a line whose call came in an earlier read |
| `shared/types.ts` | `ApiCall` (`:59`) gets the optional marker `usageMissing` |
| `server/store/store.ts` | `applyRecords` (`:318`) updates the usage of a call that it already has. The comment at `:46-51` says that Claude Code never writes one message ID on two lines; correct it |
| `server/ingest/warm-cache.ts` | `WARM_CACHE_SCHEMA_VERSION` (`:34`) goes from 3 to 4 |
| `client/src/pages/settings/PricingEditor.tsx` | The label at `:21` becomes "Cache write (5m)" |
| `docs/claude-lens-architecture.md` | States the final-usage rule (§5.4, `:218-222`) and the 1-hour price |

### Touched but not changed (silent-regression hotspots)

| Path | Why it matters |
|------|----------------|
| `server/ingest/tailer.ts` | Gives each read to the parser and seeds the seen-set from a cached entry (`:77-82`). A later read of a cached call must reach the store |
| `server/ingest/pipeline.ts` | Resets the session and replays the other files after a cut (`onFileReset`). The replay gives old lines to the store again |
| `server/cache/classifier.ts` | Decides which write is a bust. Its rules do not change (AC1) |
| `server/store/reconcile-premium.ts` | Returns annotated copies of the calls in the same order (`:328`), and the store keeps them (`store.ts`, `recompute`). A usage update must keep the observed fields |
| `server/store/derive-session.ts` | Prices each call with the injected pricer (`:58`) and with `uncachedPrice` (`:67`) |
| `server/session-detail/projector.ts` | Prices each call with the pricer (`:234`) |
| `server/turn-inspector/projector.ts` | Prices each call with the pricer (`:125`) |

## Areas of Impact

| Area | Impact | Risk (L/M/H) | Why |
|------|--------|--------------|-----|
| Each page that shows a computed cost or a loss | Values go up for calls with 1-hour writes or partial output counts | M | This is the purpose of the change. All pages must use the same rule, or they disagree |
| Store and live updates | A call can change after it was stored | H | Until now the store only added calls. A wrong update can change the time, the tools or the position of a call |
| Cache Lab with an unpriced model | Must stay "unavailable" | M | `priceUsage` returns 0 for a model with no price (`measures.ts:126`). Cache Lab returns `null` (`analysis.ts:230`) |
| Session scorecard API response | `core.writes[]` has one more field | L | An added field. The route sends `core` unchanged (`server/routes/scorecard.ts`) |

**Contract changes:** `CacheCreationEntry` gets `rewritten1hTokens`, which is visible in `GET /api/sessions/:id/scorecard`. `ApiCall` gets the optional `usageMissing`. No price field is added to `ModelRate`, `GET /api/pricing` or `/api/config`.

## Architecture Criteria

| ID  | Source | Tier   | Observable result | Pass rule |
|-----|--------|--------|-------------------|-----------|
| AC1 | R2     | assert | The existing tests in `server/cache/classifier.test.ts` and `server/scorecard/engine.test.ts` pass. Compared with the merge base with `main`, no line of these two files and no line of `server/cache/classifier.ts` changes, and `server/scorecard/engine.ts` has only added lines (no changed or removed line) | — |

## Architecture Decisions Log

| #   | Decision | Alternatives | Chosen Because | Satisfies REQs |
|-----|----------|--------------|----------------|----------------|
| A1  | One pure function in `server/store/token-usage.ts` splits a write. The 1-hour part is limited to the range from 0 to the total, and the 5-minute part is the remainder. An absent or non-finite 1-hour count, or a total of 0 or less, gives a 1-hour part of 0 | Split in each formula | All formulas use the same limit rule. The priced tokens always equal the total | R1, R2, E1, E2 |
| A2  | Cache Lab calls the functions of `measures.ts`. It keeps its own check for a model with no price, and returns `null` before it calls `priceUsage` | Keep the copies of the formulas (`analysis.ts:228`, `:248`) | The copies can become different again. `priceUsage` returns 0 for a model with no price, and that must not show as $0 in Cache Lab | R1, R2, E6 |
| A3  | One exported function in `measures.ts` calculates the loss of rewritten tokens, and Cache Lab and the Cache Scorecard use it. For each of the two parts, the loss per token is the write price minus the cache-read price, and never below zero | One loss formula in each module | The two pages must not disagree | R2, E7, E10 |
| A4  | Each scorecard entry gets `rewritten1hTokens`: the rewritten tokens × (1-hour part ÷ total write), not rounded | Give the calls to `priceWasteEntry` | The entry does not keep the durations, and `priceWasteEntry` has only the entry | R2, E7 |
| A5  | The parser selects the final usage of the lines of **one read**. If the first line of a call came in an earlier read, the parser gives the usage to the store in an optional list, `usageUpdates`, of the parse result. The store compares it with the call that it has | The parser sends each repeated line to the store | The first read of a file is one read (`tailer.ts:89`), so its result, and the cache entry made from it, already have the final usage. The cache writes only a fixed list of record types (`warm-cache.ts:133-158`) and would lose a list of repeated lines | R3, R4, E3 |
| A6  | One pure function in `token-usage.ts` selects the final usage of two lines, and the parser and the store use it. The new usage wins if its output count is equal or higher. A line with no usage record never wins over a line that has one | One rule in the parser and one in the store | A second read must give the same result as the first | R3, E4, E5, E8, E9 |
| A7  | A call whose lines have no usage record has the optional marker `usageMissing: true` on `ApiCall`. The marker goes away when a line with a usage record arrives | Compare token counts with 0 | "No usage record" and "0 output tokens" are different cases (E8.2) | E8 |
| A8  | The store replaces the call object at the same position with a copy that has the new usage. It finds the position by message ID, without a search through all calls | Change the usage of the object | The tailer writes the same object to the cache later, and not immediately (`tailer.ts:89-96`, `warm-cache.ts:261`) | R3 |
| A9  | The store ignores a usage update for a call that it does not have | Add a call from the update | After a reset, a read that was already in the queue can arrive before the replay of the file. The replay then gives all lines again | E5 |
| A10 | The cache version goes from 3 to 4, although the released app does not use the cache today (`server/cli.ts:165-169`) | Leave the version | It costs one line, and old entries cannot bring back partial counts if the cache is connected later | R4 |

## Risk & Stress-Test Scenarios

### Forward — runtime failure scenarios

| Scenario | How the Design Handles It |
|----------|---------------------------|
| A queued read arrives after a reset and before the replay | A9: the update is ignored, and the replay gives the final usage |
| Two files of one session have the same message ID, in either read order | A6: the store compares the two usages. The result does not depend on the order |
| A line has a 1-hour count above the total, below 0, or as text | A1: the count is limited, or counts as absent |

### Backward — regression risk per touched area (brownfield only)

| Touched area (from Change Footprint) | What could regress | How we'd know / mitigation |
|--------------------------------------|--------------------|----------------------------|
| `server/ingest/tailer.ts` | The final line of a cached call is dropped | T5.2 |
| `server/ingest/pipeline.ts` | A replay after a cut brings back a partial count, or counts a call two times | T5.5, T5.7, T5.9 |
| `server/cache/classifier.ts` | A different write becomes a bust | AC1 |
| `server/store/reconcile-premium.ts` | A usage update removes `apiMs` or another observed field | T5.23 |
| `server/store/derive-session.ts` | Session cost does not agree with the call cost | T1.4, T5.4 |
| `server/session-detail/projector.ts` | Call cost does not agree with the session cost | T1.5 |
| `server/turn-inspector/projector.ts` | Call cost does not agree with the session cost | T1.6 |

## Verification Access

| Part | Content |
|------|---------|
| Start | `npm run build`, then `node dist/cli.js --roots <projects folder> --config-dir <empty folder> --port <free port> --no-open`. The running revision is `git rev-parse HEAD` of the checkout that made `dist/` |
| Suite | `npm run verify` (type check, lint, format check, Vitest), then `npm run test:e2e` (build and Cypress) |
| Observe | HTTP: `GET /api/sessions`, `GET /api/sessions/:id`, `GET /api/sessions/:id/turns/:n`, `GET /api/sessions/:id/scorecard`, `GET /api/dashboard/biggest-lever`, `POST /api/cache-lab`, `POST /api/metrics` (savings values), `GET /api/pricing`, `GET /api/config`, `GET /api/health`. Page: `/settings`, by accessible name (`<model> <label> rate`). Live updates: `/ws`. Results that no route shows, such as a cached start: a Vitest test that gives a cache to `startIngest` |
| Data | Synthetic transcripts only, written by the check into its own temporary folder as `<folder>/projects/<project>/<session UUID>.jsonl`. Custom prices: `PUT /api/config`, only on an app that the check started with its own `--config-dir`. No account and no secret |
| Reset | Stop the process that the check started, and delete its temporary folders |
| Environment | The local machine. Always give `--roots` and `--config-dir`, so that the check never reads `~/.claude` and never writes `~/.claude-lens`. A check can make a temporary copy of the checkout, and a temporary checkout of the merge base with `main` (the previous version) |
| Approved risky steps | None |
| Operator steps | None |
| Repositories | None |

## Out of Scope

- Part 2 and Part 3 of issue #155 (reason: separate parts, done in order after this one). This work does not close issue #155.
- To connect the warm-start cache in `server/cli.ts`, or to remove it (reason: a separate problem that needs its own issue).
- The statements about the warm-start cache in `docs/claude-lens-architecture.md` §5.6 and §6 (reason: they belong to that separate issue).
- Tool uses that are lost on repeated lines (reason: REQ decision 7).
- The higher Haiku 5.5 price for long prompts (reason: out of scope in the ticket).
- A message ID that is in more than one session (reason: existing behavior).
- Checks on token counts other than the 1-hour count (reason: existing behavior).
- A push or a pull request (reason: the developer publishes the result).
