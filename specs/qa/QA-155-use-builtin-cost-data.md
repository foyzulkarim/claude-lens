# Task Checks: Correct the computed cost (issue #155, Part 1)

> **Date:** 2026-12-24
> **Issue:** #155
> **Architecture:** specs/architecture/ARCH-155-use-builtin-cost-data.md
> **Phase:** 4 of 7 (Task Checks)
> **Approved:** 2026-12-24 · plan hash `f94fe618bcf8`

## Setup

| State | How to make it | Reset |
|-------|----------------|-------|
| `app` | Build the revision (`npm run build`). Write the transcripts of the check into a new temporary projects folder. Start the app with this folder as `--roots`, a new empty `--config-dir` folder, a free port and `--no-open` | Stop the process that the check started. Delete the temporary folders |
| `cached-start` | A Vitest test that the verifier writes. It gives a cache in a temporary folder to `startIngest`, because the released app does not use the cache | Stop the ingest. Delete the temporary folders and the test |
| `temp-copy` | Copy the checkout of the revision to a temporary folder | Delete the folder |
| `previous-version` | Check out the merge base with `main` in a temporary folder | Remove the checkout and its folder |

_The names `P1`, `W1h`, `L1`, `L2` and `X` are the lines of "Shared test data" in TASKS. Each session in a check has its own session ID; all other values of a named line stay the same. "1M" is 1,000,000 tokens. A token count that an input does not name is 0. A dollar value can differ by 0.000001. "Start the app again" means a new `app` state with new folders. "Wait" means wait for a condition, not for a fixed time._

## T1: Price 1-hour cache writes in each computed cost

_Each session starts with `P1`. Each call uses `claude-opus-5-5`, unless the input names a different model._

### C1.1: A 1-hour write has the same cost on each page

- Verifies: R1.1, R1.4, R1.5, R1.6
- Covers: T1.1, T1.4, T1.5, T1.6
- Needs: `app`
- Input: one session with `P1`, `W1h` (total write 1M, all 1-hour)
- Steps:
  1. Start the app with this session.
  2. Read the session cost and the call cost in Session Detail.
  3. Read the call cost of turn 1 in Turn Inspector.
  4. Read the cost of turn 1 in Session Detail, the cost of the session in the Sessions list, and the total computed cost of the metrics data for the full day 2026-07-14, UTC.
- Expected:
  - R1.1: the computed cost of the call is $8.00
  - R1.4: the computed session cost is $8.00 in Session Detail and in the Sessions list, and the total computed cost of the metrics data is $8.00
  - R1.5: the call cost and the cost of turn 1 in Session Detail are $8.00
  - R1.6: the call cost in Turn Inspector is $8.00

### C1.2: Other durations, and missing or bad durations

- Verifies: R1.2, R1.3, E1.1, E2.1, E2.2, E2.3, E2.4, E2.5, E2.6, E2.7, E1.3, E2.10
- Covers: T1.2, T1.3, T1.13, T1.14, T1.15, T1.16, T1.17, T1.18, T1.19, T1.20, T1.22, T1.23
- Needs: `app`
- Input: twelve sessions, each with `P1` and one call:
  - Session R1.2: total write 1M, 5-minute 1M, 1-hour 0
  - Session R1.3: total write 1M, 5-minute 400,000, 1-hour 600,000
  - Session E1.1: total write 1M, no `cache_creation` object
  - Session E2.1: total write 1M, 5-minute 0, 1-hour 600,000
  - Session E2.2: total write 1M, 5-minute 0, 1-hour 1,500,000
  - Session E2.3: total write 1M, 5-minute 0, 1-hour -500,000
  - Session E2.4: total write 1M, 5-minute absent, 1-hour 600,000
  - Session E2.5: total write 0, 5-minute absent, 1-hour 600,000
  - Session E2.6: total write 1M, 5-minute 800,000, 1-hour 600,000
  - Session E2.7: total write 1M, 5-minute absent, 1-hour the text `"600000"` (a string in the JSON)
  - Session E1.3: total write 1M, 5-minute 400,000, 1-hour absent
  - Session E2.10: total write 1M, 5-minute absent, 1-hour 600,000.5
- Steps:
  1. Start the app with the twelve sessions.
  2. Read the call cost of each session in Session Detail.
- Expected:
  - R1.2: the computed cost is $5.00
  - R1.3: the computed cost is $6.80
  - E1.1: the computed cost is $5.00
  - E2.1: the computed cost is $6.80
  - E2.2: the computed cost is $8.00
  - E2.3: the computed cost is $5.00
  - E2.4: the computed cost is $6.80
  - E2.5: the computed cost is $0, and the call is in the session
  - E2.6: the computed cost is $6.80
  - E2.7: the computed cost is $5.00
  - E1.3: the computed cost is $5.00
  - E2.10: the computed cost is $6.8000015

### C1.3: Custom prices

- Verifies: R1.8, R1.9, R1.12
- Covers: T1.7, T1.8, T1.11
- Needs: `app`
- Input: a custom price for `claude-opus-5-5` (input 3, output 15, cache read 0.30, cache write 1) and two sessions:
  - Session A: one call, total write 1M, 1-hour 1M
  - Session B: one call, total write 1M, 5-minute 1M
- Steps:
  1. Start the app with sessions A and B.
  2. Save the custom price in the settings.
  3. Read the call cost of A and of B.
  4. Read the prices in the settings response, in the price data that the price editor receives, and in the saved settings file of the config folder.
- Expected:
  - R1.8: the computed cost of the call in A is $6.00
  - R1.9: the computed cost of the call in B is $1.00
  - R1.12: in the three places, each price of a model has only input, output, cache read and cache write, and no other price field

### C1.4: Savings values

- Verifies: R1.10, R1.11
- Covers: T1.9, T1.10
- Needs: `app`
- Input: four starts of the app, each with only its own sessions:
  - Start A: one session with one `claude-sonnet-5-6` call, total write 1M, 1-hour 1M
  - Start B: one session with one `claude-opus-5-5` call, cache read 1M, total write 1M, 1-hour 1M
  - Start C: two sessions, each with one `claude-sonnet-5-6` call with total write 1M. One call has 5-minute 400,000 and 1-hour 600,000. The other call has no `cache_creation`
  - Start D: the session of start B with a 1-hour count of 1,500,000
- Steps:
  1. In start A and in start C, read the model-routing savings value for the full day 2026-07-14, UTC.
  2. In start B and in start D, read the cache savings value for the same day.
- Expected:
  - R1.10: the model-routing savings value is $4.00 in start A (all-Opus $8.00 minus own model $4.00), and $5.90 in start C ($3.40 plus $2.50)
  - R1.11: the cache savings value is $3.80 in start B and in start D, and it does not include any part of the 1-hour price

### C1.5: The reported cost of a capture file does not change

- Verifies: R1.13
- Covers: T1.12
- Needs: `app`
- Input: `P1`, `W1h`, and the file `<session>.cost.jsonl` in the same folder, with one record: `cost_delta_usd` 0.42, `cumulative_cost_usd` 0.42, time `2026-07-14T00:00:02.000Z`
- Steps:
  1. Start the app with the two files.
  2. Read the observed session cost in Session Detail.
- Expected:
  - R1.13: the observed session cost is $0.42, the value of the capture file

### C1.6: A model with no price

- Verifies: E6.1, E6.2
- Covers: T1.21
- Needs: `app`
- Input: `P1` and one call on `claude-opus-9-9`, total write 1M, 1-hour 1M
- Steps:
  1. Start the app with this session.
  2. Read the call cost in Session Detail. Confirm that the call is in the session.
  3. Read the list of unpriced models in the price data.
- Expected:
  - E6.1: the computed cost of the call is $0
  - E6.2: the list of unpriced models contains `claude-opus-9-9`

### C1.7: The automatic tests can find the error

- Verifies: N2.1, N2.3
- Covers: T1.1, T1.13
- Needs: `temp-copy`
- Input: the automatic test for T1.1 (line `W1h`) and the automatic test for T1.13 (`claude-opus-5-5`, `cache_creation_input_tokens` 1M, no `cache_creation`)
- Steps:
  1. Read the two tests. Confirm that each one starts from a synthetic transcript line and parses it.
  2. Run the two tests on the revision.
  3. In `temp-copy`, put back the price code of the merge base with `main`. Run the T1.1 test.
  4. In a new `temp-copy`, change the total write in the input of the T1.13 test to 2M. Run the T1.13 test.
- Expected:
  - N2.1: a test that starts from the synthetic line of R1.1 exists and passes on the revision. With the old price code it fails, because the cost is $5.00 and not $8.00
  - N2.3: a test that starts from a synthetic line with no separate durations exists, expects $5.00 and passes on the revision. With a total write of 2M it fails

## T2: Use both write prices in Cache Lab

_Stream `S` is `P1` and three `claude-opus-5-5` calls on 2026-07-14, UTC: `c1` at 10:00 writes 1M 1-hour tokens; `c2` at 10:01 reads 1M cache tokens; `c3` at 10:02 writes 1M 1-hour tokens and has cache read 0. `c3` is the bust. The range of each request is the full day 2026-07-14, UTC, with grain `day`._

### C2.1: Actual cost

- Verifies: R1.7
- Covers: T2.1
- Needs: `app`
- Input: the shipped prices, and two starts of the app, each with only its own sessions:
  - Start A: one session with `P1`, `W1h`
  - Start B: three sessions, each with `P1` and one `claude-opus-5-5` call with total write 1M. The first has 5-minute 400,000 and 1-hour 600,000. The second has no `cache_creation`. The third has 5-minute 0 and 1-hour 1,500,000
- Steps:
  1. Start the app with the session of start A.
  2. Request the Cache Lab data for the range, and read "actual cost".
  3. Start the app again with the sessions of start B, and do step 2 again.
- Expected:
  - R1.7: the "actual cost" value is $8.00 in start A, and $19.80 in start B ($6.80 plus $5.00 plus $8.00)

### C2.2: A range with one 1-hour bust

- Verifies: R2.1, R2.4, R2.5, R2.8
- Covers: T2.2, T2.3
- Needs: `app`
- Input: stream `S`
- Steps:
  1. Start the app with stream `S` only.
  2. Request the Cache Lab data for the range.
  3. Read "Saved by cache", "Lost to busts", "Net" and the number of busts.
  4. Read the loss of the bust event for `c3`.
- Expected:
  - R2.1: the loss of the event for `c3` is $7.80
  - R2.4: "Net" is -$4.00
  - R2.5: "Lost to busts" is $7.80 with 1 bust, and it does not include the first cache write of the session (`c1`)
  - R2.8: "Saved by cache" is $3.80

### C2.3: A 5-minute bust, a mixed bust, and busts with missing or bad durations

- Verifies: R2.2, R2.6, E1.2, E2.8, E2.9
- Covers: T2.4, T2.5, T2.9, T2.10, T2.11
- Needs: `app`
- Input: five sessions in one start of the app. Each one is stream `S` with its own session ID, and the calls have the same IDs in each session (message ID and line `uuid`). Each `c3` has total write 1M:
  - Session A: 5-minute 1M, 1-hour 0
  - Session B: 5-minute 400,000, 1-hour 600,000
  - Session C: no `cache_creation` object
  - Session D: 5-minute 0, 1-hour 1,500,000
  - Session E: 5-minute 800,000, 1-hour 600,000
- Steps:
  1. Start the app with the five sessions only.
  2. Read the loss of the bust event for `c3` of each session in the Cache Lab data.
  3. Read "Lost to busts".
- Expected:
  - R2.2: the loss of the event in A is $4.80
  - R2.6: the loss of the event in B is $6.60, and "Lost to busts" for the five sessions is $30.60
  - E1.2: the loss of the event in C is $4.80
  - E2.8: the loss of the event in D is $7.80
  - E2.9: the loss of the event in E is $6.60

### C2.4: A model with no price

- Verifies: E6.3
- Covers: T2.6
- Needs: `app`
- Input: two sessions in one start of the app:
  - Session A: stream `S`
  - Session B: stream `S`, with each call on model `claude-opus-9-9`
- Steps:
  1. Start the app with sessions A and B only.
  2. Request the Cache Lab data for the range.
  3. Confirm that the bust event for `c3` of each session is in the data, and read the loss of each event.
  4. Read "Lost to busts", "Net", "Saved by cache" and "actual cost".
- Expected:
  - E6.3: the two events for `c3` are present. The loss of the event in B is unavailable (`null`, no value), not $0, and the loss of the event in A is $7.80. "Lost to busts", "Net", "Saved by cache" and "actual cost" are unavailable (`null`), not $0 and not the sum of session A only

### C2.5: A loss is never negative

- Verifies: E10.1
- Covers: T2.7
- Needs: `app`
- Input: stream `S`, and a custom price for `claude-opus-5-5`: input 3, output 15, cache read 10, cache write 1
- Steps:
  1. Start the app with stream `S` only.
  2. Save the custom price in the settings.
  3. Request the Cache Lab data for the range.
  4. Confirm that the bust event for `c3` is in the data, and read its loss.
- Expected:
  - E10.1: the event for `c3` is present, and its loss is $0 (a number, not `null` and not negative)

### C2.6: The loss is limited for each part of a mixed write

- Verifies: E10.2
- Covers: T2.8
- Needs: `app`
- Input: stream `S`, where `c3` has total write 1M, 5-minute 400,000, 1-hour 600,000, and a custom price for `claude-opus-5-5`: input 3, output 15, cache read 2, cache write 1
- Steps:
  1. Start the app with this session only.
  2. Save the custom price in the settings.
  3. Request the Cache Lab data for the range.
  4. Read the loss of the bust event for `c3`.
- Expected:
  - E10.2: the loss of the event is $2.40: $0 for the 5-minute part and $2.40 for the 1-hour part. It is not $2.00, $6.60 or $0

## T3: Use both write prices in the Cache Scorecard waste estimate

_Each session starts with `P1` and has two main-thread calls, one minute apart, with cache read 0. Call 1 sets up the cache. Call 2 writes tokens again and is the waste event. Each call uses `claude-opus-5-5`, unless the input names a different model._

### C3.1: A 1-hour rewrite and a 5-minute rewrite

- Verifies: R2.3, R2.7
- Covers: T3.1, T3.2
- Needs: `app`
- Input: two sessions:
  - Session A: call 1 and call 2 each have total write 1M, 1-hour 1M, 5-minute 0
  - Session B: call 1 and call 2 each have total write 1M, 5-minute 1M, 1-hour 0
- Steps:
  1. Start the app with sessions A and B.
  2. Read the Cache Scorecard of each session.
  3. Find the waste event for call 2. Read its rewritten tokens and its cost estimate.
  4. Start the app again with session A only. Read the data of the Dashboard card "Biggest lever" for the full day 2026-07-14, UTC.
- Expected:
  - R2.3: the event in A has 1M rewritten tokens and a cost estimate of $7.80. The "Biggest lever" data has the same event with the same cost estimate
  - R2.7: the event in B has 1M rewritten tokens and a cost estimate of $4.80

### C3.2: Only a part of a write is rewritten

- Verifies: E7.1, E7.2, E7.3, E7.4
- Covers: T3.3, T3.7, T3.8, T3.9
- Needs: `app`
- Input: four sessions. In each one, call 1 has total write 500,000, 5-minute 500,000, and call 2 has total write 1M:
  - Session A: call 2 has 5-minute 400,000, 1-hour 600,000
  - Session B: call 2 has 5-minute 800,000, 1-hour 600,000
  - Session C: call 2 has 5-minute 0, 1-hour 1,500,000
  - Session D: call 2 has 5-minute 666,667, 1-hour 333,333
- Steps:
  1. Start the app with the four sessions.
  2. Read the Cache Scorecard of each session.
  3. Find the waste event for call 2. Read its rewritten tokens and its cost estimate.
  4. Find the write entry for call 2. Read its rewritten 1-hour tokens.
- Expected:
  - E7.1: the event in A has 500,000 rewritten tokens, of which 300,000 are 1-hour tokens, and a cost estimate of $3.30
  - E7.2: the event in B has 500,000 rewritten tokens, of which 300,000 are 1-hour tokens, and a cost estimate of $3.30
  - E7.3: the event in C has 500,000 rewritten tokens, of which 500,000 are 1-hour tokens, and a cost estimate of $3.90
  - E7.4: the event in D has 500,000 rewritten tokens, of which 166,666.5 are 1-hour tokens (not rounded), and a cost estimate of $2.8999995

### C3.3: A model with no price

- Verifies: E6.3
- Covers: T3.4
- Needs: `app`
- Input: session A of C3.1, with each call on model `claude-opus-9-9`
- Steps:
  1. Start the app with this session.
  2. Read the Cache Scorecard of the session.
  3. Confirm that the waste event for call 2 is in the data. Read its cost estimate and its cost basis.
- Expected:
  - E6.3: the event is present with 1M rewritten tokens. Its cost estimate is unavailable (`null`, no value), not $0, and its cost basis is `unavailable`

### C3.4: The bust rules and the scorecard rules do not change

- Verifies: AC1
- Covers: T3.5
- Input: `server/cache/classifier.test.ts`, `server/scorecard/engine.test.ts`, `server/cache/classifier.ts` and `server/scorecard/engine.ts` of the revision and of the merge base with `main`
- Steps:
  1. Compare the four files with the merge base with `main`.
  2. Run the tests of the two test files on the revision.
- Expected:
  - AC1: the comparison shows no changed line in the two test files and in `server/cache/classifier.ts`, and only added lines (no changed or removed line) in `server/scorecard/engine.ts`. All tests of the two test files pass

### C3.5: The estimate uses the custom prices and is limited for each part

- Verifies: E10.3
- Covers: T3.6
- Needs: `app`
- Input: one session. Call 1 and call 2 each have total write 1M, 5-minute 400,000, 1-hour 600,000. A custom price for `claude-opus-5-5`: input 3, output 15, cache read 2, cache write 1
- Steps:
  1. Start the app with this session.
  2. Save the custom price in the settings.
  3. Read the Cache Scorecard of the session.
  4. Find the waste event for call 2. Read its rewritten tokens and its cost estimate.
- Expected:
  - E10.3: the event has 1M rewritten tokens and a cost estimate of $2.40. It is not $2.00, $6.60 or $0

## T4: Use the final usage of repeated lines in one read

_Each session starts with `P1` and has one call, `msg_r`. "Line A" is `L1` and "line B" is `L2`, with only the values that the input changes. Each transcript is complete before the app starts, so the app reads all its lines in one read._

### C4.1: The final line gives the usage, and the call is counted one time

- Verifies: R3.1, R3.2, R3.3, R3.7, R3.8
- Covers: T4.1, T4.2, T4.8
- Needs: `app`
- Input: one session with `P1`, `L1` (no stop reason, 1 output token, time `2026-07-14T00:00:01.000Z`), `L2` (stop reason, 500 output tokens, time `2026-07-14T00:00:02.000Z`)
- Steps:
  1. Start the app with only this session.
  2. Read the output tokens, the call count and the time of the call in Session Detail.
  3. Read the "Duplicates" count on Data Health.
- Expected:
  - R3.1: the call has 500 output tokens
  - R3.2: the call count is 1
  - R3.3: the "Duplicates" count is 1
  - R3.7: the call does not have 501 output tokens
  - R3.8: the time of the call is `2026-07-14T00:00:01.000Z`, the time of the first line

### C4.2: Which line is final

- Verifies: R3.4, R3.5, R3.6, R3.11, R3.13, E4.1
- Covers: T4.3, T4.4, T4.5, T4.6, T4.7, T4.17
- Needs: `app`
- Input: five sessions, and no other session:
  - Session R3.4: line A has 10 input and 1 output; line B has 20 input and 500 output
  - Session R3.5: line A has 500 output; line B has 200 output
  - Session R3.6: line A has 10 input and 500 output; line B has 20 input and 500 output
  - Session R3.11: line A has 1 output; line B has 500 output; a third line for `msg_r` at `2026-07-14T00:00:03.000Z` has 200 output
  - Session E4.1: line A has no stop reason and 1 output; line B has no stop reason and 300 output
- Steps:
  1. Start the app with the five sessions.
  2. Read the input tokens and the output tokens of each session.
  3. Read the "Duplicates" count on Data Health.
- Expected:
  - R3.4: the call has 20 input tokens
  - R3.5: the call has 500 output tokens
  - R3.6: the call has 20 input tokens
  - R3.11: the call has 500 output tokens
  - R3.13: the "Duplicates" count is 6: 2 for the three lines of session R3.11, and 1 for each of the other four sessions
  - E4.1: the call has 300 output tokens

### C4.3: The tool uses stay those of the first line

- Verifies: R3.9
- Covers: T4.9
- Needs: `app`
- Input: `L1` with `content` `[]`, and `L2` with one `tool_use` block: id `toolu_1`, name `Read`, input `{"file_path":"/repo/a.ts"}`
- Steps:
  1. Start the app with this session.
  2. Read the tool uses of the call in Turn Inspector.
  3. Read the tools of the session in Session Detail.
- Expected:
  - R3.9: the call has no tool uses in the two places, the same as the first line

### C4.4: The cost uses the durations of the final line

- Verifies: R3.10, R3.12
- Covers: T4.10, T4.11
- Needs: `app`
- Input: two sessions:
  - Session A: line A has 1 output, total write 1M, 5-minute 1M, 1-hour 0; line B has 500 output, total write 1M, 5-minute 0, 1-hour 1M
  - Session B: line A has 1 output, total write 1M, 1-hour 1M; line B has 500 output, total write 1M, no `cache_creation`
- Steps:
  1. Start the app with sessions A and B.
  2. Read the call cost of each session in Session Detail.
- Expected:
  - R3.10: the computed cost of the call in A is $8.01
  - R3.12: the computed cost of the call in B is $5.01

### C4.5: Lines with no usage data

- Verifies: E8.1, E8.2, E8.3, E8.4, E8.5
- Covers: T4.12, T4.13, T4.14, T4.15, T4.16
- Needs: `app`
- Input: five sessions:
  - Session E8.1: line A has 500 output; line B has no `message.usage`
  - Session E8.2: line A has 10 input and 0 output; line B has no `message.usage`
  - Session E8.3: line A has no `message.usage`; line B has 500 output
  - Session E8.4: line A and line B have no `message.usage`
  - Session E8.5: line A has a `message.usage` with `input_tokens` 10 and no `output_tokens` field; line B has no `message.usage`
- Steps:
  1. Start the app with the five sessions.
  2. Read the input tokens, the output tokens and the call count of each session.
- Expected:
  - E8.1: the call has 500 output tokens
  - E8.2: the call has 10 input tokens
  - E8.3: the call has 500 output tokens
  - E8.4: the call count is 1, and the call has 0 input and 0 output tokens
  - E8.5: the call has 10 input tokens

### C4.6: The automatic test can find the error

- Verifies: N2.2
- Covers: T4.1
- Needs: `temp-copy`
- Input: the automatic test for T4.1 (lines `L1`, `L2`)
- Steps:
  1. Read the test. Confirm that it starts from synthetic transcript lines and parses them.
  2. Run the test on the revision.
  3. In `temp-copy`, put back the transcript parser of the merge base with `main`. Run the test again.
- Expected:
  - N2.2: a test that starts from the synthetic lines of R3.1 exists and passes on the revision. With the old parser it fails, because the call has 1 output token and not 500

## T5: Use the final usage across reads, files and restarts

_"The call" is `msg_r`. A sub-agent file is `<session ID>/subagents/agent-aa25.jsonl`; its lines have `isSidechain` true and `agentId` `aa25`._

### C5.1: The final line arrives in a later read

- Verifies: E3.1, E3.2, E3.4, E3.5, E3.6, E3.13, E3.14, E3.15, E3.16
- Covers: T5.1, T5.3, T5.4, T5.20, T5.21, T5.23, T5.24
- Needs: `app`
- Input: three sessions, and no other session. "`L2` with a tool" is `L2` with one `tool_use` block: id `toolu_1`, name `Read`, input `{"file_path":"/repo/a.ts"}`:
  - Session A: a file with `P1`, `L1`; then append `L2`
  - Session B: a file with `P1`, `L1`; then append `X`; then append `L2` with a tool and with model `claude-sonnet-5-6`; then append a copy of that line
  - Session C: a file with `P1`, `L1`, and the capture file of C1.5 with an API duration of 5200 ms; then append `L2`
- Steps:
  1. Start the app with the three sessions, and listen to the live update messages.
  2. Read the session cost and the cost of turn 1 of A. Confirm that each one is $0.00002. Read the total computed cost of the metrics data and the "actual cost" of Cache Lab for the full day 2026-07-14, UTC. Confirm that each one is $0.00006.
  3. Append `L2` to A and to C, and wait for the update message of each one.
  4. Read the output tokens, the call count, the session cost and the cost of turn 1 of A.
  5. Read the output tokens of the call and the observed session cost of C.
  6. Append the three lines to B, one at a time. After each append, wait for the update message of B, and then until B has no new message for 2 seconds. Record each message for B.
  7. Read the calls of B in Session Detail and in Turn Inspector.
  8. Read the two values of the day in step 2 again.
- Expected:
  - E3.1: the call in A has 500 output tokens
  - E3.2: the call count of A is 1
  - E3.4: in B, the append of the new call `X` and the append of `L2` each send one "session updated" message, and the two messages are equal
  - E3.5: the computed session cost of A is $0.01
  - E3.6: the computed cost of turn 1 of A is $0.01
  - E3.13: B has the calls `msg_r` and `msg_x`, in this order, with 500 and 7 output tokens. `msg_r` has the time `2026-07-14T00:00:01.000Z` and the model `claude-opus-5-5`, is in turn 1, and has no tool uses
  - E3.14: the total computed cost of the metrics data and the "actual cost" of Cache Lab are each $0.03014 after the appends ($0.01 for `msg_r` in each session, plus $0.00014 for `X`)
  - E3.15: in B, the append of the copy of `L2` sends one "session updated" message that is equal to the other two. B has exactly 3 messages after the start
  - E3.16: the observed session cost of C is $0.42, and its call has 500 output tokens

### C5.2: The first line came from the warm-start cache

- Verifies: E3.3
- Covers: T5.2
- Needs: `cached-start`
- Input: a file with `P1`, `L1`; then append `L2`
- Steps:
  1. Start the ingest with an empty cache, wait until the session is read, and stop the ingest.
  2. Confirm that the cache has a valid entry for the file, with 1 output token for the call.
  3. In this cache entry, change the output tokens of the call from 1 to 3. Do not change the transcript.
  4. Start the ingest again with the same cache, and wait until the session is loaded. Confirm that the call has 3 output tokens. This proves that the call came from the cache.
  5. Append `L2`, and wait for the update.
  6. Read the output tokens of the call.
- Expected:
  - E3.3: the call has 500 output tokens, after it was loaded from the cache with 3 output tokens

### C5.3: An old line is read again after the final line

- Verifies: E5.1
- Covers: T5.5, T5.6
- Needs: `app`
- Input: two sessions, each in its own start of the app:
  - Session A: a main file with `P1`, `L1`, `L2`, and a sub-agent file with the calls `msg_s1` and `msg_s2`, 5 output tokens each; then the sub-agent file with `msg_s1` only
  - Session B: a file with `P1`, `L1`, `L2`; then append a copy of `L1`
- Steps:
  1. Start the app with session A only. Confirm that the call count is 3.
  2. Write the shorter sub-agent file, and wait until the call count is 2.
  3. Read the output tokens of the call in A.
  4. Start the app again with session B only. Confirm that the "Duplicates" count is 1.
  5. Append the copy of `L1`, and wait until the "Duplicates" count is 2.
  6. Read the output tokens of the call in B.
- Expected:
  - E5.1: the call has 500 output tokens in A and in B

### C5.4: A file becomes shorter and is read again from the start

- Verifies: E5.2, E5.3, E5.4, E5.5, E5.6, E9.5
- Covers: T5.7, T5.8, T5.9, T5.25, T5.26, T5.27
- Needs: `app`
- Input: five sessions, and no other session:
  - Session A: a file with `P1`, `L1`, `L2`, `X`; then the file with `P1`, `L1`, `L2`
  - Session B: a file with `P1`, `L1` with 10 input and 500 output, `L2` with 20 input and 500 output, `X`; then the file without `X`
  - Session C: a file with `P1`, `L1`, `L2`; then the file with `P1`, `L1`
  - Session D: a file with `P1`, `X`, `L1`; then the file with `P1`, `L1`; then append `L2`
  - Session E: a main file with `P1`, `L1`, and a sub-agent file with the call `msg_s1` (5 output tokens) and then `L2`; then the sub-agent file with `msg_s1` only
- Steps:
  1. Start the app with the five sessions. Confirm that each of A, B, D and E has 2 calls, that the call `msg_r` in C and in E has 500 output tokens, and that the "Duplicates" count on Data Health is 3.
  2. Write the five shorter files.
  3. Wait until A, B and D have 1 call each, and the output tokens of `msg_r` in C and in E are not 500.
  4. Read the input tokens, the output tokens and the call count of A, B, C and E. Read the "Duplicates" count.
  5. Append `L2` to D, and wait until the "Duplicates" count is 3. Read the output tokens and the call count of D.
- Expected:
  - E5.2: the call in A has 500 output tokens
  - E5.3: the call in B has 20 input tokens
  - E5.4: the call in C has 1 output token
  - E5.5: after the cuts, the "Duplicates" count is 2 (A 1, B 1, C 0, D 0, E 0)
  - E5.6: D has 1 call, and it has 500 output tokens
  - E9.5: the call `msg_r` in E has 1 output token, and E has 2 calls

### C5.5: One call is in two files of a session

- Verifies: E9.1, E9.2, E9.3, E9.4
- Covers: T5.10, T5.19, T5.22
- Needs: `app`
- Input: four sessions. In A, B and D, `L2` has one `tool_use` block, as in C5.1:
  - Session A: a main file with `P1`, `L1`; then the sub-agent file appears with `L2`
  - Session B: a main file with `P1` only, and the sub-agent file with `L2`; then append `L1` to the main file
  - Session C: a main file with `P1` and a line for `msg_r` with 10 input and 0 output; then the sub-agent file appears with a line for `msg_r` that has no `message.usage`
  - Session D: a main file with `P1`, `L1`, and the sub-agent file with `L2`. Both files are complete before the app starts
- Steps:
  1. Start the app with the four sessions, and listen to the live update messages. Wait until the call is in each session.
  2. Add the sub-agent file to A and to C, and append `L1` to the main file of B.
  3. Wait for the update message of A, B and C.
  4. Read the input tokens and the output tokens of the call, and the call count of each session.
  5. Read the "Duplicates" count on Data Health.
  6. Read the time, the tool uses and the thread (main or sub-agent) of the call in A and in B.
- Expected:
  - E9.1: the call has 500 output tokens in A, in B and in D
  - E9.2: the call count of the session is 1 in each of the four sessions, and the "Duplicates" count is 0
  - E9.3: the call in C has 10 input tokens
  - E9.4: the call in A has the time `2026-07-14T00:00:01.000Z`, no tool uses, and is in the main thread. The call in B has the time `2026-07-14T00:00:02.000Z`, one tool use (`Read`), and is a sub-agent call

### C5.6: An upgrade with an old cache entry

- Verifies: R4.1, R4.2, R4.3
- Covers: T5.11, T5.12
- Needs: `previous-version`, `cached-start`
- Input: a file with `P1`, `L1` and `L2`, where `L2` also has a total write of 1M, 5-minute 0, 1-hour 1M; and the cache entry that the previous version writes for this file: header `version` 3, the call with 1 output token, `duplicateCount` 1
- Steps:
  1. Run the ingest of the previous version on the file with an empty cache, wait until the entry is saved, and stop the ingest.
  2. Confirm that the entry has version 3, 1 output token for the call, and a duplicate count of 1.
  3. Start the ingest of the new version with the same unchanged file and the same cache. Do not delete a file and do not change a setting.
  4. Read the output tokens and the computed cost of the call, and stop the ingest.
  5. Start the ingest of the new version again, with the same unchanged file and the same cache.
  6. Read the output tokens and the computed cost of the call.
- Expected:
  - R4.1: after the first start of the new version, the call has 500 output tokens and a computed cost of $8.01
  - R4.2: the first start gives this result with no user action: no cache file was deleted and no setting was changed
  - R4.3: after the second start of the new version, the call has 500 output tokens and a computed cost of $8.01

### C5.7: The final line arrives in a later read, with other usage values

- Verifies: E3.7, E3.8, E3.9, E3.10, E3.11, E3.12
- Covers: T5.13, T5.14, T5.15, T5.16, T5.17, T5.18
- Needs: `app`
- Input: six sessions. Each one has a file with `P1` and one line for `msg_r`; then more lines for `msg_r` are appended:
  - Session A: 1 output, total write 1M, 5-minute 1M, 1-hour 0; then append 500 output, total write 1M, 5-minute 0, 1-hour 1M
  - Session B: 10 input, 500 output; then append 20 input, 500 output
  - Session C: 1 output; then append two lines in one write, the first with 500 output, the second with 200 output
  - Session D: no stop reason, 1 output; then append a line with no stop reason and 300 output
  - Session E: no `message.usage`; then append 500 output
  - Session F: 10 input, 0 output; then append a line with no `message.usage`
- Steps:
  1. Start the app with the six sessions, and listen to the live update messages. Wait until the call is in each session.
  2. Append the lines to each session, and wait for the update message of each session.
  3. Read the input tokens, the output tokens and the cost of the call in each session. Confirm that each session has 1 call.
- Expected:
  - E3.7: the computed cost of the call in A is $8.01
  - E3.8: the call in B has 20 input tokens
  - E3.9: the call in C has 500 output tokens
  - E3.10: the call in D has 300 output tokens
  - E3.11: the call in E has 500 output tokens
  - E3.12: the call in F has 10 input tokens

### C5.8: A restart after a later read or after a cut

- Verifies: E3.17, E5.7
- Covers: T5.28, T5.29
- Needs: `cached-start`
- Input: three sessions:
  - Session A: a file with `P1`, `L1`; then append `L2`
  - Session B: a file with `P1`, `L1`, `L2`; then the file with `P1`, `L1`, after the ingest stops
  - Session C: a file with `P1`, `L1`, `L2`; then the file with `P1`, `L1`, before the ingest stops
- Steps:
  1. Start the ingest with an empty cache, and wait until the three sessions are read. Confirm that the cache has an entry for each file.
  2. Append `L2` to A, and write the shorter file of C. Wait until the call has 500 output tokens in A and 1 output token in C.
  3. Stop the ingest. Write the shorter file of B.
  4. Start the ingest again with the same cache, and wait until the three sessions are loaded.
  5. Read the output tokens of the call and the call count of each session.
- Expected:
  - E3.17: A has 1 call, and it has 500 output tokens
  - E5.7: the call has 1 output token in B and in C

## T6: Name the 5-minute price in Settings

### C6.1: The price editor names the 5-minute price

- Verifies: R5.1, R5.2
- Covers: T6.1, T6.2
- Needs: `app`
- Input: the shipped prices, with the `claude-opus-5-5` row: input 4, output 20, cache read 0.20, cache write 5; and two sessions:
  - Session A: `P1` and one call on `claude-opus-9-9` (a model with no price)
  - Session B: `P1` and one `claude-opus-5-5` call, total write 1M, 5-minute 1M, 1-hour 0
- Steps:
  1. Start the app with sessions A and B, and open the Settings page in a browser.
  2. Find the rows of `claude-opus-5-5` and of `claude-opus-9-9` in the price editor.
  3. Read the labels, the number of price inputs of each row, and the value of the cache-write input of `claude-opus-5-5`.
  4. Look for an input for a 1-hour price, and for the label "Cache write" with no duration, in the full price editor.
  5. In the row of `claude-opus-5-5`, enter Input 3, Output 15, Cache read 0.30 and Cache write (5m) 1. Save, and load the page again.
  6. Read the cache-write input of `claude-opus-5-5`, and the call cost of session B in Session Detail.
- Expected:
  - R5.1: the exact label "Cache write (5m)" is visible for the cache-write price, and the input with this label has the value 5. The cache-write input of each row has this label, and no label is "Cache write" alone. After the save, the input with this label has the value 1, and the call in B costs $1.00
  - R5.2: each row has exactly four price inputs (Input, Output, Cache read, Cache write (5m)), and the price editor has no input for a 1-hour price

## T7: Update the architecture document and run all checks

### C7.1: The architecture document has the two rules

- Verifies: N3.1, N3.2
- Covers: T7.1, T7.2
- Input: `docs/claude-lens-architecture.md` of the revision
- Steps:
  1. Read §5.4, about a repeated message ID.
  2. Read the text about cache durations.
- Expected:
  - N3.1: Pass if it says three things: the usage comes from the line with the highest output count, the later line wins with an equal count, and all other values of the call come from its first line. Fail if one of the three is missing, or if it only says that calls are deduplicated, such as "Dedupe by message.id"
  - N3.2: Pass if it says three things: a 1-hour write costs 2× the input price of the model, this price is calculated and is not a saved price, and all other writes use the cache-write price. Fail if one of the three is missing, or if it only says that the durations exist or have different prices

### C7.2: All automatic checks pass, and no existing test is weaker

- Verifies: N1.1, N1.2, N1.3
- Covers: T7.3, T7.4, T7.5
- Input: the final revision, with T1 to T7 complete, and the merge base with `main`
- Steps:
  1. Run `npm run verify`.
  2. Run `npm run test:e2e`.
  3. Compare each test file (`*.test.ts`, `*.test.tsx`, `*.cy.ts`) with the merge base with `main`. Read each removed or changed line.
- Expected:
  - N1.1: `npm run verify` ends with exit code 0
  - N1.2: `npm run test:e2e` ends with exit code 0
  - N1.3: Pass if no existing test is removed, skipped or made weaker compared with the merge base with `main`, and each changed expected value follows from a criterion of this document, such as the label "Cache write (5m)". Fail if a test is removed or skipped, or if an expected value changed only to make the test pass

## Challenge log

| #   | Source | Check | Wrong code that passes, or gap | Resolution |
|-----|--------|-------|--------------------------------|------------|
| 1   | R3     | C5.5  | The REQ rule and the T5 scope disagreed on "Duplicates" for one call in two files, and no check read the count. Code that adds 1 for the second file passes | corrected C5.5, and the "Duplicates" rule in the REQ: only a later line in the same file adds 1 |
| 2   | R2     | C3.4  | C3.4 compared only two test files. A changed bust rule or rewrite rule in a case that those tests do not have passes | corrected AC1, T3.5 and C3.4: `classifier.ts` has no changed line, and `engine.ts` has only added lines |
| 3   | E6     | C2.4  | The REQ said that a cost is $0 for a model with no price, but Cache Lab shows "unavailable". No check read "actual cost", so code that shows $0 there passes | corrected C2.4, and the REQ rule for a model with no price: Cache Lab shows "unavailable", not $0 |
| 4   | E6     | C2.4  | All busts in C2.4 had no price. Code that adds only the busts with a price passes | corrected C2.4: one session with a price and one with no price in the same range |
| 5   | R2     | C2.2, C2.3, C3.1, C3.2 | The loss checks use shipped prices. Code with a 1-hour price of 1.6 × the 5-minute price, or code that ignores the custom prices, passes | added C2.6 and C3.5, with E10.2 and E10.3 |
| 6   | E10    | C2.5  | C2.5 passes with the old price code, and with code that adds the two parts before it limits the loss. The Cache Scorecard had no such check | added C2.6 and C3.5, with E10.2 and E10.3 |
| 7   | R2     | C2.3  | Missing or bad durations were tested only on the call cost. A loss that uses the raw durations, or their ratio without the limit, passes | corrected C2.3, with E1.2, E2.8 and E2.9 |
| 8   | R2     | C2.3  | Each version had its own start of the app. Code that finds the durations by call ID only, and not by session and call ID, passes | corrected C2.3: all sessions are in one start and have the same call IDs |
| 9   | E7     | C3.2  | C3.2 had good durations and a whole-number result. Raw durations or a rounded 1-hour part passes | corrected C3.2, with E7.2, E7.3 and E7.4 |
| 10  | R1     | C1.4  | The savings values were tested only with all-1-hour writes. A savings formula that prices the full write as 1-hour, or that does not limit the count, passes | corrected C1.4: starts C and D |
| 11  | R1     | C2.1  | "Actual cost" in Cache Lab was tested only with one all-1-hour write. Wrong results for mixed, missing or too-high durations pass | corrected C2.1: start B |
| 12  | R1     | C1.1  | No check read the turn cost, the Sessions list or the metrics total for a 1-hour write | corrected C1.1: it reads the three values |
| 13  | E1     | C1.2  | Code that calculates a missing 1-hour count as the total minus the 5-minute count passes | corrected C1.2, with E1.3 |
| 14  | E2     | C1.2  | The REQ says that a fraction is used as it is, and no check had a fraction. Code that accepts only whole numbers passes | corrected C1.2, with E2.10 |
| 15  | R3     | C5.1  | In a later read, only the output count was tested. A store that updates only the output count, or that uses a different rule than the parser for a tie, a missing stop reason or missing usage, passes | added C5.7, with E3.7 to E3.12 |
| 16  | E9     | C5.5  | A line with no usage data in the second file can replace good usage. No check had both files before the start | corrected C5.5: sessions C and D, with E9.3 |
| 17  | R1     | C1.5  | A usage update can remove or change the reported cost of a capture file. C1.5 has no later read | corrected C5.1: session C, with E3.16 |
| 18  | R3     | C5.5  | The time and the tool uses were tested only in one read. A store that replaces the full call with the line of the second file passes | corrected C5.5, with E9.4 |
| 19  | R3     | C5.1  | A store that updates the last call, moves the call to the end, or replaces its time, model or tools in a later read passes | corrected C5.1: session B, with E3.13 |
| 20  | R3     | C5.1  | Only the session cost and the turn cost were read after a later read. A metrics total or a Cache Lab value that stays old passes | corrected C5.1, with E3.14 |
| 21  | R3     | C5.1  | Code that sends the update message only when the usage changes, or that sends it two times, passes | corrected C5.1: session B, with E3.15 |
| 22  | R3     | C4.1, C5.4 | No check had the "Duplicates" count for three lines or after a cut. Code that adds the old count again after a cut passes | corrected C4.2 and C5.4, with R3.13 and E5.5 |
| 23  | E8     | C4.5  | Code that drops a call with no usage data on any line passes | corrected C4.5, with E8.4 |
| 24  | E8     | C4.5  | Code that treats a usage record with no output count as "no usage data" passes | corrected C4.5, with E8.5 |
| 25  | E5     | C5.4  | The store finds a call by its saved position. Code that keeps an old position after a cut updates the wrong call, and passes | corrected C5.4: session D, with E5.6 |
| 26  | E9     | C5.5  | The final line was in the sub-agent file, and that file is cut. Code that keeps the old final usage passes | corrected C5.4: session E, with E9.5 |
| 27  | R4     | C5.6  | Only the output count was read after an upgrade. A wrong cost after the first or the second start passes | corrected C5.6: it reads the cost |
| 28  | E3     | C5.2  | The check did not prove that the call came from the cache. A new version that never uses the cache passes | corrected C5.2: the cache entry has a different output count |
| 29  | E3     | C5.2  | No check started again after a later read. A cache entry with the partial count can come back | added C5.8, with E3.17 |
| 30  | E5     | C5.4  | The REQ says "also after a restart" for a cut file, and no check had a restart. A cache entry with the lost final usage can come back | added C5.8, with E5.7 |
| 31  | R2     | C3.1  | The Dashboard card "Biggest lever" shows the same waste estimate, and no check read it | corrected C3.1: it reads the card data |
| 32  | R5     | C6.1  | Only the row of `claude-opus-5-5` was read. A row of a model with no price that keeps the old label passes | corrected C6.1: it reads each row |
| 33  | R5     | C6.1, C1.3 | No check saved a price on the page. An input with the new label that saves to a wrong field passes | corrected C6.1: it saves the prices and reads them again |
| 34  | N1     | C7.2  | A deleted, skipped or weaker test does not change the exit code of the two commands | corrected C7.2, with N1.3 |
| 35  | N3     | C7.1  | A text that does not give the rule for an equal count, for the other values, or for the other writes passes | corrected N3.1 and N3.2 |
| 36  | R1     | C1.1  | One of the price formulas keeps the 5-minute price for a 1-hour write | covered by C1.4 (also C2.1) |
| 37  | R1     | C1.3  | The session cost stays old after the user saves a price | covered by C7.2: the existing test `server/routes/pricing-propagation.test.ts` finds it |
| 38  | R1     | C1.3  | The 1-hour price is 1.6 × the 5-minute price in the call cost | covered by C1.3 |
| 39  | R2     | C3.4  | AC1 and E7.1 can conflict if `engine.test.ts` compares a full entry. It does not: its tests of an entry permit more fields | covered by C3.4 |
| 40  | R3     | C4.1  | The last line always wins, the counts are added, or the first line wins with an equal count | covered by C4.2 (later reads: C5.7) |
| 41  | R4     | C5.6  | The new version accepts a version 3 cache entry, or saves a partial count at the first start | covered by C5.6 |
| 42  | N2     | —     | No gap found. The tests must start from transcript lines and must fail with the old error | covered by C1.7 (also C4.6) |
| 43  | E5     | C5.3  | An old line that is read again brings back the partial count | covered by C5.3 |
| 44  | E4     | C4.2  | The rule needs a stop reason, and keeps the first line if no line has one | covered by C4.2 (later reads: C5.7) |
| 45  | R2     | C3.4  | C3.4 runs in T3, and T4 or T5 can break AC1 later | covered by C3.4: the gate runs each check again on `HEAD` |
