import {
  appendFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WsServerMessage } from "../../shared/ws-protocol.js";
import { buildApp } from "../app.js";
import { DEFAULT_PRICING_TABLE, priceCall } from "../metrics/measures.js";
import { buildRuntimeMetadata } from "../runtime.js";
import { parseTranscriptLines } from "./parse-transcript.js";
import type { IngestPipeline } from "./pipeline.js";
import { startIngest } from "./pipeline.js";
import { createWarmCache, type WarmCache } from "./warm-cache.js";

const tmpDirs: string[] = [];
const pipelines: IngestPipeline[] = [];

async function makeTmpDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "claude-lens-pipeline-"));
  tmpDirs.push(dir);
  return dir;
}

function track(pipeline: IngestPipeline): IngestPipeline {
  pipelines.push(pipeline);
  return pipeline;
}

afterEach(async () => {
  // Stop every pipeline started this test — including on assertion failure,
  // when a stray real setInterval/setTimeout would otherwise leak into the
  // next test's run (this file uses real timers and real fs I/O).
  for (const pipeline of pipelines.splice(0)) pipeline.stop();
  await Promise.all(tmpDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function assistantLine(sessionId: string, messageId: string, timestamp: string): string {
  return JSON.stringify({
    type: "assistant",
    uuid: `u-${messageId}`,
    sessionId,
    timestamp,
    cwd: "/repo",
    gitBranch: "main",
    version: "1.0.0",
    entrypoint: "cli",
    isSidechain: false,
    message: {
      id: messageId,
      model: "claude-sonnet-5",
      content: [],
      usage: { input_tokens: 10, output_tokens: 5 },
    },
  });
}

function userLine(sessionId: string, promptId: string, timestamp: string, text: string): string {
  return JSON.stringify({
    type: "user",
    sessionId,
    promptId,
    timestamp,
    message: { role: "user", content: text },
  });
}

describe("startIngest — end-to-end wiring", () => {
  it("discovers a transcript, tails it, and populates the store", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    await mkdir(projectDir, { recursive: true });
    const sessionId = "11111111-1111-4111-8111-111111111111";
    const lines = [
      userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi"),
      assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z"),
    ];
    await writeFile(join(projectDir, `${sessionId}.jsonl`), `${lines.join("\n")}\n`, "utf8");

    const invalidations: WsServerMessage[] = [];
    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 50,
          slowIntervalMs: 5000,
        },
        { onInvalidate: (m) => invalidations.push(m), debounceMs: 50 },
      ),
    );

    await pipeline.whenSettled();
    pipeline.store.flushAll();

    const session = pipeline.store.getSession(sessionId);
    expect(session?.callCount).toBe(1);
    expect(invalidations).toContainEqual({ type: "session-added", sessionId });
    expect(invalidations).toContainEqual({ type: "session-updated", sessionId });
  });

  it("picks up an appended line via the poller/tailer path without touching other sessions", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    await mkdir(projectDir, { recursive: true });

    const sessionA = "aaaaaaaa-1111-4111-8111-111111111111";
    const sessionB = "bbbbbbbb-1111-4111-8111-111111111111";
    await writeFile(
      join(projectDir, `${sessionA}.jsonl`),
      `${userLine(sessionA, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionA, "m1", "2026-07-14T00:00:01.000Z")}\n`,
      "utf8",
    );
    await writeFile(
      join(projectDir, `${sessionB}.jsonl`),
      `${userLine(sessionB, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionB, "m1", "2026-07-14T00:00:01.000Z")}\n`,
      "utf8",
    );

    const invalidations: WsServerMessage[] = [];
    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(projectDir, "..") }],
          claudeDir,
          fastIntervalMs: 30,
          slowIntervalMs: 5000,
        },
        { onInvalidate: (m) => invalidations.push(m), debounceMs: 30 },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();

    const sessionBBefore = pipeline.store.getSession(sessionB);

    // Append a second call to session A only, and wait for the fast poll to pick it up.
    await writeFile(
      join(projectDir, `${sessionA}.jsonl`),
      `${userLine(sessionA, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionA, "m1", "2026-07-14T00:00:01.000Z")}\n${assistantLine(sessionA, "m2", "2026-07-14T00:00:02.000Z")}\n`,
      "utf8",
    );

    await waitFor(() => pipeline.store.getSession(sessionA)?.callCount === 2, 3000);

    expect(pipeline.store.getSession(sessionA)?.callCount).toBe(2);
    expect(pipeline.store.getSession(sessionB)).toEqual(sessionBBefore);
  });

  it("wires a discovered cost sidecar file to the session's tier flags, isolated per session", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    await mkdir(projectDir, { recursive: true });

    const sessionWithCost = "cccccccc-1111-4111-8111-111111111111";
    const sessionWithout = "dddddddd-1111-4111-8111-111111111111";
    await writeFile(
      join(projectDir, `${sessionWithCost}.jsonl`),
      `${userLine(sessionWithCost, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionWithCost, "m1", "2026-07-14T00:00:01.000Z")}\n`,
      "utf8",
    );
    await writeFile(
      join(projectDir, `${sessionWithout}.jsonl`),
      `${userLine(sessionWithout, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionWithout, "m1", "2026-07-14T00:00:01.000Z")}\n`,
      "utf8",
    );
    // Sidecar filenames are dot-separated: <sessionId>.cost.jsonl.
    await writeFile(join(projectDir, `${sessionWithCost}.cost.jsonl`), "", "utf8");

    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 50,
          slowIntervalMs: 5000,
        },
        { onInvalidate: () => {}, debounceMs: 30 },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();

    expect(pipeline.store.getSession(sessionWithCost)?.tier).toMatchObject({
      hasCostSamples: true,
    });
    expect(pipeline.store.getSession(sessionWithout)?.tier).toMatchObject({
      hasCostSamples: false,
    });
  });

  it("parses non-empty C/L premium content and threads observed values into the session (#P4-13)", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    await mkdir(projectDir, { recursive: true });

    const sessionId = "ffffffff-1111-4111-8111-111111111111";
    await writeFile(
      join(projectDir, `${sessionId}.jsonl`),
      `${userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z")}\n`,
      "utf8",
    );
    // C sample attributed to the single call (timestamp just after it).
    await writeFile(
      join(projectDir, `${sessionId}.cost.jsonl`),
      `${JSON.stringify({
        session_id: sessionId,
        timestamp: "2026-07-14T00:00:02.000Z",
        cost_delta_usd: 0.42,
        cumulative_cost_usd: 0.42,
        api_duration_ms: 5200,
        context_pct: 27,
        lines_added: 7,
        lines_removed: 3,
        cache_read_tokens: 0,
        cache_write_tokens: 0,
        turn: 1,
      })}\n`,
      "utf8",
    );
    // L file lives at the claudeDir root (parent of projects/).
    await writeFile(
      join(claudeDir, "cost-log.jsonl"),
      `${JSON.stringify({
        session_id: sessionId,
        timestamp: "2026-07-14T00:00:03.000Z",
        cost_usd: 0.99,
        duration_ms: 6000,
        model: "claude-sonnet-5",
        dir: "/repo",
        context_pct: 30,
        cache_read: 0,
        cache_write: 0,
        lines_added: 7,
        lines_removed: 3,
      })}\n`,
      "utf8",
    );

    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 50,
          slowIntervalMs: 5000,
        },
        { onInvalidate: () => {}, debounceMs: 30 },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();

    const session = pipeline.store.getSession(sessionId);
    expect(session?.tier.costBasis).toBe("observed");
    expect(session?.tier).toMatchObject({ hasCostSamples: true, hasCostLog: true });
    // C wins over L for costObserved (0.42, not L's 0.99).
    expect(session?.costObserved).toBeCloseTo(0.42);
    expect(session?.linesAdded).toBe(7);
    expect(session?.contextPctObserved).toBeCloseTo(0.27);
    // Observed apiMs is attributed onto the fleet-visible call.
    expect(pipeline.store.getCalls(sessionId)[0]?.apiMs).toBe(5200);
  });

  it("resets a session's accumulated state when its transcript file is truncated and rewritten", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    await mkdir(projectDir, { recursive: true });

    const sessionId = "eeeeeeee-1111-4111-8111-111111111111";
    const filePath = join(projectDir, `${sessionId}.jsonl`);
    await writeFile(
      filePath,
      `${userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z")}\n${assistantLine(sessionId, "m2", "2026-07-14T00:00:02.000Z")}\n`,
      "utf8",
    );

    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 30,
          slowIntervalMs: 5000,
        },
        { onInvalidate: () => {}, debounceMs: 30 },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(2);

    // Truncate to a single, different call — simulates a compacted/rewritten transcript.
    await writeFile(
      filePath,
      `${userLine(sessionId, "p2", "2026-07-14T01:00:00.000Z", "restart")}\n${assistantLine(sessionId, "m3", "2026-07-14T01:00:01.000Z")}\n`,
      "utf8",
    );

    await waitFor(() => pipeline.store.getCalls(sessionId).length === 1, 3000);
    pipeline.store.flushAll();

    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(1);
    expect(pipeline.store.getCalls(sessionId).map((c) => c.messageId)).toEqual(["m3"]);
  });

  it("stop() called before whenSettled() resolves prevents the poller's timers from ever starting", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    await mkdir(projectDir, { recursive: true });

    const sessionId = "ffffffff-1111-4111-8111-111111111111";
    const filePath = join(projectDir, `${sessionId}.jsonl`);
    await writeFile(
      filePath,
      `${userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z")}\n`,
      "utf8",
    );

    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 30,
          slowIntervalMs: 5000,
        },
        { onInvalidate: () => {}, debounceMs: 30 },
      ),
    );
    // Stop immediately — before the initial discovery/drain (still in flight)
    // has had any chance to resolve. The fix under test: this must prevent
    // poller.start() from firing once that in-flight work finishes, not just
    // clear timers that don't exist yet. stop() also freezes the store's
    // invalidator immediately, so the in-flight read's data lands in the raw
    // call arrays (getCalls) but never gets a derived Session (getSession
    // requires a recompute, which requires a flush, which stop() forecloses)
    // — that's the intended "hard boundary" behavior, not a gap.
    pipeline.stop();
    await pipeline.whenSettled();

    // The in-flight initial discovery/tail still completes (it isn't
    // cancelable), so the file present at boot is ingested once.
    expect(pipeline.store.getCalls(sessionId)).toHaveLength(1);

    // Append a second call and wait well past fastIntervalMs. If the poller's
    // timers had started despite stop(), this would be picked up.
    await writeFile(
      filePath,
      `${userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n${assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z")}\n${assistantLine(sessionId, "m2", "2026-07-14T00:00:02.000Z")}\n`,
      "utf8",
    );
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(pipeline.store.getCalls(sessionId)).toHaveLength(1);
  });
});

// Minimal polling-based waitFor since fake timers can't be used here (the
// pipeline's poller/tailer chain does real filesystem I/O between ticks).
async function waitFor(check: () => boolean, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function sidechainLine(sessionId: string, messageId: string, timestamp: string, agentId: string) {
  return JSON.stringify({
    type: "assistant",
    uuid: `u-${messageId}`,
    sessionId,
    timestamp,
    cwd: "/repo",
    gitBranch: "main",
    version: "1.0.0",
    entrypoint: "cli",
    isSidechain: true,
    agentId,
    message: {
      id: messageId,
      model: "claude-sonnet-5",
      content: [],
      usage: { input_tokens: 10, output_tokens: 5 },
    },
  });
}

describe("startIngest — session cost with 1-hour cache writes (#155)", () => {
  const sessionId = "11111111-1111-4111-8111-111111111111";

  /** A 1M-token `claude-opus-5-5` cache write, all with one duration. */
  function cacheWriteLine(messageId: string, timestamp: string, duration: "5m" | "1h"): string {
    return JSON.stringify({
      type: "assistant",
      uuid: `u-${messageId}`,
      sessionId,
      timestamp,
      isSidechain: false,
      message: {
        id: messageId,
        model: "claude-opus-5-5",
        stop_reason: "end_turn",
        usage: {
          input_tokens: 0,
          output_tokens: 0,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 1_000_000,
          cache_creation: {
            ephemeral_5m_input_tokens: duration === "5m" ? 1_000_000 : 0,
            ephemeral_1h_input_tokens: duration === "1h" ? 1_000_000 : 0,
          },
        },
      },
    });
  }

  const prompt = userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "go");
  const write1h = cacheWriteLine("msg_w", "2026-07-14T00:00:01.000Z", "1h");

  /** Runs the pipeline once with the shipped prices over one session's files. */
  async function ingestSession(transcriptLines: string[], costLines: string[] = []) {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    await mkdir(projectDir, { recursive: true });
    await writeFile(
      join(projectDir, `${sessionId}.jsonl`),
      `${transcriptLines.join("\n")}\n`,
      "utf8",
    );
    if (costLines.length > 0) {
      await writeFile(
        join(projectDir, `${sessionId}.cost.jsonl`),
        `${costLines.join("\n")}\n`,
        "utf8",
      );
    }
    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 50,
          slowIntervalMs: 5000,
        },
        { onInvalidate: () => {}, debounceMs: 30, metadata: buildRuntimeMetadata() },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();
    return pipeline.store.getSession(sessionId);
  }

  it("prices a 1-hour write at 2x input in the session cost", async () => {
    const session = await ingestSession([prompt, write1h]);
    expect(session?.costComputed).toBeCloseTo(8, 6);
  });

  it("adds the 1-hour and the 5-minute call costs in the session cost", async () => {
    const session = await ingestSession([
      prompt,
      write1h,
      cacheWriteLine("msg_5m", "2026-07-14T00:00:02.000Z", "5m"),
    ]);
    expect(session?.costComputed).toBeCloseTo(13, 6);
  });

  it("does not change the cost that a capture file reports", async () => {
    const session = await ingestSession(
      [prompt, write1h],
      [
        JSON.stringify({
          session_id: sessionId,
          timestamp: "2026-07-14T00:00:02.000Z",
          cost_delta_usd: 0.42,
          cumulative_cost_usd: 0.42,
        }),
      ],
    );
    expect(session?.costObserved).toBeCloseTo(0.42, 6);
  });
});

describe("startIngest — final usage across reads, files and restarts (#155)", () => {
  const sessionId = "11111111-1111-4111-8111-111111111111";

  interface CallLine {
    id?: string;
    second?: number;
    stopReason?: string;
    model?: string;
    content?: unknown[];
    /** Set for a line of a sub-agent file. */
    agentId?: string;
    /** `null` leaves `message.usage` out of the line. */
    usage: Record<string, unknown> | null;
  }

  /** One assistant line, of the call `msg_r` if no other ID is given. */
  function callLine({
    id = "msg_r",
    second = 1,
    stopReason,
    model = "claude-opus-5-5",
    content = [],
    agentId,
    usage,
  }: CallLine): string {
    return JSON.stringify({
      type: "assistant",
      uuid: `u-${id}-${second}`,
      sessionId,
      timestamp: `2026-07-14T00:00:0${second}.000Z`,
      isSidechain: agentId !== undefined,
      agentId,
      message: { id, model, stop_reason: stopReason, content, usage: usage ?? undefined },
    });
  }

  const prompt = userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "go");
  const partial = callLine({ usage: { output_tokens: 1 } });
  const finalLine: CallLine = {
    second: 2,
    stopReason: "end_turn",
    usage: { output_tokens: 500 },
  };
  const final = callLine(finalLine);
  const other = callLine({
    id: "msg_x",
    second: 9,
    stopReason: "end_turn",
    usage: { output_tokens: 7 },
  });
  const readTool = {
    type: "tool_use",
    id: "toolu_1",
    name: "Read",
    input: { file_path: "/repo/a.ts" },
  };

  function text(lines: string[]): string {
    return `${lines.join("\n")}\n`;
  }

  /** The temporary folder of one test, with an empty project. */
  async function makeProject() {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    await mkdir(join(projectDir, sessionId, "subagents"), { recursive: true });
    return {
      claudeDir,
      mainPath: join(projectDir, `${sessionId}.jsonl`),
      costPath: join(projectDir, `${sessionId}.cost.jsonl`),
      cacheDir: join(claudeDir, "cache"),
      agentPath: join(projectDir, sessionId, "subagents", "agent-aa25.jsonl"),
    };
  }

  async function start(
    claudeDir: string,
    options: { warmCache?: WarmCache; onInvalidate?: (message: WsServerMessage) => void } = {},
  ) {
    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 20,
          slowIntervalMs: 50,
        },
        {
          onInvalidate: () => {},
          debounceMs: 20,
          metadata: buildRuntimeMetadata(),
          ...options,
        },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();
    return pipeline;
  }

  /**
   * Waits until the store has read exactly `count` lines since the last reset.
   * This is true for each read, also for one that must change no value.
   */
  async function readLines(pipeline: IngestPipeline, count: number): Promise<void> {
    await waitFor(() => pipeline.store.getHealthSnapshot().dedup.rawLines === count, 5000);
    pipeline.store.flushAll();
  }

  /** Starts on a main file with the first lines, then appends the other lines in one write. */
  async function appendAfterStart(firstLines: string[], laterLines: string[]) {
    const { claudeDir, mainPath } = await makeProject();
    await writeFile(mainPath, text(firstLines), "utf8");
    const pipeline = await start(claudeDir);
    await appendFile(mainPath, text(laterLines), "utf8");
    await readLines(pipeline, firstLines.length + laterLines.length);
    return pipeline;
  }

  /** A cache on disk that reports its hits, and when its saves are complete. */
  function observedCache(cacheDir: string) {
    const cache = createWarmCache(cacheDir);
    const saves: Promise<void>[] = [];
    let hits = 0;
    const warmCache: WarmCache = {
      async load(key) {
        const entry = await cache.load(key);
        if (entry) hits++;
        return entry;
      },
      save(key, entry) {
        const save = cache.save(key, entry);
        saves.push(save);
        return save;
      },
    };
    return { warmCache, hits: () => hits, saved: () => Promise.all(saves) };
  }

  /** One full run with a cache on disk: start, an optional change, and stop. */
  async function runWithCache(
    claudeDir: string,
    cacheDir: string,
    change?: (pipeline: IngestPipeline) => Promise<void>,
  ) {
    const cache = observedCache(cacheDir);
    const pipeline = await start(claudeDir, { warmCache: cache.warmCache });
    await change?.(pipeline);
    await cache.saved();
    pipeline.stop();
    return { pipeline, hits: cache.hits() };
  }

  function duplicates(pipeline: IngestPipeline): number {
    return pipeline.store.getHealthSnapshot().dedup.duplicates;
  }

  function storedCall(pipeline: IngestPipeline, messageId = "msg_r") {
    return pipeline.store.getCalls(sessionId).find((call) => call.messageId === messageId);
  }

  it("uses the final line of a later read, for one call", async () => {
    const pipeline = await appendAfterStart([prompt, partial], [final]);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(1);
  });

  it("uses the final line of a sub-agent file, for one call", async () => {
    const { claudeDir, mainPath, agentPath } = await makeProject();
    await writeFile(mainPath, text([prompt, partial]), "utf8");
    const pipeline = await start(claudeDir);
    await writeFile(agentPath, text([callLine({ ...finalLine, agentId: "aa25" })]), "utf8");
    await readLines(pipeline, 3);

    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(1);
  });

  it("uses the final line after a start from the cache", async () => {
    const { claudeDir, mainPath, cacheDir } = await makeProject();
    await writeFile(mainPath, text([prompt, partial]), "utf8");
    await runWithCache(claudeDir, cacheDir);

    const { pipeline, hits } = await runWithCache(claudeDir, cacheDir, async (running) => {
      expect(storedCall(running)?.usage.outputTokens).toBe(1);
      await appendFile(mainPath, text([final]), "utf8");
      await waitFor(() => storedCall(running)?.usage.outputTokens !== 1, 5000);
    });
    expect(hits).toBe(1);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
  });

  it("sends the same update message for a new call and for a final line", async () => {
    const { claudeDir, mainPath } = await makeProject();
    await writeFile(mainPath, text([prompt, partial]), "utf8");
    const messages: WsServerMessage[] = [];
    const pipeline = await start(claudeDir, { onInvalidate: (m) => messages.push(m) });

    for (const [line, count] of [
      [other, 3],
      [final, 4],
      // The same usage again: the read still sends its one message.
      [final, 5],
    ] as const) {
      messages.length = 0;
      await appendFile(mainPath, text([line]), "utf8");
      await waitFor(() => messages.length > 0, 5000);
      await readLines(pipeline, count);
      expect(messages).toEqual([{ type: "session-updated", sessionId }]);
    }
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
  });

  it("updates each cost that was already read", async () => {
    const { claudeDir, mainPath } = await makeProject();
    await writeFile(mainPath, text([prompt, partial]), "utf8");
    const pipeline = await start(claudeDir);
    const app = buildApp({
      store: pipeline.store,
      logger: false,
      metadata: buildRuntimeMetadata(),
      configPath: join(claudeDir, "config.json"),
      localStorePath: join(claudeDir, "local.json"),
    });

    async function costs() {
      const range = { from: "2026-07-14T00:00:00.000Z", to: "2026-07-14T23:59:59.999Z" };
      const detail = await app.inject({ method: "GET", url: `/api/sessions/${sessionId}` });
      const metrics = await app.inject({
        method: "POST",
        url: "/api/metrics",
        payload: { measures: ["costComputed"], dimensions: ["time"], grain: "day", range },
      });
      const cacheLab = await app.inject({
        method: "POST",
        url: "/api/cache-lab",
        payload: { range, grain: "day" },
      });
      return {
        session: pipeline.store.getSession(sessionId)?.costComputed,
        turn: detail.json().timeline[0].cost,
        metrics: metrics.json()[0].points[0].value,
        cacheLab: cacheLab.json().economics.actualCost,
      };
    }
    function each(cost: number) {
      const value = expect.closeTo(cost, 8);
      return { session: value, turn: value, metrics: value, cacheLab: value };
    }

    try {
      expect(await costs()).toEqual(each(0.00002));
      await appendFile(mainPath, text([final]), "utf8");
      await readLines(pipeline, 3);
      expect(await costs()).toEqual(each(0.01));
    } finally {
      await app.close();
    }
  });

  it("uses all usage values of a later final line, with its durations", async () => {
    const write = { cache_creation_input_tokens: 1_000_000 };
    const pipeline = await appendAfterStart(
      [
        prompt,
        callLine({
          usage: {
            ...write,
            output_tokens: 1,
            cache_creation: { ephemeral_5m_input_tokens: 1_000_000, ephemeral_1h_input_tokens: 0 },
          },
        }),
      ],
      [
        callLine({
          second: 2,
          usage: {
            ...write,
            output_tokens: 500,
            cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1_000_000 },
          },
        }),
      ],
    );
    const call = storedCall(pipeline);
    expect(call && priceCall(call, DEFAULT_PRICING_TABLE)).toBeCloseTo(8.01, 6);
  });

  const equalFirst = callLine({ usage: { input_tokens: 10, output_tokens: 500 } });
  const equalSecond = callLine({ second: 2, usage: { input_tokens: 20, output_tokens: 500 } });

  it("uses the later line when the output counts are equal", async () => {
    const pipeline = await appendAfterStart([prompt, equalFirst], [equalSecond]);
    expect(storedCall(pipeline)?.usage.inputTokens).toBe(20);
  });

  it("uses the highest output count of two repeated lines in one later read", async () => {
    const third = callLine({ second: 3, usage: { output_tokens: 200 } });
    const pipeline = await appendAfterStart([prompt, partial], [final, third]);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
  });

  it("uses a later line that has no stop reason", async () => {
    const later = callLine({ second: 2, usage: { output_tokens: 300 } });
    const pipeline = await appendAfterStart([prompt, partial], [later]);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(300);
  });

  it("uses the usage that arrives after a line with no usage", async () => {
    const pipeline = await appendAfterStart([prompt, callLine({ usage: null })], [final]);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
    expect(storedCall(pipeline)?.usageMissing).toBeUndefined();
  });

  const zeroOutput = callLine({ usage: { input_tokens: 10, output_tokens: 0 } });

  it("keeps the usage when a later line has none", async () => {
    const later = callLine({ second: 2, usage: null });
    const pipeline = await appendAfterStart([prompt, zeroOutput], [later]);
    expect(storedCall(pipeline)?.usage.inputTokens).toBe(10);
  });

  it("keeps the usage when the line of a sub-agent file has none", async () => {
    const { claudeDir, mainPath, agentPath } = await makeProject();
    await writeFile(mainPath, text([prompt, zeroOutput]), "utf8");
    const pipeline = await start(claudeDir);
    await writeFile(agentPath, text([callLine({ second: 2, agentId: "aa25", usage: null })]));
    await readLines(pipeline, 3);
    expect(storedCall(pipeline)?.usage.inputTokens).toBe(10);
  });

  it("keeps the final usage when the first line is read again", async () => {
    const pipeline = await appendAfterStart([prompt, partial, final], [partial]);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
  });

  const agentCalls = ["msg_s1", "msg_s2"].map((id, index) =>
    callLine({ id, second: 3 + index, agentId: "aa25", usage: { output_tokens: 5 } }),
  );

  it("has the final usage after a replay because another file was cut", async () => {
    const { claudeDir, mainPath, agentPath } = await makeProject();
    await writeFile(mainPath, text([prompt, partial, final]), "utf8");
    await writeFile(agentPath, text(agentCalls), "utf8");
    const pipeline = await start(claudeDir);
    await writeFile(agentPath, text(agentCalls.slice(0, 1)), "utf8");
    await readLines(pipeline, 4);

    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(2);
  });

  it("has the usage of the first line when the final line was in a file that was cut", async () => {
    const { claudeDir, mainPath, agentPath } = await makeProject();
    const [agentCall = ""] = agentCalls;
    await writeFile(mainPath, text([prompt, partial]), "utf8");
    await writeFile(agentPath, text([agentCall, final]), "utf8");
    const pipeline = await start(claudeDir);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
    await writeFile(agentPath, text([agentCall]), "utf8");
    await readLines(pipeline, 3);

    expect(storedCall(pipeline)?.usage.outputTokens).toBe(1);
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(2);
  });

  /** Starts on a file with the first lines, then writes the file again with fewer lines. */
  async function cutAfterStart(firstLines: string[], keptLines: string[]) {
    const { claudeDir, mainPath } = await makeProject();
    await writeFile(mainPath, text(firstLines), "utf8");
    const pipeline = await start(claudeDir);
    await writeFile(mainPath, text(keptLines), "utf8");
    await readLines(pipeline, keptLines.length);
    return { pipeline, mainPath };
  }

  it("has the final usage and its duplicate after a cut that keeps both lines", async () => {
    const { pipeline } = await cutAfterStart(
      [prompt, partial, final, other],
      [prompt, partial, final],
    );
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(1);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
    expect(duplicates(pipeline)).toBe(1);
  });

  it("uses the later line of equal counts after a cut", async () => {
    const lines = [prompt, equalFirst, equalSecond];
    const { pipeline } = await cutAfterStart([...lines, other], lines);
    expect(storedCall(pipeline)?.usage.inputTokens).toBe(20);
  });

  it("has the usage of the first line after a cut that removes the final line", async () => {
    const { pipeline } = await cutAfterStart([prompt, partial, final], [prompt, partial]);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(1);
    expect(duplicates(pipeline)).toBe(0);
  });

  it("uses a later final line after a cut that moved the call", async () => {
    const { pipeline, mainPath } = await cutAfterStart([prompt, other, partial], [prompt, partial]);
    await appendFile(mainPath, text([final]), "utf8");
    await readLines(pipeline, 3);
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(1);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
  });

  describe("a sub-agent file with the final line and a tool use", () => {
    const agentFinal = callLine({ ...finalLine, agentId: "aa25", content: [readTool] });

    it("keeps the values of the main line when the main file is read first", async () => {
      const { claudeDir, mainPath, agentPath } = await makeProject();
      await writeFile(mainPath, text([prompt, partial]), "utf8");
      const pipeline = await start(claudeDir);
      await writeFile(agentPath, text([agentFinal]), "utf8");
      await readLines(pipeline, 3);

      expect(storedCall(pipeline)).toMatchObject({
        timestamp: "2026-07-14T00:00:01.000Z",
        isSidechain: false,
        tools: [],
        usage: { outputTokens: 500 },
      });
    });

    it("keeps the values of the sub-agent line when its file is read first", async () => {
      const { claudeDir, mainPath, agentPath } = await makeProject();
      await writeFile(agentPath, text([agentFinal]), "utf8");
      const pipeline = await start(claudeDir);
      expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
      await writeFile(mainPath, text([prompt, partial]), "utf8");
      await readLines(pipeline, 3);

      expect(storedCall(pipeline)).toMatchObject({
        timestamp: "2026-07-14T00:00:02.000Z",
        isSidechain: true,
        tools: [{ name: "Read" }],
        usage: { outputTokens: 500 },
      });
      expect(pipeline.store.getSession(sessionId)?.callCount).toBe(1);
    });
  });

  it("does not use a cache entry of version 3, and uses the new entry after that", async () => {
    const { claudeDir, mainPath, cacheDir } = await makeProject();
    await writeFile(mainPath, text([prompt, partial, final]), "utf8");
    const { size, mtimeMs } = await stat(mainPath);
    const oldEntry = {
      ...parseTranscriptLines([prompt, partial], new Set()),
      rawLines: 3,
      duplicateCount: 1,
    };
    const key = { path: mainPath, size, mtime: mtimeMs };
    await createWarmCache(cacheDir).save(key, oldEntry);
    // Only the version makes this entry unusable: the current version loads.
    const loaded = await createWarmCache(cacheDir).load(key);
    expect(loaded?.calls.map((call) => call.usage.outputTokens)).toEqual([1]);
    const [file = ""] = await readdir(cacheDir);
    const [, ...records] = (await readFile(join(cacheDir, file), "utf8")).split("\n");
    const oldHeader = JSON.stringify({ ...key, version: 3 });
    await writeFile(join(cacheDir, file), [oldHeader, ...records].join("\n"), "utf8");

    const first = await runWithCache(claudeDir, cacheDir);
    expect(first.hits).toBe(0);
    expect(storedCall(first.pipeline)?.usage.outputTokens).toBe(500);

    const second = await runWithCache(claudeDir, cacheDir);
    expect(second.hits).toBe(1);
    expect(storedCall(second.pipeline)?.usage.outputTokens).toBe(500);
  });

  it("has the final usage after a restart that follows a later read", async () => {
    const { claudeDir, mainPath, cacheDir } = await makeProject();
    await writeFile(mainPath, text([prompt, partial]), "utf8");
    await runWithCache(claudeDir, cacheDir, async (running) => {
      await appendFile(mainPath, text([final]), "utf8");
      await readLines(running, 3);
    });

    const { pipeline } = await runWithCache(claudeDir, cacheDir);
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(1);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(500);
  });

  it.each([
    "before",
    "after",
  ])("has the usage of the first line after a cut %s the stop and a restart", async (moment) => {
    const { claudeDir, mainPath, cacheDir } = await makeProject();
    const cut = () => writeFile(mainPath, text([prompt, partial]), "utf8");
    await writeFile(mainPath, text([prompt, partial, final]), "utf8");
    await runWithCache(claudeDir, cacheDir, async (running) => {
      if (moment !== "before") return;
      await cut();
      await readLines(running, 2);
    });
    if (moment === "after") await cut();

    const { pipeline } = await runWithCache(claudeDir, cacheDir);
    expect(storedCall(pipeline)?.usage.outputTokens).toBe(1);
  });

  it("keeps the observed values of the call and the session", async () => {
    const { claudeDir, mainPath, costPath } = await makeProject();
    await writeFile(mainPath, text([prompt, partial]), "utf8");
    await writeFile(
      costPath,
      text([
        JSON.stringify({
          session_id: sessionId,
          timestamp: "2026-07-14T00:00:02.000Z",
          cost_delta_usd: 0.42,
          cumulative_cost_usd: 0.42,
          api_duration_ms: 5200,
        }),
      ]),
      "utf8",
    );
    const pipeline = await start(claudeDir);
    expect(storedCall(pipeline)?.apiMs).toBe(5200);
    await appendFile(mainPath, text([final]), "utf8");
    await readLines(pipeline, 3);

    expect(storedCall(pipeline)).toMatchObject({ apiMs: 5200, usage: { outputTokens: 500 } });
    expect(pipeline.store.getSession(sessionId)?.costObserved).toBeCloseTo(0.42, 6);
  });

  it("keeps the time, model, tools, turn and position of the first line", async () => {
    const later = callLine({ ...finalLine, model: "claude-sonnet-5-6", content: [readTool] });
    const pipeline = await appendAfterStart([prompt, partial, other], [later]);

    expect(pipeline.store.getCalls(sessionId).map((call) => call.messageId)).toEqual([
      "msg_r",
      "msg_x",
    ]);
    const expected = {
      timestamp: "2026-07-14T00:00:01.000Z",
      model: "claude-opus-5-5",
      tools: [],
      usage: { outputTokens: 500 },
    };
    expect(storedCall(pipeline)).toMatchObject(expected);
    const [turn] = pipeline.store.getTurns(sessionId);
    expect(turn?.promptId).toBe("p1");
    expect(turn?.calls[0]).toMatchObject({ messageId: "msg_r", ...expected });
  });
});

describe("startIngest — sub-agent transcripts route to the parent session (#113)", () => {
  it("folds subagents/agent-*.jsonl into the parent, creating no phantom session", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    const sessionId = "84509ee5-2c27-4bec-a113-4fab01758d38";
    await mkdir(join(projectDir, sessionId, "subagents"), { recursive: true });
    await writeFile(
      join(projectDir, `${sessionId}.jsonl`),
      `${[
        userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi"),
        assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z"),
      ].join("\n")}\n`,
      "utf8",
    );
    await writeFile(
      join(projectDir, sessionId, "subagents", "agent-aa25.jsonl"),
      `${sidechainLine(sessionId, "m2", "2026-07-14T00:00:02.000Z", "aa25")}\n`,
      "utf8",
    );

    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 50,
          slowIntervalMs: 5000,
        },
        { onInvalidate: () => {}, debounceMs: 50 },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();

    // Both files' calls land on the one real session...
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(2);
    // ...and no `agent-*` phantom session exists.
    const ids = pipeline.store.listSessions().map((s) => s.sessionId);
    expect(ids).toEqual([sessionId]);
    // The session's transcript path stays pinned to the parent file.
    expect(pipeline.store.getTranscriptPath(sessionId)).toBe(
      join(projectDir, `${sessionId}.jsonl`),
    );
  });

  it("replays sibling files when one file of the session truncates", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    const sessionId = "84509ee5-2c27-4bec-a113-4fab01758d38";
    await mkdir(join(projectDir, sessionId, "subagents"), { recursive: true });
    const parentPath = join(projectDir, `${sessionId}.jsonl`);
    const agentPath = join(projectDir, sessionId, "subagents", "agent-aa25.jsonl");
    await writeFile(
      parentPath,
      `${[
        userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi"),
        assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z"),
      ].join("\n")}\n`,
      "utf8",
    );
    // Two sidechain calls, so the rewrite below is strictly fewer bytes and
    // the tailer takes its `file.size < state.offset` truncation branch.
    await writeFile(
      agentPath,
      `${[
        sidechainLine(sessionId, "m2", "2026-07-14T00:00:02.000Z", "aa25"),
        sidechainLine(sessionId, "m3", "2026-07-14T00:00:03.000Z", "aa25"),
      ].join("\n")}\n`,
      "utf8",
    );

    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 50,
          slowIntervalMs: 5000,
        },
        { onInvalidate: () => {}, debounceMs: 50 },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(3);

    // Truncate ONLY the agent file, down to a single call. The shared session
    // is reset by that file's truncation; without the sibling replay the
    // parent transcript's call would be dropped and never re-read, leaving 1.
    await writeFile(
      agentPath,
      `${sidechainLine(sessionId, "m4", "2026-07-14T00:00:04.000Z", "aa25")}\n`,
      "utf8",
    );

    await vi.waitFor(
      () => {
        pipeline.store.flushAll();
        expect(pipeline.store.getSession(sessionId)?.callCount).toBe(2);
      },
      { timeout: 5000, interval: 50 },
    );
    // #113 TC-1: assert which calls survived, not just the count — a bug
    // that replayed the wrong sibling or double-counted could still land
    // on the right count by coincidence.
    expect(
      pipeline.store
        .getCalls(sessionId)
        .map((c) => c.messageId)
        .sort(),
    ).toEqual(["m1", "m4"]);
  });

  it("replays every sibling in a 3+ file group, not just the first (#113 TC-2)", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    const sessionId = "84509ee5-2c27-4bec-a113-4fab01758d38";
    await mkdir(join(projectDir, sessionId, "subagents"), { recursive: true });
    const parentPath = join(projectDir, `${sessionId}.jsonl`);
    const agentAPath = join(projectDir, sessionId, "subagents", "agent-aa.jsonl");
    const agentBPath = join(projectDir, sessionId, "subagents", "agent-bb.jsonl");
    await writeFile(
      parentPath,
      `${[
        userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi"),
        assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z"),
      ].join("\n")}\n`,
      "utf8",
    );
    // Two calls in A, so its rewrite below is strictly fewer bytes and
    // trips the truncation branch (same trick as the single-sibling test).
    await writeFile(
      agentAPath,
      `${[
        sidechainLine(sessionId, "m2", "2026-07-14T00:00:02.000Z", "aa"),
        sidechainLine(sessionId, "m3", "2026-07-14T00:00:03.000Z", "aa"),
      ].join("\n")}\n`,
      "utf8",
    );
    await writeFile(
      agentBPath,
      `${sidechainLine(sessionId, "m4", "2026-07-14T00:00:04.000Z", "bb")}\n`,
      "utf8",
    );

    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 50,
          slowIntervalMs: 5000,
        },
        { onInvalidate: () => {}, debounceMs: 50 },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(4);

    // Truncate agent A only. Its reset wipes the WHOLE session, so both the
    // parent's and agent B's data only survive if the sibling-replay loop
    // covers every other file in the group — not just the first one found.
    await writeFile(
      agentAPath,
      `${sidechainLine(sessionId, "m5", "2026-07-14T00:00:05.000Z", "aa")}\n`,
      "utf8",
    );

    await vi.waitFor(
      () => {
        pipeline.store.flushAll();
        expect(pipeline.store.getSession(sessionId)?.callCount).toBe(3);
      },
      { timeout: 5000, interval: 50 },
    );
    expect(
      pipeline.store
        .getCalls(sessionId)
        .map((c) => c.messageId)
        .sort(),
    ).toEqual(["m1", "m4", "m5"]);
  });

  it("evicts a removed file from the session's file group (#113 TC-3)", async () => {
    const claudeDir = await makeTmpDir();
    const projectDir = join(claudeDir, "projects", "alpha");
    const sessionId = "84509ee5-2c27-4bec-a113-4fab01758d38";
    await mkdir(join(projectDir, sessionId, "subagents"), { recursive: true });
    const parentPath = join(projectDir, `${sessionId}.jsonl`);
    const agentPath = join(projectDir, sessionId, "subagents", "agent-aa25.jsonl");
    await writeFile(
      parentPath,
      `${[
        userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi"),
        assistantLine(sessionId, "m1", "2026-07-14T00:00:01.000Z"),
      ].join("\n")}\n`,
      "utf8",
    );
    await writeFile(
      agentPath,
      `${sidechainLine(sessionId, "m2", "2026-07-14T00:00:02.000Z", "aa25")}\n`,
      "utf8",
    );

    const pipeline = track(
      startIngest(
        {
          roots: [{ path: join(claudeDir, "projects") }],
          claudeDir,
          fastIntervalMs: 50,
          slowIntervalMs: 50,
        },
        { onInvalidate: () => {}, debounceMs: 50 },
      ),
    );
    await pipeline.whenSettled();
    pipeline.store.flushAll();
    expect(pipeline.store.getSession(sessionId)?.callCount).toBe(2);
    expect(pipeline.getStats(0).transcriptsFound).toBe(2);

    // Delete the agent file. A slow discovery pass notices it's gone and
    // fires onFileRemoved — this is the untested removal path
    // (`forgetSessionFile`, #113 TC-3) that's supposed to evict it from
    // `filesBySession` so a later reset on a sibling doesn't try to
    // replay a file that no longer exists.
    await rm(agentPath);
    await vi.waitFor(
      () => {
        expect(pipeline.getStats(0).transcriptsFound).toBe(1);
      },
      { timeout: 5000, interval: 50 },
    );

    // Truncate the parent — now the session's only remaining file — and
    // confirm its own content comes back correctly afterward, with no
    // corruption from the removed sibling.
    await writeFile(
      parentPath,
      `${userLine(sessionId, "p1", "2026-07-14T00:00:00.000Z", "hi")}\n`,
      "utf8",
    );
    await vi.waitFor(
      () => {
        pipeline.store.flushAll();
        expect(pipeline.store.getSession(sessionId)?.callCount).toBe(0);
      },
      { timeout: 5000, interval: 50 },
    );
  });
});
