# QA Results: Correct the computed cost (issue #155, Part 1)

> **Task checks:** [QA-155-use-builtin-cost-data.md](./QA-155-use-builtin-cost-data.md)
> **Issue:** #155

_The file is created on the first run. Each later run adds a new section at the end. Never change or remove an earlier section._

## Run a-0001 · station A · commit 0007f83 · stopped

> **Date:** 2026-12-24 · **Environment:** local · http://127.0.0.1:4571
> **Evidence:** `.qa-evidence/a-0001/` _(local, not in git)_

_The steps are in [QA-BINDINGS-155-use-builtin-cost-data.md](./QA-BINDINGS-155-use-builtin-cost-data.md). In the evidence folder: `steps.log` has the output and the exit code of each `[bash]` step other than the `curl` steps, also for the controls. `http/` has each response. `control-<name>.diff` has the change of each control._

| Row | Evidence | Status |
|-----|----------|--------|
| C1.1 / R1.1 | Step 5 on `http/C1.1-detail.json`: 1 call, `timeline[0].cost` = 8. Control: with the 5-minute price for 1-hour writes, step 5 printed `FAIL … = 5, expected 8`, exit 1 | PASS |
| C1.1 / R1.4 | Steps 6 to 8: `header.costComputed` = 8, Sessions list `items[0].costComputed` = 8, metrics total of the day = 8. Control: with totals that ignore the 1-hour count, steps 6, 7 and 8 each printed 5, exit 1. Step 5 still exited 0 | PASS |
| C1.1 / R1.5 | Steps 9 and 10: `timeline[0].cost` = 8, `turns[0].cost` = 8 for turn 1. Control: with a Session Detail route that ignores the 1-hour count, steps 9 and 10 each printed 5, exit 1. Step 6 still exited 0 | PASS |
| C1.1 / R1.6 | Step 11 on `http/C1.1-turn.json`: only call `msg_w`, cost = 8. Control: with a Turn Inspector route that ignores the 1-hour count, step 11 printed 5, exit 1. Step 5 still exited 0 | PASS |
| C1.2 / R1.2 | Step 3 on `http/C1.2-R1.2.json`: 1 call, `timeline[0].cost` = 5. Control: with all writes at the 1-hour price, step 3 printed 8, exit 1 | PASS |
| C1.2 / R1.3 | Step 4 on `http/C1.2-R1.3.json`: 1 call, `timeline[0].cost` = 6.8. Control: with a mixed write completely at the 1-hour price, step 4 printed 8, exit 1 | PASS |
| C1.2 / E1.1 | Step 5 on `http/C1.2-E1.1.json`: 1 call, `timeline[0].cost` = 5. Control: with a write with no durations as 1-hour, step 5 printed 8, exit 1 | PASS |
| C1.2 / E2.1 | Step 6 on `http/C1.2-E2.1.json`: 1 call, `timeline[0].cost` = 6.8. Control: with the 5-minute count and not the remainder, step 6 printed 4.8, exit 1 | PASS |
| C1.2 / E2.2 | Step 7 on `http/C1.2-E2.2.json`: 1 call, `timeline[0].cost` = 8. Control: with no upper limit, step 7 printed 9.5, exit 1 | PASS |
| C1.2 / E2.3 | Step 8 on `http/C1.2-E2.3.json`: 1 call, `timeline[0].cost` = 5. Control: with no lower limit, step 8 printed 3.5, exit 1 | PASS |
| C1.2 / E2.4 | Step 9 on `http/C1.2-E2.4.json`: 1 call, `timeline[0].cost` = 6.8. Control: with a 1-hour count ignored when the 5-minute count is absent, step 9 printed 5, exit 1 | PASS |
| C1.2 / E2.5 | Step 10 on `http/C1.2-E2.5.json`: 1 call, `timeline[0].cost` = 0. Control: with no upper limit (control `E2.2`), step 10 printed 1.8, exit 1 | PASS |
| C1.2 / E2.6 | Step 11 on `http/C1.2-E2.6.json`: 1 call, `timeline[0].cost` = 6.8. Control: with the 5-minute count and not the remainder (control `E2.1`), step 11 printed 8.8, exit 1 | PASS |
| C1.2 / E2.7 | Step 12 on `http/C1.2-E2.7.json`: 1 call, `timeline[0].cost` = 5. Control: with a parser that changes the text to a number, step 12 printed 6.8, exit 1 | PASS |
| C1.2 / E1.3 | Step 13 on `http/C1.2-E1.3.json`: 1 call, `timeline[0].cost` = 5. Control: with an absent 1-hour count calculated from the 5-minute count, step 13 printed 6.8, exit 1 | PASS |
| C1.2 / E2.10 | Step 14 on `http/C1.2-E2.10.json`: 1 call, `timeline[0].cost` = 6.800002 (expected 6.8000015, difference 0.0000005). Control: with a rounded 1-hour count, step 14 printed 6.800003, exit 1 | PASS |
| C1.3 / R1.8 | Step 6 on `http/C1.3-A.json`: 1 call, cost = 6. Control: with the 1-hour price from the cache-write price, step 6 printed 1.6, exit 1 | PASS |
| C1.3 / R1.9 | Step 7 on `http/C1.3-B.json`: 1 call, cost = 1. Control: with the 5-minute price from the input price, step 7 printed 3.75, exit 1 | PASS |
| C1.3 / R1.12 | Steps 8 to 10: in `/api/config`, in each row of `/api/pricing` and in the saved `config.json`, each price has only `input`, `output`, `cacheRead`, `cacheCreate`. Control: with a save that adds `cacheCreate1h`, steps 8, 9 and 10 each printed `FAIL`, exit 1 | PASS |
| C1.4 / R1.10 | Step 7: start A savings = 4, own model = 4. Step 8: start C savings = 5.9. Control: with the 5-minute price in the all-Opus price, step 7 printed 1 and step 8 printed 4.1, exit 1 | PASS |
| C1.4 / R1.11 | Steps 15 and 16: start B = 3.8000000000000007, start D = 3.8000000000000007. Control: with the 5-minute price in the no-cache price, steps 15 and 16 each printed 0.8000000000000007, exit 1 | PASS |
| C1.5 / R1.13 | Step 3 on `http/C1.5-detail.json`: `header.costObserved` = 0.42. Control: with the computed cost as the observed cost, step 3 printed 8, exit 1 | PASS |
| C1.6 / E6.1 | Step 3 on `http/C1.6-detail.json`: 1 call on `claude-opus-9-9`, cost = 0. Control: with the Opus price for a model with no price, step 3 printed 8, exit 1. Step 4 still exited 0 | PASS |
| C1.6 / E6.2 | Step 4 on `http/C1.6-pricing.json`: `unpricedModels` contains `claude-opus-9-9`. Control: with an empty list, step 4 printed `false`, exit 1. Step 3 still exited 0 | PASS |
| C1.7 / N2.1 | Step 1 printed the test and its synthetic line. Step 2: with a parser that loses the total write, the test fails. Step 4: the test passes on the revision. Step 6: with the old price code it fails with `expected 5 to be close to 8`. Control: with a test that only checks a cost above 0, step 4 exited 0 and step 6 exited 1: the test passed with the old price code | PASS |
| C1.7 / N2.3 | Step 1: the line has no `cache_creation`. Step 7: the test passes on the revision. Step 9: with a total write of 2M it fails with `expected 10 to be close to 5`. Control: with a test that only checks a cost above 0, step 7 exited 0 and step 9 exited 1: the test passed with 2M | PASS |

**Run notes**

- Environment check: passed. `env-check` found `.env.qa.local`, and no check needs a value from it. `git rev-parse HEAD` gave `0007f83`, no tracked file was changed, and `npm run build` ran in this checkout before each start. P0 to P3 passed.
- No check of T1 has a browser step, so there is no browser daemon, no marker and no video.
- The app of each check ran with `HOME` set to a temporary folder. Reason: the app reads `~/.claude/cost-log.jsonl` also when `--roots` is given (`server/ingest/discovery.ts:195`, `:218`), and Verification Access says that a check never reads `~/.claude`.
- A `day` bucket of the metrics data uses the local time zone of the server. On this machine, the full UTC day 2026-07-14 gives two `day` buckets. The bindings use one `month` bucket with the range of the UTC day.
- For the controls, only the steps that the row needs ran. The `curl` steps of several control apps ran in one shell call.
- Before the checks, one probe start of the app showed the shape of the responses. Its files are in `probe/`. No row uses them.
- Each control app stopped, and each worktree and temporary folder was removed.
