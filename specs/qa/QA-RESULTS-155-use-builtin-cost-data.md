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

## Run a-0002 · station A · commit a7b1118 · complete

> **Date:** 2026-12-24 · **Environment:** local · http://127.0.0.1:4571
> **Evidence:** `.qa-evidence/a-0002/` _(local, not in git)_
> **Video:** manifest `.qa-evidence/a-0002/videos/2026-12-24_11-26-02-223-95574/stop.json` · full `.qa-evidence/a-0002/videos/2026-12-24_11-26-02-223-95574/default/page@d2787362594845dc959709cea43e3998.webm` · clips `.qa-evidence/a-0002/videos/2026-12-24_11-26-02-223-95574/default/clips/C1.1-a-1-hour-write-has-the-same-cost-on-each-page.mp4`, `.qa-evidence/a-0002/videos/2026-12-24_11-26-02-223-95574/default/clips/C1.5-the-reported-cost-of-a-capture-file-does-not-change.mp4`, `.qa-evidence/a-0002/videos/2026-12-24_11-26-02-223-95574/default/clips/C1.5-the-reported-cost-of-a-capture-file-does-not-change-2.mp4`, `.qa-evidence/a-0002/videos/2026-12-24_11-26-02-223-95574/default/clips/C1.6-a-model-with-no-price.mp4`

_The steps are in [QA-BINDINGS-155-use-builtin-cost-data.md](./QA-BINDINGS-155-use-builtin-cost-data.md). In the evidence folder: `steps.log` has the output and the exit code of each step other than the `curl` steps, also for the controls. `http/` has each response. `control-<name>.diff` has the change of each control. A "page control" changes only the client. The product files of a7b1118 are the same as those of 0007f83._

| Row | Evidence | Status |
|-----|----------|--------|
| C1.1 / R1.1 | Step 5: 1 call, `timeline[0].cost` = 8. Steps 7 to 10, Session Detail page: one visible bar, title `Call 1 · 2026-07-14T00:00:01.000Z · $8.00 · turn 1`, visible "Peak" `$8.00`. Control `R1.1`: step 5 printed 5, exit 1. Page control `page-R1.1`: steps 8 and 10 read `$5.00`, exit 1. Step 5 still exited 0 | PASS |
| C1.1 / R1.4 | Step 11: `header.costComputed` = 8. Steps 12 and 13: visible "Cost (computed)" `$8.00`. Step 14: Sessions list `items[0].costComputed` = 8. Steps 16 to 18: visible column "Cost" `$8.00`. Step 19: metrics total of the day = 8. Control `R1.4`: steps 11, 14 and 19 each printed 5, exit 1. Page control `page-R1.4`: steps 13 and 18 each read `$5.00`, exit 1. Steps 11, 14 and 19 still exited 0 | PASS |
| C1.1 / R1.5 | Step 20: `timeline[0].cost` = 8. Steps 23 and 24: bar of call 1 with `$8.00`. Step 21: only turn 1, cost = 8. Steps 25 to 29: visible `$8.00` for turn 1 in the turn table and in "Per-turn cost". Control `R1.5`: steps 20 and 21 each printed 5, exit 1. Page control `page-R1.5`: steps 27 and 29 each read `$5.00`, exit 1, and step 21 still exited 0. Page control `page-R1.1`: step 24 read `$5.00`, exit 1, and step 20 still exited 0 | PASS |
| C1.1 / R1.6 | Step 30: Turn Inspector data has only the call `msg_w`, cost = 8. Steps 32 to 34, Turn Inspector page: one visible call, visible turn cost `$8.00`. The page shows no cost for one call (see the run notes). Control `R1.6`: step 30 printed 5, exit 1. Page control `page-R1.6`: step 34 read `$5.00`, exit 1. Step 30 still exited 0 | PASS |
| C1.2 / R1.2 | Step 3 on `http/C1.2-R1.2.json`: 1 call, `timeline[0].cost` = 5. Control: ran in a-0001 | PASS |
| C1.2 / R1.3 | Step 4 on `http/C1.2-R1.3.json`: 1 call, `timeline[0].cost` = 6.8. Control: ran in a-0001 | PASS |
| C1.2 / E1.1 | Step 5 on `http/C1.2-E1.1.json`: 1 call, `timeline[0].cost` = 5. Control: ran in a-0001 | PASS |
| C1.2 / E2.1 | Step 6 on `http/C1.2-E2.1.json`: 1 call, `timeline[0].cost` = 6.8. Control: ran in a-0001 | PASS |
| C1.2 / E2.2 | Step 7 on `http/C1.2-E2.2.json`: 1 call, `timeline[0].cost` = 8. Control: ran in a-0001 | PASS |
| C1.2 / E2.3 | Step 8 on `http/C1.2-E2.3.json`: 1 call, `timeline[0].cost` = 5. Control: ran in a-0001 | PASS |
| C1.2 / E2.4 | Step 9 on `http/C1.2-E2.4.json`: 1 call, `timeline[0].cost` = 6.8. Control: ran in a-0001 | PASS |
| C1.2 / E2.5 | Step 10 on `http/C1.2-E2.5.json`: 1 call, `timeline[0].cost` = 0. Control: ran in a-0001 | PASS |
| C1.2 / E2.6 | Step 11 on `http/C1.2-E2.6.json`: 1 call, `timeline[0].cost` = 6.8. Control: ran in a-0001 | PASS |
| C1.2 / E2.7 | Step 12 on `http/C1.2-E2.7.json`: 1 call, `timeline[0].cost` = 5. Control: ran in a-0001 | PASS |
| C1.2 / E1.3 | Step 13 on `http/C1.2-E1.3.json`: 1 call, `timeline[0].cost` = 5. Control: ran in a-0001 | PASS |
| C1.2 / E2.10 | Step 14 on `http/C1.2-E2.10.json`: 1 call, `timeline[0].cost` = 6.800002 (expected 6.8000015, difference 0.0000005). Control: ran in a-0001 | PASS |
| C1.3 / R1.8 | Step 6 on `http/C1.3-A.json`: 1 call, cost = 6. Control: ran in a-0001 | PASS |
| C1.3 / R1.9 | Step 7 on `http/C1.3-B.json`: 1 call, cost = 1. Control: ran in a-0001 | PASS |
| C1.3 / R1.12 | Steps 8 to 10: in `/api/config`, in each row of `/api/pricing` and in the saved `config.json`, each price has only `input`, `output`, `cacheRead`, `cacheCreate`. Control: ran in a-0001 | PASS |
| C1.4 / R1.10 | Step 7: start A savings = 4, own model = 4. Step 8: start C savings = 5.9. Control: ran in a-0001 | PASS |
| C1.4 / R1.11 | Steps 15 and 16: start B = 3.8000000000000007, start D = 3.8000000000000007. Control: ran in a-0001 | PASS |
| C1.5 / R1.13 | Step 3: `header.costObserved` = 0.42. Step 5, Session Detail page: visible `$ observed`. Step 6: the page has no element with the amount of the observed cost (see the run notes). Steps 8 to 10, Sessions list page: visible column "Obs $" `$0.42`. Control `R1.13`: step 3 printed 8, exit 1. Page control `page-R1.13`: step 5 did not find `$ observed` and step 10 read `$8.00`, exit 1. Step 3 still exited 0 | PASS |
| C1.6 / E6.1 | Step 3: 1 call on `claude-opus-9-9`, cost = 0. Steps 5 to 9, Session Detail page: visible model and 1 call. The bar of call 1 has the height 0. Its text and the visible "Peak" are `<$0.01`, the text of this page for 0 (see the run notes). Control `E6.1`: step 3 printed 8, exit 1. Step 10 still exited 0. Page control `page-E6.1` (0.005 more): step 7 found no bar with the height 0, exit 1. Page control `page-E6.1-opus`: step 7 failed in the same way and step 9 read `$8.00`, exit 1. Step 3 still exited 0 | PASS |
| C1.6 / E6.2 | Step 10 on `http/C1.6-pricing.json`: `unpricedModels` contains `claude-opus-9-9`. Control `E6.2`: step 10 printed `false`, exit 1. Step 3 still exited 0 | PASS |
| C1.7 / N2.1 | Step 1 printed the helper and the two tests, each to its own file. Step 3: the test passes on the revision. Step 5: the parser got one line, `claude-opus-5-5`, total 1M, 5-minute 0, 1-hour 1M, and the test priced its call: 8. Step 7, with a parser that loses the 1-hour count: `expected 5 to be close to 8`. Step 9, with the old price code: `expected 5 to be close to 8`. Controls: `N2.1` (only a cost above 0): steps 7 and 9 exit 1. `N2.1-own` (prices its own count): step 7 exit 1. `N2.1-model` (a different model in the line): step 5 exit 1. In each control, step 3 exited 0 | PASS |
| C1.7 / N2.3 | Step 10: the test passes on the revision. Step 12: the parser got one line, `claude-opus-5-5`, total 1M, with no `cache_creation`, and the test priced its call: 5. Step 14, with a parser that loses the total write: `expected +0 to be close to 5`. Step 16, with 2M in the line: `expected 10 to be close to 5`. Controls: `N2.3` (only a cost above 0): step 16 exit 1. `N2.3-line` (the helper adds `cache_creation`): step 12 exit 1. `N2.3-own` (prices its own total): steps 14 and 16 exit 1. In each control, step 10 exited 0 | PASS |

**Run notes**

- Environment check: passed. The driver copies are the same as those of the skill. `env-check` read `.env.qa.local`, and no check needs a value from it. `git rev-parse HEAD` gave `a7b1118`, no tracked file outside `specs/` was changed, and `npm run build` ran in this checkout before each start. P0 to P3 passed.
- C1.1, C1.5, C1.6 and C1.7 were bound again after their audit. C1.2, C1.3 and C1.4 are frozen and ran with no change. Their controls ran in a-0001, at their first `PASS`.
- Shared `## Run setup` section: three helpers were added (`qa_test_text`, `qa_record`, `qa_recorded`), a paragraph about browser steps, and the text about controls was extended. No existing helper was changed.
- C1.5 ran two times. In the first run, step 6 failed because its new selector also matched the label "Context (observed)", which is not a cost. This was an error in the new binding, not in the product. The step was corrected before the audit, and the full check ran again, after C1.6. The row uses the second run. The video has two parts with the ID C1.5.
- After the runs, the `Guard:` text of C1.5 step 6 got a few more words. No command changed.
- Turn Inspector does not show the cost of one call: a call has only its name, tool, and time or tokens (`client/src/pages/turn-inspector/Waterfall.tsx:100` to `:126`). The only cost on this page is the cost of the turn (`client/src/pages/turn-inspector/TurnSummary.tsx:47`). Step 30 of C1.1 has the call cost from the data.
- The Session Detail page does not show the amount of the observed cost (`client/src/pages/session-detail/Header.tsx:69` to `:85`). It shows only `$ observed` and "Drift". Step 3 of C1.5 has the amount from the data. The Sessions list page shows the amount (`client/src/pages/sessions/SessionBrowser.tsx:128`).
- The Session Detail page writes `<$0.01` for a cost of 0 (`client/src/pages/session-detail/format.ts:9`).
- Suggestion, a product error that is not in the diff of T1 and not in a check: in C1.5, "Drift (computed vs observed)" shows `<$0.01`, but the difference is -$7.58. `formatCost` writes `<$0.01` for each negative value (`client/src/pages/session-detail/format.ts:9`). Screenshot: `.qa-evidence/a-0002/screens/C1.5-session-detail.png`.
- For the controls, only the steps that the row needs ran. The `curl` steps of several control apps ran in one shell call. The page controls used a second driver with no window. Its videos are in `videos-controls/`.
- Before the bindings were written, a probe ran the new helpers. Its files are in `probe/`. No row uses them.
- Each control app stopped, and each worktree and temporary folder was removed.
- Clips: C1.5: narration 5.4s is longer than the clip 2.885s — the end is cut. C1.6: narration 3.8s is longer than the clip 1.5s — the end is cut. C1.5: narration 5.4s is longer than the clip 1.886s — the end is cut.

## Run a-0003 · station A · commit 870e549 · complete

> **Date:** 2026-12-24 · **Environment:** local · http://127.0.0.1:4571
> **Evidence:** `.qa-evidence/a-0003/` _(local, not in git)_
> **Video:** manifest `.qa-evidence/a-0003/videos/2026-12-24_11-44-46-151-25071/stop.json` · full `.qa-evidence/a-0003/videos/2026-12-24_11-44-46-151-25071/default/page@7be12714fbc062eda19b45b112a06887.webm` · clips `.qa-evidence/a-0003/videos/2026-12-24_11-44-46-151-25071/default/clips/C2.2-a-range-with-one-1-hour-bust.mp4`, `.qa-evidence/a-0003/videos/2026-12-24_11-44-46-151-25071/default/clips/C2.3-a-5-minute-bust-a-mixed-bust-and-busts-with-missing-or-bad-durations.mp4`, `.qa-evidence/a-0003/videos/2026-12-24_11-44-46-151-25071/default/clips/C2.2-a-range-with-one-1-hour-bust-2.mp4`, `.qa-evidence/a-0003/videos/2026-12-24_11-44-46-151-25071/default/clips/C2.4-a-model-with-no-price.mp4`, `.qa-evidence/a-0003/videos/2026-12-24_11-44-46-151-25071/default/clips/C2.5-a-loss-is-never-negative.mp4`, `.qa-evidence/a-0003/videos/2026-12-24_11-44-46-151-25071/default/clips/C2.6-the-loss-is-limited-for-each-part-of-a-mixed-write.mp4`

_The steps are in [QA-BINDINGS-155-use-builtin-cost-data.md](./QA-BINDINGS-155-use-builtin-cost-data.md). In the evidence folder: `steps.log` has the output and the exit code of each step other than the `curl` steps, also for the controls. `http/` has each response. `control-<name>.diff` has the change of each control. A "page control" changes only the client. "Page" is the Cache Lab page, `/cache`._

| Row | Evidence | Status |
|-----|----------|--------|
| C2.1 / R1.7 | Step 3 on `http/C2.1-A.json`: `economics.actualCost` = 8. Step 7 on `http/C2.1-B.json`: 19.8. The page does not show this value (see the run notes). Control `R1.7`: step 3 printed 5 and step 7 printed 15, each exit 1 | PASS |
| C2.2 / R2.1 | Step 3 on `http/C2.2.json`: one event for `c3`, loss = 7.8. Steps 5 and 6, page: visible row at 10:02 with `1,000,000 tok · $7.80`. Control `R2.1`: step 3 printed 4.8, exit 1. Steps 7, 10, 11, 12 and 17 still exited 0. Page control `page-C2.2`: step 6 read `$3.90`, exit 1. Step 3 still exited 0 | PASS |
| C2.2 / R2.4 | Step 7: `economics.netBenefit` = -4, and 3.8 in the range that ends before `c3`. Steps 8 and 9, page: visible "NET" `-$4.00`. Control `R2.4`: step 7 printed -11.8, exit 1. Steps 3, 10, 11, 12 and 17 still exited 0. Page control `page-C2.2`: step 9 read `-$2.00`, exit 1. Step 7 still exited 0 | PASS |
| C2.2 / R2.5 | Steps 10 and 11: `economics.bustLoss` = 7.8, `bustCount` = 1. Step 12, range that ends before `c3`: loss 0, number 0. Steps 13 to 16, page: visible "Lost to busts" `$7.80` and visible "busted events" `1`. Control `R2.5`: steps 10, 11 and 12 printed 15.6, 2 and 7.8, each exit 1. Steps 3, 7 and 17 still exited 0. Page control `page-C2.2`: step 14 read `$3.90` and step 16 read `2`, each exit 1. Steps 10, 11 and 12 still exited 0 | PASS |
| C2.2 / R2.8 | Step 17: `economics.cacheSavings` = 3.8000000000000007. Steps 18 and 19, page: visible "Saved by cache" `$3.80`. Control `R2.8`: step 17 printed -2.2, exit 1. Steps 3, 7, 10, 11 and 12 still exited 0. Page control `page-C2.2`: step 19 read `$1.90`, exit 1. Step 17 still exited 0 | PASS |
| C2.3 / R2.2 | Step 3 on `http/C2.3.json`: one event for `c3` of A, loss = 4.8. Step 5, page: visible row at 10:02 with `$4.80`. Control `R2.2`: step 3 printed 7.8, exit 1. Steps 6, 11, 13 and 15 still exited 0. Page control `page-C2.3`: step 5 found no such row, exit 1. Step 3 still exited 0 | PASS |
| C2.3 / R2.6 | Step 6: one event for `c3` of B, loss = 6.6. Step 7, page: visible row at 10:02 with `$6.60`. Step 8: `economics.bustLoss` = 30.6. Steps 9 and 10, page: visible "Lost to busts" `$30.60`. Control `R2.6`: steps 6 and 8 printed 7.8 and 31.8, each exit 1. Steps 3, 11, 13 and 15 still exited 0. Control `R2.6-total`: step 8 printed 24, exit 1. Steps 3, 6, 11, 13 and 15 still exited 0. Page control `page-C2.3`: step 7 found no such row and step 10 read `$15.30`, each exit 1. Steps 6 and 8 still exited 0 | PASS |
| C2.3 / E1.2 | Step 11: one event for `c3` of C, loss = 4.8. Step 12, page: second visible row at 10:02 with `$4.80`. Control `E1.2`: step 11 printed 7.8, exit 1. Steps 3, 6, 13 and 15 still exited 0. Page control `page-C2.3`: step 12 found no such row, exit 1. Step 11 still exited 0 | PASS |
| C2.3 / E2.8 | Step 13: one event for `c3` of D, loss = 7.8. Step 14, page: visible row at 10:02 with `$7.80`. Control `E2.8`: step 13 printed 9.3, exit 1. Steps 3, 6, 11 and 15 still exited 0. Page control `page-C2.3`: step 14 found no such row, exit 1. Step 13 still exited 0 | PASS |
| C2.3 / E2.9 | Step 15: one event for `c3` of E, loss = 6.6. Step 16, page: second visible row at 10:02 with `$6.60`. Control `E2.9`: step 15 printed 8.52, exit 1. Steps 3, 6, 11 and 13 still exited 0. Page control `page-C2.3`: step 16 found no such row, exit 1. Step 15 still exited 0 | PASS |
| C2.4 / E6.3 | Steps 3 to 5 on `http/C2.4.json`: one event for `c3` of A and one for `c3` of B. The loss of A = 7.8, the loss of B = `null`. Steps 6 to 9: `bustLoss`, `netBenefit`, `cacheSavings` and `actualCost` = `null`. Steps 11 to 14, page: visible rows at 10:02, `$7.80` for A and `—` for B. Steps 15 to 20, page: visible "Lost to busts", "NET" and "Saved by cache", each `—`. Control `E6.3-zero`: steps 5 and 6 printed 0 and 7.8, exit 1. Control `E6.3-sum`: steps 6 to 9 printed 7.8, -4, 3.8 and 16.2, exit 1. Control `E6.3-absent`: step 3 printed 0 events for B, exit 1. Control `E6.3-all`: step 4 printed `null`, exit 1. Page control `page-E6.3`: step 12 read `$3.90`, and steps 14, 16, 18 and 20 read `$0.00`, exit 1. Page control `page-E6.3-absent`: step 13 found no row for B, exit 1. In both page controls, steps 3 to 9 still exited 0 | PASS |
| C2.5 / E10.1 | Step 4: the custom price is in the settings. Steps 5 and 6 on `http/C2.5.json`: one event for `c3`, loss = the number 0. Steps 8 and 9, page: visible row at 10:02 with `$0.00`. Control `E10.1`: step 6 printed -4, exit 1. Control `E10.1-absent`: step 5 printed 0 events, exit 1. Page control `page-E10.1`: step 9 read `—`, exit 1. Steps 5 and 6 still exited 0 | PASS |
| C2.6 / E10.2 | Step 4: the custom price is in the settings. Step 5 on `http/C2.6.json`: one event for `c3`, loss = 2.4. Steps 7 and 8, page: visible row at 10:02 with `$2.40`. Control `E10.2`: step 5 printed 2, exit 1. Page control `page-E10.2`: step 8 read `$1.20`, exit 1. Step 5 still exited 0 | PASS |

**Run notes**

- Environment check: passed. The driver copies are the same as those of the skill. `env-check` read `.env.qa.local`, and no check needs a value from it. `git rev-parse HEAD` gave `870e549`, no tracked file outside `specs/` was changed, and `npm run build` ran in this checkout before each start. P0 to P3 passed.
- Shared `## Run setup` section: one helper was added, `qa_stream_s`. No existing helper and no frozen binding was changed.
- C2.2 ran two times. In the first run, steps 5 to 7 failed because the new selector looked for the turn link of a row. These rows show "No turn attribution", because an assistant line has no `promptId`. This was an error in the new binding, not in the product. The selector now uses the time and the model of the row. The full check ran again, after C2.3, and the row uses the second run. The video has two parts with the ID C2.2, and the first part has the failed steps.
- Because of this, the order of the checks was C2.1, C2.3, C2.2, C2.4, C2.5, C2.6. Each check has its own start of the app and its own folders, so the order does not change a result.
- After the runs, step 7 of C2.2 got a second assertion ("Net" in the range that ends before `c3`). The step ran again for the product and for the five controls of C2.2, on the saved responses. The other changes after the runs were only in the text of guards and controls.
- The Cache Lab page does not show "actual cost". No client file reads `actualCost` of the Cache Lab data (`client/src/pages/cache-lab/BustEconomicsPanel.tsx:42` to `:46`, `client/src/pages/cache-lab/FleetOverview.tsx:79`). C2.1 and step 9 of C2.4 use the data only.
- In C2.3, the page does not show which session a row belongs to. The page steps prove that the five amounts are visible the correct number of times. The data steps prove which event has which amount.
- No check of T2 has `Verification: ui`. `console-errors` still ran at the end of each browser check, as information: 0 errors.
- Suggestion, a display problem that is not in a check: in C2.4, the panel "Invalidation cost by cause" shows "No invalidations in range." and "Unexplained" `$0.00`, but the range has two busts with an unavailable cost (`client/src/pages/cache-lab/InvalidationCostPanel.tsx:98`). This work changed no client file, so the display is not new. Screenshot: `.qa-evidence/a-0003/screens/C2.4-cache-lab.png`.
- For the controls, only the steps that the row needs ran. The `curl` steps of several control apps ran in one shell call. The page controls used second drivers with no window. Their videos are in `videos-controls/`.
- Each control app and each driver stopped, and each worktree and temporary folder was removed.
- Clips: C2.3: narration 7.0s is longer than the clip 2.479s — the end is cut. C2.2: narration 3.9s is longer than the clip 2.606s — the end is cut. C2.4: narration 3.7s is longer than the clip 2.691s — the end is cut. C2.5: narration 3.9s is longer than the clip 1.647s — the end is cut. C2.6: narration 5.1s is longer than the clip 1.425s — the end is cut.
