# Bindings: Correct the computed cost (issue #155, Part 1)

> **Task checks:** [QA-155-use-builtin-cost-data.md](./QA-155-use-builtin-cost-data.md)
> **Issue:** #155
> **Architecture:** specs/architecture/ARCH-155-use-builtin-cost-data.md

_A binding is the exact method that proves one row. The verifier writes it one time. A fresh agent audits it. After that, each run uses the same binding._

## Run setup

### Start

- Start: `qa_app_start <slot>`. It runs `npm run build`, then `node dist/cli.js --roots <projects folder> --config-dir <empty folder> --port 4571 --no-open`. Each check starts and stops its own app, because each check needs its own transcripts.
- Running revision: `git rev-parse HEAD` of the checkout that made `dist/`. `qa_app_start` builds immediately before each start, and precondition P1 proves that the checkout is the commit under test.

### Shell setup

Run each step from the repository root, in its own shell call. Each call starts with these two lines. The second line loads the block below:

    export QA_EVIDENCE=.qa-evidence/<attempt ID>
    eval "$(awk '/^```bash$/{f=1;next} /^```$/{if(f)exit} f' specs/qa/QA-BINDINGS-155-use-builtin-cost-data.md)"

_Guard for each `curl` step: run it alone, exactly as written, without the two lines — a security hook on this machine blocks a call that has `curl` and a shell variable. For this reason, each `curl` step has a literal URL and the literal output folder `.qa-evidence/http/`. The first assertion on a response moves its file to `$QA_EVIDENCE/http/`, so an assertion cannot read a file of an earlier attempt._

_**Negative controls.** `qa_control <name> …` makes a worktree of the commit with a small change. To run the steps of a row against it: add `qa_use_control <name> <port>` as the third line of each call, with a free port from 4572. The helpers then use the worktree, the port, and their own folders and file names. In the `curl` step, change the port, and put `ctl-<name>-` before each output file name, also where the same step reads that file. For a `[browser]` step, use a second driver with the port of the control app: `--base http://127.0.0.1:<port>` and a free `--port`. At the end: run the `qa_app_stop` step, then `qa_worktree_remove <name>`._

_**Browser steps.** The driver runs from the repository root with `--qa-env .env.qa.local --base http://127.0.0.1:4571`. Start it one time before the first check: `serve`, with `QA_SHOT_DIR="$QA_EVIDENCE/shots"` and `QA_VIDEO_DIR="$QA_EVIDENCE/videos"`, then `new-context default`. Run `case <check ID> "<title>"` before the first `[browser]` step of a check and `case-end` after the last one. A dollar text is in single quotes, because Bash changes `$8` in double quotes. The page formats a dollar value with 2 decimals, so the `qa_near` step proves the exact value and the `[browser]` steps prove what the page shows._

```bash
set -euo pipefail
QA_REPO="$PWD"
case "$QA_EVIDENCE" in /*) ;; *) QA_EVIDENCE="$QA_REPO/$QA_EVIDENCE" ;; esac
QA_HTTP="$QA_REPO/.qa-evidence/http"
QA_TMP="${TMPDIR:-/tmp}"; QA_TMP="${QA_TMP%/}/claude-lens-qa-155"
QA_PREFIX="${QA_PREFIX:-}"
QA_PORT="${QA_PORT:-4571}"
QA_SRC="${QA_SRC:-$QA_REPO}"
mkdir -p "$QA_EVIDENCE/http" "$QA_HTTP" "$QA_TMP"

# qa_transcript <slot> <session UUID> <call JSON>...
# Writes the user line P1, then one assistant line for each call. A call has "id", "at", "usage", and
# optionally "model". A token field that "usage" does not name is 0. A duration that it does
# not name is absent.
qa_transcript() {
  local slot="$QA_PREFIX$1"; local folder="$QA_TMP/$slot/projects/qa-project"; mkdir -p "$folder"
  node -e '
    const [file, sessionId, ...calls] = process.argv.slice(1);
    const lines = [{ type: "user", uuid: "u-p1", sessionId, promptId: "p1", timestamp: "2026-07-14T00:00:00.000Z",
      isSidechain: false, message: { role: "user", content: "go" } }];
    for (const c of calls.map((x) => JSON.parse(x))) {
      lines.push({ type: "assistant", uuid: "u-" + c.id, sessionId, timestamp: c.at, isSidechain: false,
        message: { id: c.id, model: c.model ?? "claude-opus-5-5", stop_reason: "end_turn",
          usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, ...c.usage } } });
    }
    require("fs").writeFileSync(file, lines.map((l) => JSON.stringify(l) + "\n").join(""), { flag: "wx" });
  ' -- "$folder/$2.jsonl" "$2" "${@:3}"
  mkdir -p "$QA_EVIDENCE/input/$slot"; cp "$folder/$2.jsonl" "$QA_EVIDENCE/input/$slot/"
}

# qa_app_start <slot>
# Builds the checkout QA_SRC and starts it on QA_PORT, on the transcripts of the slot. HOME is a folder of the slot, so the
# app cannot read ~/.claude. Fails if the app does not get the port.
qa_app_start() {
  local slot="$QA_PREFIX$1" port="$QA_PORT" src="$QA_SRC" log="$QA_EVIDENCE/app.log" from i
  local dir="$QA_TMP/$slot"
  test "$src" = "$QA_REPO" || log="$QA_EVIDENCE/app-$slot.log"
  test -d "$dir/projects"; test ! -e "$dir/config"; mkdir "$dir/config" "$dir/home"
  (cd "$src" && npm run build) > "$QA_EVIDENCE/build-$slot.log" 2>&1 || { tail -20 "$QA_EVIDENCE/build-$slot.log"; return 1; }
  touch "$log"; from=$(wc -c < "$log")
  HOME="$dir/home" nohup node "$src/dist/cli.js" --roots "$dir/projects" --config-dir "$dir/config" --port "$port" --no-open >> "$log" 2>&1 < /dev/null &
  echo $! > "$dir/app.pid"
  for i in $(seq 1 120); do
    if tail -c "+$((from + 1))" "$log" | grep -q "claude-lens running at http://127.0.0.1:"; then break; fi
    kill -0 "$(cat "$dir/app.pid")" || { tail -20 "$log"; return 1; }
    sleep 0.5
  done
  tail -c "+$((from + 1))" "$log" | grep -q "claude-lens running at http://127.0.0.1:$port" || { echo "not on port $port"; return 1; }
  echo "app $slot: pid $(cat "$dir/app.pid"), port $port, revision $(git -C "$src" rev-parse --short HEAD)"
}

# qa_app_stop <slot>: stops the app of the slot by its process ID, then deletes the folders of the slot.
qa_app_stop() {
  local dir="$QA_TMP/$QA_PREFIX${1:?}" pid i
  if test -f "$dir/app.pid"; then
    pid=$(cat "$dir/app.pid"); kill "$pid" 2>/dev/null || true
    for i in $(seq 1 60); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
    if kill -0 "$pid" 2>/dev/null; then echo "pid $pid did not stop"; return 1; fi
  fi
  rm -r "$dir"; echo "app $QA_PREFIX$1: stopped, folders deleted"
}

# qa_file <response name>: the path of a response, in the evidence folder.
qa_file() {
  local name="$QA_PREFIX$1.json"
  if test -f "$QA_HTTP/$name"; then mv "$QA_HTTP/$name" "$QA_EVIDENCE/http/$name"; fi
  test -f "$QA_EVIDENCE/http/$name" || { echo "no response $name" >&2; return 1; }
  echo "$QA_EVIDENCE/http/$name"
}

# qa_near <response name> <expression on d> <number>: the value is a number and differs by 0.000001 at most.
qa_near() {
  local file; file=$(qa_file "$1")
  node -e '
    const [file, expr, want] = process.argv.slice(1);
    const d = JSON.parse(require("fs").readFileSync(file, "utf8"));
    const got = new Function("d", "return (" + expr + ")")(d);
    const ok = typeof got === "number" && Math.abs(got - Number(want)) <= 1e-6 + 1e-12;
    console.log((ok ? "ok" : "FAIL") + ": " + expr + " = " + JSON.stringify(got) + ", expected " + want);
    process.exit(ok ? 0 : 1);
  ' -- "$file" "$2" "$3"
}

# qa_is <response name> <expression on d> <JSON>: the value is exactly the JSON value.
qa_is() {
  local file; file=$(qa_file "$1")
  node -e '
    const [file, expr, want] = process.argv.slice(1);
    const d = JSON.parse(require("fs").readFileSync(file, "utf8"));
    const got = new Function("d", "return (" + expr + ")")(d);
    const ok = require("util").isDeepStrictEqual(got, JSON.parse(want));
    console.log((ok ? "ok" : "FAIL") + ": " + expr + " = " + JSON.stringify(got) + ", expected " + want);
    process.exit(ok ? 0 : 1);
  ' -- "$file" "$2" "$3"
}

# qa_replace <file> <old text> <new text>: the old text must be in the file exactly one time.
qa_replace() {
  node -e '
    const [file, from, to] = process.argv.slice(1);
    const parts = require("fs").readFileSync(file, "utf8").split(from);
    if (parts.length !== 2) { console.error((parts.length - 1) + " matches in " + file); process.exit(1); }
    require("fs").writeFileSync(file, parts.join(to));
  ' -- "$1" "$2" "$3"
}

# qa_worktree <name> [revision]: a temporary checkout, with the installed dependencies of the repository.
qa_worktree() {
  git worktree add --quiet --detach "$QA_TMP/wt-$1" "${2:-HEAD}"
  ln -s "$QA_REPO/node_modules" "$QA_TMP/wt-$1/node_modules"
}
qa_worktree_remove() { git worktree remove --force "$QA_TMP/wt-${1:?}"; }

# qa_control <name> (<file> <old text> <new text>)...: a worktree with the changed texts. Saves its diff.
qa_control() {
  local name="$1"; shift
  qa_worktree "$name"
  while test $# -gt 0; do qa_replace "$QA_TMP/wt-$name/$1" "$2" "$3"; shift 3; done
  git -C "$QA_TMP/wt-$name" diff > "$QA_EVIDENCE/control-$name.diff"
}
qa_use_control() { QA_PREFIX="ctl-$1-"; QA_PORT="$2"; QA_SRC="$QA_TMP/wt-$1"; }

# qa_copy <name>: copies the tracked files of the checkout QA_SRC to a temporary folder, and prints the folder.
qa_copy() {
  local dir="$QA_TMP/copy-$QA_PREFIX$1"; mkdir "$dir"
  git -C "$QA_SRC" ls-files -z | tar -C "$QA_SRC" --null -T - -cf - | tar -C "$dir" -xf -
  ln -s "$QA_REPO/node_modules" "$dir/node_modules"
  echo "$dir"
}
qa_copy_remove() { local dir="$QA_TMP/copy-$QA_PREFIX${1:?}"; rm "$dir/node_modules"; rm -r "$dir"; }

# qa_vitest <response name> <folder> <test file> <test name pattern>
# Runs the tests. Saves the full report in the evidence folder, and a response with two lists: "passed"
# (full test names) and "failed" (name and message). The exit code of the tests is not the exit code of
# this helper: assert on the response.
qa_vitest() {
  local name="$QA_PREFIX$1"; local report="$QA_EVIDENCE/vitest-$name.json"
  test ! -e "$report" || rm "$report"
  (cd "$2" && ./node_modules/.bin/vitest run "$3" -t "$4" --reporter=json --outputFile="$report") > "$QA_EVIDENCE/vitest-$name.log" 2>&1 || true
  node -e '
    const [report, out] = process.argv.slice(1);
    const tests = JSON.parse(require("fs").readFileSync(report, "utf8")).testResults.flatMap((f) => f.assertionResults);
    const first = (t) => require("util").stripVTControlCharacters(t.failureMessages.join("\n")).split("\n")[0];
    require("fs").writeFileSync(out, JSON.stringify({
      passed: tests.filter((t) => t.status === "passed").map((t) => t.fullName),
      failed: tests.filter((t) => t.status === "failed").map((t) => ({ name: t.fullName, message: first(t) })),
    }));
  ' -- "$report" "$QA_HTTP/$name.json"
}

# qa_test_text <output name> <first text of the block>: saves and prints one block of measures.test.ts, from the line
# that starts with the text to the first line that closes it with the same indent.
qa_test_text() {
  node -e '
    const [file, out, start] = process.argv.slice(1);
    const lines = require("fs").readFileSync(file, "utf8").split("\n");
    const at = lines.flatMap((l, i) => (l.trimStart().startsWith(start) ? [i] : []));
    if (at.length !== 1) { console.error(at.length + " blocks start with " + start); process.exit(1); }
    const indent = lines[at[0]].match(/^ */)[0];
    const end = lines.findIndex((l, i) => i > at[0] && (l === indent + "});" || l === indent + "}"));
    const text = lines.slice(at[0], end + 1).join("\n") + "\n";
    require("fs").writeFileSync(out, text); console.log(text);
  ' -- "$QA_SRC/server/metrics/measures.test.ts" "$QA_EVIDENCE/$QA_PREFIX$1.txt" "$2"
}

# qa_record <folder> <nothing|1h|total>: only in a temporary copy. Puts a recorder around the parser and around
# the price function. The recorder writes each transcript line that the parser gets, and each priced call with its
# cost, to qa-record.jsonl. With "1h" or "total", the parser also loses that count of each call.
qa_record() {
  node -e '
    const fs = require("fs"); const [dir, lose] = process.argv.slice(1);
    const field = { nothing: "", "1h": "cacheCreate1h = undefined", total: "cacheCreateTokens = 0" }[lose];
    if (field === undefined || !dir.includes("/copy-")) { console.error("usage: qa_record <copy> <nothing|1h|total>"); process.exit(1); }
    const write = "const write = (r: unknown) => appendFileSync(" + JSON.stringify(dir + "/qa-record.jsonl") + ", JSON.stringify(r) + \"\\n\");";
    const wrap = (file, name, body) => {
      const base = file.split("/").pop();
      fs.renameSync(dir + "/" + file + ".ts", dir + "/" + file + ".real.ts");
      fs.writeFileSync(dir + "/" + file + ".ts", [
        "import { appendFileSync } from \"node:fs\";",
        "import * as real from \"./" + base + ".real.js\";",
        "export * from \"./" + base + ".real.js\";",
        write,
        "export const " + name + ": typeof real." + name + " = (...args) => {",
        "  const result = real." + name + "(...args);",
        ...body, "  return result;", "};", ""].join("\n"));
    };
    wrap("server/ingest/parse-transcript", "parseTranscriptLines", [
      "  for (const line of args[0]) write({ kind: \"line\", line: JSON.parse(line) });",
      ...(field ? ["  for (const call of result.calls) call.usage." + field + ";"] : [])]);
    wrap("server/metrics/measures", "priceCall", [
      "  write({ kind: \"price\", id: args[0].messageId, model: args[0].model, cost: result });"]);
    fs.writeFileSync(dir + "/qa-record.jsonl", "");
  ' -- "$1" "$2"
}

# qa_recorded <response name> <folder>: makes a response with "lines" and "prices" from the recorder of the folder.
qa_recorded() {
  node -e '
    const [file, out] = process.argv.slice(1); const fs = require("fs");
    const all = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    fs.writeFileSync(out, JSON.stringify({
      lines: all.filter((r) => r.kind === "line").map((r) => r.line),
      prices: all.filter((r) => r.kind === "price").map(({ kind, ...r }) => r) }));
  ' -- "$2/qa-record.jsonl" "$QA_HTTP/$QA_PREFIX$1.json"
}
```

### Preconditions

| ID | Check | Command | Expected |
|----|-------|---------|----------|
| P0 | The base URL answers | `qa_transcript smoke 00000000-0000-4000-8000-000000000001 && qa_app_start smoke`, then, alone: `curl -sf -o /dev/null http://127.0.0.1:4571/`, then `qa_app_stop smoke` | Each call exits 0 |
| P1 | The checkout is the commit under test, with no changed product file | `git rev-parse HEAD && test -z "$(git status --porcelain --untracked-files=no -- . ':!specs')"` | The commit under test, exit 0 |
| P2 | The dependencies are installed | `test -x node_modules/.bin/vitest && test -x node_modules/.bin/tsx` | Exit 0 |
| P3 | The merge base with `main` exists | `git merge-base HEAD main` | A commit ID, exit 0 |

### Identities

None. No check signs in.

### Setup states

| State | Make | Reset |
|-------|------|-------|
| `app` | `qa_transcript <slot> <session UUID> '<call JSON>' …` for each session, then `qa_app_start <slot>`. The slot name is the check ID, with a suffix when a check starts the app more than one time | `qa_app_stop <slot>` |
| `cached-start` | `dir=$(qa_copy <name>)`, write the Vitest test of the binding to `"$dir/server/ingest/<name>.test.ts"`, then `qa_vitest <response> "$dir" server/ingest/<name>.test.ts <pattern>`. The test makes its cache in its own temporary folder | The test stops its ingest and deletes its folder. Then `qa_copy_remove <name>` |
| `temp-copy` | `qa_copy <name>` (it prints the folder) | `qa_copy_remove <name>` |
| `previous-version` | `qa_worktree previous "$(git merge-base HEAD main)"` | `qa_worktree_remove previous` |

## C1.1

> **Bound at:** 0007f83 (written again in a-0002) · **Audit:** PASS, 2026-12-24

| Row | Steps | Assertion | Negative control |
|-----|-------|-----------|------------------|
| C1.1 / R1.1 | 1. [bash] `qa_transcript C1.1 11111111-1111-4111-8111-111111111111 '{"id":"msg_w","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":1000000}}}' && qa_app_start C1.1`<br>2. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.1-detail.json http://127.0.0.1:4571/api/sessions/11111111-1111-4111-8111-111111111111` Guard: `curl` repeats the request while the answer is `404` — the app answers before it has read the transcripts.<br>3. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.1-turn.json http://127.0.0.1:4571/api/sessions/11111111-1111-4111-8111-111111111111/turns/1`<br>4. [bash] `curl -sf -o .qa-evidence/http/C1.1-list.json 'http://127.0.0.1:4571/api/sessions?view=page&from=2026-07-14T00:00:00.000Z&to=2026-07-14T23:59:59.999Z' && curl -sf -o .qa-evidence/http/C1.1-metrics.json -H 'content-type: application/json' --data '{"measures":["costComputed"],"dimensions":[],"grain":"month","range":{"from":"2026-07-14T00:00:00.000Z","to":"2026-07-14T23:59:59.999Z"}}' http://127.0.0.1:4571/api/metrics` Guard: use the grain `month`, not `day` — a day bucket uses the local time zone, and splits a UTC day in two.<br>5. [bash] `qa_is C1.1-detail 'd.timeline.length' 1 && qa_is C1.1-detail 'd.header.callCount' 1 && qa_near C1.1-detail 'd.timeline[0].cost' 8`<br>6. [browser] `goto /sessions/11111111-1111-4111-8111-111111111111`<br>7. [browser] `assert-visible 'css=[data-testid="session-detail-timeline"] svg rect'` Guard: the page shows a call only in "Cost timeline": one bar for each call (`CostTimeline.tsx:174`), with the title `Call <n> · <time> · <cost> · turn <n>`. The bar shows the running total after the call (`CostTimeline.tsx:238`). For the only call of a session, this is the cost of the call. The driver fails if there is more than one bar.<br>8. [browser] `expect-text 'css=[data-testid="session-detail-timeline"] svg rect > title' 'Call 1 · 2026-07-14T00:00:01.000Z · $8.00 · turn 1'`<br>9. [browser] `assert-visible 'css=[data-testid="session-detail-timeline"] div:has(> div:text-is("Peak")) > div:nth-child(2)'` Guard: a bar title is visible only as a tooltip, so also read "Peak", the highest bar, as visible text.<br>10. [browser] `expect-text 'css=[data-testid="session-detail-timeline"] div:has(> div:text-is("Peak")) > div:nth-child(2)' '$8.00'` | Step 5 exits 0: the session has 1 call, and its computed cost is 8. Steps 7 and 8 pass: the page has one bar, it is visible, and its title gives call 1 the cost `$8.00`. Steps 9 and 10 pass: the visible value of the highest bar, which is this call, is `$8.00` | Two worktree controls.<br>(1) The 1-hour price is the 5-minute price: `qa_control R1.1 server/metrics/measures.ts 'return rate.input * 2;' 'return rate.cacheCreate;'` Step 5 exits 1: the cost is 5.<br>(2) Only the page shows a wrong call cost: `qa_control page-R1.1 client/src/pages/session-detail/CostTimeline.tsx 'return point.cumulativeCost;' 'return point.cumulativeCost * 0.625;'` Steps 8 and 10 each exit 1: the page shows `$5.00`. Step 5 still exits 0 |
| C1.1 / R1.4 | 11. [bash] `qa_near C1.1-detail 'd.header.costComputed' 8`<br>12. [browser] `assert-visible 'css=[data-testid="session-detail-header"] dl > div:has(> dt:text-is("Cost (computed)")) > dd'`<br>13. [browser] `expect-text 'css=[data-testid="session-detail-header"] dl > div:has(> dt:text-is("Cost (computed)")) > dd' '$8.00'`<br>14. [bash] `qa_is C1.1-list 'd.items.map(i => i.sessionId)' '["11111111-1111-4111-8111-111111111111"]' && qa_near C1.1-list 'd.items[0].costComputed' 8`<br>15. [browser] `goto '/sessions?from=2026-07-14T00:00:00.000Z&to=2026-07-14T23:59:59.999Z'`<br>16. [browser] `expect-text 'css=table[aria-label="Sessions table"] thead th:nth-child(10)' 'Cost▼'` Guard: this proves that column 10 is the computed cost. The arrow is the sort mark of the default sort.<br>17. [browser] `assert-visible 'css=table[aria-label="Sessions table"] tbody tr:has(button[aria-label="View session 11111111-1111-4111-8111-111111111111"]) > td:nth-child(10)'`<br>18. [browser] `expect-text 'css=table[aria-label="Sessions table"] tbody tr:has(button[aria-label="View session 11111111-1111-4111-8111-111111111111"]) > td:nth-child(10)' '$8.00'`<br>19. [bash] `qa_is C1.1-metrics 'd.length' 1 && qa_is C1.1-metrics 'd[0].measure' '"costComputed"' && qa_is C1.1-metrics 'd[0].points.length' 1 && qa_near C1.1-metrics 'd[0].points[0].value' 8` | Step 11 exits 0: the session cost of Session Detail is 8. Steps 12 and 13 pass: the page shows it as the visible value `$8.00` of "Cost (computed)". Step 14 exits 0: the Sessions list has only this session, and its cost is 8. Steps 16, 17 and 18 pass: the row of this session shows the visible value `$8.00` in the column "Cost". Step 19 exits 0: the total computed cost of the metrics data of the day is 8 | Two worktree controls.<br>(1) Only the session total and the metrics total ignore the 1-hour count: `qa_control R1.4 server/store/derive-session.ts 'if (pricer) costComputed += pricer(call.usage, call.model);' 'if (pricer) costComputed += pricer({ ...call.usage, cacheCreate1h: undefined }, call.model);' server/metrics/measures.ts 'return sumBy(scope.calls, (call) => priceCall(call, pricing));' 'return sumBy(scope.calls, (call) => priceUsage({ ...call.usage, cacheCreate1h: undefined }, call.model, pricing));'` Steps 11, 14 and 19 each exit 1: the cost is 5. Step 5 still exits 0.<br>(2) Only the two pages show a wrong session cost: `qa_control page-R1.4 client/src/pages/session-detail/Header.tsx 'formatCost(header.costComputed)' 'formatCost(header.costComputed * 0.625)' client/src/pages/sessions/SessionBrowser.tsx 'formatUnitValue(info.getValue(), "$")' 'formatUnitValue(info.getValue() * 0.625, "$")'` Steps 13 and 18 each exit 1: the pages show `$5.00`. Steps 11, 14 and 19 still exit 0 |
| C1.1 / R1.5 | 20. [bash] `qa_near C1.1-detail 'd.timeline[0].cost' 8`<br>21. [bash] `qa_is C1.1-detail 'd.turns.map(t => t.turnNumber)' '[1]' && qa_near C1.1-detail 'd.turns[0].cost' 8`<br>22. [browser] `goto /sessions/11111111-1111-4111-8111-111111111111`<br>23. [browser] `assert-visible 'css=[data-testid="session-detail-timeline"] svg rect'`<br>24. [browser] `expect-text 'css=[data-testid="session-detail-timeline"] svg rect > title' 'Call 1 · 2026-07-14T00:00:01.000Z · $8.00 · turn 1'`<br>25. [browser] `expect-text 'css=table[aria-label="Session turns"] thead th:nth-child(2)' '$'`<br>26. [browser] `assert-visible 'css=table[aria-label="Session turns"] tbody tr:has(a:text-is("#1")) > td:nth-child(2)'`<br>27. [browser] `expect-text 'css=table[aria-label="Session turns"] tbody tr:has(a:text-is("#1")) > td:nth-child(2)' '$8.00'`<br>28. [browser] `assert-visible 'css=ul[aria-label="Per-turn cost bars"] > li:has(> span:text-is("#1")) > span:last-child'`<br>29. [browser] `expect-text 'css=ul[aria-label="Per-turn cost bars"] > li:has(> span:text-is("#1")) > span:last-child' '$8.00'` | Step 20 exits 0: the call cost of Session Detail is 8. Steps 23 and 24 pass: the page shows the bar of call 1 with `$8.00` (the visible text of the same value is in steps 9 and 10). Step 21 exits 0: the session has only turn 1, and its cost is 8. Steps 25, 26 and 27 pass: the row of turn 1 in the turn table shows the visible value `$8.00` in the column "$". Steps 28 and 29 pass: the bar row of turn 1 in "Per-turn cost" shows the visible value `$8.00` | Three worktree controls.<br>(1) Only the Session Detail route ignores the 1-hour count: `qa_control R1.5 server/routes/session-detail.ts 'const pricer = store.getPricer() ?? options.pricer;' 'const real = store.getPricer() ?? options.pricer; const pricer: typeof real = real && ((usage, model) => real({ ...usage, cacheCreate1h: undefined }, model));'` Steps 20 and 21 each exit 1: the cost is 5. Step 11 still exits 0.<br>(2) Only the page shows a wrong turn cost: `qa_control page-R1.5 client/src/pages/session-detail/TurnsSection.tsx 'formatCost(getValue<number>())' 'formatCost(getValue<number>() * 0.625)' client/src/pages/session-detail/TurnsSection.tsx ' {formatCost(turn.cost)}' ' {formatCost(turn.cost * 0.625)}'` Steps 27 and 29 each exit 1: the page shows `$5.00`. Step 21 still exits 0.<br>(3) The control `page-R1.1` of the row C1.1 / R1.1: step 24 exits 1. Step 20 still exits 0 |
| C1.1 / R1.6 | 30. [bash] `qa_is C1.1-turn 'd.waterfall.calls.map(c => c.messageId)' '["msg_w"]' && qa_near C1.1-turn 'd.waterfall.calls[0].cost' 8` Guard: the exact call cost of Turn Inspector is only in its data — the page shows for each call only its name, its tool, and its time or tokens (`Waterfall.tsx:100` to `:126`), and no cost.<br>31. [browser] `goto /session/11111111-1111-4111-8111-111111111111/turn/1`<br>32. [browser] `assert-visible 'css=[data-testid="turn-inspector-waterfall"] ul[aria-label="Calls"] > li'` Guard: the driver fails if there is more than one call.<br>33. [browser] `assert-visible 'css=[data-testid="turn-inspector-summary"] > div:nth-child(2) > span:nth-child(1)'` Guard: this is the only cost on the page (`TurnSummary.tsx:47`), the cost of the turn. The turn has only this call, so it must be the same amount.<br>34. [browser] `expect-text 'css=[data-testid="turn-inspector-summary"] > div:nth-child(2) > span:nth-child(1)' '$8.00'`<br>35. [bash] `qa_app_stop C1.1` | Step 30 exits 0: turn 1 has only the call `msg_w`, and its cost in Turn Inspector is 8. Steps 32, 33 and 34 pass: the page shows one call, and the visible cost of the turn with this one call is `$8.00` | Two worktree controls.<br>(1) Only the Turn Inspector route ignores the 1-hour count: `qa_control R1.6 server/routes/turn-inspector.ts 'const pricer = store.getPricer() ?? options.pricer;' 'const real = store.getPricer() ?? options.pricer; const pricer: typeof real = real && ((usage, model) => real({ ...usage, cacheCreate1h: undefined }, model));'` Step 30 exits 1: the cost is 5. Step 5 still exits 0.<br>(2) Only the page shows a wrong cost: `qa_control page-R1.6 client/src/pages/turn-inspector/TurnSummary.tsx 'formatCost(summary.cost)' 'formatCost(summary.cost * 0.625)'` Step 34 exits 1: the page shows `$5.00`. Step 30 still exits 0 |

## C1.2

> **Bound at:** 0007f83 · **Audit:** PASS, 2026-12-24

| Row | Steps | Assertion | Negative control |
|-----|-------|-----------|------------------|
| C1.2 / R1.2 | 1. [bash] `qa_transcript C1.2 00000000-0000-4000-8000-000000000102 '{"id":"msg_R1.2","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":1000000,"ephemeral_1h_input_tokens":0}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000103 '{"id":"msg_R1.3","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":400000,"ephemeral_1h_input_tokens":600000}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000111 '{"id":"msg_E1.1","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000121 '{"id":"msg_E2.1","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":600000}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000122 '{"id":"msg_E2.2","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":1500000}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000123 '{"id":"msg_E2.3","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":-500000}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000124 '{"id":"msg_E2.4","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_1h_input_tokens":600000}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000125 '{"id":"msg_E2.5","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":0,"cache_creation":{"ephemeral_1h_input_tokens":600000}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000126 '{"id":"msg_E2.6","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":800000,"ephemeral_1h_input_tokens":600000}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000127 '{"id":"msg_E2.7","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_1h_input_tokens":"600000"}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000113 '{"id":"msg_E1.3","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":400000}}}' && qa_transcript C1.2 00000000-0000-4000-8000-000000000130 '{"id":"msg_E2.10","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_1h_input_tokens":600000.5}}}' && qa_app_start C1.2`<br>2. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.2-R1.2.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000102 -o .qa-evidence/http/C1.2-R1.3.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000103 -o .qa-evidence/http/C1.2-E1.1.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000111 -o .qa-evidence/http/C1.2-E2.1.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000121 -o .qa-evidence/http/C1.2-E2.2.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000122 -o .qa-evidence/http/C1.2-E2.3.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000123 -o .qa-evidence/http/C1.2-E2.4.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000124 -o .qa-evidence/http/C1.2-E2.5.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000125 -o .qa-evidence/http/C1.2-E2.6.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000126 -o .qa-evidence/http/C1.2-E2.7.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000127 -o .qa-evidence/http/C1.2-E1.3.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000113 -o .qa-evidence/http/C1.2-E2.10.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000130` Guard: `curl` repeats the request while the answer is `404` — the app answers before it has read the transcripts.<br>3. [bash] `qa_is C1.2-R1.2 'd.timeline.length' 1 && qa_near C1.2-R1.2 'd.timeline[0].cost' 5` | Step 3 exits 0: the session has 1 call, and its computed cost is 5 | Worktree control: all writes use the 1-hour price.<br>`qa_control R1.2 server/metrics/measures.ts 'return tokens5m * rate.cacheCreate + tokens1h * write1hRate(rate);' 'return (tokens5m + tokens1h) * write1hRate(rate);'`<br>Step 3 exits 1: the cost is 8 |
| C1.2 / R1.3 | 4. [bash] `qa_is C1.2-R1.3 'd.timeline.length' 1 && qa_near C1.2-R1.3 'd.timeline[0].cost' 6.8` | Step 4 exits 0: the session has 1 call, and its computed cost is 6.8 | Worktree control: a write with a 1-hour part is completely 1-hour.<br>`qa_control R1.3 server/store/token-usage.ts 'return { tokens5m: total - tokens1h, tokens1h };' 'return tokens1h > 0 ? { tokens5m: 0, tokens1h: total } : { tokens5m: total, tokens1h: 0 };'`<br>Step 4 exits 1: the cost is 8 |
| C1.2 / E1.1 | 5. [bash] `qa_is C1.2-E1.1 'd.timeline.length' 1 && qa_near C1.2-E1.1 'd.timeline[0].cost' 5` | Step 5 exits 0: the session has 1 call, and its computed cost is 5 | Worktree control: a write with no durations is 1-hour.<br>`qa_control E1.1 server/store/token-usage.ts 'const count1h = usage.cacheCreate1h ?? 0;' 'const count1h = usage.cacheCreate1h ?? (usage.cacheCreate5m === undefined ? total : 0);'`<br>Step 5 exits 1: the cost is 8 |
| C1.2 / E2.1 | 6. [bash] `qa_is C1.2-E2.1 'd.timeline.length' 1 && qa_near C1.2-E2.1 'd.timeline[0].cost' 6.8` | Step 6 exits 0: the session has 1 call, and its computed cost is 6.8 | Worktree control: the 5-minute part is the 5-minute count, not the remainder.<br>`qa_control E2.1 server/store/token-usage.ts 'return { tokens5m: total - tokens1h, tokens1h };' 'return { tokens5m: usage.cacheCreate5m ?? total - tokens1h, tokens1h };'`<br>Step 6 exits 1: the cost is 4.8 |
| C1.2 / E2.2 | 7. [bash] `qa_is C1.2-E2.2 'd.timeline.length' 1 && qa_near C1.2-E2.2 'd.timeline[0].cost' 8` | Step 7 exits 0: the session has 1 call, and its computed cost is 8 | Worktree control: the 1-hour count has no upper limit.<br>`qa_control E2.2 server/store/token-usage.ts 'Math.max(Math.min(count1h, total), 0)' 'Math.max(count1h, 0)'`<br>Step 7 exits 1: the cost is 9.5 |
| C1.2 / E2.3 | 8. [bash] `qa_is C1.2-E2.3 'd.timeline.length' 1 && qa_near C1.2-E2.3 'd.timeline[0].cost' 5` | Step 8 exits 0: the session has 1 call, and its computed cost is 5 | Worktree control: the 1-hour count has no lower limit.<br>`qa_control E2.3 server/store/token-usage.ts 'Math.max(Math.min(count1h, total), 0)' 'Math.min(count1h, total)'`<br>Step 8 exits 1: the cost is 3.5 |
| C1.2 / E2.4 | 9. [bash] `qa_is C1.2-E2.4 'd.timeline.length' 1 && qa_near C1.2-E2.4 'd.timeline[0].cost' 6.8` | Step 9 exits 0: the session has 1 call, and its computed cost is 6.8 | Worktree control: a 1-hour count with no 5-minute count is ignored.<br>`qa_control E2.4 server/store/token-usage.ts 'const count1h = usage.cacheCreate1h ?? 0;' 'const count1h = usage.cacheCreate5m === undefined ? 0 : (usage.cacheCreate1h ?? 0);'`<br>Step 9 exits 1: the cost is 5 |
| C1.2 / E2.5 | 10. [bash] `qa_is C1.2-E2.5 'd.timeline.length' 1 && qa_is C1.2-E2.5 'd.header.callCount' 1 && qa_is C1.2-E2.5 'd.timeline[0].cost' 0` | Step 10 exits 0: the session has 1 call, and its computed cost is 0 | The control `E2.2` (the row C1.2 / E2.2): step 10 exits 1, the cost is 1.8 |
| C1.2 / E2.6 | 11. [bash] `qa_is C1.2-E2.6 'd.timeline.length' 1 && qa_near C1.2-E2.6 'd.timeline[0].cost' 6.8` | Step 11 exits 0: the session has 1 call, and its computed cost is 6.8 | The control `E2.1` (the row C1.2 / E2.1): step 11 exits 1, the cost is 8.8 |
| C1.2 / E2.7 | 12. [bash] `qa_is C1.2-E2.7 'd.timeline.length' 1 && qa_near C1.2-E2.7 'd.timeline[0].cost' 5` | Step 12 exits 0: the session has 1 call, and its computed cost is 5 | Worktree control: the parser changes a text to a number.<br>`qa_control E2.7 server/ingest/parse-transcript.ts 'cacheCreate1h: toOptionalNum(cacheCreation?.ephemeral_1h_input_tokens)' 'cacheCreate1h: toOptionalNum(Number(cacheCreation?.ephemeral_1h_input_tokens))'`<br>Step 12 exits 1: the cost is 6.8 |
| C1.2 / E1.3 | 13. [bash] `qa_is C1.2-E1.3 'd.timeline.length' 1 && qa_near C1.2-E1.3 'd.timeline[0].cost' 5` | Step 13 exits 0: the session has 1 call, and its computed cost is 5 | Worktree control: an absent 1-hour count is the total minus the 5-minute count.<br>`qa_control E1.3 server/store/token-usage.ts 'const count1h = usage.cacheCreate1h ?? 0;' 'const count1h = usage.cacheCreate1h ?? (usage.cacheCreate5m === undefined ? 0 : total - usage.cacheCreate5m);'`<br>Step 13 exits 1: the cost is 6.8 |
| C1.2 / E2.10 | 14. [bash] `qa_is C1.2-E2.10 'd.timeline.length' 1 && qa_near C1.2-E2.10 'd.timeline[0].cost' 6.8000015`<br>15. [bash] `qa_app_stop C1.2` | Step 14 exits 0: the session has 1 call, and its computed cost is 6.8000015. Session Detail rounds a call cost to 6 decimals, so the value is 6.800001 or 6.800002. A count rounded up gives 6.800003, and rounded down gives 6.8: both are outside the permitted difference | Worktree control: the 1-hour count is rounded.<br>`qa_control E2.10 server/store/token-usage.ts 'const count1h = usage.cacheCreate1h ?? 0;' 'const count1h = Math.round(usage.cacheCreate1h ?? 0);'`<br>Step 14 exits 1: the cost is 6.800003 |

## C1.3

> **Bound at:** 0007f83 · **Audit:** PASS, 2026-12-24

| Row | Steps | Assertion | Negative control |
|-----|-------|-----------|------------------|
| C1.3 / R1.8 | 1. [bash] `qa_transcript C1.3 00000000-0000-4000-8000-000000000031 '{"id":"msg_a","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_1h_input_tokens":1000000}}}' && qa_transcript C1.3 00000000-0000-4000-8000-000000000032 '{"id":"msg_b","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":1000000}}}' && qa_app_start C1.3`<br>2. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -X PUT -H 'content-type: application/json' --data '{"budget":null,"pricing":{"claude-opus-5-5":{"input":3,"output":15,"cacheRead":0.30,"cacheCreate":1}}}' -o .qa-evidence/http/C1.3-put.json http://127.0.0.1:4571/api/config`<br>3. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.3-A.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000031 -o .qa-evidence/http/C1.3-B.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000032` Guard: `curl` repeats the request while the answer is `404` — the app answers before it has read the transcripts.<br>4. [bash] `curl -sf --fail-early -o .qa-evidence/http/C1.3-config.json http://127.0.0.1:4571/api/config -o .qa-evidence/http/C1.3-pricing.json http://127.0.0.1:4571/api/pricing`<br>5. [bash] `cp "$QA_TMP/${QA_PREFIX}C1.3/config/config.json" "$QA_HTTP/${QA_PREFIX}C1.3-saved.json"`<br>6. [bash] `qa_is C1.3-A 'd.timeline.length' 1 && qa_near C1.3-A 'd.timeline[0].cost' 6` | Step 6 exits 0: session A has 1 call, and its computed cost is 6 | Worktree control: the 1-hour price comes from the cache-write price, not from the input price.<br>`qa_control R1.8 server/metrics/measures.ts 'return rate.input * 2;' 'return rate.cacheCreate * 1.6;'`<br>Step 6 exits 1: the cost is 1.6 |
| C1.3 / R1.9 | 7. [bash] `qa_is C1.3-B 'd.timeline.length' 1 && qa_near C1.3-B 'd.timeline[0].cost' 1` | Step 7 exits 0: session B has 1 call, and its computed cost is 1 | Worktree control: the 5-minute price comes from the input price, not from the custom cache-write price.<br>`qa_control R1.9 server/metrics/measures.ts 'return tokens5m * rate.cacheCreate' 'return tokens5m * rate.input * 1.25'`<br>Step 7 exits 1: the cost is 3.75 |
| C1.3 / R1.12 | 8. [bash] `qa_is C1.3-config 'Object.keys(d).sort()' '["budget","pricing"]' && qa_is C1.3-config 'd.pricing' '{"claude-opus-5-5":{"input":3,"output":15,"cacheRead":0.3,"cacheCreate":1}}'`<br>9. [bash] `qa_is C1.3-pricing 'Object.keys(d).sort()' '["rows","unpricedModels"]' && qa_is C1.3-pricing '[...new Set(d.rows.flatMap(r => Object.keys(r)))].sort()' '["defaultRate","model","rate","source"]' && qa_is C1.3-pricing 'd.rows.length > 1 && d.rows.every(r => [r.rate, r.defaultRate ?? r.rate].every(p => Object.keys(p).sort().join() === "cacheCreate,cacheRead,input,output"))' true && qa_is C1.3-pricing 'd.rows.find(r => r.model === "claude-opus-5-5").rate' '{"input":3,"output":15,"cacheRead":0.3,"cacheCreate":1}'`<br>10. [bash] `qa_is C1.3-saved 'Object.keys(d).sort()' '["budget","pricing"]' && qa_is C1.3-saved 'd.pricing' '{"claude-opus-5-5":{"input":3,"output":15,"cacheRead":0.3,"cacheCreate":1}}'`<br>11. [bash] `qa_app_stop C1.3` | Step 8 exits 0: the settings response has only the budget and the custom price, with the four price fields. Step 9 exits 0: in the price data, each price of each model has exactly the four price fields, and no row has a different price field. Step 10 exits 0: the saved file has only the budget and the custom price, with the four price fields | Worktree control: a save adds a 1-hour price field.<br>`qa_control R1.12 server/routes/config.ts 'patch.pricing = b.pricing;' 'patch.pricing = Object.fromEntries(Object.entries(b.pricing).map(([model, rate]) => [model, { ...rate, cacheCreate1h: rate.input * 2 }]));'`<br>Steps 8, 9 and 10 each exit 1: the price also has `cacheCreate1h` |

## C1.4

> **Bound at:** 0007f83 · **Audit:** PASS, 2026-12-24

| Row | Steps | Assertion | Negative control |
|-----|-------|-----------|------------------|
| C1.4 / R1.10 | 1. [bash] `qa_transcript C1.4-A 00000000-0000-4000-8000-000000000041 '{"id":"msg_a","at":"2026-07-14T00:00:01.000Z","model":"claude-sonnet-5-6","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_1h_input_tokens":1000000}}}' && qa_app_start C1.4-A`<br>2. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.4-A-1.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000041 && curl -sf -o .qa-evidence/http/C1.4-A.json -H 'content-type: application/json' --data '{"measures":["routingSavingsComputed","costComputed"],"dimensions":[],"grain":"month","range":{"from":"2026-07-14T00:00:00.000Z","to":"2026-07-14T23:59:59.999Z"}}' http://127.0.0.1:4571/api/metrics` Guard: use the grain `month`, not `day` — a day bucket uses the local time zone, and splits a UTC day in two.<br>3. [bash] `qa_app_stop C1.4-A`<br>4. [bash] `qa_transcript C1.4-C 00000000-0000-4000-8000-000000000043 '{"id":"msg_c1","at":"2026-07-14T00:00:01.000Z","model":"claude-sonnet-5-6","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":400000,"ephemeral_1h_input_tokens":600000}}}' && qa_transcript C1.4-C 00000000-0000-4000-8000-000000000044 '{"id":"msg_c2","at":"2026-07-14T00:00:01.000Z","model":"claude-sonnet-5-6","usage":{"cache_creation_input_tokens":1000000}}' && qa_app_start C1.4-C`<br>5. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.4-C-1.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000043 -o .qa-evidence/http/C1.4-C-2.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000044 && curl -sf -o .qa-evidence/http/C1.4-C.json -H 'content-type: application/json' --data '{"measures":["routingSavingsComputed","costComputed"],"dimensions":[],"grain":"month","range":{"from":"2026-07-14T00:00:00.000Z","to":"2026-07-14T23:59:59.999Z"}}' http://127.0.0.1:4571/api/metrics`<br>6. [bash] `qa_app_stop C1.4-C`<br>7. [bash] `qa_is C1.4-A 'd.filter(s => s.measure === "routingSavingsComputed").map(s => s.points.length)' '[1]' && qa_near C1.4-A 'd.find(s => s.measure === "routingSavingsComputed").points[0].value' 4 && qa_is C1.4-A 'd.filter(s => s.measure === "costComputed").map(s => s.points.length)' '[1]' && qa_near C1.4-A 'd.find(s => s.measure === "costComputed").points[0].value' 4`<br>8. [bash] `qa_is C1.4-C 'd.filter(s => s.measure === "routingSavingsComputed").map(s => s.points.length)' '[1]' && qa_near C1.4-C 'd.find(s => s.measure === "routingSavingsComputed").points[0].value' 5.9` | Step 7 exits 0: in start A, the model-routing savings value of the day is 4, and the cost of the own model is 4, so the all-Opus cost is 8. Step 8 exits 0: in start C, the savings value is 5.9 | Worktree control: only the all-Opus price uses the 5-minute price for all writes.<br>`qa_control R1.10 server/metrics/measures.ts 'cacheWriteCost(call.usage, opusRate))' 'call.usage.cacheCreateTokens * opusRate.cacheCreate)'`<br>Step 7 exits 1: the value is 1. Step 8 exits 1: the value is 4.1 |
| C1.4 / R1.11 | 9. [bash] `qa_transcript C1.4-B 00000000-0000-4000-8000-000000000042 '{"id":"msg_b","at":"2026-07-14T00:00:01.000Z","usage":{"cache_read_input_tokens":1000000,"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_1h_input_tokens":1000000}}}' && qa_app_start C1.4-B`<br>10. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.4-B-1.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000042 && curl -sf -o .qa-evidence/http/C1.4-B.json -H 'content-type: application/json' --data '{"measures":["cacheSavingsComputed"],"dimensions":[],"grain":"month","range":{"from":"2026-07-14T00:00:00.000Z","to":"2026-07-14T23:59:59.999Z"}}' http://127.0.0.1:4571/api/metrics`<br>11. [bash] `qa_app_stop C1.4-B`<br>12. [bash] `qa_transcript C1.4-D 00000000-0000-4000-8000-000000000042 '{"id":"msg_b","at":"2026-07-14T00:00:01.000Z","usage":{"cache_read_input_tokens":1000000,"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_1h_input_tokens":1500000}}}' && qa_app_start C1.4-D`<br>13. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.4-D-1.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000042 && curl -sf -o .qa-evidence/http/C1.4-D.json -H 'content-type: application/json' --data '{"measures":["cacheSavingsComputed"],"dimensions":[],"grain":"month","range":{"from":"2026-07-14T00:00:00.000Z","to":"2026-07-14T23:59:59.999Z"}}' http://127.0.0.1:4571/api/metrics`<br>14. [bash] `qa_app_stop C1.4-D`<br>15. [bash] `qa_is C1.4-B 'd.filter(s => s.measure === "cacheSavingsComputed").map(s => s.points.length)' '[1]' && qa_near C1.4-B 'd.find(s => s.measure === "cacheSavingsComputed").points[0].value' 3.8`<br>16. [bash] `qa_is C1.4-D 'd.filter(s => s.measure === "cacheSavingsComputed").map(s => s.points.length)' '[1]' && qa_near C1.4-D 'd.find(s => s.measure === "cacheSavingsComputed").points[0].value' 3.8` | Step 15 exits 0: in start B, the cache savings value of the day is 3.8, which is only the 1M read tokens × (4 − 0.20). Step 16 exits 0: in start D, the value is the same. A part of the 1-hour price in the value would change it | Worktree control: only the no-cache price uses the 5-minute price for all writes.<br>`qa_control R1.11 server/metrics/measures.ts 'cacheWriteCost(call.usage, rate))' 'call.usage.cacheCreateTokens * rate.cacheCreate)'`<br>Steps 15 and 16 each exit 1: the value is 0.8 |

## C1.5

> **Bound at:** 0007f83 (written again in a-0002) · **Audit:** PASS, 2026-12-24

| Row | Steps | Assertion | Negative control |
|-----|-------|-----------|------------------|
| C1.5 / R1.13 | 1. [bash] `qa_transcript C1.5 11111111-1111-4111-8111-111111111111 '{"id":"msg_w","at":"2026-07-14T00:00:01.000Z","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":1000000}}}' && printf '%s\n' '{"session_id":"11111111-1111-4111-8111-111111111111","timestamp":"2026-07-14T00:00:02.000Z","cost_delta_usd":0.42,"cumulative_cost_usd":0.42}' > "$QA_TMP/${QA_PREFIX}C1.5/projects/qa-project/11111111-1111-4111-8111-111111111111.cost.jsonl" && qa_app_start C1.5`<br>2. [bash] `for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.5-detail.json http://127.0.0.1:4571/api/sessions/11111111-1111-4111-8111-111111111111 && grep -q '"costObserved"' .qa-evidence/http/C1.5-detail.json && exit 0; sleep 1; done; exit 1` Guard: wait until the response has an observed cost, not only until the session exists — the app can read the capture file after the transcript. In a control run, `curl` and `grep` get the same changed file name.<br>3. [bash] `qa_is C1.5-detail 'd.header.costObserved' 0.42`<br>4. [browser] `goto /sessions/11111111-1111-4111-8111-111111111111`<br>5. [browser] `assert-visible 'css=[data-testid="session-detail-header"] span:text-is("$ observed")'`<br>6. [browser] `expect-text 'css=[data-testid="session-detail-view"] dt:has-text("observed"):not(:text-is("Context (observed)"))' 'Drift (computed vs observed)'` Guard: the page has no element for the amount of the observed cost (`Header.tsx:69` to `:85` has all its values; "Drift" is the difference between the two costs), and step 3 is the exact proof for Session Detail. "Context (observed)" is not a cost. The driver fails if one more label contains "observed", so a page that gets an observed-cost value cannot pass without a new assertion.<br>7. [browser] `goto '/sessions?from=2026-07-14T00:00:00.000Z&to=2026-07-14T23:59:59.999Z'` Guard: read the visible amount in the Sessions list — it is the page that shows the observed session cost as a value (`SessionBrowser.tsx:128`).<br>8. [browser] `expect-text 'css=table[aria-label="Sessions table"] thead th:nth-child(11)' 'Obs $'`<br>9. [browser] `assert-visible 'css=table[aria-label="Sessions table"] tbody tr:has(button[aria-label="View session 11111111-1111-4111-8111-111111111111"]) > td:nth-child(11)'`<br>10. [browser] `expect-text 'css=table[aria-label="Sessions table"] tbody tr:has(button[aria-label="View session 11111111-1111-4111-8111-111111111111"]) > td:nth-child(11)' '$0.42'`<br>11. [bash] `qa_app_stop C1.5` | Step 3 exits 0: the observed session cost of Session Detail is exactly 0.42. Step 5 passes: the Session Detail page shows that the session has an observed cost. Step 6 passes: the page has no different observed value. Steps 8, 9 and 10 pass: the row of the session in the Sessions list shows the visible value `$0.42` in the column "Obs $" | Two worktree controls.<br>(1) The observed cost is the computed cost: `qa_control R1.13 server/store/derive-session.ts 'costObserved: premium?.costObserved,' 'costObserved: premium && costComputed,'` Step 3 exits 1: the value is 8.<br>(2) Only the pages are wrong: Session Detail says "computed", and the Sessions list shows the computed cost as the observed cost: `qa_control page-R1.13 client/src/pages/session-detail/format.ts 'return "$ observed";' 'return "$ computed";' client/src/pages/sessions/SessionBrowser.tsx 'formatUnitValue(value, "$")' 'formatUnitValue(info.row.original.costComputed, "$")'` Steps 5 and 10 each exit 1: the Sessions list shows `$8.00`. Step 3 still exits 0 |

## C1.6

> **Bound at:** 0007f83 (written again in a-0002) · **Audit:** PASS, 2026-12-24

| Row | Steps | Assertion | Negative control |
|-----|-------|-----------|------------------|
| C1.6 / E6.1 | 1. [bash] `qa_transcript C1.6 00000000-0000-4000-8000-000000000061 '{"id":"msg_n","at":"2026-07-14T00:00:01.000Z","model":"claude-opus-9-9","usage":{"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":1000000}}}' && qa_app_start C1.6`<br>2. [bash] `curl -sf --fail-early --retry 30 --retry-delay 1 --retry-all-errors -o .qa-evidence/http/C1.6-detail.json http://127.0.0.1:4571/api/sessions/00000000-0000-4000-8000-000000000061 -o .qa-evidence/http/C1.6-pricing.json http://127.0.0.1:4571/api/pricing` Guard: `curl` repeats the request while the answer is `404` — the app answers before it has read the transcripts.<br>3. [bash] `qa_is C1.6-detail 'd.timeline.length' 1 && qa_is C1.6-detail 'd.header.callCount' 1 && qa_is C1.6-detail 'd.header.models' '["claude-opus-9-9"]' && qa_is C1.6-detail 'd.timeline[0].cost' 0`<br>4. [browser] `goto /sessions/00000000-0000-4000-8000-000000000061`<br>5. [browser] `assert-visible 'css=[data-testid="session-detail-header"] span:text-is("claude-opus-9-9")'`<br>6. [browser] `assert-visible 'css=[data-testid="session-detail-header"] dl > div:has(> dt:text-is("Calls")) > dd:text-is("1")'`<br>7. [browser] `expect-text 'css=[data-testid="session-detail-timeline"] svg rect[height="0"] > title' 'Call 1 · 2026-07-14T00:00:01.000Z · <$0.01 · turn 1'` Guard: this page writes `<$0.01` for a cost of 0 (`session-detail/format.ts:9`), so the text alone does not prove 0. The bar of a session with one call has the height 0 only when the cost is not above 0 (`CostTimeline.tsx:167`), and the full height for each other cost.<br>8. [browser] `assert-visible 'css=[data-testid="session-detail-timeline"] div:has(> div:text-is("Peak")) > div:nth-child(2)'`<br>9. [browser] `expect-text 'css=[data-testid="session-detail-timeline"] div:has(> div:text-is("Peak")) > div:nth-child(2)' '<$0.01'` | Step 3 exits 0: the session has 1 call, on `claude-opus-9-9`, and its computed cost is the number 0. Steps 5 and 6 pass: the page shows the model and 1 call. Step 7 passes: the bar of call 1 has the height 0 and the text that the page uses for 0. Steps 8 and 9 pass: the visible value of the highest bar, which is this call, has the same text | Two worktree controls.<br>(1) A model with no price gets the price of the newest Opus: `qa_control E6.1 server/metrics/measures.ts 'if (!rate) return 0;' 'if (!rate) return priceUsage(usage, OPUS_MODEL_KEY, pricing);'` Step 3 exits 1: the cost is 8. Step 10 still exits 0.<br>(2) Only the page shows a wrong call cost: `qa_control page-E6.1 client/src/pages/session-detail/CostTimeline.tsx 'return point.cumulativeCost;' 'return point.cumulativeCost + 0.005;'` Step 7 exits 1: the page still shows `<$0.01`, but the bar has a height. Step 3 still exits 0.<br>(3) As (2), with the cost of an Opus call: `qa_control page-E6.1-opus client/src/pages/session-detail/CostTimeline.tsx 'return point.cumulativeCost;' 'return point.cumulativeCost + 8;'` Steps 7 and 9 each exit 1: the page shows `$8.00`. Step 3 still exits 0 |
| C1.6 / E6.2 | 10. [bash] `qa_is C1.6-pricing 'Array.isArray(d.unpricedModels) && d.unpricedModels.includes("claude-opus-9-9")' true`<br>11. [bash] `qa_app_stop C1.6` | Step 10 exits 0: the list of unpriced models in the price data contains `claude-opus-9-9` | Worktree control: the list is always empty.<br>`qa_control E6.2 server/routes/pricing.ts 'const unpricedModels = modelsSeen.filter((model) => !lookupRate(pricing, model));' 'const unpricedModels: string[] = [];'`<br>Step 10 exits 1: the value is `false`. Step 3 still exits 0 |

## C1.7

> **Bound at:** 0007f83 (written again in a-0002) · **Audit:** PASS, 2026-12-24

| Row | Steps | Assertion | Negative control |
|-----|-------|-----------|------------------|
| C1.7 / N2.1 | 1. [bash] `qa_test_text C1.7-helper 'function parsedCall('; qa_test_text C1.7-test-1h 'it("prices a 1-hour write at 2x input"'; qa_test_text C1.7-test-none 'it("prices a write with no separate durations at the 5-minute price"'; grep -qF 'parseTranscriptLines([line], new Set())' "$QA_EVIDENCE/${QA_PREFIX}C1.7-helper.txt"; grep -qF 'const parsed = parsedCall({' "$QA_EVIDENCE/${QA_PREFIX}C1.7-test-1h.txt"; grep -qF 'const parsed = parsedCall({' "$QA_EVIDENCE/${QA_PREFIX}C1.7-test-none.txt"` Guard: the text shows only that each test, in its own file, calls the helper that parses a line. Steps 5, 7, 12 and 14 prove which line it parses and that it prices the parsed line.<br>2. [bash] `qa_vitest C1.7-rev-1h "$QA_SRC" server/metrics/measures.test.ts 'cache write durations .* prices a 1-hour write at 2x input$'; qa_vitest C1.7-rev-none "$QA_SRC" server/metrics/measures.test.ts 'cache write durations .* prices a write with no separate durations at the 5-minute price$'`<br>3. [bash] `qa_is C1.7-rev-1h 'd.passed' '["priceCall — cache write durations (#155) prices a 1-hour write at 2x input"]' && qa_is C1.7-rev-1h 'd.failed' '[]'`<br>4. [bash] `dir=$(qa_copy C1.7-line-1h); qa_record "$dir" nothing; qa_vitest C1.7-line-1h "$dir" server/metrics/measures.test.ts 'cache write durations .* prices a 1-hour write at 2x input$'; qa_recorded C1.7-line-1h-record "$dir"; qa_copy_remove C1.7-line-1h`<br>5. [bash] `qa_is C1.7-line-1h 'd.passed' '["priceCall — cache write durations (#155) prices a 1-hour write at 2x input"]' && qa_is C1.7-line-1h-record 'd.lines.map(l => [l.type, l.message.model, l.message.usage])' '[["assistant","claude-opus-5-5",{"input_tokens":0,"output_tokens":0,"cache_read_input_tokens":0,"cache_creation_input_tokens":1000000,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":1000000}}]]' && qa_is C1.7-line-1h-record 'd.prices.map(p => [p.id === d.lines[0].message.id, p.model])' '[[true,"claude-opus-5-5"]]' && qa_near C1.7-line-1h-record 'd.prices[0].cost' 8`<br>6. [bash] `dir=$(qa_copy C1.7-lose-1h); qa_record "$dir" 1h; qa_vitest C1.7-lose-1h "$dir" server/metrics/measures.test.ts 'cache write durations .* prices a 1-hour write at 2x input$'; qa_copy_remove C1.7-lose-1h`<br>7. [bash] `qa_is C1.7-lose-1h 'd.passed' '[]' && qa_is C1.7-lose-1h 'd.failed' '[{"name":"priceCall — cache write durations (#155) prices a 1-hour write at 2x input","message":"AssertionError: expected 5 to be close to 8, received difference is 3, but expected 5e-7"}]'`<br>8. [bash] `base=$(git merge-base HEAD main); dir=$(qa_copy C1.7-old); git show "$base:server/metrics/measures.ts" > "$dir/server/metrics/measures.ts"; qa_vitest C1.7-old "$dir" server/metrics/measures.test.ts 'cache write durations .* prices a 1-hour write at 2x input$'; qa_copy_remove C1.7-old` Guard: put back only `measures.ts` — all the price formulas are in it, and the old file does not use `token-usage.ts`. A later task adds a function to `token-usage.ts` that the parser needs.<br>9. [bash] `qa_is C1.7-old 'd.passed' '[]' && qa_is C1.7-old 'd.failed' '[{"name":"priceCall — cache write durations (#155) prices a 1-hour write at 2x input","message":"AssertionError: expected 5 to be close to 8, received difference is 3, but expected 5e-7"}]'` | Step 1 exits 0: each of the two tests calls the helper that parses a line. Step 3 exits 0: the test of T1.1 exists and passes on the revision. Step 5 exits 0: the parser gets exactly one line in this test, with the model and the counts of `W1h`, and the test prices the call of this line: 8. Step 7 exits 0: with a parser that loses the 1-hour count, the test receives 5 and fails, so it prices the parsed duration. Step 9 exits 0: with the old price code the test fails, because the cost is 5 and not 8 | Three worktree controls, each a wrong test of T1.1.<br>(1) It only checks that the cost is above 0: `qa_control N2.1 server/metrics/measures.test.ts 'expect(priceCall(parsed, DEFAULT_PRICING_TABLE)).toBeCloseTo(8, 6);' 'expect(priceCall(parsed, DEFAULT_PRICING_TABLE)).toBeGreaterThan(0);'` Step 3 exits 0. Steps 7 and 9 each exit 1: the test passes with the old price code.<br>(2) It prices its own 1-hour count, not the parsed count: `qa_control N2.1-own server/metrics/measures.test.ts 'expect(priceCall(parsed, DEFAULT_PRICING_TABLE)).toBeCloseTo(8, 6);' 'expect(priceCall({ ...parsed, usage: { ...parsed.usage, cacheCreate1h: 1_000_000 } }, DEFAULT_PRICING_TABLE)).toBeCloseTo(8, 6);'` Steps 3 and 9 exit 0. Step 7 exits 1: the test passes with the parser that loses the count.<br>(3) Its line has a different model with the same price: `qa_control N2.1-model server/metrics/measures.test.ts 'model = "claude-opus-5-5"): ApiCall {' 'model = "claude-opus-5-6"): ApiCall {'` Step 3 exits 0. Step 5 exits 1: the model of the line is `claude-opus-5-6` |
| C1.7 / N2.3 | 10. [bash] `qa_is C1.7-rev-none 'd.passed' '["priceCall — cache write durations (#155) prices a write with no separate durations at the 5-minute price"]' && qa_is C1.7-rev-none 'd.failed' '[]'`<br>11. [bash] `dir=$(qa_copy C1.7-line-none); qa_record "$dir" nothing; qa_vitest C1.7-line-none "$dir" server/metrics/measures.test.ts 'cache write durations .* prices a write with no separate durations at the 5-minute price$'; qa_recorded C1.7-line-none-record "$dir"; qa_copy_remove C1.7-line-none`<br>12. [bash] `qa_is C1.7-line-none 'd.passed' '["priceCall — cache write durations (#155) prices a write with no separate durations at the 5-minute price"]' && qa_is C1.7-line-none-record 'd.lines.map(l => "cache_creation" in l.message.usage)' '[false]' && qa_is C1.7-line-none-record 'd.lines.map(l => [l.type, l.message.model, l.message.usage])' '[["assistant","claude-opus-5-5",{"input_tokens":0,"output_tokens":0,"cache_read_input_tokens":0,"cache_creation_input_tokens":1000000}]]' && qa_is C1.7-line-none-record 'd.prices.map(p => [p.id === d.lines[0].message.id, p.model])' '[[true,"claude-opus-5-5"]]' && qa_near C1.7-line-none-record 'd.prices[0].cost' 5`<br>13. [bash] `dir=$(qa_copy C1.7-lose-total); qa_record "$dir" total; qa_vitest C1.7-lose-total "$dir" server/metrics/measures.test.ts 'cache write durations .* prices a write with no separate durations at the 5-minute price$'; qa_copy_remove C1.7-lose-total`<br>14. [bash] `qa_is C1.7-lose-total 'd.passed' '[]' && qa_is C1.7-lose-total 'd.failed' '[{"name":"priceCall — cache write durations (#155) prices a write with no separate durations at the 5-minute price","message":"AssertionError: expected +0 to be close to 5, received difference is 5, but expected 5e-7"}]'`<br>15. [bash] `dir=$(qa_copy C1.7-2m); qa_replace "$dir/server/metrics/measures.test.ts" 'parsedCall({ cache_creation_input_tokens: 1_000_000 });' 'parsedCall({ cache_creation_input_tokens: 2_000_000 });'; qa_record "$dir" nothing; qa_vitest C1.7-2m "$dir" server/metrics/measures.test.ts 'cache write durations .* prices a write with no separate durations at the 5-minute price$'; qa_recorded C1.7-2m-record "$dir"; qa_copy_remove C1.7-2m`<br>16. [bash] `qa_is C1.7-2m-record 'd.lines.map(l => l.message.usage)' '[{"input_tokens":0,"output_tokens":0,"cache_read_input_tokens":0,"cache_creation_input_tokens":2000000}]' && qa_is C1.7-2m 'd.passed' '[]' && qa_is C1.7-2m 'd.failed' '[{"name":"priceCall — cache write durations (#155) prices a write with no separate durations at the 5-minute price","message":"AssertionError: expected 10 to be close to 5, received difference is 5, but expected 5e-7"}]'` | Step 10 exits 0: the test of T1.13 exists and passes on the revision. Step 12 exits 0: the parser gets exactly one line in this test, the line has the total write 1M and no `cache_creation`, and the test prices the call of this line: 5. Step 14 exits 0: with a parser that loses the total write, the test receives 0 and fails, so it prices the parsed line. Step 16 exits 0: with a total write of 2M in the line, the test receives 10, expects 5 and fails | Three worktree controls, each a wrong test of T1.13.<br>(1) It only checks that the cost is above 0: `qa_control N2.3 server/metrics/measures.test.ts 'expect(priceCall(parsed, DEFAULT_PRICING_TABLE)).toBeCloseTo(5, 6);' 'expect(priceCall(parsed, DEFAULT_PRICING_TABLE)).toBeGreaterThan(0);'` Step 10 exits 0. Step 16 exits 1: the test passes with 2M.<br>(2) Its helper always adds a separate duration to the line: `qa_control N2.3-line server/metrics/measures.test.ts 'cache_read_input_tokens: 0, ...usage },' 'cache_read_input_tokens: 0, cache_creation: { ephemeral_1h_input_tokens: 0 }, ...usage },'` Step 10 exits 0. Step 12 exits 1: the line has `cache_creation`.<br>(3) It prices its own total write, not the parsed total: `qa_control N2.3-own server/metrics/measures.test.ts 'expect(priceCall(parsed, DEFAULT_PRICING_TABLE)).toBeCloseTo(5, 6);' 'expect(priceCall({ ...parsed, usage: { ...parsed.usage, cacheCreateTokens: 1_000_000 } }, DEFAULT_PRICING_TABLE)).toBeCloseTo(5, 6);'` Step 10 exits 0. Steps 14 and 16 each exit 1: the test passes with the parser that loses the count, and with 2M |
