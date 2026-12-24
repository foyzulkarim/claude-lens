# Requirements: Correct the computed cost (issue #155, Part 1)

> **Date:** 2026-12-23
> **Issue:** #155
> **Type:** bugfix
> **Source:** specs/context/155.md (Part 1, problems 1 and 2)
> **Phase:** 1 of 7 (Requirement Engineering)

## Summary

Claude Lens reads the transcripts that Claude Code writes, and calculates what each API call cost. The calculated cost is about 12% too low, for two reasons: cache writes that last 1 hour get the price of cache writes that last 5 minutes, and some calls keep a partial output count. This work corrects both, so that the computed cost follows Anthropic's list price.

## Problem & Motivation

Users open Claude Lens to see what their Claude Code usage costs. A total that is too low by one eighth gives a wrong answer to that question.

- **Trigger:** after issue #150 gave each current model its real price, two errors in the price rules remained.
- **Who benefits:** each user who reads a cost, a cache loss or a savings value.
- **Order:** this is Part 1 of 3 of issue #155. Part 2 compares the computed cost with the cost that Claude Code reports. That comparison is not useful while the computed cost is wrong. Issue #151 also waits for this work, because its recommendations show a dollar value.
- **If we do nothing:** each cost stays too low, and the error grows with the share of 1-hour cache writes.

Measured on one machine, all local transcripts, 2026-12-23:

| Problem | Total is too low by |
|---|---|
| 1-hour cache writes | 11.9% |
| Partial output counts | 0.5% |

The ticket gives 12.5% and 1% for one month of the same data. Both are list-price calculations. They were not compared with a bill.

**Terms**

| Term | Meaning |
|---|---|
| Cache write | Tokens that Claude stores for later use. A write lasts 5 minutes or 1 hour. |
| Total cache write | The transcript's one count of all cache-write tokens of a call. |
| Durations | The transcript's two separate counts: 5-minute tokens and 1-hour tokens. They can be absent. |
| Repeated lines | Two or more transcript lines for one API call. They have the same message ID. |
| No usage data | The line has no usage record at all. A usage record with no output count is usage data, with 0 output tokens. |
| Cache savings ("Saved by cache") | The cost with cache reads at the input price, minus the actual cost. Cache writes have the same price on both sides, so they do not change the savings. |
| All-Opus comparison | The cost of the same calls if each one used `claude-opus-5-6` with no cache reads. Model-routing savings use it. |
| Waste event | An event in the Cache Scorecard: a cache write in which the Scorecard counts some tokens as rewritten. How it counts them does not change. |
| Bust | A cache write that repeats earlier work because the cache was not used. The first write of a session is not a bust. |

## Root Cause

**Symptom:** each user sees computed costs that are lower than the list price. Output token counts are also too low for some calls.

**Reproduction steps:**

Problem 1:
1. Start with a transcript that has one `claude-opus-5-5` call.
2. Give the call 1,000,000 cache-write tokens, all with the 1-hour duration, and no other tokens.
3. Read the computed cost of the call.

Problem 2:
1. Start with a transcript that has two assistant lines with the same message ID.
2. Give the first line no stop reason and 1 output token. Give the second line a stop reason and 500 output tokens.
3. Read the output token count of the call.

**Expected behavior:** problem 1 shows $8.00; problem 2 shows 500 output tokens for one call.

**Actual behavior:** problem 1 shows $5.00; problem 2 shows 1 output token for one call.

**Cause:**

- **Problem 1:** each price formula multiplies the total cache write by one rate, which is the 5-minute rate (1.25× the input price). The parser already reads both durations, but no price formula uses them.
- **Problem 2:** the first line of a message ID wins. The parser and the store drop each later line as a duplicate, so the final usage is lost.
- **Effect on old sessions:** none in the released app today. `server/cli.ts:165-169` starts the ingest without a warm-start cache, so each start reads all transcripts again. An upgrade thus corrects old sessions. If the cache is connected later, an old cache entry would bring back the partial output counts. R4 prevents this.

**Evidence** (both reproductions were run through the current parser and price code on 2026-12-23; the user confirmed the cause):

| Location | What it shows |
|---|---|
| `server/metrics/measures.ts:25` | The rate has one cache-write price, 1.25× input. |
| `server/metrics/measures.ts:124` (`priceUsage`) | Computed cost uses that one price. |
| `server/metrics/measures.ts:142` (`uncachedPrice`) | The no-cache comparison uses that one price. |
| `server/metrics/measures.ts:159` (`opusUncachedPrice`) | The all-Opus comparison uses that one price. Not named in the ticket. |
| `server/cache/analysis.ts:216`, `:228`, `:248` (`bustLossFor`, `actualCostFor`, `uncachedCostFor`) | Cache Lab uses that one price. |
| `server/scorecard/fleet.ts:129` (`priceWasteEntry`) | The Cache Scorecard waste estimate uses that one price. Not named in the ticket. |
| `server/ingest/parse-transcript.ts:331` | A repeated message ID returns "duplicate", and its usage is dropped. |
| `server/store/store.ts:325` (`applyRecords`) | The store skips a message ID that it already has. |
| `server/ingest/tailer.ts:71`, `server/ingest/warm-cache.ts:34` | Cached calls load without a new parse while the cache version is the same. |

## Users & Consumers

- **Claude Lens users** — need a cost that follows the list price, on each page that shows a cost.
- **Users with custom prices in Settings** — need to know which cache writes their price applies to.
- **Issue #155 Part 2 and issue #151** — need a correct computed cost to build on.

## Functional Requirements

| ID  | Requirement |
|-----|-------------|
| R1  | Each computed cost uses the 1-hour price for 1-hour cache writes, and the 5-minute price for all other cache writes. |
| R2  | Each cache loss estimate (Cache Lab "Lost to busts", Cache Scorecard waste) uses the same two prices. |
| R3  | A call with repeated lines uses its final usage, and is counted one time. |
| R4  | After an upgrade, sessions that Claude Lens read before show the correct values with no user action. |
| R5  | The Settings price editor says that the cache-write price applies to 5-minute writes. |

## Non-Functional Requirements

| ID  | Requirement |
|-----|-------------|
| N1  | The project's automatic checks pass. |
| N2  | Automatic tests with synthetic data cover both reproductions and the case with no separate durations. Each test starts from transcript lines, as the reproduction steps do. |
| N3  | The architecture document describes the two new rules. |

## Behaviors & Domain Rules

### Prices

- These rules apply to the computed cost on every page. The criteria name each separate calculation, not each page.
- The 1-hour price is 2× the input price of the same model.
- The 1-hour price is always calculated. It is not a new field in the saved settings or in the price editor.
- The 5-minute price is the cache-write price of the model: the shipped price, or the user's custom price.
- If the user sets a custom input price, the 1-hour price is 2× that custom input price. The custom cache-write price applies to 5-minute writes only. A user must save all four prices of a model, so a custom price is never partial.
- The loss of a bust is, for each token, the price of the write minus the cache-read price. It is never below zero.
- The tokens that get a price always add up to the total cache write. The 1-hour part is limited first, and the 5-minute part is the remainder. The 5-minute count of the transcript does not change this.
- A 1-hour count that is not a number counts as absent. A number in quotes, such as `"600000"`, is not a number. A fraction is used as it is.
- The rules that decide which cache write is a bust, and how many tokens the Cache Scorecard counts as rewritten, do not change. The rewritten tokens are never more than the total cache write.
- The ratio for rewritten tokens (E7) uses the two parts after the limit. The split is not rounded to whole tokens.
- For a model with no price, a cost is $0 and the model is in the list of unpriced models. A loss estimate is "unavailable". If one bust in a Cache Lab range has no price, "Lost to busts" and "Net" are "unavailable" for that range. In Cache Lab, "actual cost", "Saved by cache" and "Net" are "unavailable", not $0, if one call in the range has no price. This does not change.

### Final usage

- The final usage of a call is the usage of the line with the highest output count.
- If two lines have the same highest output count, the later line in the transcript is final.
- A line with no usage data never replaces a line that has usage data. If no line has usage data, the call counts with 0 tokens, as today.
- The rule uses the lines that the transcript has now. If a file is cut and the final line is lost, the remaining lines decide, also after a restart.
- When Claude Lens reads a file again, it reads from the start to the end. The rules apply when that read is complete.
- All usage values come from that one line, also the two durations. Values from different lines are not mixed or added.
- When the usage of a call changes, each total that includes the call changes too.
- The "Duplicates" count works as it does today: each later line of a call in the same file adds 1, so three lines add 2. A line of the call in a second file of the session does not add to the count. After a cut, the count of that session starts again from 0, so a full second read does not increase it.
- The "session updated" message works as it does today: each read that has records sends it, also when the usage of a repeated line is the same.
- Only usage changes. The call keeps the time, turn, model, position and tool uses that it has today, which come from its first line. The first line is the line that Claude Lens reads first, also when the lines are in two files. The order in which two files are read is not fixed today, and this does not change.

**Why these rules matter:**
- The 1-hour price is calculated so that custom prices stay valid and no user must enter a new value.
- "Highest output count" does not depend on when a line is read. Claude Lens can read an old line again after the final line, and that must not bring back the partial count.
- In the measured data, 778 calls had repeated lines with different output counts. In all 778, the last line had the highest count and a stop reason.

**Common mistakes:**
- To correct the main cost only, and miss the comparisons and loss estimates. The pages then disagree.
- To replace the whole call with its last line. This changes the call's time and tool uses.
- To correct the lines of one read only. The final line often arrives in a later read.
- To leave old cache entries valid. The released app does not use the warm-start cache today, but if it is connected later, old sessions would load their partial counts from it.

## Edge Cases & Failure Modes

| ID  | Scenario | Decision | Rationale |
|-----|----------|----------|-----------|
| E1  | The transcript does not give the two durations. | Use the 5-minute price for the total cache write. | This is the current behavior, and a settled decision in the ticket. |
| E2  | The two durations do not add up to the total cache write. | Limit the 1-hour part to the range from 0 to the total. The remainder uses the 5-minute price. | The priced tokens always equal the total. Bad data cannot give a negative cost or an extra cost. |
| E3  | The final line arrives in a later read, or after a restart. | Update the existing call. | Claude Code writes the lines of one call at different times. |
| E4  | No line of the call has a stop reason. | Use the same rule: the line with the highest output count. | 1,549 calls in the measured data have no stop reason. |
| E5  | An earlier line is read again after the final line, for example when a file was cut and is read again. | If the final line is still in the transcript, the final usage stays. If the final line is gone, the remaining lines decide. | A second read of old data must not make a correct value wrong. |
| E6  | The model has no price. | It stays unpriced. | A price is never invented. |
| E7  | The Cache Scorecard counts only a part of a write as rewritten. | Split that part in the same ratio of durations as the full write. | The transcript does not say which tokens were rewritten. |
| E8  | One of the repeated lines has no usage data. | Use the line that has usage data, also when it has 0 output tokens. | An empty line gives no information about the call. |
| E9  | One message ID is in two files of one session, such as the main transcript and a sub-agent transcript. | Use the same final-usage rule, and count the call one time. | A session counts each message ID one time today. |
| E10 | A custom cache-read price is higher than the write price. | The loss is $0. | A loss is never negative. |

## Criteria

Prices for these rows, in $ per 1,000,000 tokens (shipped prices): `claude-opus-5-5` and `claude-opus-5-6`: input 4, output 20, cache read 0.20, 5-minute write 5. `claude-sonnet-5-6`: input 2, output 10, cache read 0.10, 5-minute write 2.50. A call in a row has no tokens other than the tokens that the row names. "1M" is 1,000,000 tokens. Dollar values are exact before display rounding; a test can allow a difference of 0.000001. A row that names a cost on a page (R1.4 to R1.7) is about the data that the page receives. R5.1 and R5.2 are about the text and the inputs on the page.

| ID   | Source | Tier   | Observable result | Pass rule |
|------|--------|--------|-------------------|-----------|
| R1.1 | R1 | assert | A `claude-opus-5-5` call with a total cache write of 1M, all 1-hour, has a computed cost of $8.00 | — |
| R1.2 | R1 | assert | A `claude-opus-5-5` call with a total cache write of 1M, all 5-minute, has a computed cost of $5.00 | — |
| R1.3 | R1 | assert | A `claude-opus-5-5` call with a total cache write of 1M, 400,000 5-minute and 600,000 1-hour, has a computed cost of $6.80 | — |
| R1.4 | R1 | assert | For a session that has only the call of R1.1, the computed session cost is $8.00 | — |
| R1.5 | R1 | assert | For a session that has only the call of R1.1, the call cost in Session Detail is $8.00 | — |
| R1.6 | R1 | assert | For a session that has only the call of R1.1, the call cost in Turn Inspector is $8.00 | — |
| R1.7 | R1 | assert | For a session that has only the call of R1.1, the "actual cost" value of the Cache Lab data is $8.00 | — |
| R1.8 | R1 | assert | With custom prices of input 3, output 15, cache read 0.30 and cache write 1 for a model, a call on that model with 1M 1-hour cache write has a computed cost of $6.00 | — |
| R1.9 | R1 | assert | With the custom prices of R1.8, a call with 1M 5-minute cache write has a computed cost of $1.00 | — |
| R1.10 | R1 | assert | For one `claude-sonnet-5-6` call with 1M 1-hour cache write, the model-routing savings value is $4.00 (all-Opus $8.00 minus own model $4.00) | — |
| R1.11 | R1 | assert | For one `claude-opus-5-5` call with 1M cache-read tokens and 1M 1-hour cache write, the cache savings value is $3.80 and does not include any part of the 1-hour price | — |
| R1.12 | R1 | assert | The saved settings, and the price data that the price editor receives, have no new price field for a model: only input, output, cache read and cache write | — |
| R1.13 | R1 | assert | The cost that a capture file reports for a session does not change | — |
| R2.1 | R2 | assert | A Cache Lab bust event of 1M 1-hour tokens on `claude-opus-5-5` has a loss of $7.80 | — |
| R2.2 | R2 | assert | A Cache Lab bust event of 1M 5-minute tokens on `claude-opus-5-5` has a loss of $4.80 | — |
| R2.3 | R2 | assert | A Cache Scorecard waste event with 1M rewritten tokens, from a write that is all 1-hour, on `claude-opus-5-5`, has a cost estimate of $7.80 | — |
| R2.4 | R2 | assert | A Cache Lab range has one `claude-opus-5-5` session with three calls: a first cache write of 1M 1-hour tokens, then a cache read of 1M tokens, then a bust of 1M 1-hour tokens. "Net" is -$4.00 ("Saved by cache" minus "Lost to busts") | — |
| R2.5 | R2 | assert | For the range of R2.4, "Lost to busts" is $7.80 and does not include the session's first cache write | — |
| R2.6 | R2 | assert | A Cache Lab bust event of 400,000 5-minute and 600,000 1-hour tokens on `claude-opus-5-5` has a loss of $6.60 | — |
| R2.7 | R2 | assert | A Cache Scorecard waste event with 1M rewritten tokens, from a write that is all 5-minute, on `claude-opus-5-5`, has a cost estimate of $4.80 | — |
| R2.8 | R2 | assert | For the range of R2.4, "Saved by cache" is $3.80 | — |
| R3.1 | R3 | assert | Two lines with one message ID, the first with no stop reason and 1 output token, the second with a stop reason and 500 output tokens, give a call with 500 output tokens | — |
| R3.2 | R3 | assert | The lines of R3.1 give a call count of 1 | — |
| R3.3 | R3 | assert | The lines of R3.1 add 1 to the "Duplicates" count on Data Health, as before | — |
| R3.4 | R3 | assert | Two lines with one message ID, the first with 10 input and 1 output tokens, the second with 20 input and 500 output tokens, give a call with 20 input tokens | — |
| R3.5 | R3 | assert | Two lines with one message ID and 500 then 200 output tokens give a call with 500 output tokens | — |
| R3.6 | R3 | assert | Two lines with one message ID, both with 500 output tokens, the first with 10 and the second with 20 input tokens, give a call with 20 input tokens | — |
| R3.7 | R3 | assert | Output counts of repeated lines are never added: the lines of R3.1 do not give 501 output tokens | — |
| R3.8 | R3 | assert | When the second line has a later time than the first line, the time of the call does not change from the time of the first line | — |
| R3.9 | R3 | assert | When only the second line has a tool use, the tool uses of the call do not change from those of the first line (none) | — |
| R3.10 | R3 | assert | Two `claude-opus-5-5` lines with one message ID, the first with 1 output token and 1M 5-minute cache write, the second with 500 output tokens and 1M 1-hour cache write, give a call with a computed cost of $8.01 | — |
| R3.11 | R3 | assert | Three lines with one message ID and 1, 500, 200 output tokens give a call with 500 output tokens | — |
| R3.12 | R3 | assert | Two `claude-opus-5-5` lines with one message ID, the first with 1 output token and 1M 1-hour cache write, the second with 500 output tokens and a total cache write of 1M with no separate durations, give a call with a computed cost of $5.01 | — |
| R3.13 | R3 | assert | The three lines of R3.11 add 2 to the "Duplicates" count on Data Health | — |
| R4.1 | R4 | assert | With a warm-start cache entry that the previous version wrote for the unchanged transcript of R3.1, the first start of the new version gives a call with 500 output tokens | — |
| R4.2 | R4 | assert | The start of R4.1 needs no user action: the user does not delete a cache file or change a setting | — |
| R4.3 | R4 | assert | A second start of the new version, with the transcript of R3.1 unchanged, gives a call with 500 output tokens | — |
| R5.1 | R5 | assert | The Settings price editor shows the exact label "Cache write (5m)" for the cache-write price | — |
| R5.2 | R5 | assert | The Settings price editor has no input for a 1-hour price | — |
| N1.1 | N1 | assert | `npm run verify` ends with exit code 0 | — |
| N1.2 | N1 | assert | `npm run test:e2e` ends with exit code 0 | — |
| N1.3 | N1 | judge | The existing automatic tests are not removed, skipped or made weaker | Pass if no existing test is removed, skipped or made weaker compared with the merge base with `main`, and each changed expected value follows from a criterion of this document, such as the label "Cache write (5m)". Fail if a test is removed or skipped, or if an expected value changed only to make the test pass |
| N2.1 | N2 | assert | An automatic test with synthetic data covers reproduction 1 (R1.1) | — |
| N2.2 | N2 | assert | An automatic test with synthetic data covers reproduction 2 (R3.1) | — |
| N2.3 | N2 | assert | An automatic test with synthetic data covers a cache write with no separate durations (E1.1) | — |
| N3.1 | N3 | judge | `docs/claude-lens-architecture.md` states which line of a repeated message ID gives the usage | Pass if it says three things: the usage comes from the line with the highest output count, the later line wins with an equal count, and all other values of the call come from its first line. Fail if one of the three is missing, or if it only says that calls are deduplicated, such as "Dedupe by message.id" |
| N3.2 | N3 | judge | `docs/claude-lens-architecture.md` states the price of a 1-hour cache write | Pass if it says three things: a 1-hour write costs 2× the input price of the model, this price is calculated and is not a saved price, and all other writes use the cache-write price. Fail if one of the three is missing, or if it only says that the durations exist or have different prices |
| E1.1 | E1 | assert | A `claude-opus-5-5` call with a total cache write of 1M and no separate durations has a computed cost of $5.00 | — |
| E1.2 | E1 | assert | A Cache Lab bust event of 1M tokens with no separate durations on `claude-opus-5-5` has a loss of $4.80 | — |
| E1.3 | E1 | assert | A `claude-opus-5-5` call with a total cache write of 1M, 400,000 5-minute and no 1-hour count, has a computed cost of $5.00 | — |
| E2.1 | E2 | assert | A `claude-opus-5-5` call with a total cache write of 1M, 0 5-minute and 600,000 1-hour, has a computed cost of $6.80 | — |
| E2.2 | E2 | assert | A `claude-opus-5-5` call with a total cache write of 1M, 0 5-minute and 1,500,000 1-hour, has a computed cost of $8.00 | — |
| E2.3 | E2 | assert | A `claude-opus-5-5` call with a total cache write of 1M, 0 5-minute and -500,000 1-hour, has a computed cost of $5.00 | — |
| E2.4 | E2 | assert | A `claude-opus-5-5` call with a total cache write of 1M, a 1-hour count of 600,000 and no 5-minute count, has a computed cost of $6.80 | — |
| E2.5 | E2 | assert | A `claude-opus-5-5` call with a total cache write of 0 and a 1-hour count of 600,000 has a computed cost of $0 | — |
| E2.6 | E2 | assert | A `claude-opus-5-5` call with a total cache write of 1M, 800,000 5-minute and 600,000 1-hour, has a computed cost of $6.80 | — |
| E2.7 | E2 | assert | A `claude-opus-5-5` call with a total cache write of 1M, no 5-minute count, and the text `"600000"` as the 1-hour count, has a computed cost of $5.00 | — |
| E2.8 | E2 | assert | A Cache Lab bust event on `claude-opus-5-5` with a total cache write of 1M, 0 5-minute and 1,500,000 1-hour, has a loss of $7.80 | — |
| E2.9 | E2 | assert | A Cache Lab bust event on `claude-opus-5-5` with a total cache write of 1M, 800,000 5-minute and 600,000 1-hour, has a loss of $6.60 | — |
| E2.10 | E2 | assert | A `claude-opus-5-5` call with a total cache write of 1M, a 1-hour count of 600,000.5 and no 5-minute count, has a computed cost of $6.8000015 | — |
| E3.1 | E3 | assert | When the second line of R3.1 arrives in a later read than the first line, the call has 500 output tokens | — |
| E3.2 | E3 | assert | When the second line of R3.1 arrives in a later read than the first line, the call count is 1 | — |
| E3.3 | E3 | assert | When the first line of R3.1 was loaded from the warm-start cache and the second line arrives after the start, the call has 500 output tokens | — |
| E3.4 | E3 | assert | When the second line of R3.1 arrives in a later read, Claude Lens sends the same "session updated" message to open pages that it sends for a new call | — |
| E3.5 | E3 | assert | When the second line of R3.1 (on `claude-opus-5-5`) arrives after the session totals were calculated, the computed session cost is $0.01 | — |
| E3.6 | E3 | assert | When the second line of R3.1 (on `claude-opus-5-5`) arrives after the session totals were calculated, the computed turn cost is $0.01 | — |
| E3.7 | E3 | assert | When the second line of R3.10 arrives in a later read than the first line, the call has a computed cost of $8.01 | — |
| E3.8 | E3 | assert | When the second line of R3.6 arrives in a later read than the first line, the call has 20 input tokens | — |
| E3.9 | E3 | assert | When the second and the third line of R3.11 arrive together in a later read than the first line, the call has 500 output tokens | — |
| E3.10 | E3 | assert | When the second line of E4.1 arrives in a later read than the first line, the call has 300 output tokens | — |
| E3.11 | E3 | assert | When the first line has no usage data, and the second line with 500 output tokens arrives in a later read, the call has 500 output tokens | — |
| E3.12 | E3 | assert | When the first line has 10 input and 0 output tokens, and the second line with no usage data arrives in a later read, the call has 10 input tokens | — |
| E3.13 | E3 | assert | When a second line with a later time, a different model and a tool use arrives in a later read, after a different call was read, the call keeps the time, model, tool uses (none), turn and position of its first line | — |
| E3.14 | E3 | assert | When the second line of R3.1 (on `claude-opus-5-5`) arrives in a later read, the total computed cost of the metrics data and the "actual cost" value of Cache Lab for the day change with the call: $0.00002 before and $0.01 after, for a day with only this call | — |
| E3.15 | E3 | assert | When a copy of the second line of R3.1 arrives in a later read, Claude Lens sends the same "session updated" message, although the usage of the call does not change | — |
| E3.16 | E3 | assert | When the second line of R3.1 arrives in a later read, the cost that a capture file reports for the session does not change | — |
| E3.17 | E3 | assert | When the second line of R3.1 arrived in a later read, and Claude Lens then starts again with the same warm-start cache, the session has 1 call with 500 output tokens | — |
| E4.1 | E4 | assert | Two lines with one message ID, no stop reason on either line, and 1 then 300 output tokens, give a call with 300 output tokens | — |
| E5.1 | E5 | assert | When the first line of R3.1 is read again after both lines were read, and the second line is still in the transcript, the call has 500 output tokens | — |
| E5.2 | E5 | assert | When the transcript of R3.1 becomes shorter but still has both lines, and is read again from the start, the call has 500 output tokens | — |
| E5.3 | E5 | assert | When the transcript of R3.6 is read again from the start to the end, the call has 20 input tokens | — |
| E5.4 | E5 | assert | When the transcript of R3.1 is cut so that only its first line remains, and is read again, the call has 1 output token | — |
| E5.5 | E5 | assert | When a transcript is cut and read again, its "Duplicates" count is the count of the lines that remain: 1 for the two lines of R3.1, and 0 for only the first line | — |
| E5.6 | E5 | assert | When a transcript is cut so that a call before the first line of R3.1 is gone, and the second line then arrives in a later read, the session has 1 call with 500 output tokens | — |
| E5.7 | E5 | assert | When the transcript of R3.1 is cut so that only its first line remains, before or after Claude Lens stops, a start with the same warm-start cache gives a call with 1 output token | — |
| E6.1 | E6 | assert | A call with 1M 1-hour cache write on a model with no price has a computed cost of $0 | — |
| E6.2 | E6 | assert | The model of E6.1 is in the list of unpriced models | — |
| E6.3 | E6 | assert | A cache loss estimate for a model with no price is unavailable (no value), not $0 | — |
| E7.1 | E7 | assert | A Cache Scorecard waste event on `claude-opus-5-5` with 500,000 rewritten tokens, from a write of 400,000 5-minute and 600,000 1-hour tokens, has a cost estimate of $3.30 | — |
| E7.2 | E7 | assert | A Cache Scorecard waste event on `claude-opus-5-5` with 500,000 rewritten tokens, from a write with a total of 1M, 800,000 5-minute and 600,000 1-hour, has 300,000 rewritten 1-hour tokens and a cost estimate of $3.30 | — |
| E7.3 | E7 | assert | A Cache Scorecard waste event on `claude-opus-5-5` with 500,000 rewritten tokens, from a write with a total of 1M, 0 5-minute and 1,500,000 1-hour, has 500,000 rewritten 1-hour tokens and a cost estimate of $3.90 | — |
| E7.4 | E7 | assert | A Cache Scorecard waste event on `claude-opus-5-5` with 500,000 rewritten tokens, from a write with a total of 1M, 666,667 5-minute and 333,333 1-hour, has 166,666.5 rewritten 1-hour tokens (not rounded) and a cost estimate of $2.8999995 | — |
| E8.1 | E8 | assert | Two lines with one message ID, the first with 500 output tokens, the second with no usage data, give a call with 500 output tokens | — |
| E8.2 | E8 | assert | Two lines with one message ID, the first with 10 input and 0 output tokens, the second with no usage data, give a call with 10 input tokens | — |
| E8.3 | E8 | assert | Two lines with one message ID, the first with no usage data, the second with 500 output tokens, give a call with 500 output tokens | — |
| E8.4 | E8 | assert | Two lines with one message ID, both with no usage data, give a call count of 1, and the call has 0 input and 0 output tokens | — |
| E8.5 | E8 | assert | Two lines with one message ID, the first with a usage record that has 10 input tokens and no output count, the second with no usage data, give a call with 10 input tokens | — |
| E9.1 | E9 | assert | When the first line of R3.1 is in the main transcript and the second line is in a sub-agent transcript of the same session, the call has 500 output tokens | — |
| E9.2 | E9 | assert | For the two files of E9.1, the call count of the session is 1 | — |
| E9.3 | E9 | assert | When the line in the main transcript has 10 input and 0 output tokens, and the line in the sub-agent transcript has no usage data, the call has 10 input tokens | — |
| E9.4 | E9 | assert | When the two lines of a call are in two files of one session, and only the line with 500 output tokens has a tool use, the call keeps the time, tool uses and thread (main or sub-agent) of the line that was read first | — |
| E9.5 | E9 | assert | When the first line of R3.1 is in the main transcript, the second line is in a sub-agent transcript, and the sub-agent transcript is cut so that the second line is gone, the call has 1 output token | — |
| E10.1 | E10 | assert | With custom prices of input 3, output 15, cache read 10 and cache write 1 for a model, a bust of 1M 1-hour tokens on that model has a loss of $0 | — |
| E10.2 | E10 | assert | With custom prices of input 3, output 15, cache read 2 and cache write 1 for a model, a Cache Lab bust event of 400,000 5-minute and 600,000 1-hour tokens on that model has a loss of $2.40: $0 for the 5-minute part and $2.40 for the 1-hour part | — |
| E10.3 | E10 | assert | With the custom prices of E10.2, a Cache Scorecard waste event with 1M rewritten tokens, from a write of 400,000 5-minute and 600,000 1-hour tokens, has a cost estimate of $2.40 | — |

## Decisions Log

| #   | Decision | Alternatives Considered | Chosen Because |
|-----|----------|-------------------------|----------------|
| 1   | Scope is problems 1 and 2 of Part 1. | All of issue #155 in one plan. | Turn cost and the later comparison depend on a correct computed cost. |
| 2   | Calculate the 1-hour price as 2× input. | A new price field in the settings. | Settled in the ticket. Saved prices stay valid. |
| 3   | A custom input price also sets the 1-hour price. | Use the custom cache-write price for both durations. | It uses the same 2× rule for each model. |
| 4   | The all-Opus comparison and the Cache Scorecard estimate are in scope. | Correct only the places that the ticket names. | The acceptance says "every place that computes a cost". |
| 5   | Old cache entries are rejected in Part 1. | Wait for Part 2, where the ticket lists it. | The released app does not use the cache today. Without this decision, old entries would bring back the partial counts if the cache is connected later. |
| 6   | The final usage is the line with the highest output count; the later line wins a tie. | The last line; the line with a stop reason. | An old line that is read again cannot win, and the rule also works when no line has a stop reason. |
| 7   | The lost tool uses go to a separate issue. | Correct them here with the same change. | They have no effect on cost, and a correction changes tool counts and possibly Report Card results. |
| 8   | The label becomes "Cache write (5m)". | Keep "Cache write". | The price no longer applies to all writes. |
| 9   | Limit the 1-hour part to the total; the remainder uses the 5-minute price. | Trust the two durations, or reject the call. | The priced tokens always equal the total. |

## Scope Boundaries

### In Scope
- The price of 1-hour cache writes in each computed cost, comparison and loss estimate.
- The final usage of calls with repeated lines, in one read, in later reads and after a restart.
- Correct values for sessions that were read before the upgrade.
- The label of the cache-write price in Settings.
- The two rules in the architecture document.

### Out of Scope
- Part 2 and Part 3 of issue #155 (reason: separate parts, done in order after this one). This work does not close issue #155.
- Problem 3, Cache Lab "Net" (reason: corrected by #156). R2.4 and R2.5 only check that it stays correct.
- Problem 4, the higher Haiku 5.5 price for long prompts (reason: out of scope in the ticket; no effect in the measured data).
- Tool uses that are lost on repeated lines (reason: decision 7). The current parser keeps 7,778 of 33,283 tool uses in the measured data. No issue exists for this yet.
- A message ID that is in more than one session (reason: each session counts it today, and this does not change).
- Two lines with the same highest output count and different other values, in two files of one session (reason: no message ID is in two files of one session in the measured data).
- Checks on token counts other than the 1-hour count, such as a negative or non-numeric count (reason: existing behavior, not part of either problem).
- An old session with no transcript file (reason: existing behavior; it does not show after a restart, so R4 does not apply to it).
- Damaged cache files, and cache files from versions before the previous one (reason: existing behavior; Claude Lens ignores them and reads the transcript again).
- A push or a pull request (reason: the plan is for an unattended `/build-feature` run, and the developer publishes the result).

## Open Questions

None.

---
_This requirements document is the input for the **generate-tasks** skill (bugfix)._
_Next step: `/generate-tasks from: specs/requirements/REQ-155-use-builtin-cost-data.md`_
