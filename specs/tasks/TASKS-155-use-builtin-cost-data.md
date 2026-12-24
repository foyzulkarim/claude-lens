# Tasks

> **Date:** 2026-12-24
> **Issue:** #155

## Shared test data

_The cases use these names. Each value is synthetic._

**Prices** ($ per 1,000,000 tokens, shipped): `claude-opus-5-5` and `claude-opus-5-6`: input 4, output 20, cache read 0.20, 5-minute write 5. `claude-sonnet-5-6`: input 2, output 10, cache read 0.10, 5-minute write 2.50. "1M" is 1,000,000 tokens. A money result can differ by 0.000001.

**Transcript line fields.** An assistant line has `type`, `uuid`, `sessionId`, `timestamp`, `isSidechain`, and `message.id`, `message.model`, `message.stop_reason`, `message.usage`. The usage fields are `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens` (the total write), and `cache_creation.ephemeral_5m_input_tokens` and `cache_creation.ephemeral_1h_input_tokens` (the two durations). A token field that a case does not name is 0. A duration that a case does not name is absent.

**Named lines** (all with `sessionId` `11111111-1111-4111-8111-111111111111`):

| Name | Content |
|------|---------|
| `P1` | User line, `promptId` `p1`, text `go`, time `2026-07-14T00:00:00.000Z`. A case that reads a turn or a turn cost starts with this line |
| `W1h` | Assistant line, `claude-opus-5-5`, ID `msg_w`, time `2026-07-14T00:00:01.000Z`, total write 1M, 5-minute 0, 1-hour 1M |
| `L1` | Assistant line, `claude-opus-5-5`, ID `msg_r`, time `2026-07-14T00:00:01.000Z`, no `stop_reason`, 1 output token |
| `L2` | Assistant line, `claude-opus-5-5`, ID `msg_r`, time `2026-07-14T00:00:02.000Z`, `stop_reason` `end_turn`, 500 output tokens |
| `X` | Assistant line, `claude-opus-5-5`, ID `msg_x`, time `2026-07-14T00:00:09.000Z`, `stop_reason` `end_turn`, 7 output tokens |

## Task T1: Price 1-hour cache writes in each computed cost

> **Status:** done
> **Verification:** tdd
> **Effort:** m
> **Priority:** critical
> **Depends on:** None
> **Satisfies:** R1.1, R1.2, R1.3, R1.4, R1.5, R1.6, R1.8, R1.9, R1.10, R1.11, R1.12, R1.13, E1.1, E1.3, E2.1, E2.2, E2.3, E2.4, E2.5, E2.6, E2.7, E2.10, E6.1, E6.2, N2.1, N2.3
> **Footprint slice:** Modified: `server/store/token-usage.ts`, `server/metrics/measures.ts`, `shared/pricing-contract.ts`
> **High-risk areas touched:** Each page that shows a computed cost or a loss (M)

### Description

Claude Code writes cache entries that last 5 minutes or 1 hour. A 1-hour write costs 2× the input price, but each price formula uses the 5-minute price for all writes. This task adds one function that splits a write into its two parts, and makes the three price formulas of `measures.ts` use it. Session Detail, Turn Inspector, Sessions and the metrics engine use these formulas, so they become correct with no change of their own.

### Test Plan

#### Test File(s)
- `server/metrics/measures.test.ts`
- `server/store/token-usage.test.ts` (new; the split function)
- `server/routes/session-detail.test.ts`
- `server/routes/turn-inspector.test.ts`
- `server/routes/pricing.test.ts`
- `server/ingest/pipeline.test.ts`

#### Test Scenarios

##### Computed cost of one call, from a transcript line

- **T1.1 prices a 1-hour write at 2× input** — GIVEN a transcript line with a 1-hour write WHEN the line is parsed and its call is priced with the shipped prices THEN the computed cost is $8.00 _(verifies R1.1, N2.1)_
  - Input: line `W1h`
- **T1.2 prices a 5-minute write at the cache-write price** — GIVEN a transcript line with a 5-minute write WHEN the call is priced THEN the computed cost is $5.00 _(verifies R1.2)_
  - Input: `claude-opus-5-5`, total write 1M, 5-minute 1M, 1-hour 0
- **T1.3 prices a mixed write with both prices** — GIVEN a write with both durations WHEN the call is priced THEN the computed cost is $6.80 _(verifies R1.3)_
  - Input: `claude-opus-5-5`, total write 1M, 5-minute 400,000, 1-hour 600,000

##### The same cost on each page

- **T1.4 session cost** — GIVEN a session with only the call of T1.1 WHEN the store calculates the session with the runtime pricer THEN `costComputed` of the session is $8.00 _(verifies R1.4)_
  - Input: lines `P1`, `W1h`
- **T1.5 call cost in Session Detail** — GIVEN the session of T1.4 WHEN `GET /api/sessions/:id` returns THEN `timeline[0].cost` is $8.00 _(verifies R1.5)_
  - Input: lines `P1`, `W1h`
- **T1.6 call cost in Turn Inspector** — GIVEN the session of T1.4 WHEN `GET /api/sessions/:id/turns/1` returns THEN `waterfall.calls[0].cost` is $8.00 _(verifies R1.6)_
  - Input: lines `P1`, `W1h`

##### Custom prices

- **T1.7 calculates the 1-hour price from the custom input price** — GIVEN a custom price for a model WHEN a call with a 1-hour write is priced THEN the computed cost is $6.00 _(verifies R1.8)_
  - Input: custom price for `claude-opus-5-5`: input 3, output 15, cache read 0.30, cache write 1; call: total write 1M, 1-hour 1M
- **T1.8 uses the custom cache-write price for 5-minute writes only** — GIVEN the custom price of T1.7 WHEN a call with a 5-minute write is priced THEN the computed cost is $1.00 _(verifies R1.9)_
  - Input: the custom price of T1.7; call: total write 1M, 5-minute 1M

##### Savings comparisons

- **T1.9 model-routing savings** — GIVEN one Sonnet call with a 1-hour write WHEN `routingSavingsComputed` is calculated THEN the value is $4.00, which is all-Opus $8.00 minus own model $4.00 _(verifies R1.10)_
  - Input: one `claude-sonnet-5-6` call, total write 1M, 1-hour 1M
- **T1.10 cache savings do not include the 1-hour price** — GIVEN one call with a cache read and a 1-hour write WHEN `cacheSavingsComputed` is calculated THEN the value is $3.80, which is only the difference between the input price and the cache-read price of the read tokens _(verifies R1.11)_
  - Input: one `claude-opus-5-5` call, cache read 1M, total write 1M, 1-hour 1M

##### Contracts that stay the same

- **T1.11 no new price field** — GIVEN a saved custom price WHEN `GET /api/config` and `GET /api/pricing` return THEN the saved price of the model, and each `rate` and `defaultRate` of the pricing rows, have exactly the keys `input`, `output`, `cacheRead`, `cacheCreate` _(verifies R1.12)_
  - Input: `PUT /api/config` with a `pricing` row for `claude-opus-5-5`: input 3, output 15, cacheRead 0.30, cacheCreate 1
- **T1.12 the reported cost of a capture file does not change** — GIVEN a session with a 1-hour write and a cost capture file WHEN the pipeline reads both files THEN `costObserved` of the session is $0.42 _(verifies R1.13)_
  - Input: transcript lines `P1`, `W1h`; `<session>.cost.jsonl` with one record: `cost_delta_usd` 0.42, `cumulative_cost_usd` 0.42, time `2026-07-14T00:00:02.000Z`

##### Missing or bad durations

- **T1.13 no durations** — GIVEN a transcript line with a total write and no `cache_creation` object WHEN the call is priced THEN the computed cost is $5.00 _(verifies E1.1, N2.3)_
  - Input: `claude-opus-5-5`, `cache_creation_input_tokens` 1M, no `cache_creation`
- **T1.14 durations below the total** — GIVEN durations that add up to less than the total WHEN the call is priced THEN the remainder uses the 5-minute price and the cost is $6.80 _(verifies E2.1)_
  - Input: `claude-opus-5-5`, total write 1M, 5-minute 0, 1-hour 600,000
- **T1.15 1-hour count above the total** — GIVEN a 1-hour count above the total WHEN the call is priced THEN the 1-hour part is limited to the total and the cost is $8.00 _(verifies E2.2)_
  - Input: `claude-opus-5-5`, total write 1M, 5-minute 0, 1-hour 1,500,000
- **T1.16 negative 1-hour count** — GIVEN a negative 1-hour count WHEN the call is priced THEN the 1-hour part is 0 and the cost is $5.00 _(verifies E2.3)_
  - Input: `claude-opus-5-5`, total write 1M, 5-minute 0, 1-hour -500,000
- **T1.17 no 5-minute count** — GIVEN a 1-hour count and no 5-minute count WHEN the call is priced THEN the cost is $6.80 _(verifies E2.4)_
  - Input: `claude-opus-5-5`, total write 1M, 1-hour 600,000, 5-minute absent
- **T1.18 total of 0** — GIVEN a total write of 0 and a 1-hour count WHEN the call is priced THEN the cost is $0 _(verifies E2.5)_
  - Input: `claude-opus-5-5`, total write 0, 1-hour 600,000
- **T1.19 durations above the total** — GIVEN durations that add up to more than the total WHEN the call is priced THEN the 1-hour part stays 600,000, the remainder is 400,000, and the cost is $6.80 _(verifies E2.6)_
  - Input: `claude-opus-5-5`, total write 1M, 5-minute 800,000, 1-hour 600,000
- **T1.20 1-hour count as text** — GIVEN a transcript line with a 1-hour count in quotes WHEN the line is parsed and the call is priced THEN the count is absent and the cost is $5.00 _(verifies E2.7)_
  - Input: `claude-opus-5-5`, total write 1M, `ephemeral_1h_input_tokens` `"600000"` (a string), 5-minute absent
- **T1.22 no 1-hour count** — GIVEN a 5-minute count and no 1-hour count WHEN the call is priced THEN the 1-hour part is 0, not the total minus the 5-minute count, and the cost is $5.00 _(verifies E1.3)_
  - Input: `claude-opus-5-5`, total write 1M, 5-minute 400,000, 1-hour absent
- **T1.23 1-hour count with a fraction** — GIVEN a 1-hour count that is not a whole number WHEN the call is priced THEN the count is used as it is and the cost is $6.8000015 _(verifies E2.10)_
  - Input: `claude-opus-5-5`, total write 1M, 1-hour 600,000.5, 5-minute absent

##### Model with no price

- **T1.21 stays unpriced** — GIVEN a 1-hour write on a model with no price WHEN the store has the session THEN the computed cost of the call is $0, and `unpricedModels` of `GET /api/pricing` contains the model _(verifies E6.1, E6.2)_
  - Input: model `claude-opus-9-9`, total write 1M, 1-hour 1M

##### Regression Guard

- **the loss function agrees with the two write prices** — GIVEN the shipped price of `claude-opus-5-5` WHEN the loss function gets 1M 5-minute tokens, then 1M 1-hour tokens THEN it returns 4.80, then 7.80 _(guards ARCH decision A3)_
- **a total of 0 or less keeps its current price** — GIVEN a total write of -100 and a 1-hour count of 50 WHEN the write is split THEN the 1-hour part is 0 and the 5-minute part is -100 _(guards ARCH decision A1)_
- **session cost is the sum of the call costs** — GIVEN a session with one 1-hour call and one 5-minute call, 1M tokens each WHEN the session is calculated THEN `costComputed` is $13.00 _(guards ARCH backward-regression risk for `server/store/derive-session.ts`)_

### Implementation Notes

- **Module(s):** `server/store/token-usage.ts` (the split), `server/metrics/measures.ts` (the prices). `measures.ts` already imports from `server/store/` (`logical-turns.js`), so the import direction is not new.
- **Pattern reference:** the pure functions in `server/metrics/measures.ts:113-167`.
- **Key decisions:** A1, A3.
- **Comments to correct:** `measures.ts:19-24` says that 1-hour writes use the 5-minute rate. `pricing-contract.ts:19` must say that `cacheCreate` is the price of 5-minute writes, and that the 1-hour price is 2× `input`.
- **High-risk callouts:** the three formulas must use the same split. T1.9 and T1.10 fail if one formula keeps the old price. The comment at `measures.ts:273-284` explains that cache savings plus routing savings is exact. Keep that rule true.
- **Rounding:** do not round the two parts.

### Scope Boundaries

- Do NOT add a price field to `ModelRate`, to the saved settings or to an API response.
- Do NOT change Cache Lab (T2), the Cache Scorecard (T3) or the parser (T4).
- Do NOT add the higher Haiku 5.5 price for long prompts.

### Files Expected

**New files:**
- `server/store/token-usage.test.ts`

**Modified files:**
- `server/store/token-usage.ts` (the split function)
- `server/metrics/measures.ts` (three formulas, the loss function, the comment)
- `shared/pricing-contract.ts` (comment only)
- The other test files in "Test File(s)"

**Must NOT modify:**
- `server/store/derive-session.ts` (covered by T1.4 and the guard)
- `server/session-detail/projector.ts` (covered by T1.5)
- `server/turn-inspector/projector.ts` (covered by T1.6)

---

## Task T2: Use both write prices in Cache Lab

> **Status:** done
> **Verification:** tdd
> **Effort:** s
> **Priority:** high
> **Depends on:** T1
> **Satisfies:** R1.7, R2.1, R2.2, R2.4, R2.5, R2.6, R2.8, E1.2, E2.8, E2.9, E6.3, E10.1, E10.2
> **Footprint slice:** Modified: `server/cache/analysis.ts`, `shared/cache-lab-contract.ts`
> **High-risk areas touched:** Cache Lab with an unpriced model (M)

### Description

Cache Lab has its own copies of the price formulas, so T1 does not correct it. This task makes Cache Lab use the functions of `measures.ts` for the actual cost, the cost without cache reads, and the loss of a bust. After this task, "actual cost" in Cache Lab is the same value as on the other pages.

### Test Plan

#### Test File(s)
- `server/cache/analysis.test.ts`
- `server/routes/cache-lab.test.ts`

#### Test Scenarios

_Stream `S` is one `claude-opus-5-5` session with three calls: `c1` at 10:00 writes 1M 1-hour tokens; `c2` at 10:01 reads 1M cache tokens; `c3` at 10:02 writes 1M 1-hour tokens and reads 0. `c3` is the bust. All times are on 2026-07-14, UTC, and the range is that full day._

##### Economics

- **T2.1 actual cost** — GIVEN a session with one 1-hour write WHEN `POST /api/cache-lab` returns THEN `economics.actualCost` is $8.00 _(verifies R1.7)_
  - Input: lines `P1`, `W1h`; range 2026-07-14, grain `day`, shipped prices
- **T2.2 net, loss and savings of one range** — GIVEN stream `S` WHEN it is analyzed THEN `cacheSavings` is $3.80, `bustLoss` is $7.80 with `bustCount` 1 (the first write is not included), and `netBenefit` is -$4.00 _(verifies R2.4, R2.5, R2.8)_
  - Input: stream `S`

##### Loss of one bust event

- **T2.3 1-hour bust** — GIVEN stream `S` WHEN it is analyzed THEN `bustLossComputed` of the event for `c3` is $7.80 _(verifies R2.1)_
  - Input: stream `S`
- **T2.4 5-minute bust** — GIVEN stream `S` with a 5-minute write in `c3` WHEN it is analyzed THEN `bustLossComputed` of the event for `c3` is $4.80 _(verifies R2.2)_
  - Input: stream `S`, `c3`: total write 1M, 5-minute 1M, 1-hour 0
- **T2.5 mixed bust** — GIVEN stream `S` with both durations in `c3` WHEN it is analyzed THEN `bustLossComputed` of the event for `c3` is $6.60 _(verifies R2.6)_
  - Input: stream `S`, `c3`: total write 1M, 5-minute 400,000, 1-hour 600,000
- **T2.6 model with no price** — GIVEN stream `S` on a model with no price WHEN it is analyzed THEN `bustLossComputed` of the event for `c3` and `economics.bustLoss` are `null`, not 0 _(verifies E6.3)_
  - Input: stream `S`, each call on model `claude-opus-9-9`
- **T2.7 loss is never negative** — GIVEN a custom cache-read price above the write price WHEN stream `S` is analyzed THEN `bustLossComputed` of the event for `c3` is $0 _(verifies E10.1)_
  - Input: stream `S`; custom price for `claude-opus-5-5`: input 3, output 15, cache read 10, cache write 1
- **T2.8 the loss is limited for each part** — GIVEN a custom price whose cache-read price is between the two write prices WHEN stream `S` with both durations in `c3` is analyzed THEN `bustLossComputed` of the event for `c3` is $2.40: the 5-minute part gives $0, and it does not reduce the 1-hour part _(verifies E10.2)_
  - Input: stream `S`, `c3`: total write 1M, 5-minute 400,000, 1-hour 600,000; custom price for `claude-opus-5-5`: input 3, output 15, cache read 2, cache write 1
- **T2.9 bust with no durations** — GIVEN stream `S` with no durations in `c3` WHEN it is analyzed THEN `bustLossComputed` of the event for `c3` is $4.80 _(verifies E1.2)_
  - Input: stream `S`, `c3`: total write 1M, no `cache_creation`
- **T2.10 bust with a 1-hour count above the total** — GIVEN stream `S` with a 1-hour count above the total in `c3` WHEN it is analyzed THEN `bustLossComputed` of the event for `c3` is $7.80 _(verifies E2.8)_
  - Input: stream `S`, `c3`: total write 1M, 5-minute 0, 1-hour 1,500,000
- **T2.11 bust with durations above the total** — GIVEN stream `S` with durations in `c3` that add up to more than the total WHEN it is analyzed THEN `bustLossComputed` of the event for `c3` is $6.60 _(verifies E2.9)_
  - Input: stream `S`, `c3`: total write 1M, 5-minute 800,000, 1-hour 600,000

##### Regression Guard

- **all dollar values stay unavailable with one unpriced call** — GIVEN stream `S` and one more call on `claude-opus-9-9` in the range WHEN it is analyzed THEN `actualCost`, `cacheSavings`, `uncachedCost` and `netBenefit` are `null` and `pricingComplete` is false _(guards ARCH area of impact: Cache Lab with an unpriced model)_

### Implementation Notes

- **Module(s):** `server/cache/analysis.ts`.
- **Pattern reference:** `server/store/derive-session.ts:58-72` already uses `priceCall` and `uncachedPrice` together.
- **Key decisions:** A2, A3.
- **High-risk callouts:** `priceUsage` returns 0 for a model with no price, and `uncachedPrice` returns `null`. Keep the `lookupRate` check of `actualCostFor`, or an unpriced model shows as $0. T2.6 and the guard find this error.
- **Durations of an event:** `ClassifiedCacheWrite` has only the total write. `analyzeCacheLab` already finds the call of an event by session and call ID (`callsById`). Get the durations from that call. The response does not need a new field.

### Scope Boundaries

- Do NOT change which write is a bust, or `bustCount`.
- Do NOT change the TTL mix panel, which already reads both durations.
- Do NOT add a field to the Cache Lab response.

### Files Expected

**Modified files:**
- `server/cache/analysis.ts` (three formulas use `measures.ts`)
- `shared/cache-lab-contract.ts` (comment at `:176-178` only)
- `server/cache/analysis.test.ts`, `server/routes/cache-lab.test.ts`

**Must NOT modify:**
- `server/cache/classifier.ts` (covered by AC1 in T3)
- `server/cache/classifier.test.ts` (AC1)

---

## Task T3: Use both write prices in the Cache Scorecard waste estimate

> **Status:** done
> **Verification:** tdd
> **Effort:** s
> **Priority:** high
> **Depends on:** T1
> **Satisfies:** R2.3, R2.7, E6.3, E7.1, E7.2, E7.3, E7.4, E10.3, AC1
> **Footprint slice:** Modified: `server/scorecard/engine.ts`, `server/scorecard/fleet.ts`, `shared/scorecard-contract.ts`
> **High-risk areas touched:** Session scorecard API response (L)

### Description

The Cache Scorecard gives a dollar estimate for tokens that were rewritten to the cache. It uses only the 5-minute price. A scorecard entry does not keep the durations of its write, so this task adds the number of rewritten 1-hour tokens to the entry and prices the two parts separately.

### Test Plan

#### Test File(s)
- `server/scorecard/fleet.test.ts` (all new cases go here; `engine.test.ts` must not change, see AC1)

#### Test Scenarios

_Each case calculates the scorecard from calls with `computeScorecard`, then prices the waste entry of the last call with `priceWasteEntry`. All calls are on `claude-opus-5-5`, are not sidechain calls, have cache read 0, and are one minute apart. The first call sets up the cache. The second call writes tokens again._

##### Waste estimate

- **T3.1 1-hour rewrite** — GIVEN two equal writes WHEN the waste entry of the second call is priced THEN its rewritten tokens are 1M and `costEstimate` is $7.80 _(verifies R2.3)_
  - Input: call 1 and call 2: total write 1M, 1-hour 1M, 5-minute 0
- **T3.2 5-minute rewrite** — GIVEN two equal writes WHEN the waste entry of the second call is priced THEN its rewritten tokens are 1M and `costEstimate` is $4.80 _(verifies R2.7)_
  - Input: call 1 and call 2: total write 1M, 5-minute 1M, 1-hour 0
- **T3.3 a part of a mixed write** — GIVEN a second write of which only one half is rewritten WHEN its waste entry is priced THEN its rewritten tokens are 500,000, its `rewritten1hTokens` is 300,000, and `costEstimate` is $3.30 _(verifies E7.1)_
  - Input: call 1: total write 500,000, 5-minute 500,000; call 2: total write 1M, 5-minute 400,000, 1-hour 600,000
- **T3.4 model with no price** — GIVEN the calls of T3.1 on a model with no price WHEN the waste entry is priced THEN `costEstimate` is `null`, not 0, and `costBasis` is `unavailable` _(verifies E6.3)_
  - Input: the calls of T3.1 with model `claude-opus-9-9`
- **T3.6 the estimate is limited for each part** — GIVEN the custom price of T2.8 WHEN the waste entry of the second call is priced THEN its rewritten tokens are 1M and `costEstimate` is $2.40 _(verifies E10.3)_
  - Input: call 1 and call 2: total write 1M, 5-minute 400,000, 1-hour 600,000; custom price for `claude-opus-5-5`: input 3, output 15, cache read 2, cache write 1
- **T3.7 a part of a write with durations above the total** — GIVEN a second write of which only one half is rewritten WHEN its waste entry is priced THEN its `rewritten1hTokens` is 300,000 and `costEstimate` is $3.30 _(verifies E7.2)_
  - Input: call 1: total write 500,000, 5-minute 500,000; call 2: total write 1M, 5-minute 800,000, 1-hour 600,000
- **T3.8 a part of a write with a 1-hour count above the total** — GIVEN a second write of which only one half is rewritten WHEN its waste entry is priced THEN its `rewritten1hTokens` is 500,000 and `costEstimate` is $3.90 _(verifies E7.3)_
  - Input: call 1: total write 500,000, 5-minute 500,000; call 2: total write 1M, 5-minute 0, 1-hour 1,500,000
- **T3.9 the rewritten 1-hour part is not rounded** — GIVEN a second write of which only one half is rewritten WHEN its waste entry is priced THEN its `rewritten1hTokens` is 166,666.5 and `costEstimate` is $2.8999995 _(verifies E7.4)_
  - Input: call 1: total write 500,000, 5-minute 500,000; call 2: total write 1M, 5-minute 666,667, 1-hour 333,333

##### Rules that stay the same

- **T3.5 the bust and scorecard rules do not change** — GIVEN the finished task WHEN `npx vitest run server/cache/classifier.test.ts server/scorecard/engine.test.ts` runs THEN it ends with exit code 0, and `git diff --exit-code $(git merge-base HEAD main) -- server/cache/classifier.test.ts server/scorecard/engine.test.ts server/cache/classifier.ts` ends with exit code 0 and no output, and `git diff --numstat $(git merge-base HEAD main) -- server/scorecard/engine.ts` shows 0 removed lines _(verifies AC1)_
  - Input: none

##### Regression Guard

- **a write with no rewritten tokens has none of the new tokens** — GIVEN only call 1 of T3.1 WHEN the scorecard is calculated THEN `rewrittenTokens` and `rewritten1hTokens` of the entry are 0 _(guards ARCH decision A4)_

### Implementation Notes

- **Module(s):** `server/scorecard/engine.ts` fills the field. `server/scorecard/fleet.ts` prices it.
- **Pattern reference:** `priceWasteEntry` (`fleet.ts:124`) is the only place that prices waste. The route uses it too.
- **Key decisions:** A3, A4. Use the split of T1 for the ratio, so that bad durations are limited first. Do not round.
- **Existing test that needs an edit:** the `entry` factory at `fleet.test.ts:33` must have the new field, with 0 as its value.
- **Existing expected value:** `fleet.test.ts:176` expects 3.75 - 0.3 for 1M rewritten tokens. With `rewritten1hTokens` 0 it stays correct. Do not change it.

### Scope Boundaries

- Do NOT change how many tokens count as rewritten, the hygiene score or the grade.
- Do NOT change the client. No page shows the new field.

### Files Expected

**Modified files:**
- `server/scorecard/engine.ts` (`classifyCall` fills `rewritten1hTokens`)
- `server/scorecard/fleet.ts` (`priceWasteEntry` prices the two parts)
- `shared/scorecard-contract.ts` (the new field on `CacheCreationEntry`)
- `server/scorecard/fleet.test.ts`

**Must NOT modify:**
- `server/scorecard/engine.test.ts` (AC1)
- `server/cache/classifier.ts` and `server/cache/classifier.test.ts` (AC1)

---

## Task T4: Use the final usage of repeated lines in one read

> **Status:** done
> **Verification:** tdd
> **Effort:** m
> **Priority:** critical
> **Depends on:** T1
> **Satisfies:** R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8, R3.9, R3.10, R3.11, R3.12, R3.13, E4.1, E8.1, E8.2, E8.3, E8.4, E8.5, N2.2
> **Footprint slice:** Modified: `server/ingest/parse-transcript.ts`, `shared/types.ts`
> **High-risk areas touched:** Store and live updates (H)

### Description

Claude Code can write two or more transcript lines for one API call. The first line often has a partial output count. The parser keeps the first line and drops the others, so the final count is lost. This task adds the function that selects the final usage, and the parser uses it for the lines of one read. The call keeps all other values of its first line.

### Test Plan

#### Test File(s)
- `server/ingest/parse-transcript.test.ts`
- `server/store/token-usage.test.ts` (the selection function)

#### Test Scenarios

_Each case gives its lines, in the order shown, to one `parseTranscriptLines` call with an empty seen-set. "Call" is the call for `msg_r` in the result. "Line A" and "line B" are `L1` and `L2` with the values that the case changes._

##### Final usage

- **T4.1 the final line gives the usage** — GIVEN two lines with one message ID WHEN they are parsed THEN there is 1 call, and it has 500 output tokens, not 1 and not 501 _(verifies R3.1, R3.2, R3.7, N2.2)_
  - Input: `L1`, `L2`
- **T4.2 the duplicate count stays the same** — GIVEN the result of T4.1 WHEN the store applies it THEN `duplicateCount` of the result is 1, and `dedup.duplicates` of the health snapshot is 1 _(verifies R3.3)_
  - Input: `L1`, `L2`
- **T4.3 all usage values come from the final line** — GIVEN two lines with different input counts WHEN they are parsed THEN the call has 20 input tokens _(verifies R3.4)_
  - Input: line A: 10 input, 1 output; line B: 20 input, 500 output
- **T4.4 a lower later count does not win** — GIVEN a later line with a lower output count WHEN they are parsed THEN the call has 500 output tokens _(verifies R3.5)_
  - Input: line A: 500 output; line B: 200 output
- **T4.5 the later line wins with an equal count** — GIVEN two lines with the same output count WHEN they are parsed THEN the call has 20 input tokens _(verifies R3.6)_
  - Input: line A: 10 input, 500 output; line B: 20 input, 500 output
- **T4.6 the highest count wins with three lines** — GIVEN three lines WHEN they are parsed THEN the call has 500 output tokens _(verifies R3.11)_
  - Input: `L1` with 1 output; `L2` with 500 output; a third line for `msg_r` at `2026-07-14T00:00:03.000Z` with 200 output
- **T4.7 no line has a stop reason** — GIVEN two lines with no stop reason WHEN they are parsed THEN the call has 300 output tokens _(verifies E4.1)_
  - Input: line A: no `stop_reason`, 1 output; line B: no `stop_reason`, 300 output

##### Values that stay those of the first line

- **T4.8 time** — GIVEN a second line with a later time WHEN they are parsed THEN the time of the call is `2026-07-14T00:00:01.000Z` _(verifies R3.8)_
  - Input: `L1`, `L2`
- **T4.9 tool uses** — GIVEN a tool use only in the second line WHEN they are parsed THEN the call has no tool uses _(verifies R3.9)_
  - Input: `L1` with `content` `[]`; `L2` with one `tool_use` block: id `toolu_1`, name `Read`, input `{"file_path":"/repo/a.ts"}`

##### Cost of the final line

- **T4.10 the durations come from the final line** — GIVEN a 5-minute write in the first line and a 1-hour write in the second WHEN the call is priced THEN the computed cost is $8.01 _(verifies R3.10)_
  - Input: line A: 1 output, total write 1M, 5-minute 1M, 1-hour 0; line B: 500 output, total write 1M, 5-minute 0, 1-hour 1M
- **T4.11 durations of the first line are not kept** — GIVEN durations only in the first line WHEN the call is priced THEN the computed cost is $5.01 _(verifies R3.12)_
  - Input: line A: 1 output, total write 1M, 1-hour 1M; line B: 500 output, total write 1M, no `cache_creation`

##### Lines with no usage record

- **T4.12 no usage in the later line** — GIVEN a second line with no `usage` WHEN they are parsed THEN the call has 500 output tokens _(verifies E8.1)_
  - Input: line A: 500 output; line B: no `message.usage`
- **T4.13 0 output tokens are usage data** — GIVEN a first line with 0 output tokens and a second line with no `usage` WHEN they are parsed THEN the call has 10 input tokens _(verifies E8.2)_
  - Input: line A: 10 input, 0 output; line B: no `message.usage`
- **T4.14 no usage in the first line** — GIVEN a first line with no `usage` WHEN they are parsed THEN the call has 500 output tokens and no `usageMissing` marker _(verifies E8.3)_
  - Input: line A: no `message.usage`; line B: 500 output
- **T4.15 no usage in the two lines** — GIVEN two lines with no `usage` WHEN they are parsed THEN there is 1 call, and it has 0 input and 0 output tokens _(verifies E8.4)_
  - Input: line A and line B: no `message.usage`
- **T4.16 a usage record with no output count is usage data** — GIVEN a first line with a `usage` record that has no `output_tokens` field WHEN they are parsed THEN the call has 10 input tokens and no `usageMissing` marker _(verifies E8.5)_
  - Input: line A: `usage` with `input_tokens` 10 and no `output_tokens` field; line B: no `message.usage`
- **T4.17 three lines add two duplicates** — GIVEN the three lines of T4.6 WHEN they are parsed THEN `duplicateCount` of the result is 2 _(verifies R3.13)_
  - Input: the lines of T4.6

##### Regression Guard

- **a call with no usage at all still counts** — GIVEN one line with no `usage` WHEN it is parsed THEN there is 1 call with 0 tokens and `usageMissing` true _(guards ARCH decision A7)_
- **a repeated line of an earlier read is reported** — GIVEN a seen-set that already has `msg_r` WHEN only `L2` is parsed THEN `calls` is empty, `duplicateCount` is 1, and `usageUpdates` has one item for `msg_r` with 500 output tokens _(guards ARCH decision A5)_
- **a line with no usage reports nothing** — GIVEN a seen-set that already has `msg_r` WHEN a line for `msg_r` with no `usage` is parsed THEN `usageUpdates` has no item _(guards ARCH decision A5)_
- **a result with no repeated line stays the same** — GIVEN only `X` WHEN it is parsed THEN the result has no `usageUpdates` item, and the call has no `usageMissing` marker _(guards ARCH backward-regression risk for `server/ingest/tailer.ts`)_

### Implementation Notes

- **Module(s):** `server/ingest/parse-transcript.ts` (the lines of one read), `server/store/token-usage.ts` (the selection function).
- **Pattern reference:** `toolNameByToolUseId` in `parseTranscriptLines` (`parse-transcript.ts:379`) shows state that lives for one read.
- **Key decisions:** A5, A6, A7.
- **Optional fields:** `usageUpdates` and `usageMissing` must be optional. Many existing tests build a `ParseTranscriptResult` or an `ApiCall` without them.
- **Existing tests:** `parse-transcript.test.ts:198` expects the kind `duplicate` for a repeated line. Keep this kind, and add the usage to it.
- **High-risk callouts:** change only the usage of the call. T4.8 and T4.9 fail if the whole call is replaced.

### Scope Boundaries

- Do NOT collect the tool uses of repeated lines (REQ decision 7).
- Do NOT change the store. T5 uses `usageUpdates`.
- Do NOT change the counters `rawLines`, `duplicateCount`, `skippedLines` and `malformedCount`.

### Files Expected

**Modified files:**
- `server/ingest/parse-transcript.ts` (final usage in one read; `usageUpdates`; `usageMissing`)
- `shared/types.ts` (`usageMissing` on `ApiCall`)
- `server/ingest/parse-transcript.test.ts`, `server/store/token-usage.test.ts`

**Must NOT modify:**
- `server/ingest/tailer.ts` (covered by the last guard and by T5.2)
- `server/store/store.ts` (T5)

**Also touches:**
- `server/store/token-usage.ts` (owner T1: this task adds the function that selects the final usage)

---

## Task T5: Use the final usage across reads, files and restarts

> **Status:** done
> **Verification:** tdd
> **Effort:** l
> **Priority:** critical
> **Depends on:** T4
> **Satisfies:** R4.1, R4.2, R4.3, E3.1, E3.2, E3.3, E3.4, E3.5, E3.6, E3.7, E3.8, E3.9, E3.10, E3.11, E3.12, E3.13, E3.14, E3.15, E3.16, E3.17, E5.1, E5.2, E5.3, E5.4, E5.5, E5.6, E5.7, E9.1, E9.2, E9.3, E9.4, E9.5
> **Footprint slice:** Modified: `server/store/store.ts`, `server/ingest/warm-cache.ts`
> **High-risk areas touched:** Store and live updates (H)

### Description

The final line of a call often arrives in a later read than its first line. It can also be in the sub-agent file of the same session. The store drops a message ID that it already has, so the partial count stays. This task makes the store compare the two usages and keep the final one. It also raises the version of the warm-start cache, so that an entry from an older version is not used.

### Test Plan

#### Test File(s)
- `server/ingest/pipeline.test.ts`
- `server/store/store.test.ts`
- `server/ingest/warm-cache.test.ts`

#### Test Scenarios

_Each case runs `startIngest` on a temporary folder, with short poll times and the runtime metadata (shipped prices), except where the case says something else. "Call" is the call for `msg_r`. "Settled" means that `whenSettled()` has resolved and the store was flushed. A cached start gives `createWarmCache(<temporary folder>)` to `startIngest`, because the released app does not use the cache (ARCH A10)._

##### Later read

- **T5.1 the final line arrives in a later read** — GIVEN a settled transcript with the first line WHEN the second line is appended THEN the call has 500 output tokens and the call count of the session is 1 _(verifies E3.1, E3.2)_
  - Input: file with `P1`, `L1`; then append `L2`
- **T5.2 the first line came from the cache** — GIVEN a first start with a cache that saved the entry, then a second start with the same cache WHEN the second line is appended after the second start is settled THEN the call has 500 output tokens _(verifies E3.3)_
  - Input: file with `P1`, `L1`; start and stop with a cache; start again with the same cache; then append `L2`
- **T5.3 the update message** — GIVEN a settled transcript with the first line WHEN `X` is appended, and then the second line is appended THEN each of the two reads sends one `{ type: "session-updated", sessionId }` message, and the two messages are equal _(verifies E3.4)_
  - Input: file with `P1`, `L1`; then append `X`; then append `L2`
- **T5.4 session cost and turn cost** — GIVEN a settled transcript with the first line, whose session cost was already read as $0.00002 WHEN the second line is appended THEN `costComputed` of the session is $0.01, and the cost of turn 1 in `GET /api/sessions/:id` is $0.01 _(verifies E3.5, E3.6)_
  - Input: file with `P1`, `L1`; then append `L2`
- **T5.20 totals of other pages** — GIVEN a settled transcript with the first line, whose totals were already read as $0.00002 WHEN the second line is appended THEN `costComputed` of `POST /api/metrics` and `economics.actualCost` of `POST /api/cache-lab` for 2026-07-14 are each $0.01 _(verifies E3.14)_
  - Input: file with `P1`, `L1`; then append `L2`
- **T5.21 the message for the same usage** — GIVEN a settled transcript with both lines WHEN a copy of the second line is appended THEN the read sends one `{ type: "session-updated", sessionId }` message, and the call still has 500 output tokens _(verifies E3.15)_
  - Input: file with `P1`, `L1`, `L2`; then append `L2`
- **T5.13 all usage values come from a later final line** — GIVEN a settled transcript with the first line WHEN the second line is appended THEN the computed cost of the call is $8.01 _(verifies E3.7)_
  - Input: file with `P1` and line A of T4.10; then append line B of T4.10
- **T5.14 a later line wins with an equal count** — GIVEN a settled transcript with the first line WHEN the second line is appended THEN the call has 20 input tokens _(verifies E3.8)_
  - Input: file with `P1` and line A of T4.5; then append line B of T4.5
- **T5.15 two repeated lines in one later read** — GIVEN a settled transcript with the first line WHEN the second and the third line are appended in one write THEN the call has 500 output tokens _(verifies E3.9)_
  - Input: file with `P1` and the first line of T4.6 (1 output); then append the second (500 output) and the third (200 output) in one write
- **T5.16 a later line with no stop reason** — GIVEN a settled transcript with the first line WHEN the second line is appended THEN the call has 300 output tokens _(verifies E3.10)_
  - Input: file with `P1` and line A of T4.7; then append line B of T4.7
- **T5.17 usage arrives later** — GIVEN a settled transcript with a first line that has no `usage` WHEN the second line is appended THEN the call has 500 output tokens _(verifies E3.11)_
  - Input: file with `P1` and line A of T4.14; then append line B of T4.14
- **T5.18 a later line with no usage changes nothing** — GIVEN a settled transcript with the first line WHEN a line with no `usage` is appended THEN the call has 10 input tokens _(verifies E3.12)_
  - Input: file with `P1` and line A of T4.13; then append line B of T4.13

##### Old lines are read again

- **T5.5 a replay after another file is cut** — GIVEN a settled session with both lines in the main file and two calls in a sub-agent file WHEN the sub-agent file is cut to one call, so that the main file is read again from the start THEN the call has 500 output tokens _(verifies E5.1)_
  - Input: main file with `P1`, `L1`, `L2`; `subagents/agent-aa25.jsonl` with sidechain calls `msg_s1` and `msg_s2`, 5 output tokens each; then the sub-agent file with `msg_s1` only
- **T5.6 the first line appears again in a later read** — GIVEN a settled transcript with both lines WHEN a copy of the first line is appended THEN the call has 500 output tokens _(verifies E5.1)_
  - Input: file with `P1`, `L1`, `L2`; then append `L1`
- **T5.7 a shorter file that still has both lines** — GIVEN a settled transcript with both lines and one more call WHEN the file is written again without the last call THEN the session has 1 call, and it has 500 output tokens _(verifies E5.2)_
  - Input: file with `P1`, `L1`, `L2`, `X`; then the file with `P1`, `L1`, `L2`
- **T5.8 an equal count after a second read** — GIVEN a settled transcript with two lines that have equal output counts WHEN the file is written again without its last call and is read from the start THEN the call has 20 input tokens _(verifies E5.3)_
  - Input: `L1` with 10 input and 500 output; `L2` with 20 input and 500 output; file with `P1`, these two lines, `X`; then the file without `X`
- **T5.9 the final line is gone** — GIVEN a settled transcript with both lines WHEN the file is cut to its first line THEN the call has 1 output token _(verifies E5.4)_
  - Input: file with `P1`, `L1`, `L2`; then the file with `P1`, `L1`
- **T5.25 the duplicate count after a cut** — GIVEN the settled files of T5.7 and T5.9 WHEN each file is cut THEN `dedup.duplicates` of the health snapshot is 1 for the file of T5.7 and 0 for the file of T5.9 _(verifies E5.5)_
  - Input: the files of T5.7 and T5.9, each in its own start
- **T5.26 a later read after a cut** — GIVEN a transcript that was cut, so that the call `msg_x` before `msg_r` is gone WHEN the second line is appended THEN the session has 1 call, and it has 500 output tokens _(verifies E5.6)_
  - Input: file with `P1`, `X`, `L1`; then the file with `P1`, `L1`; then append `L2`
- **T5.27 the final line was in the other file and is gone** — GIVEN a settled session with the first line in the main file and the second line in the sub-agent file WHEN the sub-agent file is cut, so that the second line is gone THEN the call has 1 output token, and the session has 2 calls _(verifies E9.5)_
  - Input: main file with `P1`, `L1`; `subagents/agent-aa25.jsonl` with sidechain call `msg_s1` (5 output tokens) and then `L2`; then the sub-agent file with `msg_s1` only

##### Two files of one session

- **T5.10 the final line is in the sub-agent file** — GIVEN a settled main transcript with the first line WHEN the sub-agent file with the second line appears THEN the call has 500 output tokens and the call count of the session is 1 _(verifies E9.1, E9.2)_
  - Input: main file with `P1`, `L1`; then `subagents/agent-aa25.jsonl` with `L2` (`isSidechain` true, `agentId` `aa25`)
- **T5.19 no usage in the second file** — GIVEN a settled main transcript with a line that has 0 output tokens WHEN the sub-agent file with a line that has no `usage` appears THEN the call has 10 input tokens _(verifies E9.3)_
  - Input: main file with `P1` and line A of T4.13; then `subagents/agent-aa25.jsonl` with line B of T4.13 (`isSidechain` true, `agentId` `aa25`)
- **T5.22 the values of the line that was read first stay** — GIVEN the two files of T5.10, where the second line has a tool use WHEN they are read in each of the two orders THEN with the main file first, the call has the time of `L1`, no tool uses, and is not a sidechain call; with the sub-agent file first, it has the time of `L2`, one tool use, and is a sidechain call _(verifies E9.4)_
  - Input: the files of T5.10; `L2` has one `tool_use` block: id `toolu_1`, name `Read`, input `{"file_path":"/repo/a.ts"}`

##### Restart and upgrade

- **T5.11 an old cache entry is not used** — GIVEN a cache entry with version 3 and a call with 1 output token, for the unchanged transcript WHEN the new version starts with that cache, and the test does not delete a file or change a setting THEN the call has 500 output tokens _(verifies R4.1, R4.2)_
  - Input: file with `P1`, `L1`, `L2`; a cache entry with the path, size and mtime of the file, header `version` 3, and the call for `msg_r` with 1 output token and `duplicateCount` 1
- **T5.12 a second start** — GIVEN the state after T5.11 WHEN the pipeline stops and starts again with the same cache and an unchanged file THEN the call has 500 output tokens _(verifies R4.3)_
  - Input: the file and the cache folder of T5.11 after its first start
- **T5.28 a restart after a later read** — GIVEN a pipeline with a cache that read the first line, and then the second line in a later read WHEN it stops and starts again with the same cache THEN the session has 1 call with 500 output tokens _(verifies E3.17)_
  - Input: file with `P1`, `L1`; start with an empty cache; append `L2`; stop; start with the same cache
- **T5.29 a restart after a cut** — GIVEN a pipeline with a cache that read both lines WHEN the file is cut to its first line, before the stop or after it, and the pipeline starts again with the same cache THEN the call has 1 output token _(verifies E5.7)_
  - Input: two files with `P1`, `L1`, `L2`; start with an empty cache; cut the first file to `P1`, `L1`; stop; cut the second file to `P1`, `L1`; start with the same cache

##### Resilience

- **an update for an unknown call is ignored** — GIVEN a session that was reset WHEN `applyRecords` gets a result with no calls and a usage update for `msg_r`, and then the full result of `P1`, `L1`, `L2` THEN after the first result the session has 0 calls, and after the second it has 1 call with 500 output tokens _(guards ARCH forward stress-test: a queued read arrives after a reset and before the replay)_
- **the read order of two files does not matter** — GIVEN the two files of T5.10 WHEN the sub-agent file is read first and the main file second THEN the call has 500 output tokens and the call count is 1 _(guards ARCH forward stress-test: two files of one session have the same message ID, in either read order)_

##### Regression Guard

- **the entry of T5.11 is valid except for its version** — GIVEN the cache entry of T5.11 with the current version in its header WHEN it is loaded THEN the load returns the entry with 1 output token. This proves that only the version rejects the old entry _(guards ARCH decision A10)_
- **T5.23 observed values stay** — GIVEN a session with a cost capture file that gives `costObserved` $0.42 to the session and `apiMs` 5200 to the call WHEN the second line arrives in a later read THEN the call has 500 output tokens and `apiMs` 5200, and `costObserved` of the session is $0.42. It also guards the ARCH backward-regression risk for `server/store/reconcile-premium.ts` _(verifies E3.16)_
  - Input: file with `P1`, `L1`; the `<session>.cost.jsonl` of T1.12 with an API duration of 5200 ms; then append `L2`
- **T5.24 time, model, tools, turn and position stay** — GIVEN stored calls `msg_r` and `msg_x`, in this order WHEN `L2` arrives with a different model and one `tool_use` block THEN the order is `msg_r`, `msg_x`, the time of `msg_r` is that of `L1`, its model is `claude-opus-5-5`, it is in turn 1, and it has no tool uses. It also guards ARCH decision A8 _(verifies E3.13)_
  - Input: file with `P1`, `L1`, `X`; then append `L2` with model `claude-sonnet-5-6` and one `tool_use` block: id `toolu_1`, name `Read`, input `{"file_path":"/repo/a.ts"}`
- **the earlier call object does not change** — GIVEN the call object that the store returned before the update WHEN the second line arrives THEN that object still has 1 output token _(guards ARCH decision A8)_

### Implementation Notes

- **Module(s):** `server/store/store.ts` (`applyRecords`), `server/ingest/warm-cache.ts` (the version).
- **Pattern reference:** the tests at `pipeline.test.ts:95` (append), `:258` (cut) and `:428` (replay of the other file) have the setup for these cases.
- **Key decisions:** A6, A8, A9, A10.
- **Two ways into the store:** a later read of the **same** file gives a `usageUpdates` item, because the tailer keeps the seen-set of each file. A **second** file has its own seen-set, so it gives a full call that the store already has. Compare the usage in both ways.
- **Position by message ID:** `appliedMessageIds` (`store.ts:64`) knows only that a call exists. The calls are only added at the end or cleared, and `reconcilePremium` keeps their order, so a saved position stays correct until `resetSession`. `applySidecar` also creates a session state (`store.ts:466`), so change both places.
- **Comment to correct:** `store.ts:46-51` says that Claude Code never writes one message ID on two lines.
- **High-risk callouts:** the store must not mark or count more than today. `applyRecords` already marks the session as changed for each read, so T5.3 needs no new message.
- **Real timers:** the pipeline tests use real files and timers. Wait for a condition, not for a fixed time.

### Scope Boundaries

- Do NOT connect the warm-start cache in `server/cli.ts`, and do NOT remove it.
- Do NOT change the "Duplicates" count: a call that a second file repeats does not add to it today.
- Do NOT compare calls of different sessions.

### Files Expected

**Modified files:**
- `server/store/store.ts` (`applyRecords`, the session state, the comment)
- `server/ingest/warm-cache.ts` (`WARM_CACHE_SCHEMA_VERSION` from 3 to 4)
- `server/ingest/pipeline.test.ts`, `server/store/store.test.ts`, `server/ingest/warm-cache.test.ts`

**Must NOT modify:**
- `server/ingest/tailer.ts` (covered by T5.2)
- `server/ingest/pipeline.ts` (covered by T5.5, T5.7 and T5.9)
- `server/store/reconcile-premium.ts` (covered by the guard)

---

## Task T6: Name the 5-minute price in Settings

> **Status:** done
> **Verification:** tdd
> **Effort:** xs
> **Priority:** medium
> **Depends on:** None
> **Satisfies:** R5.1, R5.2
> **Footprint slice:** Modified: `client/src/pages/settings/PricingEditor.tsx`
> **High-risk areas touched:** None

### Description

The cache-write price in Settings applies only to 5-minute writes after T1. The label must say this, so that a user with a custom price knows what the price does.

### Test Plan

#### Test File(s)
- `client/src/pages/settings/PricingEditor.test.tsx`

#### Test Scenarios

##### Labels

- **T6.1 the label names the duration** — GIVEN the price editor with loaded prices WHEN it renders THEN the exact text "Cache write (5m)" is visible, and the input `claude-opus-5-5 Cache write (5m) rate` has the value `5` _(verifies R5.1)_
  - Input: the `PRICING` response of the test file, with the `claude-opus-5-5` row: input 4, output 20, cacheRead 0.2, cacheCreate 5
- **T6.2 no input for a 1-hour price** — GIVEN the same editor WHEN it renders THEN the `claude-opus-5-5` row has exactly four price inputs (Input, Output, Cache read, Cache write (5m)), and no input has an accessible name with `1h` or `1-hour` _(verifies R5.2)_
  - Input: the data of T6.1

##### Regression Guard

- **a save keeps the field name** — GIVEN the unpriced row with four values WHEN the user saves THEN the request has the price under `cacheCreate` _(guards ARCH contract: no price field changes)_

### Implementation Notes

- **Module(s):** `client/src/pages/settings/PricingEditor.tsx:21`. The accessible name of each input comes from the same label.
- **Existing test that needs an edit:** `PricingEditor.test.tsx:157` finds the input by the old label.
- **Other text:** `"Cache write tokens"` in Explore names a token count. Do not change it.

### Scope Boundaries

- Do NOT add an input, a help text or a tooltip.

### Files Expected

**Modified files:**
- `client/src/pages/settings/PricingEditor.tsx` (one label)
- `client/src/pages/settings/PricingEditor.test.tsx`

---

## Task T7: Update the architecture document and run all checks

> **Status:** done
> **Verification:** checklist
> **Effort:** xs
> **Priority:** medium
> **Depends on:** T1, T2, T3, T4, T5, T6
> **Satisfies:** N1.1, N1.2, N1.3, N3.1, N3.2
> **Footprint slice:** Modified: `docs/claude-lens-architecture.md`
> **High-risk areas touched:** None

### Description

The architecture document is the authority for how the code works. It says only that calls are deduplicated, and it does not give the price of a 1-hour write. This task adds the two rules, and then runs all automatic checks on the finished work.

### Verification Checklist

- **T7.1 read §5.4 of `docs/claude-lens-architecture.md`** — expected: it says that the usage of a repeated message ID comes from the line with the highest output count, that the later line wins with an equal count, and that all other values come from the first line _(verifies N3.1)_
  - Input: none
- **T7.2 read the text about cache durations in `docs/claude-lens-architecture.md`** — expected: it says that a 1-hour cache write costs 2× the input price of the model, that it is calculated and not a saved price, and that all other writes use the cache-write price _(verifies N3.2)_
  - Input: none
- **T7.3 run `npm run verify`** — expected: exit code 0 _(verifies N1.1)_
  - Input: none
- **T7.4 run `npm run test:e2e`** — expected: exit code 0 _(verifies N1.2)_
  - Input: none
- **T7.5 compare the test files with the merge base with `main`** — expected: no existing test is removed, skipped or made weaker, and each changed expected value follows from a criterion of the REQ _(verifies N1.3)_
  - Input: none

### Evidence

| # | Checklist item | Observed result / command output | Screenshot | Date |
|---|----------------|----------------------------------|------------|------|
| T7.1 | read §5.4 of the architecture document | `docs/claude-lens-architecture.md:224`: "the usage of the call comes from the line with the highest output count, and the later line wins with an equal count"; "All other values of the call (such as its time, model and tool uses) come from its first line" | — | 2026-12-24 |
| T7.2 | read the text about cache durations | `docs/claude-lens-architecture.md:188`: "a 1-hour cache write costs 2× the input price of the model; this price is always calculated, and is never a saved price"; "All other cache writes, including writes with no separate durations, use the cache-write price of the model" | — | 2026-12-24 |
| T7.3 | run `npm run verify` | Exit code 0. Type check, lint and format check pass. Vitest: 167 test files and 2079 tests passed, none skipped | — | 2026-12-24 |
| T7.4 | run `npm run test:e2e` | Exit code 0. `All specs passed!` in each Cypress run; the CLI and the temporary fixture root were removed at the end | — | 2026-12-24 |
| T7.5 | compare the test files with the merge base with `main` (`git diff e7869aa HEAD`) | No test file and no `it`/`test`/`describe` line is removed. No `skip`, `only` or `todo` is added. The removed lines in test files are only imports (extended) and one label query: "Cache write" is now "Cache write (5m)" (R5.1). No expected value of an existing test changed. The entry helper in `fleet.test.ts` has the new field `rewritten1hTokens: 0`. One shared fixture line has added durations (Decision 2). `server/cache/classifier.test.ts`, `server/scorecard/engine.test.ts` and `cypress/` have no change | — | 2026-12-24 |

### Implementation Notes

- **Places:** the final-usage rule goes to §5.4 (`:222`, "Dedupe by `message.id`"). The price goes next to the "Cache TTL buckets" item (`:187`).
- **Two rules only:** state each rule in one or two sentences, as the other items do.
- **Failures:** if a check fails, correct the cause in the task that owns the file. Do not change a test only to make it pass.

### Scope Boundaries

- Do NOT correct the text about the warm-start cache in §5.6 and §6. It belongs to a separate issue.
- Do NOT change the plan checkboxes. This work does not close issue #155.

### Files Expected

**Modified files:**
- `docs/claude-lens-architecture.md` (two rules)

## Decisions

| # | Task | Decision | Reason | Files |
|---|------|----------|--------|-------|
| 1 | T2 | Calculate the loss of each event in `classifyStream`, where its call is at hand, and not with a lookup in `callsById` as the Implementation Notes say | `callsById` uses the line `uuid`, and the parser gives `""` for a line with no `uuid`. Such a bust then gets the durations of a different call. A test covers this | `server/cache/analysis.ts`, `server/cache/analysis.test.ts` |
| 2 | T4 | Correct a shared fixture that Files Expected does not list: the repeated line of `msg_1` now has the same `cache_creation` durations as its first line | The two lines have an equal output count, so the later line is final (R3.6), and durations of the first line are not kept (R3.12). The call then had no 5-minute count, and an existing test of the fixture failed. The fixture simulates an API retry, so its two lines must have the same usage. The test did not change | `test/fixtures/projects/-Users-demo-project-alpha/11111111-1111-4111-8111-111111111111.jsonl`, `test/fixtures/README.md` |
| 3 | T6 | Do not change the old label "Cache write" in the HTML mockup of the Settings page | Files Expected does not list the mockup, and `specs/claude-lens-pages.md` is binding over the mockups | `specs/pages/settings.html` (not changed) |
| 4 | - | Review fix F2: put the shared line builders in `server/ingest/transcript-lines.fixtures.ts`, and not in `test/transcript-lines.ts` as the finding suggests | `AGENTS.md` says that `test/` has test data and no test source, and Biome does not check that folder. The name `*.fixtures.ts` is already used in `client/src`. `parse-transcript.test.ts` keeps its own builder, because the finding does not name it | `server/ingest/transcript-lines.fixtures.ts` (new), `server/routes/session-detail.test.ts`, `server/routes/turn-inspector.test.ts`, `server/routes/cache-lab.test.ts`, `server/routes/pricing.test.ts`, `server/metrics/measures.test.ts`, `server/cache/analysis.test.ts` |
| 5 | - | Review fix F3: move the two #155 groups of `pipeline.test.ts` to a new file, with their own small setup for temporary folders and pipelines | `pipeline.test.ts` is then the same as at the merge base, so no older test changes. The moved tests keep their names. Only the turn-cost test has a new assertion (F1) | `server/ingest/pipeline.final-usage.test.ts` (new), `server/ingest/pipeline.test.ts` |
