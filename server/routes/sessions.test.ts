import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiCall } from "../../shared/types.js";
import { buildApp } from "../app.js";
import type { PromptTextRecord } from "../ingest/parse-transcript.js";
import { buildRuntimeMetadata } from "../runtime.js";
import { Store } from "../store/store.js";
import { parseSessionsPageQuery, parseSessionsQuery, SESSIONS_TIMELINE_CAP } from "./sessions.js";

// Same local-Date convention as routes/metrics.test.ts and metrics/engine.test.ts
// — `grain.ts` buckets by *local* calendar day, so hardcoded "...Z" timestamps
// would make bucket assignment depend on the machine running the test.
function iso(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): string {
  return new Date(y, mo, d, h, mi, s).toISOString();
}

function call(overrides: Partial<ApiCall> = {}): ApiCall {
  return {
    uuid: `u-${Math.random()}`,
    sessionId: "s1",
    messageId: `m-${Math.random()}`,
    timestamp: iso(2026, 6, 14, 10, 0),
    model: "claude-sonnet-5",
    usage: { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 0, cacheCreateTokens: 0 },
    isSidechain: false,
    tools: [],
    cwd: "/repo/alpha",
    gitBranch: "main",
    version: "1.2.3",
    entrypoint: "cli",
    ...overrides,
  };
}

function prompt(
  sessionId: string,
  promptId: string,
  text: string,
  beforeTs: string,
): PromptTextRecord {
  // Prompt 1 minute before the call so derive-turns assigns the call to it
  // (a call with no preceding prompt never becomes a turn).
  const t = new Date(Date.parse(beforeTs) - 60_000).toISOString();
  return { sessionId, promptId, text, timestamp: t };
}

interface BuiltApp {
  app: FastifyInstance;
  store: Store;
}

function buildTestApp(): BuiltApp {
  // Default to runtime metadata so cost sort, trace cost projection, and
  // realistic cacheSavings all work end-to-end; validation 400s don't care.
  const metadata = buildRuntimeMetadata();
  const store = new Store({
    onInvalidate: () => {},
    pricer: metadata.pricer,
    pricing: metadata.pricing,
  });
  // Isolated, never-written path: readLocalStore treats ENOENT as "no
  // local store yet" and returns the default, so this never touches disk
  // — but it keeps handlePageRequest's tag lookup from falling back to
  // the real ~/.claude-lens/local.json on whatever machine runs the test.
  const localStorePath = join(tmpdir(), `claude-lens-test-unused-${Math.random()}`, "local.json");
  const app = buildApp({ store, logger: false, metadata, localStorePath });
  return { app, store };
}

/**
 * Applies one assistant call + one matching prompt to a session so
 * `deriveTurns` produces a single turn. Returns the session id.
 */
function addSession(
  store: Store,
  args: {
    sessionId: string;
    timestamp: string;
    model?: string;
    project?: string;
    branch?: string;
    inputTokens?: number;
    outputTokens?: number;
  },
): void {
  const ts = args.timestamp;
  const promptId = `p-${args.sessionId}`;
  store.applyRecords(args.sessionId, {
    calls: [
      call({
        sessionId: args.sessionId,
        messageId: `m-${args.sessionId}-1`,
        timestamp: ts,
        model: args.model ?? "claude-sonnet-5",
        cwd: args.project ?? "/repo/alpha",
        gitBranch: args.branch ?? "main",
        usage: {
          inputTokens: args.inputTokens ?? 1000,
          outputTokens: args.outputTokens ?? 100,
          cacheReadTokens: 0,
          cacheCreateTokens: 0,
        },
      }),
    ],
    prompts: [prompt(args.sessionId, promptId, "hi", ts)],
    toolResultBytes: [],
    compactions: [],
    rawLines: 0,
    skippedLines: 0,
    duplicateCount: 0,
    malformedCount: 0,
  });
}

describe("GET /api/sessions — validation", () => {
  let app: FastifyInstance;
  let store: Store;

  beforeEach(() => {
    ({ app, store } = buildTestApp());
  });

  afterEach(async () => {
    store.stop();
    await app.close();
  });

  it("rejects negative offset with a typed 400", async () => {
    const response = await app.inject({ method: "GET", url: "/api/sessions?offset=-1" });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("non-negative") });
  });

  it("silently caps limit at the documented maximum and surfaces it via a response header", async () => {
    // 99999 > MAX (100) — route silently caps to 100 and sets the header.
    const response = await app.inject({ method: "GET", url: "/api/sessions?limit=99999" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["x-sessions-limit-capped"]).toBe("100");
    // No sessions in the store — page is just empty.
    expect(response.json().items).toEqual([]);
  });

  it("rejects an unknown sort key with 400", async () => {
    const response = await app.inject({ method: "GET", url: "/api/sessions?sort=garbage" });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("sort must be") });
  });

  it("rejects from > to with 400 (cross-field date contradiction)", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/sessions?from=${iso(2026, 6, 20)}&to=${iso(2026, 6, 10)}`,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("from must be <= to") });
  });
});

describe("GET /api/sessions — filtering and sorting", () => {
  let app: FastifyInstance;
  let store: Store;

  beforeEach(() => {
    ({ app, store } = buildTestApp());
    // 6 sessions with varied firstAt/cost/project/model/branch. Two sessions
    // share firstAt so the deterministic tie-break on sessionId gets
    // exercised by every sort test below.
    addSession(store, {
      sessionId: "s-a",
      timestamp: iso(2026, 6, 10, 10, 0),
      project: "/repo/alpha",
      branch: "main",
      inputTokens: 100,
      outputTokens: 10,
    });
    addSession(store, {
      sessionId: "s-b",
      timestamp: iso(2026, 6, 12, 10, 0),
      project: "/repo/beta",
      branch: "feature",
      inputTokens: 5000,
      outputTokens: 500,
    });
    addSession(store, {
      sessionId: "s-c",
      timestamp: iso(2026, 6, 11, 10, 0),
      project: "/repo/alpha",
      branch: "main",
      inputTokens: 2000,
      outputTokens: 200,
    });
    addSession(store, {
      sessionId: "s-d",
      timestamp: iso(2026, 6, 14, 10, 0),
      project: "/repo/gamma",
      branch: "main",
      model: "claude-haiku-4-5",
      inputTokens: 100,
      outputTokens: 10,
    });
    addSession(store, {
      sessionId: "s-e",
      timestamp: iso(2026, 6, 13, 10, 0),
      project: "/repo/beta",
      branch: "main",
      inputTokens: 300,
      outputTokens: 30,
    });
    addSession(store, {
      sessionId: "s-f",
      timestamp: iso(2026, 6, 9, 10, 0),
      project: "/repo/alpha",
      branch: "feature",
      inputTokens: 100,
      outputTokens: 10,
    });
  });

  afterEach(async () => {
    store.stop();
    await app.close();
  });

  it("sort=lastAt is the default and returns recent-first", async () => {
    const response = await app.inject({ method: "GET", url: "/api/sessions" });
    expect(response.statusCode).toBe(200);
    const ids = response.json().items.map((item: { sessionId: string }) => item.sessionId);
    // s-d (Jul 14) -> s-e (Jul 13) -> s-b (Jul 12) -> s-c (Jul 11) -> s-a (Jul 10) -> s-f (Jul 9).
    expect(ids).toEqual(["s-d", "s-e", "s-b", "s-c", "s-a", "s-f"]);
  });

  it("each supported sort key works and order=asc reverses it", async () => {
    // buildTestApp injects the default pricer so cost values differ across
    // sessions — meaningful cost ordering below. Single-call sessions all
    // have durationMs = 0, so durationMs is a pure tie-break test.
    const cases: Array<{
      sort: string;
      desc: string[];
      asc: string[];
    }> = [
      // cost desc: s-b (largest input) > s-c > s-e > s-a/s-f (tied,
      // tie-break-ordered asc on sessionId) > s-d (same tokens as s-a, but
      // on Haiku 4.5, which costs half of Sonnet 5's rate).
      {
        sort: "costComputed",
        desc: ["s-b", "s-c", "s-e", "s-a", "s-f", "s-d"],
        asc: ["s-d", "s-a", "s-f", "s-e", "s-c", "s-b"],
      },
      // All durations 0 → tie-break is asc on sessionId regardless of direction.
      {
        sort: "durationMs",
        desc: ["s-a", "s-b", "s-c", "s-d", "s-e", "s-f"],
        asc: ["s-a", "s-b", "s-c", "s-d", "s-e", "s-f"],
      },
      // maxTurnCost mirrors costComputed (one turn per session here).
      {
        sort: "maxTurnCostComputed",
        desc: ["s-b", "s-c", "s-e", "s-a", "s-f", "s-d"],
        asc: ["s-d", "s-a", "s-f", "s-e", "s-c", "s-b"],
      },
    ];
    for (const { sort, desc, asc } of cases) {
      const descResp = await app.inject({ method: "GET", url: `/api/sessions?sort=${sort}` });
      expect(descResp.statusCode).toBe(200);
      expect(descResp.json().items.map((i: { sessionId: string }) => i.sessionId)).toEqual(desc);

      const ascResp = await app.inject({
        method: "GET",
        url: `/api/sessions?sort=${sort}&order=asc`,
      });
      expect(ascResp.statusCode).toBe(200);
      expect(ascResp.json().items.map((i: { sessionId: string }) => i.sessionId)).toEqual(asc);
    }
  });

  it("sort=cacheSavingsComputed works (all values 0 today, so order is pure tie-break)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?sort=cacheSavingsComputed",
    });
    expect(response.statusCode).toBe(200);
    // Pure deterministic tie-break on sessionId asc.
    expect(response.json().items.map((i: { sessionId: string }) => i.sessionId)).toEqual([
      "s-a",
      "s-b",
      "s-c",
      "s-d",
      "s-e",
      "s-f",
    ]);
  });

  it("CSV filters apply per dimension — project, model, branch", async () => {
    // project filter — alpha + beta (excludes gamma/s-d).
    const byProject = await app.inject({
      method: "GET",
      url: "/api/sessions?project=/repo/alpha,/repo/beta",
    });
    expect(byProject.statusCode).toBe(200);
    const projectIds = byProject
      .json()
      .items.map((i: { sessionId: string }) => i.sessionId)
      .sort();
    expect(projectIds).toEqual(["s-a", "s-b", "s-c", "s-e", "s-f"]);

    // model filter — only haiku sessions (s-d).
    const byModel = await app.inject({
      method: "GET",
      url: "/api/sessions?model=claude-haiku-4-5",
    });
    expect(byModel.statusCode).toBe(200);
    expect(byModel.json().items.map((i: { sessionId: string }) => i.sessionId)).toEqual(["s-d"]);

    // branch filter — only feature (s-b, s-f).
    const byBranch = await app.inject({
      method: "GET",
      url: "/api/sessions?branch=feature",
    });
    expect(byBranch.statusCode).toBe(200);
    const branchIds = byBranch
      .json()
      .items.map((i: { sessionId: string }) => i.sessionId)
      .sort();
    expect(branchIds).toEqual(["s-b", "s-f"]);
  });

  it("host filter matches the real per-session host (#P4-15, ARCH-settings-local-store.md A7)", async () => {
    // This fixture's sessions are seeded via `store.applyRecords` with no
    // `rootPath` (3rd arg omitted), so the Store's real host resolution
    // (derive-session.ts) falls back to "unlabeled" — no scan root was ever
    // recorded for them. That's a real value now, not the old synthetic
    // "default" constant every session used to share pre-#P4-15.

    // Match: include "unlabeled" in the chip → every session returns.
    const matching = await app.inject({
      method: "GET",
      url: "/api/sessions?host=unlabeled",
    });
    expect(matching.statusCode).toBe(200);
    expect(matching.json().items).toHaveLength(6);

    // Miss: any chip value that doesn't match returns nothing.
    const nonMatching = await app.inject({
      method: "GET",
      url: "/api/sessions?host=other-host",
    });
    expect(nonMatching.statusCode).toBe(200);
    expect(nonMatching.json().items).toEqual([]);
    expect(nonMatching.json().total).toBe(0);
  });

  it("range filter is inclusive on both bounds and compares by epoch ms (review #14)", async () => {
    // Range covers s-a (Jul 10), s-b (Jul 12), s-c (Jul 11). Inclusive on
    // both bounds now (review #14): s-b at exactly `to` MUST be included
    // (pre-fix was half-open on `to` and silently excluded it — that broke
    // ChartCard's daily point-drill which emits `from === to === dayStart`).
    const response = await app.inject({
      method: "GET",
      url: `/api/sessions?from=${iso(2026, 6, 10)}&to=${iso(2026, 6, 12, 10, 0, 0)}`,
    });
    expect(response.statusCode).toBe(200);
    const ids = response
      .json()
      .items.map((i: { sessionId: string }) => i.sessionId)
      .sort();
    expect(ids).toEqual(["s-a", "s-b", "s-c"]);
  });

  it("range filter accepts equivalent ISO representations (epoch ms comparison, review #14)", async () => {
    // Same instant in two equivalent ISO forms — pre-fix compared strings,
    // which would have ordered "...Z" vs "+00:00" differently. Post-fix
    // parses both to epoch ms, so equivalent representations agree.
    const withZ = await app.inject({
      method: "GET",
      url: `/api/sessions?from=${iso(2026, 6, 10)}&to=${iso(2026, 6, 13)}`,
    });
    // URL-encoded "+00:00" so the route receives the offset form rather than
    // a literal `+` (URL semantics turn `+` into space).
    const withOffset = await app.inject({
      method: "GET",
      url: `/api/sessions?from=${iso(2026, 6, 10)}&to=${encodeURIComponent(
        iso(2026, 6, 13).replace("Z", "+00:00"),
      )}`,
    });
    expect(withOffset.statusCode).toBe(200);
    expect(withZ.json().total).toBe(withOffset.json().total);
  });

  it("daily drill point (from === to) returns sessions at that exact instant (review #14)", async () => {
    // The fix specifically enables ChartCard's daily drill: the canvas click
    // builds `/sessions?from=dayStart&to=dayStart`. Pre-fix the half-open
    // upper bound excluded every session, so the drill landed on an empty
    // Sessions page. Post-fix both bounds inclusive → s-c (Jul 11 10:00)
    // lands.
    const response = await app.inject({
      method: "GET",
      url: `/api/sessions?from=${iso(2026, 6, 11, 10, 0, 0)}&to=${iso(2026, 6, 11, 10, 0, 0)}`,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().total).toBe(1);
    expect(response.json().items[0].sessionId).toBe("s-c");
  });

  it("rejects an empty CSV filter as 400 (no silent 'no-filter' fallback)", async () => {
    const response = await app.inject({ method: "GET", url: "/api/sessions?project=" });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("project") });
  });
});

describe("GET /api/sessions — pagination, trace, and meta", () => {
  let app: FastifyInstance;
  let store: Store;

  beforeEach(() => {
    ({ app, store } = buildTestApp());
    // 20 sessions in insertion order s-00..s-19. lastAt increases with
    // sessionId so the default sort (lastAt desc) yields a deterministic
    // recent-first ordering that the pagination tests can rely on.
    for (let i = 0; i < 20; i++) {
      const id = `s-${String(i).padStart(2, "0")}`;
      addSession(store, {
        sessionId: id,
        timestamp: iso(2026, 6, 1 + i, 10, 0),
      });
    }
  });

  afterEach(async () => {
    store.stop();
    await app.close();
  });

  it("paginates deterministically — two consecutive pages have no overlap and total is 20", async () => {
    const page1 = await app.inject({ method: "GET", url: "/api/sessions?limit=10&offset=0" });
    const page2 = await app.inject({ method: "GET", url: "/api/sessions?limit=10&offset=10" });

    expect(page1.statusCode).toBe(200);
    expect(page2.statusCode).toBe(200);
    expect(page1.json().total).toBe(20);
    expect(page2.json().total).toBe(20);
    expect(page1.json().items).toHaveLength(10);
    expect(page2.json().items).toHaveLength(10);

    const ids1 = new Set(page1.json().items.map((i: { sessionId: string }) => i.sessionId));
    const ids2 = new Set(page2.json().items.map((i: { sessionId: string }) => i.sessionId));
    for (const id of ids2) expect(ids1.has(id)).toBe(false);
  });

  it("include=trace is accepted on small pages and produces cumulative priced turns", async () => {
    // Build a separate app with runtime metadata so trace has a real pricer.
    const meta = buildRuntimeMetadata();
    const traceStore = new Store({
      onInvalidate: () => {},
      pricer: meta.pricer,
      pricing: meta.pricing,
    });
    addSession(traceStore, {
      sessionId: "s-trace",
      timestamp: iso(2026, 6, 10, 10, 0),
      inputTokens: 1000,
      outputTokens: 100,
    });
    const traceApp = buildApp({ store: traceStore, logger: false, metadata: meta });

    try {
      const response = await traceApp.inject({
        method: "GET",
        url: "/api/sessions?include=trace&limit=5",
      });
      expect(response.statusCode).toBe(200);
      const items = response.json().items;
      expect(items).toHaveLength(1);
      expect(items[0].trace).toBeDefined();
      expect(items[0].trace).toHaveLength(1);
      // Cumulative cost for one turn with 1000 input + 100 output, default
      // sonnet rates (5/1M input, 25/1M output): 1000*5/1M + 100*25/1M =
      // 0.005 + 0.0025 = 0.0075.
      expect(items[0].trace[0].cost).toBeCloseTo(0.0075);
      expect(items[0].trace[0].turnIndex).toBe(0);
    } finally {
      traceStore.stop();
      await traceApp.close();
    }
  });

  it("include=trace merges main and sidechain segments that share a prompt", async () => {
    const meta = buildRuntimeMetadata();
    const traceStore = new Store({
      onInvalidate: () => {},
      pricer: meta.pricer,
      pricing: meta.pricing,
    });
    const sessionId = "s-trace-sidechain";
    const mainAt = iso(2026, 6, 10, 10, 0);
    const sidechainAt = iso(2026, 6, 10, 10, 1);
    traceStore.applyRecords(sessionId, {
      calls: [
        call({
          sessionId,
          messageId: "main",
          timestamp: mainAt,
          usage: { inputTokens: 1000, outputTokens: 0, cacheReadTokens: 0, cacheCreateTokens: 0 },
        }),
        call({
          sessionId,
          messageId: "side",
          timestamp: sidechainAt,
          isSidechain: true,
          usage: { inputTokens: 500, outputTokens: 0, cacheReadTokens: 0, cacheCreateTokens: 0 },
        }),
      ],
      prompts: [prompt(sessionId, "p-sidechain", "hi", mainAt)],
      toolResultBytes: [],
      compactions: [],
      rawLines: 0,
      skippedLines: 0,
      duplicateCount: 0,
      malformedCount: 0,
    });
    const traceApp = buildApp({ store: traceStore, logger: false, metadata: meta });

    try {
      const response = await traceApp.inject({
        method: "GET",
        url: "/api/sessions?include=trace&limit=5",
      });
      const trace = response.json().items[0].trace;
      expect(trace).toHaveLength(1);
      expect(trace[0].cost).toBeCloseTo(0.0075);
    } finally {
      traceStore.stop();
      await traceApp.close();
    }
  });

  it("include=trace rejects with 400 when limit exceeds the trace cap", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?include=trace&limit=999",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("include=trace") });
  });

  it("meta.matchedExtent spans the earliest/latest of the filtered set, or null when empty", async () => {
    const withMatches = await app.inject({
      method: "GET",
      url: `/api/sessions?from=${iso(2026, 6, 5)}&to=${iso(2026, 6, 25)}`,
    });
    expect(withMatches.statusCode).toBe(200);
    const extent = withMatches.json().meta.matchedExtent;
    expect(extent).not.toBeNull();
    expect(typeof extent.from).toBe("string");
    expect(typeof extent.to).toBe("string");
    expect(Date.parse(extent.from)).toBeLessThanOrEqual(Date.parse(extent.to));

    // Empty match set — no sessions in this window.
    const noMatches = await app.inject({
      method: "GET",
      url: `/api/sessions?from=${iso(2030, 0, 1)}&to=${iso(2030, 0, 2)}`,
    });
    expect(noMatches.statusCode).toBe(200);
    expect(noMatches.json().meta.matchedExtent).toBeNull();
    expect(noMatches.json().total).toBe(0);
    expect(noMatches.json().items).toEqual([]);
  });

  it("computes matchedExtent by instant when equivalent ISO forms sort differently as strings", async () => {
    const { app: extentApp, store: extentStore } = buildTestApp();
    const offsetEarlier = "2026-07-01T01:00:00+02:00"; // 2026-06-30T23:00:00Z
    const zuluLater = "2026-07-01T00:00:00Z";
    addSession(extentStore, { sessionId: "s-offset-earlier", timestamp: offsetEarlier });
    addSession(extentStore, { sessionId: "s-zulu-later", timestamp: zuluLater });

    try {
      const response = await extentApp.inject({ method: "GET", url: "/api/sessions" });
      expect(response.statusCode).toBe(200);
      expect(response.json().meta.matchedExtent).toEqual({
        from: offsetEarlier,
        to: zuluLater,
      });
    } finally {
      extentStore.stop();
      await extentApp.close();
    }
  });

  it('meta.matchedExtent ignores a session with no parsed calls yet (firstAt/lastAt still "")', async () => {
    // A session discovered but not yet tailed past its first line (or one
    // whose only lines so far don't produce an ApiCall) derives firstAt/
    // lastAt as "" (derive-session.ts's unset sentinel). "" sorts before
    // every real timestamp, so without a guard it would corrupt the extent
    // to an empty string — which then fails /api/metrics's date validation
    // when a caller (e.g. the dashboard's RecordsStrip) forwards it as
    // range.from. No from/to here (RecordsStrip's real query has none,
    // decision A7) — a date filter would exclude "" via
    // `session.firstAt < params.from` before the extent is even computed,
    // masking the bug this test guards against.
    store.applyRecords("s-empty", {
      calls: [],
      prompts: [],
      toolResultBytes: [],
      compactions: [],
      rawLines: 0,
      skippedLines: 0,
      duplicateCount: 0,
      malformedCount: 0,
    });

    const response = await app.inject({ method: "GET", url: "/api/sessions?limit=1" });
    expect(response.statusCode).toBe(200);
    expect(response.json().total).toBe(21);
    const extent = response.json().meta.matchedExtent;
    expect(extent).not.toBeNull();
    expect(extent.from).not.toBe("");
    expect(extent.to).not.toBe("");
    expect(Date.parse(extent.from)).toBeLessThanOrEqual(Date.parse(extent.to));
  });

  it('sort=lastAt always places a session with no parsed calls yet (lastAt still "") last, regardless of order', async () => {
    // "" (derive-session.ts's unset sentinel) sorts lexically before every
    // real ISO timestamp, so under order=asc an in-progress session would
    // otherwise jump to the very top of the list instead of staying at the
    // bottom where an unset session belongs in either direction.
    store.applyRecords("s-empty", {
      calls: [],
      prompts: [],
      toolResultBytes: [],
      compactions: [],
      rawLines: 0,
      skippedLines: 0,
      duplicateCount: 0,
      malformedCount: 0,
    });

    const desc = await app.inject({
      method: "GET",
      url: "/api/sessions?sort=lastAt&order=desc&limit=25",
    });
    const descItems = desc.json().items as Array<{ sessionId: string }>;
    expect(descItems.at(-1)?.sessionId).toBe("s-empty");

    const asc = await app.inject({
      method: "GET",
      url: "/api/sessions?sort=lastAt&order=asc&limit=25",
    });
    const ascItems = asc.json().items as Array<{ sessionId: string }>;
    expect(ascItems.at(-1)?.sessionId).toBe("s-empty");
  });

  it("meta.globalCapture reflects the unfiltered file set — filter-independent", async () => {
    // Mark one session's sidecar so the OR-aggregate flips a flag.
    store.markSidecarPresent("s-05", "cost");

    // Unfiltered view — hasCostSamples must be true.
    const unfiltered = await app.inject({ method: "GET", url: "/api/sessions" });
    expect(unfiltered.statusCode).toBe(200);
    expect(unfiltered.json().meta.globalCapture.hasCostSamples).toBe(true);

    // Filtered to a window that EXCLUDES s-05 — globalCapture must STILL
    // reflect the unfiltered file set (this is the section-level lock).
    const filtered = await app.inject({
      method: "GET",
      url: `/api/sessions?from=${iso(2026, 6, 1)}&to=${iso(2026, 6, 5)}`,
    });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().meta.globalCapture.hasCostSamples).toBe(true);
    expect(filtered.json().total).toBeLessThan(20);
  });

  it("meta.captureSummary counts capturing sessions and the most recent capture (#P4-15)", async () => {
    const noCapture = await app.inject({ method: "GET", url: "/api/sessions" });
    expect(noCapture.json().meta.captureSummary).toEqual({
      capturingSessions: 0,
      lastCapturedAt: null,
    });

    store.markSidecarPresent("s-05", "cost");
    store.flushAll();
    const withCapture = await app.inject({ method: "GET", url: "/api/sessions" });
    const summary = withCapture.json().meta.captureSummary;
    expect(summary.capturingSessions).toBe(1);
    expect(summary.lastCapturedAt).not.toBeNull();
  });

  it("meta.globalCapture.costBasis reads 'observed' for an L-only fleet (review M2)", async () => {
    // Per-session tier.costBasis is `hasCostSamples || hasCostLog` in
    // derive-session.ts; an L-only session is therefore "observed". The
    // fleet-level meta.globalCapture.costBasis used to key off
    // `hasCostSamples` only, so an L-only fleet reported "computed" while
    // every per-session tier said "observed" — inconsistent. Post-fix the
    // aggregate matches the per-session predicate.
    store.applyCostLog([
      {
        sessionId: "s-05",
        timestamp: iso(2026, 6, 5, 10, 0),
        costUsd: 1.5,
        durationMs: 1000,
        model: "claude-sonnet-5",
        dir: "/repo/alpha",
        contextPct: 0,
        cacheRead: 0,
        cacheWrite: 0,
        linesAdded: 0,
        linesRemoved: 0,
      },
    ]);
    store.flushAll();

    // Per-session predicate confirms the L-only session is observed.
    expect(store.getSession("s-05")?.tier.costBasis).toBe("observed");
    expect(store.getSession("s-05")?.tier.hasCostLog).toBe(true);
    expect(store.getSession("s-05")?.tier.hasCostSamples).toBe(false);

    // Fleet aggregate now agrees (the bug).
    const response = await app.inject({ method: "GET", url: "/api/sessions" });
    expect(response.statusCode).toBe(200);
    expect(response.json().meta.globalCapture).toMatchObject({
      hasCostLog: true,
      hasCostSamples: false,
      costBasis: "observed",
    });
  });
});

describe("GET /api/sessions — app registration regression guard", () => {
  let app: FastifyInstance;
  let store: Store;

  beforeEach(() => {
    ({ app, store } = buildTestApp());
    addSession(store, {
      sessionId: "s-reg",
      timestamp: iso(2026, 6, 10, 10, 0),
    });
  });

  afterEach(async () => {
    store.stop();
    await app.close();
  });

  it("GET /api/sessions resolves to 200 (route is registered exactly once)", async () => {
    const response = await app.inject({ method: "GET", url: "/api/sessions" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveProperty("items");
    expect(response.json()).toHaveProperty("total");
    expect(response.json()).toHaveProperty("meta");
  });

  it("POST /api/metrics still resolves (existing routes are unchanged)", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/metrics",
      payload: {
        measures: ["apiCalls"],
        dimensions: [],
        grain: "day",
        range: { from: iso(2026, 6, 9), to: iso(2026, 6, 11) },
      },
    });
    expect(response.statusCode).toBe(200);
    expect(Array.isArray(response.json())).toBe(true);
  });

  it("parseSessionsQuery unit — covers CSV/empty/range/sort/integer validation in isolation", () => {
    // Lightweight unit checks so a future parser refactor stays honest with
    // the route-level integration tests above.
    expect(parseSessionsQuery({ sort: "lastAt", order: "desc", limit: "5", offset: "0" })).toEqual({
      sort: "lastAt",
      order: "desc",
      limit: 5,
      offset: 0,
    });
    expect(typeof parseSessionsQuery({ sort: "nope" })).toBe("string");
    expect(typeof parseSessionsQuery({ limit: "abc" })).toBe("string");
    expect(typeof parseSessionsQuery({ offset: -1 })).toBe("string");
    expect(typeof parseSessionsQuery({ project: "" })).toBe("string");
    expect(typeof parseSessionsQuery({ from: "nope", to: iso(2026, 6, 1) })).toBe("string");
    expect(typeof parseSessionsQuery({ from: iso(2026, 6, 2), to: iso(2026, 6, 1) })).toBe(
      "string",
    );
    expect(parseSessionsQuery({ project: "a,b" })).toMatchObject({ project: ["a", "b"] });
  });
});

// ---------------------------------------------------------------------------
// Page projection (#P4-4 / ARCH-sessions-page T2)
// ---------------------------------------------------------------------------

describe("GET /api/sessions?view=page — validation", () => {
  let app: FastifyInstance;
  let store: Store;

  beforeEach(() => {
    ({ app, store } = buildTestApp());
  });

  afterEach(async () => {
    store.stop();
    await app.close();
  });

  it("rejects view=page requests without explicit page fields", async () => {
    // A view=page request without from/to is technically allowed (compare-
    // only path), but if it carries page-only filters they still need to be
    // well-formed.
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?view=page&minCostComputed=not-a-number",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("minCostComputed") });
  });

  it("rejects contradictory cost bounds (min > max)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?view=page&minCostComputed=10&maxCostComputed=1",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("minCostComputed") });
  });

  it("rejects more than 3 session IDs in compare hydration", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?view=page&sessionId=a,b,c,d",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("sessionId") });
  });

  it("rejects duplicate session IDs", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?view=page&sessionId=a,b,a",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: expect.stringContaining("sessionId") });
  });

  it("rejects view=page&include=trace (cross-projection modifier)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?view=page&include=trace",
    });
    expect(response.statusCode).toBe(400);
  });

  it("rejects include=timeline without view=page", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?include=timeline",
    });
    expect(response.statusCode).toBe(400);
  });

  it("accepts the wider page sort union", async () => {
    const cases = [
      "totalTokens",
      "turnCount",
      "cacheHitPct",
      "costObserved",
      "gateScore",
      "branch",
      "version",
    ];
    for (const sort of cases) {
      const response = await app.inject({
        method: "GET",
        url: `/api/sessions?view=page&sort=${sort}&from=${iso(2026, 6, 1)}&to=${iso(2026, 6, 30)}`,
      });
      expect(response.statusCode).toBe(200);
    }
  });
});

describe("GET /api/sessions?view=page — projection behavior", () => {
  let app: FastifyInstance;
  let store: Store;

  beforeEach(() => {
    ({ app, store } = buildTestApp());
    // 4 sessions with distinct firstAt, project, model — enough to exercise
    // page-row sorting, timeline projection, and compare hydration.
    addSession(store, {
      sessionId: "s-a",
      timestamp: iso(2026, 6, 10, 10, 0),
      project: "/repo/alpha",
      branch: "main",
      inputTokens: 100,
      outputTokens: 10,
    });
    addSession(store, {
      sessionId: "s-b",
      timestamp: iso(2026, 6, 12, 10, 0),
      project: "/repo/beta",
      branch: "feature",
      inputTokens: 5000,
      outputTokens: 500,
    });
    addSession(store, {
      sessionId: "s-c",
      timestamp: iso(2026, 6, 11, 10, 0),
      project: "/repo/alpha",
      branch: "main",
      inputTokens: 2000,
      outputTokens: 200,
    });
    addSession(store, {
      sessionId: "s-d",
      timestamp: iso(2026, 6, 14, 10, 0),
      project: "/repo/gamma",
      branch: "main",
      model: "claude-haiku-4-5",
      inputTokens: 100,
      outputTokens: 10,
    });
  });

  afterEach(async () => {
    store.stop();
    await app.close();
  });

  it("returns strict page rows with totalTokens computed server-side", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/sessions?view=page&sort=costComputed&order=desc&from=${iso(2026, 6, 1)}&to=${iso(2026, 6, 30)}`,
    });
    expect(response.statusCode).toBe(200);
    const items = response.json().items;
    expect(items).toHaveLength(4);
    for (const item of items) {
      expect(item).toHaveProperty("models");
      expect(item).toHaveProperty("entrypoint");
      expect(item).toHaveProperty("version");
      expect(item).toHaveProperty("host");
      expect(item).toHaveProperty("totalTokens");
      expect(item).toHaveProperty("cacheHitPct");
      expect(item).toHaveProperty("hasDrilldown");
      expect(item).toHaveProperty("tier");
    }
  });

  it("paginates deterministically — sort by totalTokens respects tie-break", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/sessions?view=page&sort=totalTokens&order=desc&limit=2&offset=0&from=${iso(2026, 6, 1)}&to=${iso(2026, 6, 30)}`,
    });
    expect(response.statusCode).toBe(200);
    const ids = response.json().items.map((i: { sessionId: string }) => i.sessionId);
    expect(ids).toHaveLength(2);
    const next = await app.inject({
      method: "GET",
      url: `/api/sessions?view=page&sort=totalTokens&order=desc&limit=2&offset=2&from=${iso(2026, 6, 1)}&to=${iso(2026, 6, 30)}`,
    });
    const nextIds = next.json().items.map((i: { sessionId: string }) => i.sessionId);
    expect(nextIds).toHaveLength(2);
    // No overlap, total preserved across pages.
    for (const id of nextIds) expect(ids.includes(id)).toBe(false);
    expect(response.json().total).toBe(next.json().total);
  });

  it("hydrates comparison only for IDs in the active population", async () => {
    // sessionId=... with no range — only IDs that exist in the store are returned.
    const response = await app.inject({
      method: "GET",
      url: "/api/sessions?view=page&sessionId=s-a,s-missing,s-c",
    });
    expect(response.statusCode).toBe(200);
    const ids = response
      .json()
      .items.map((i: { sessionId: string }) => i.sessionId)
      .sort();
    expect(ids).toEqual(["s-a", "s-c"]);
  });

  it("timeline projection discloses invalid-time exclusions and sampling", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/sessions?view=page&include=timeline&from=${iso(2026, 6, 1)}&to=${iso(2026, 6, 30)}`,
    });
    expect(response.statusCode).toBe(200);
    const timeline = response.json().timeline;
    expect(timeline).toBeDefined();
    expect(timeline.matched).toBe(4);
    expect(timeline.eligible).toBe(4);
    expect(timeline.returned).toBe(4);
    expect(timeline.sampled).toBe(false);
    expect(timeline.excludedInvalidTime).toBe(0);
    expect(timeline.items).toHaveLength(4);
  });

  it("timeline sampling caps at SESSIONS_TIMELINE_CAP and reports sampled=true", async () => {
    // Build a separate store with > SESSIONS_TIMELINE_CAP sessions.
    const bigApp = buildApp({ store, logger: false, metadata: buildRuntimeMetadata() });
    try {
      // Synthesize enough sessions to exceed the cap. The existing 4 plus
      // SESSIONS_TIMELINE_CAP more (deterministic ISO dates, one per day).
      for (let i = 0; i < SESSIONS_TIMELINE_CAP + 100; i++) {
        addSession(store, {
          sessionId: `bulk-${String(i).padStart(4, "0")}`,
          timestamp: iso(2025, 0, 1 + (i % 365)),
          project: "/repo/bulk",
        });
      }
      const response = await bigApp.inject({
        method: "GET",
        url: `/api/sessions?view=page&include=timeline&from=${iso(2025, 0, 1)}&to=${iso(2025, 11, 31, 23, 59)}`,
      });
      expect(response.statusCode).toBe(200);
      const timeline = response.json().timeline;
      expect(timeline.returned).toBeLessThanOrEqual(SESSIONS_TIMELINE_CAP);
      expect(timeline.sampled).toBe(true);
      // matched >= eligible (in this fixture no sessions have invalid times)
      expect(timeline.matched).toBeGreaterThan(SESSIONS_TIMELINE_CAP);
    } finally {
      await bigApp.close();
    }
  });

  it("preserves sessionId hydration as a population narrow even with range", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/sessions?view=page&sessionId=s-a&from=${iso(2026, 6, 11)}&to=${iso(2026, 6, 30)}`,
    });
    expect(response.statusCode).toBe(200);
    // s-a is at firstAt=Jul 10, outside the range — narrow drops it even
    // though the sessionId allowlist contains it.
    expect(response.json().items).toEqual([]);
  });

  it("keeps the section-level lock — globalCapture is filter-independent", async () => {
    // Mark one session with cost sidecar; globalCapture should reflect the
    // unfiltered file set even under a narrow filter.
    store.markSidecarPresent("s-b", "cost");
    const filtered = await app.inject({
      method: "GET",
      url: `/api/sessions?view=page&from=${iso(2026, 6, 1)}&to=${iso(2026, 6, 5)}`,
    });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().meta.globalCapture.hasCostSamples).toBe(true);
  });
});

describe("parseSessionsPageQuery — unit coverage", () => {
  it("returns the typed params for a valid request", () => {
    const parsed = parseSessionsPageQuery({
      view: "page",
      sort: "totalTokens",
      order: "desc",
      offset: 0,
      limit: 25,
      from: "2026-07-01",
      to: "2026-07-31",
      project: "alpha,beta",
      entrypoint: "cli,sdk",
      minCostComputed: "0",
      maxCostComputed: "5",
      hasDrilldown: "true",
      sessionId: "a,b",
      include: "timeline",
    });
    expect(typeof parsed).toBe("object");
    expect(parsed).toMatchObject({
      view: "page",
      sort: "totalTokens",
      entrypoint: ["cli", "sdk"],
      hasDrilldown: true,
      sessionId: ["a", "b"],
      include: "timeline",
    });
  });

  it("rejects unknown sort values", () => {
    expect(typeof parseSessionsPageQuery({ view: "page", sort: "bogus" })).toBe("string");
  });

  it("rejects contradictory cost bounds", () => {
    expect(
      typeof parseSessionsPageQuery({
        view: "page",
        minCostComputed: 5,
        maxCostComputed: 1,
      }),
    ).toBe("string");
  });

  it("rejects non-boolean hasDrilldown", () => {
    expect(typeof parseSessionsPageQuery({ view: "page", hasDrilldown: "yes" })).toBe("string");
  });

  it("rejects more than 3 session IDs", () => {
    expect(typeof parseSessionsPageQuery({ view: "page", sessionId: "a,b,c,d" })).toBe("string");
  });
});

describe("PUT /api/sessions/:id/tags (#P4-15)", () => {
  let app: FastifyInstance;
  let store: Store;
  let dir: string;
  let localStorePath: string;

  beforeEach(async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    dir = await mkdtemp(join(tmpdir(), "claude-lens-sessions-tags-"));
    localStorePath = join(dir, "local.json");

    const metadata = buildRuntimeMetadata();
    store = new Store({
      onInvalidate: () => {},
      pricer: metadata.pricer,
      pricing: metadata.pricing,
    });
    addSession(store, { sessionId: "s1", timestamp: iso(2026, 6, 14, 10, 0) });
    app = buildApp({ store, logger: false, localStorePath });
  });

  afterEach(async () => {
    store.stop();
    await app.close();
    const { rm } = await import("node:fs/promises");
    await rm(dir, { recursive: true, force: true });
  });

  it("attaches tags to a known session and GET reflects them", async () => {
    const put = await app.inject({
      method: "PUT",
      url: "/api/sessions/s1/tags",
      payload: { tags: ["important", "follow-up"] },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toEqual({ tags: ["important", "follow-up"] });

    const get = await app.inject({ method: "GET", url: "/api/sessions?view=page&sessionId=s1" });
    const item = get.json().items.find((i: { sessionId: string }) => i.sessionId === "s1");
    expect(item.tags).toEqual(["important", "follow-up"]);
  });

  it("404s for an unknown session", async () => {
    const put = await app.inject({
      method: "PUT",
      url: "/api/sessions/unknown/tags",
      payload: { tags: ["x"] },
    });
    expect(put.statusCode).toBe(404);
  });

  it("400s on an invalid tag list", async () => {
    const put = await app.inject({
      method: "PUT",
      url: "/api/sessions/s1/tags",
      payload: { tags: ["", "ok"] },
    });
    expect(put.statusCode).toBe(400);
  });
});
