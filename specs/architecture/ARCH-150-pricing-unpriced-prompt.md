# Architecture: Pricing table defaults, normalization, and unpriced-model prompt

> **Date:** 2026-12-02
> **Issue:** #150
> **Phase:** 2 of 5 (System Architecture)
> **Requirements source:** Standalone brief — GitHub issue #150 body, as changed by the 2026-12-02 scope decision (issue comment 7322126671, `specs/context/150.md` Notes). See Inferred Requirements.
> **Tasks:** specs/tasks/TASKS-150-pricing-unpriced-prompt.md
> **Type:** bugfix

## Architecture Summary

The server owns one effective pricing table: shipped per-model defaults merged with the user's overrides from `~/.claude-lens/config.json`. All-zero override rows (written by the old editor) are ignored. Every rate lookup goes through one helper that normalizes the model id first. A model with no row stays unpriced: it contributes $0 (the existing convention), and it is never priced by a family fallback. A new `GET /api/pricing` route returns the effective rows with their source and the list of observed unpriced models; the Settings editor and a new app-wide banner read it, so the user sees each unpriced model on every page until they save a price. All five routes that captured the startup pricing now read the Store's live pricing per request.

## Inferred Requirements (if Mode B / no REQ)

| ID  | Inferred Requirement                                                                                                                                                                                            | Source                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| R1  | With no `pricing` in `config.json`, each current model id (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-fable-5-1`, `claude-fable-5-2`, `claude-haiku-5-5`, `claude-opus-5`) gets a non-zero `costComputed`. | Issue Acceptance 1, fix item 1                                        |
| R2  | A dated snapshot id (`-YYYYMMDD`) prices the same as its base id. `[1m]` does the same **only if** the Anthropic price page shows the same rates (see Open Questions).                                          | Issue fix item 2; decision 2026-12-02 Q3                              |
| R3  | A model id with no row stays unpriced: $0 contribution, no fallback rate, listed as unpriced in Data Health, and named in an app-wide banner until a price is saved.                                            | Decision 2026-12-02 (replaces fix item 3)                             |
| R4  | The editor shows the rates that `priceUsage` applies, with the source of each row (default / override). A save without edits changes no computed value.                                                         | Issue fix item 4, Acceptance 4                                        |
| R5  | The editor lists each observed unpriced model as an empty row to fill in.                                                                                                                                       | Decision 2026-12-02                                                   |
| R6  | Overrides merge over defaults. Only changed rows persist. An all-zero stored row counts as no override. A later default change reaches every model the user did not override.                                   | Issue fix item 5, Acceptance 5                                        |
| R7  | After a pricing save, Dashboard, Sessions, Session Detail, Turn Inspector, Cache Lab, and Scorecard agree without a restart.                                                                                    | Issue fix item 6, Acceptance 6; decision 2026-12-02 Q2 (all 5 routes) |
| R8  | No fabricated rate. Unpriced keeps the established "no price" result.                                                                                                                                           | Issue Acceptance 7; `shared/pricing-contract.ts:21`                   |

## High-Level Structure

```
 ~/.claude-lens/config.json  ── pricing: overrides only
              │
              ▼
 effectivePricing(DEFAULT_PRICING_TABLE, overrides)        server/metrics/measures.ts
   (all-zero rows ignored)
              │  buildRuntimeMetadata()  ── at boot (cli.ts) and on PUT /api/config
              ▼
 Store.updatePricing() ── getPricing() / getPricer()        server/store/store.ts
              │
              ├──► 5 routes read the Store per request:
              │      metrics, cache-lab, sessions, session-detail, turn-inspector
              │      (scorecard already does this)
              │
              └──► GET /api/pricing  (new)                  server/routes/pricing.ts
                     { rows: [{model, rate, source}], unpricedModels }
                         │                        │
                         ▼                        ▼
                  PricingEditor             UnpricedBanner (AppShell, all pages)
                  PUT /api/config  ── changed rows only

 lookupRate(table, model) = table[normalizeModelId(model)]
   used by: measures.ts, cache/analysis.ts, scorecard/fleet.ts, store.ts
```

Added: `GET /api/pricing`, `UnpricedBanner`, `lookupRate`, `normalizeModelId`, `effectivePricing`, `Store.getModelsSeen()`.
Modified: default rates, editor seeding and save, route pricing reads, WS invalidation.
Replaced: no files. The family-fallback design from the issue body is dropped.

## Tech Choices

| Area               | Decision                                                            | Alternatives Considered                                                        | Rationale                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Storage            | Keep `~/.claude-lens/config.json`, `pricing` field = overrides only | Store the full effective table; a database                                     | No new dependency. Overrides-only lets a new default reach users (R6).                                                                         |
| Banner data source | New light route `GET /api/pricing`                                  | Reuse `/api/health`                                                            | `/api/health` runs an O(calls) snapshot with session recompute; mounting it on every page is a #118-class risk. Developer chose the new route. |
| `modelsSeen`       | Compute on request, `Store.getModelsSeen()`                         | Incremental set kept in the ingest path                                        | Simpler, no ingest-path change. Developer chose on-request. Revisit if it shows in profiles.                                                   |
| Unpriced display   | Banner + coverage only; $0 math unchanged (option a)                | (b) partial-total flags on each $ value; (c) `Pricer` returns `number \| null` | (c) touches ~15 call sites and hides whole-session cost for one unpriced call. (b) is a possible follow-up. Developer chose (a).               |
| Libraries          | None new                                                            | —                                                                              | Standard library and current dependencies are enough.                                                                                          |

## Patterns & Conventions

- **Single pricing primitive** — `priceUsage` stays the one formula (review #8 precedent). `lookupRate` becomes the one lookup; no other code indexes a `PricingTable` directly.
- **Live config read per request** — mirror `server/routes/scorecard.ts:110` (`store.getPricing() ?? DEFAULT_PRICING_TABLE`) and the `anomalyFactor` per-request read in `session-detail.ts`.
- **Shared contract leaf** — the `/api/pricing` response type and `normalizeModelId` live in `shared/pricing-contract.ts` (AGENTS.md: `shared/` is the contract leaf; no server imports).
- **WS is an invalidation bus only** — add a `pricing` prefix; never push data over WS (architecture §7).
- **Honest unavailable** — unpriced → $0 + coverage report, never a fabricated rate (R8).
- **Not applied:** family fallback (dropped by decision); blocking startup or ingest (rejected by decision).

## Data Models

### Effective pricing table

**Purpose:** the rates in effect for this process.

**Key fields:**

| Field | Type / Constraint                                                            | Notes                                               |
| ----- | ---------------------------------------------------------------------------- | --------------------------------------------------- |
| key   | `string`, a normalized model id                                              | Lookups normalize the incoming id first             |
| value | `ModelRate` (`input`, `output`, `cacheRead`, `cacheCreate`, $ per 1M tokens) | Unchanged shape (`shared/pricing-contract.ts:9-19`) |

**Lifecycle:** built at boot from defaults + `config.json` overrides → rebuilt on each `PUT /api/config` that carries `pricing` → held by the Store.

### Stored overrides (`config.json` → `pricing`)

| Field | Type / Constraint                            | Notes                                                                                                      |
| ----- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| key   | model id as the user typed it or as observed | Normalized at merge time                                                                                   |
| value | complete `ModelRate`                         | A row with all four rates = 0 is treated as absent (legacy defect-3 data). No migration rewrites the file. |

### Pricing row (wire, `/api/pricing`)

| Field    | Type / Constraint         | Notes                                          |
| -------- | ------------------------- | ---------------------------------------------- |
| `model`  | `string`                  | Normalized id                                  |
| `rate`   | `ModelRate`               | Effective rate                                 |
| `source` | `"default" \| "override"` | Drives the editor badge and "reset to default" |

## API Contracts / Interfaces

### Pricing route

**Boundary:** HTTP API (local, same-origin SPA)

| Method/Op | Path / Signature         | Purpose                                   | Errors / Returns                                                                                                   |
| --------- | ------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| GET       | `/api/pricing`           | Effective rows + observed unpriced models | 200 `{ rows: PricingRow[], unpricedModels: string[] }`. Never throws on partial data (same rule as `/api/health`). |
| PUT       | `/api/config` (existing) | Save overrides                            | Unchanged contract. Client now sends only changed rows. 400 on invalid table (existing `isValidPricingTable`).     |

**Auth requirements:** none (local single-user app, same as all `/api/*`).

### Server module functions

| Op                    | Signature                                                            | Purpose                                                                 | Returns                      |
| --------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------- |
| `normalizeModelId`    | `(model: string) => string`                                          | Strip trailing `-YYYYMMDD`; strip `[1m]` only if Open Question 1 allows | Normalized id                |
| `lookupRate`          | `(table: PricingTable, model: string) => ModelRate \| undefined`     | The one table lookup                                                    | Rate or undefined (unpriced) |
| `effectivePricing`    | `(defaults: PricingTable, overrides?: PricingTable) => PricingTable` | Merge; drop all-zero override rows; normalize keys                      | New table                    |
| `Store.getModelsSeen` | `() => string[]`                                                     | Distinct normalized `ApiCall.model` across the fleet, sorted            | Array                        |

### Client

| Op                                     | Location                               | Purpose                                                                                                          |
| -------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `fetchPricing`                         | `client/src/api/pricing.ts`            | GET `/api/pricing`                                                                                               |
| `qk.pricing()` / `qk.prefixes.pricing` | `client/src/api/queryKeys.ts`          | Query key + WS prefix                                                                                            |
| `UnpricedBanner`                       | `client/src/layout/UnpricedBanner.tsx` | Renders nothing when `unpricedModels` is empty, loading, or errored; else names the models and links to Settings |

## Module Boundaries

| Module / Package                              | Responsibility                                                       | Allowed Dependencies                          |
| --------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------- |
| `shared/pricing-contract.ts`                  | Rate types, `/api/pricing` wire type, `normalizeModelId`, validation | None (leaf)                                   |
| `server/metrics/measures.ts`                  | Default rates, `effectivePricing`, `lookupRate`, `priceUsage`        | `shared/`                                     |
| `server/store/store.ts`                       | Holds the effective table; `getModelsSeen()`                         | `server/metrics/`, `shared/`                  |
| `server/routes/pricing.ts`                    | Read-only projection of Store pricing state                          | `server/store/`, `server/metrics/`, `shared/` |
| `client/src/layout/UnpricedBanner.tsx`        | Global prompt                                                        | `client/src/api/`, `shared/` types            |
| `client/src/pages/settings/PricingEditor.tsx` | Edit overrides                                                       | `client/src/api/`, `shared/`                  |

Rule: routes never index a `PricingTable` directly — only through `lookupRate` / `priceUsage`.

## Change Footprint

### New files / modules

| Path                                                     | Purpose                      | Pattern reference                                                             |
| -------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------- |
| `server/routes/pricing.ts`                               | `GET /api/pricing`           | `server/routes/health.ts` (read-only Store projection)                        |
| `server/routes/pricing.test.ts`                          | Route tests via `app.inject` | `server/routes/health.test.ts`                                                |
| `client/src/api/pricing.ts`                              | Fetch + shape check          | `client/src/api/health.ts`                                                    |
| `client/src/layout/UnpricedBanner.tsx` (+ test, + story) | App-wide prompt              | `client/src/pages/dashboard/CaptureBanner.tsx` (render nothing on load/error) |

### Modified files / modules

| Path                                                              | What changes here                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/pricing-contract.ts`                                      | Add `normalizeModelId`, `PricingRow` / `PricingResponse` types; replace `DEFAULT_MODEL_KEYS` with current model ids                                                                                                                                                                                         |
| `server/metrics/measures.ts`                                      | Replace `PLACEHOLDER_RATE` with per-model rates; add `effectivePricing`, `lookupRate`; `priceUsage` and `uncachedCost` (`:55`, `:73`) use `lookupRate`; update `OPUS_MODEL_KEY` (`:30`, used at `:217` as routing-savings baseline)                                                                         |
| `server/runtime.ts`                                               | `buildRuntimeMetadata` builds `pricing` via `effectivePricing(DEFAULT_PRICING_TABLE, overrides.pricing)` (`:60`)                                                                                                                                                                                            |
| `server/cache/analysis.ts`                                        | Four direct lookups (`:217`, `:229`, `:249`, `:844`) use `lookupRate`                                                                                                                                                                                                                                       |
| `server/scorecard/fleet.ts`                                       | Direct lookup (`:129`) uses `lookupRate`                                                                                                                                                                                                                                                                    |
| `server/store/store.ts`                                           | Add `getModelsSeen()`; health `unpricedModels` (`:676-678`) uses `lookupRate` and normalized ids                                                                                                                                                                                                            |
| `server/routes/metrics.ts`                                        | Read `store.getPricing()` per request instead of the registration-time closure (`:297`)                                                                                                                                                                                                                     |
| `server/routes/cache-lab.ts`                                      | Same (`:108`)                                                                                                                                                                                                                                                                                               |
| `server/routes/sessions.ts`                                       | Read `store.getPricer()` per request instead of `options.pricer` (`:844`)                                                                                                                                                                                                                                   |
| `server/routes/session-detail.ts`                                 | Same (`:33`)                                                                                                                                                                                                                                                                                                |
| `server/routes/turn-inspector.ts`                                 | Same (`:36`); move the `runtime` object build into the handler                                                                                                                                                                                                                                              |
| `server/app.ts`                                                   | Register `registerPricingRoute`                                                                                                                                                                                                                                                                             |
| `client/src/api/queryKeys.ts`                                     | Add `qk.pricing()` and `qk.prefixes.pricing`                                                                                                                                                                                                                                                                |
| `client/src/ws.ts`                                                | Invalidate `qk.prefixes.pricing` on `session-added` / `session-updated` (next to `health`, `:211`)                                                                                                                                                                                                          |
| `client/src/layout/AppShell.tsx`                                  | Render `UnpricedBanner` (next to the version notice, `:44`)                                                                                                                                                                                                                                                 |
| `client/src/pages/settings/PricingEditor.tsx` (+ stories, + test) | Seed from `/api/pricing` (not `config.pricing` + zeros, `:27-34`); badge per row; empty rows for `unpricedModels`; "reset to default"; save only rows that differ from default plus filled unpriced rows; skip unfilled rows; on success invalidate `pricing`, `metrics`, `sessions`, `scorecard`, `health` |

### Deleted / replaced

| Path                                               | Reason                                              |
| -------------------------------------------------- | --------------------------------------------------- |
| `PLACEHOLDER_RATE` in `server/metrics/measures.ts` | Replaced by per-model default rates                 |
| `seedRows` zero-fill in `PricingEditor.tsx`        | Root of defect 3; replaced by effective-row seeding |

### Touched but not changed (silent-regression hotspots)

| Path                                                                                                                                     | Why it matters                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `server/routes/config.ts:131`                                                                                                            | Calls `buildRuntimeMetadata({ pricing: merged.pricing })`; now receives the merged effective table automatically |
| `server/cli.ts:152-155`                                                                                                                  | Boot path for the same function; behavior changes through `runtime.ts`                                           |
| `server/routes/scorecard.ts:110`, `:163`                                                                                                 | Already live; must keep agreeing with the other routes                                                           |
| `server/store/derive-session.ts`, `server/store/logical-turns.ts`, `server/store/fleet-baselines.ts`                                     | Use the injected `Pricer`; behavior changes through rates only                                                   |
| `server/session-detail/projector.ts`, `server/turn-inspector/projector.ts`                                                               | Take `runtime.pricer`; unchanged code, new per-request source                                                    |
| `client/src/pages/data-health/PricingCoverageTable.tsx`                                                                                  | Shows `unpricedModels`; values now normalized                                                                    |
| `client/src/pages/dashboard/SavingsDecomposition.tsx`                                                                                    | `routingSavingsComputed` depends on `OPUS_MODEL_KEY`                                                             |
| `server/ingest/benchmark.ts:184`                                                                                                         | Uses `DEFAULT_PRICING_TABLE`; benchmark cost figures change                                                      |
| Tests and fixtures that name `claude-sonnet-5`, `claude-fable-5`, `claude-opus-4-8`, `claude-haiku-4-5` or assert placeholder-rate costs | Expected values change; update on purpose, one by one                                                            |

## Areas of Impact

| Area                                   | Impact                                                                  | Risk (L/M/H) | Why                                                                                             |
| -------------------------------------- | ----------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------- |
| Every $ value in the UI                | Numbers change to real rates                                            | M            | Intended, but large visible change; tests must pin new values deliberately                      |
| Metrics engine / Cache Lab / Scorecard | Lookup goes through `lookupRate`                                        | M            | 8 call sites; a missed site would disagree with the rest                                        |
| Five routes                            | Pricing source moves from closure to Store                              | M            | Tests that build `buildApp({ store })` without a pricer must still pass (fallback to `options`) |
| Settings editor                        | New data source and save semantics                                      | M            | Existing users have all-zero rows on disk; must not wipe real overrides                         |
| App shell                              | New global banner and query                                             | L            | Read-only; renders nothing on error                                                             |
| `/api/health`                          | Normalized `unpricedModels`                                             | L            | Same field, same shape                                                                          |
| Performance                            | `getModelsSeen()` O(calls) per `session-updated` while any page is open | M            | #118 showed event-loop sensitivity at scale                                                     |
| Context-window catalog                 | Not changed                                                             | L            | Out of scope (see below)                                                                        |

**Contract changes:** new `GET /api/pricing` (consumers: `PricingEditor`, `UnpricedBanner`). `DEFAULT_MODEL_KEYS` content changes (consumers: `measures.ts`, `PricingEditor.tsx`). `PUT /api/config` shape unchanged; client sends fewer rows. `/api/health` shape unchanged.

**Cross-cutting ripples:** WS invalidation gets one new prefix. No migration of `config.json`; legacy all-zero rows are ignored at read time. Benchmark log figures in the plan doc change on the next `npm run bench:ingest`.

## Cross-Cutting Concerns

- **Errors:** `/api/pricing` never throws on partial data; a failing `getModelsSeen()` session is skipped (mirror the per-session try/catch in `getHealthSnapshot`). The banner renders nothing on load or error. `PUT /api/config` keeps its 400/500 paths.
- **Logging & metrics:** no new logs. Existing per-query instrumentation (#119) covers the changed routes.
- **Auth / authz:** none; local single-user server, same as every `/api/*` route.
- **Performance:** `getModelsSeen()` is a model-string pass over calls, no recompute. Per-request `store.getPricing()` costs one `structuredClone` of a small table. Watch `/api/pricing` latency under the #119 slow-query log.
- **Security:** model ids from transcripts are untrusted input (AGENTS.md); render them as text only, never as HTML or URL parts without encoding. Rate values validated by the existing `isValidPricingTable`.
- **Migrations / rollout:** no file migration. Legacy all-zero rows → ignored. A user's real overrides keep working. Old exact keys in `config.json` still match because lookup normalizes both sides.

## Architecture Decisions Log

| #   | Decision                                                                           | Alternatives                                                                       | Chosen Because                                                       | Satisfies REQs |
| --- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------- |
| A1  | Server merges defaults + overrides in `effectivePricing`; all-zero rows ignored    | Client merges; overrides replace defaults (today)                                  | One owner of defaults; fixes defects 3 and 4                         | R4, R6         |
| A2  | One `lookupRate` with `normalizeModelId`, used at all 8 lookup sites               | Normalize at ingest (rewrites `ApiCall.model`)                                     | Keeps raw data intact; one place to change                           | R2, R8         |
| A3  | No family fallback; unpriced = $0 + coverage + banner                              | Family fallback (issue option B); block startup (rejected); `null` cost (option c) | Developer decision 2026-12-02; no fabricated rate; app keeps running | R3, R8         |
| A4  | New `GET /api/pricing` for editor and banner                                       | Reuse `/api/health`                                                                | Avoids O(calls) health snapshot on every page                        | R3, R4, R5     |
| A5  | `getModelsSeen()` computed on request                                              | Incremental set in ingest                                                          | Simpler; revisit on evidence                                         | R3             |
| A6  | Editor saves only changed rows; lists unpriced models as empty rows; per-row reset | Save full table (today)                                                            | Lets defaults evolve; prompts the user to fill gaps                  | R4, R5, R6     |
| A7  | All 5 routes read Store pricing per request, falling back to `options`             | Fix only metrics + cache-lab (issue text)                                          | Session/Turn Inspector/Sessions also held the startup pricer         | R7             |
| A8  | Real per-model default rates; update `OPUS_MODEL_KEY`                              | Keep placeholders                                                                  | Correct numbers with no setup                                        | R1             |

## Risk & Stress-Test Scenarios

### Forward — runtime failure scenarios

| Scenario                                                       | How the Design Handles It                                                                                                                           |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| A new model appears in a live session                          | `session-added`/`session-updated` → `pricing` prefix refetch → banner names it                                                                      |
| User saves a price                                             | PUT → `updatePricing` → all sessions dirty → next request on each of the 5 routes reads the new table; editor invalidates `pricing` → banner clears |
| Legacy `config.json` with three all-zero rows and one real row | Zero rows ignored; real row overrides; other models use defaults                                                                                    |
| User wants a real $0 rate                                      | Not representable (all-zero = absent). Accepted in the issue.                                                                                       |
| 1M+ calls, active tailing                                      | `getModelsSeen()` runs per `session-updated` while a page is open. GAP if it pins the loop — see Open Question 4                                    |
| Malformed model string from a transcript                       | Treated as an opaque key; normalization regexes anchor to the end; rendered as text                                                                 |

### Backward — regression risk per touched area

| Touched area                       | What could regress                                                             | How we'd know / mitigation                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `server/cache/analysis.ts` lookups | Cache Lab `pricingComplete` / null-poisoning changes for dated ids             | Existing analysis tests + a new dated-id case                                                |
| `OPUS_MODEL_KEY`                   | Routing-savings baseline changes or becomes null                               | `measures` tests on `routingSavingsComputed`                                                 |
| 5 routes' pricing source           | Tests with `buildApp({ store })` and no pricer start returning different costs | Keep `options` fallback; run route tests                                                     |
| `PricingEditor` save               | Wipes a user's real override, or saves blank rows                              | Editor tests: no-edit save sends nothing; unfilled rows skipped; reset removes only that row |
| Health `unpricedModels`            | Data Health and banner disagree                                                | Both use `lookupRate`; one test asserts equality                                             |
| Fixtures with old model keys       | Mass expected-value churn                                                      | Update deliberately; never regenerate blindly                                                |

## Open Questions

1. **`[1m]` and current prices.** The Anthropic price page must confirm the rates for the six current ids, and whether `[1m]` (long context) charges a different rate.
   - **Impact if unresolved:** wrong defaults, or `[1m]` priced at base rate when it is higher.
   - **Suggested default:** do not normalize `[1m]` until confirmed; give it its own row if rates differ.
2. **1-hour cache writes.** `session-audit` prices a 1-hour write at 2× input and a 5-minute write at 1.25×. `ModelRate` has one `cacheCreate`. How Claude Lens counts 1-hour writes today is not checked.
   - **Impact if unresolved:** cache-write cost under- or over-stated for 1-hour TTL users.
   - **Suggested default:** out of scope for #150; file a follow-up if transcripts separate the two.
3. **Which id is "Opus" for `OPUS_MODEL_KEY`?** `claude-opus-5-5` or `claude-opus-5`.
   - **Impact if unresolved:** routing-savings baseline uses the wrong rate.
   - **Suggested default:** the newest Opus id in the defaults.
4. **`getModelsSeen()` cost at scale.**
   - **Impact if unresolved:** event-loop stalls on large fleets.
   - **Suggested default:** ship on-request; measure with `npm run bench:ingest` and the #119 slow-query log; move to an incremental set if needed.

## Out of Scope

- Context-window catalog `server/metrics/model-metadata.ts` uses the same four old keys, so context % is probably null for current models (reason: separate bug; file a follow-up).
- Partial-total flags on each $ value (option b) (reason: developer chose option a; follow-up if totals confuse users).
- `Pricer` returning `null` (option c) (reason: large blast radius; hides data).
- Family fallback (reason: dropped by decision 2026-12-02).
- Second cache-write rate field (reason: Open Question 2).
