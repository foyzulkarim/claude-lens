import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRICING_TABLE, priceCall } from "../metrics/measures.js";
import { Store } from "../store/store.js";
import { type ParsedLine, parseTranscriptLine, parseTranscriptLines } from "./parse-transcript.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(
  __dirname,
  "..",
  "..",
  "test",
  "fixtures",
  "projects",
  "-Users-demo-project-alpha",
);

function readFixtureLines(filename: string): string[] {
  const content = readFileSync(join(fixturesDir, filename), "utf8");
  return content.split("\n").filter((_, i, arr) => !(i === arr.length - 1 && arr[i] === ""));
}

function assistantLine(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "assistant",
    uuid: "uuid-1",
    sessionId: "session-1",
    timestamp: "2026-07-03T04:46:51.065Z",
    cwd: "/Users/demo/.claude",
    gitBranch: "main",
    version: "2.1.199",
    entrypoint: "cli",
    isSidechain: false,
    message: {
      id: "msg_1",
      model: "claude-sonnet-5",
      role: "assistant",
      type: "message",
      stop_reason: "end_turn",
      content: [],
      usage: {
        input_tokens: 100,
        output_tokens: 20,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    },
    ...overrides,
  });
}

function userLine(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "user",
    uuid: "uuid-2",
    sessionId: "session-1",
    promptId: "prompt-1",
    timestamp: "2026-07-03T04:46:46.767Z",
    cwd: "/Users/demo/.claude",
    gitBranch: "main",
    version: "2.1.199",
    entrypoint: "cli",
    isSidechain: false,
    message: {
      role: "user",
      content: "hello world",
    },
    ...overrides,
  });
}

function expectCall(result: ParsedLine) {
  if (result.kind !== "call") throw new Error(`expected call, got ${result.kind}`);
  return result.call;
}

describe("parseTranscriptLine — assistant line mapping", () => {
  it("maps core assistant fields", () => {
    const call = expectCall(parseTranscriptLine(assistantLine(), new Set()));
    expect(call).toMatchObject({
      uuid: "uuid-1",
      sessionId: "session-1",
      messageId: "msg_1",
      model: "claude-sonnet-5",
      cwd: "/Users/demo/.claude",
      gitBranch: "main",
      version: "2.1.199",
      entrypoint: "cli",
      stopReason: "end_turn",
    });
  });

  it("maps token usage including cache TTL buckets", () => {
    const line = assistantLine({
      message: {
        id: "msg_2",
        model: "claude-sonnet-5",
        content: [],
        usage: {
          input_tokens: 12031,
          output_tokens: 184,
          cache_read_input_tokens: 500,
          cache_creation_input_tokens: 17176,
          cache_creation: {
            ephemeral_5m_input_tokens: 200,
            ephemeral_1h_input_tokens: 16976,
          },
        },
      },
    });

    const call = expectCall(parseTranscriptLine(line, new Set()));
    expect(call.usage).toMatchObject({
      inputTokens: 12031,
      outputTokens: 184,
      cacheReadTokens: 500,
      cacheCreateTokens: 17176,
      cacheCreate5m: 200,
      cacheCreate1h: 16976,
    });
  });

  it("defaults usage fields when cache_creation is absent", () => {
    const line = assistantLine({
      message: {
        id: "msg_3",
        model: "claude-sonnet-5",
        content: [],
        usage: { input_tokens: 5, output_tokens: 1 },
      },
    });

    const call = expectCall(parseTranscriptLine(line, new Set()));
    expect(call.usage.cacheCreate5m).toBeUndefined();
    expect(call.usage.cacheCreate1h).toBeUndefined();
    expect(call.usage.cacheReadTokens).toBe(0);
    expect(call.usage.cacheCreateTokens).toBe(0);
  });

  it("extracts tool_use blocks into tools[]", () => {
    const line = assistantLine({
      message: {
        id: "msg_4",
        model: "claude-sonnet-5",
        usage: { input_tokens: 1, output_tokens: 1 },
        content: [
          { type: "tool_use", id: "toolu_1", name: "Bash", input: { command: "ls" } },
          { type: "tool_use", id: "toolu_2", name: "Read", input: { file_path: "/x" } },
        ],
      },
    });

    const call = expectCall(parseTranscriptLine(line, new Set()));
    expect(call.tools).toHaveLength(2);
    expect(call.tools[0]).toMatchObject({
      name: "Bash",
      inputBytes: Buffer.byteLength(JSON.stringify({ command: "ls" }), "utf8"),
    });
    expect(call.tools[1].name).toBe("Read");
  });

  it("marks API-error responses without treating them as malformed", () => {
    const line = assistantLine({
      isApiErrorMessage: true,
      apiErrorStatus: 429,
      message: {
        id: "msg_5",
        model: "claude-sonnet-5",
        content: [],
        usage: {},
      },
    });

    const result = parseTranscriptLine(line, new Set());
    expect(result.kind).toBe("call");
    const call = expectCall(result);
    expect(call.isApiError).toBe(true);
    expect(call.apiErrorStatus).toBe(429);
  });

  it("carries sidechain attribution", () => {
    const line = assistantLine({ isSidechain: true, agentId: "agent-abc" });
    const call = expectCall(parseTranscriptLine(line, new Set()));
    expect(call.isSidechain).toBe(true);
    expect(call.agentId).toBe("agent-abc");
  });
});

describe("parseTranscriptLine — dedupe", () => {
  it("dedupes repeated message.id", () => {
    const seen = new Set<string>();
    const line = assistantLine();

    const first = parseTranscriptLine(line, seen);
    const second = parseTranscriptLine(line, seen);

    expect(first.kind).toBe("call");
    expect(second.kind).toBe("duplicate");

    const batch = parseTranscriptLines([line, line], new Set());
    expect(batch.calls).toHaveLength(1);
    expect(batch.duplicateCount).toBe(1);
  });
});

describe("parseTranscriptLines — final usage of repeated lines (#155)", () => {
  interface RepeatedLine {
    second?: number;
    stopReason?: string;
    content?: unknown[];
    /** `null` leaves `message.usage` out of the line. */
    usage: Record<string, unknown> | null;
  }

  /** One transcript line of the call `msg_r`. A token field that is not named is 0. */
  function repeatedLine({ second = 1, stopReason, content = [], usage }: RepeatedLine): string {
    return assistantLine({
      uuid: `u-msg_r-${second}`,
      sessionId: "11111111-1111-4111-8111-111111111111",
      timestamp: `2026-07-14T00:00:0${second}.000Z`,
      message: {
        id: "msg_r",
        model: "claude-opus-5-5",
        stop_reason: stopReason,
        content,
        usage: usage ?? undefined,
      },
    });
  }

  const partial = repeatedLine({ usage: { output_tokens: 1 } });
  const final = repeatedLine({
    second: 2,
    stopReason: "end_turn",
    usage: { output_tokens: 500 },
  });

  /** Parses the lines as one read of a new file, and returns its only call. */
  function onlyCall(...lines: string[]) {
    const { calls } = parseTranscriptLines(lines, new Set());
    expect(calls).toHaveLength(1);
    return calls[0];
  }

  it("uses the usage of the final line, for one call", () => {
    expect(onlyCall(partial, final).usage.outputTokens).toBe(500);
  });

  it("keeps the highest output count when a later line has a lower count", () => {
    const high = repeatedLine({ usage: { output_tokens: 500 } });
    const low = repeatedLine({ second: 2, usage: { output_tokens: 200 } });
    expect(onlyCall(high, low).usage.outputTokens).toBe(500);
  });

  it("adds each repeated line to the duplicate count once, as before", () => {
    const third = repeatedLine({ second: 3, usage: { output_tokens: 200 } });
    expect(parseTranscriptLines([partial, final, third], new Set()).duplicateCount).toBe(2);

    const result = parseTranscriptLines([partial, final], new Set());
    expect(result.duplicateCount).toBe(1);
    const store = new Store({ onInvalidate: () => {} });
    store.applyRecords("11111111-1111-4111-8111-111111111111", result);
    store.flushAll();
    expect(store.getHealthSnapshot().dedup.duplicates).toBe(1);
  });

  it("takes all usage values from the final line", () => {
    const first = repeatedLine({ usage: { input_tokens: 10, output_tokens: 1 } });
    const second = repeatedLine({ second: 2, usage: { input_tokens: 20, output_tokens: 500 } });
    expect(onlyCall(first, second).usage.inputTokens).toBe(20);
  });

  it("uses the later line when the output counts are equal", () => {
    const first = repeatedLine({ usage: { input_tokens: 10, output_tokens: 500 } });
    const second = repeatedLine({ second: 2, usage: { input_tokens: 20, output_tokens: 500 } });
    expect(onlyCall(first, second).usage.inputTokens).toBe(20);
  });

  it("uses the highest output count of three lines", () => {
    const third = repeatedLine({ second: 3, usage: { output_tokens: 200 } });
    expect(onlyCall(partial, final, third).usage.outputTokens).toBe(500);
  });

  it("uses the same rule when no line has a stop reason", () => {
    const second = repeatedLine({ second: 2, usage: { output_tokens: 300 } });
    expect(onlyCall(partial, second).usage.outputTokens).toBe(300);
  });

  it("keeps the time of the first line", () => {
    expect(onlyCall(partial, final).timestamp).toBe("2026-07-14T00:00:01.000Z");
  });

  it("keeps the tool uses of the first line", () => {
    const withTool = repeatedLine({
      second: 2,
      stopReason: "end_turn",
      content: [
        { type: "tool_use", id: "toolu_1", name: "Read", input: { file_path: "/repo/a.ts" } },
      ],
      usage: { output_tokens: 500 },
    });
    expect(onlyCall(partial, withTool).tools).toEqual([]);
  });

  it("prices the cache-write durations of the final line", () => {
    const first = repeatedLine({
      usage: {
        output_tokens: 1,
        cache_creation_input_tokens: 1_000_000,
        cache_creation: { ephemeral_5m_input_tokens: 1_000_000, ephemeral_1h_input_tokens: 0 },
      },
    });
    const second = repeatedLine({
      second: 2,
      usage: {
        output_tokens: 500,
        cache_creation_input_tokens: 1_000_000,
        cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1_000_000 },
      },
    });
    expect(priceCall(onlyCall(first, second), DEFAULT_PRICING_TABLE)).toBeCloseTo(8.01, 6);
  });

  it("does not keep the durations of the first line when the final line has none", () => {
    const first = repeatedLine({
      usage: {
        output_tokens: 1,
        cache_creation_input_tokens: 1_000_000,
        cache_creation: { ephemeral_1h_input_tokens: 1_000_000 },
      },
    });
    const second = repeatedLine({
      second: 2,
      usage: { output_tokens: 500, cache_creation_input_tokens: 1_000_000 },
    });
    expect(priceCall(onlyCall(first, second), DEFAULT_PRICING_TABLE)).toBeCloseTo(5.01, 6);
  });

  it("keeps the usage when a later line has no usage record", () => {
    const first = repeatedLine({ usage: { output_tokens: 500 } });
    const second = repeatedLine({ second: 2, usage: null });
    expect(onlyCall(first, second).usage.outputTokens).toBe(500);
  });

  it("treats 0 output tokens as usage data", () => {
    const first = repeatedLine({ usage: { input_tokens: 10, output_tokens: 0 } });
    const second = repeatedLine({ second: 2, usage: null });
    expect(onlyCall(first, second).usage.inputTokens).toBe(10);
  });

  it("uses the first usage record that arrives, and removes the marker", () => {
    const first = repeatedLine({ usage: null });
    const second = repeatedLine({ second: 2, usage: { output_tokens: 500 } });
    const call = onlyCall(first, second);
    expect(call.usage.outputTokens).toBe(500);
    expect(call.usageMissing).toBeUndefined();
  });

  it("counts one call with 0 tokens when no line has a usage record", () => {
    const call = onlyCall(repeatedLine({ usage: null }), repeatedLine({ second: 2, usage: null }));
    expect(call.usage).toMatchObject({ inputTokens: 0, outputTokens: 0 });
  });

  it("treats a usage record with no output count as usage data", () => {
    const first = repeatedLine({ usage: { input_tokens: 10 } });
    const call = onlyCall(first, repeatedLine({ second: 2, usage: null }));
    expect(call.usage.inputTokens).toBe(10);
    expect(call.usageMissing).toBeUndefined();
  });

  it("still counts one line with no usage record, and marks its call", () => {
    const call = onlyCall(repeatedLine({ usage: null }));
    expect(call.usage).toMatchObject({ inputTokens: 0, outputTokens: 0 });
    expect(call.usageMissing).toBe(true);
  });

  it("reports the usage of a repeated line whose call came in an earlier read", () => {
    const result = parseTranscriptLines([final], new Set(["msg_r"]));
    expect(result.calls).toEqual([]);
    expect(result.duplicateCount).toBe(1);
    expect(result.usageUpdates).toMatchObject([
      { messageId: "msg_r", usage: { outputTokens: 500 } },
    ]);
  });

  it("reports nothing for a repeated line with no usage record", () => {
    const result = parseTranscriptLines([repeatedLine({ usage: null })], new Set(["msg_r"]));
    expect(result.duplicateCount).toBe(1);
    expect(result.usageUpdates ?? []).toEqual([]);
  });

  it("reports only the final usage of two repeated lines from one later read", () => {
    const third = repeatedLine({ second: 3, usage: { output_tokens: 200 } });
    const result = parseTranscriptLines([final, third], new Set(["msg_r"]));
    expect(result.usageUpdates).toMatchObject([
      { messageId: "msg_r", usage: { outputTokens: 500 } },
    ]);
  });

  it("adds nothing to a result with no repeated line", () => {
    const line = assistantLine({
      sessionId: "11111111-1111-4111-8111-111111111111",
      timestamp: "2026-07-14T00:00:09.000Z",
      message: {
        id: "msg_x",
        model: "claude-opus-5-5",
        stop_reason: "end_turn",
        content: [],
        usage: { output_tokens: 7 },
      },
    });
    const result = parseTranscriptLines([line], new Set());
    expect(result.usageUpdates ?? []).toEqual([]);
    expect(result.calls).toHaveLength(1);
    expect(result.calls[0]?.usageMissing).toBeUndefined();
  });
});

describe("parseTranscriptLine — compact workflow metadata (#P4-5)", () => {
  // (#P4-5) targetPath / bashKind populate the wire types without retaining
  // raw inputs — see ARCH-session-detail-page.md Compact Tool Metadata.
  function toolUseLine(
    toolName: string,
    input: Record<string, unknown>,
    id: string,
    messageId = "msg_compact",
  ): string {
    return assistantLine({
      message: {
        id: messageId,
        model: "claude-sonnet-5",
        usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: "tool_use", id, name: toolName, input }],
      },
    });
  }

  it("captures normalized targetPath for Read", () => {
    const line = toolUseLine("Read", { file_path: "  src/index.ts  " }, "toolu_read");
    const call = expectCall(parseTranscriptLine(line, new Set()));
    expect(call.tools[0]).toMatchObject({ name: "Read", targetPath: "src/index.ts" });
  });

  it("captures targetPath for Edit, Write, NotebookEdit, MultiEdit", () => {
    const ids = ["t1", "t2", "t3", "t4"];
    const lines = [
      toolUseLine("Edit", { file_path: "/a/b.ts" }, ids[0], "m1"),
      toolUseLine("Write", { file_path: "/a/c.ts" }, ids[1], "m2"),
      toolUseLine("NotebookEdit", { notebook_path: "/nb.ipynb" }, ids[2], "m3"),
      toolUseLine("MultiEdit", { file_path: "/a/d.ts" }, ids[3], "m4"),
    ];
    const result = parseTranscriptLines(lines, new Set());
    const targets = result.calls.map((c) => c.tools[0]?.targetPath);
    expect(targets).toEqual(["/a/b.ts", "/a/c.ts", "/nb.ipynb", "/a/d.ts"]);
  });

  it("does not set targetPath for non-path-bearing tools", () => {
    const line = toolUseLine("Bash", { command: "ls" }, "toolu_bash");
    const call = expectCall(parseTranscriptLine(line, new Set()));
    expect(call.tools[0]?.targetPath).toBeUndefined();
  });

  it("classifies Bash git commit as bashKind=git-commit (leading whitespace tolerated)", () => {
    const variants = ['git commit -m "msg"', "  GIT COMMIT --amend", "\tgit commit"];
    for (const command of variants) {
      const line = toolUseLine("Bash", { command }, "toolu_bash_gc");
      const call = expectCall(parseTranscriptLine(line, new Set()));
      expect(call.tools[0]?.bashKind).toBe("git-commit");
    }
  });

  it("classifies non-commit Bash invocations as bashKind=other", () => {
    const line = toolUseLine("Bash", { command: "ls -la" }, "toolu_bash_ls");
    const call = expectCall(parseTranscriptLine(line, new Set()));
    expect(call.tools[0]?.bashKind).toBe("other");
  });

  it("does not retain raw tool inputs in the resulting record", () => {
    const line = toolUseLine("Read", { file_path: "/secret/path" }, "toolu_secret");
    const call = expectCall(parseTranscriptLine(line, new Set()));
    // The size measure is allowed; the raw input string is not.
    expect(JSON.stringify(call)).not.toContain('"file_path":"/secret/path"');
  });
});

describe("parseTranscriptLine — compact_boundary markers (#P4-5)", () => {
  function compactLine(overrides: Record<string, unknown> = {}): string {
    return JSON.stringify({
      type: "system",
      subtype: "compact_boundary",
      sessionId: "s1",
      timestamp: "2026-07-03T04:50:00.000Z",
      promptId: "p1",
      ...overrides,
    });
  }

  it("emits a compaction record with session, timestamp, and promptId", () => {
    const result = parseTranscriptLine(compactLine(), new Set());
    expect(result.kind).toBe("compaction");
    if (result.kind !== "compaction") throw new Error("expected compaction");
    expect(result.record).toEqual({
      sessionId: "s1",
      timestamp: "2026-07-03T04:50:00.000Z",
      promptId: "p1",
    });
  });

  it("emits a compaction record with only required sessionId when other fields are absent", () => {
    const result = parseTranscriptLine(
      compactLine({ timestamp: undefined, promptId: undefined }),
      new Set(),
    );
    expect(result.kind).toBe("compaction");
    if (result.kind !== "compaction") throw new Error("expected compaction");
    expect(result.record).toEqual({ sessionId: "s1" });
  });

  it("skips a compact_boundary line without a sessionId", () => {
    const result = parseTranscriptLine(
      compactLine({ sessionId: undefined, timestamp: undefined, promptId: undefined }),
      new Set(),
    );
    expect(result.kind).toBe("skipped");
  });

  it("skips other system subtypes", () => {
    const result = parseTranscriptLine(compactLine({ subtype: "turn_duration" }), new Set());
    expect(result.kind).toBe("skipped");
  });

  it("never counts compact_boundary lines as malformed", () => {
    const batch = parseTranscriptLines([compactLine()], new Set());
    expect(batch.compactions).toHaveLength(1);
    expect(batch.malformedCount).toBe(0);
  });
});

describe("parseTranscriptLine — user line handling", () => {
  it("captures typed prompt text", () => {
    const result = parseTranscriptLine(userLine(), new Set());
    expect(result.kind).toBe("prompt");
    if (result.kind !== "prompt") throw new Error("expected prompt");
    expect(result.prompt).toEqual({
      sessionId: "session-1",
      promptId: "prompt-1",
      text: "hello world",
      timestamp: "2026-07-03T04:46:46.767Z",
    });
  });

  it("captures tool_result byte sizes without retaining content", () => {
    const content = "a".repeat(50);
    const line = userLine({
      message: {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "toolu_1", content }],
      },
    });

    const result = parseTranscriptLine(line, new Set());
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") return;
    expect(result.record).toEqual({
      sessionId: "session-1",
      promptId: "prompt-1",
      toolUseId: "toolu_1",
      bytes: Buffer.byteLength(content, "utf8"),
      isError: false,
      isSidechain: false, // review #3: main-thread default
    });
  });
});

describe("parseTranscriptLine — tool_result isError classification", () => {
  // Helper: build a tool_result user line with the given content
  function toolResultLine(content: string, extra: Record<string, unknown> = {}): string {
    return userLine({
      message: {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "toolu_1", content, ...extra }],
      },
      ...extra,
    });
  }

  // Review #11: the Bash-only exit-code fallback requires the parser to
  // know the originating tool's name. In real transcripts this is recorded
  // by the earlier assistant tool_use block; in unit tests we pre-seed the
  // map so each `parseTranscriptLine` call can resolve it directly.
  function bashToolUseMap(): Map<string, string> {
    return new Map([["toolu_1", "Bash"]]);
  }

  it("classifies raw is_error: true as isError: true (any tool)", () => {
    const result = parseTranscriptLine(
      toolResultLine("something went wrong", { is_error: true }),
      new Set(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(true);
  });

  it("classifies raw is_error: true as isError: true even when originating tool is not Bash", () => {
    // Read tool_result with is_error=true stays authoritative regardless
    // of which tool produced it (review #11 — we never silence is_error
    // for non-Bash tools).
    const readMap = new Map([["toolu_1", "Read"]]);
    const result = parseTranscriptLine(
      toolResultLine("ENOENT: no such file", { is_error: true }),
      new Set(),
      readMap,
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(true);
  });

  it("classifies non-zero Bash exit code 1 as isError: true", () => {
    const result = parseTranscriptLine(
      toolResultLine("Command failed with exit code 1\nsome error output"),
      new Set(),
      bashToolUseMap(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(true);
  });

  it("classifies Bash exit code 42 as isError: true", () => {
    const result = parseTranscriptLine(
      toolResultLine("error: exit code 42"),
      new Set(),
      bashToolUseMap(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(true);
  });

  it("classifies 'returned exit code 1' as isError: true (Bash)", () => {
    const result = parseTranscriptLine(
      toolResultLine("process exited. returned exit code 1"),
      new Set(),
      bashToolUseMap(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(true);
  });

  it("classifies 'exit_code: 5' JSON-style exit code as isError: true (Bash)", () => {
    const result = parseTranscriptLine(
      toolResultLine('{"exit_code": 5, "message": "failed"}'),
      new Set(),
      bashToolUseMap(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(true);
  });

  it("does NOT flag Bash exit code 0 as error", () => {
    const result = parseTranscriptLine(
      toolResultLine("Command succeeded. exit code 0"),
      new Set(),
      bashToolUseMap(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(false);
  });

  it("review #11 regression: 'exit code 0; copied 1 file' is NOT an error (anchored regex)", () => {
    // The pre-fix greedy regex matched the trailing "1" in "copied 1 file"
    // because the dot-star swallowed any characters before [1-9]. The
    // fix anchors the parsed number to be the immediately-following token.
    const result = parseTranscriptLine(
      toolResultLine("Some log line\nCommand succeeded. exit code 0; copied 1 file\nDone"),
      new Set(),
      bashToolUseMap(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(false);
  });

  it("review #11 regression: exit code 1 preceded by other '1' digits is still detected", () => {
    // Anchored regex still picks up the immediately-adjacent exit code
    // even when other "1" digits appear later in the body.
    const result = parseTranscriptLine(
      toolResultLine("Iteration 1 of 5\nexit code 1\nran 1 test"),
      new Set(),
      bashToolUseMap(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(true);
  });

  it("review #11: non-Bash tool mentioning 'exit code 1' is NOT flagged (review #11 / CQ4)", () => {
    // The pre-fix regex ran unconditionally on every tool_result body and
    // would falsely flag non-Bash tools (e.g. a Read tool_result quoting
    // documentation). Now only Bash gets the fallback; non-Bash tools rely
    // solely on the raw is_error flag.
    const readMap = new Map([["toolu_1", "Read"]]);
    const result = parseTranscriptLine(
      toolResultLine("doc says: run with exit code 1 to enable verbose mode"),
      new Set(),
      readMap,
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(false);
  });

  it("returns isError: false for a normal tool result with no error indicators (Bash)", () => {
    const result = parseTranscriptLine(
      toolResultLine("Here are the files: package.json, README.md"),
      new Set(),
      bashToolUseMap(),
    );
    expect(result.kind).toBe("tool-result-bytes");
    if (result.kind !== "tool-result-bytes") throw new Error("expected tool-result-bytes");
    expect(result.record.isError).toBe(false);
  });

  it("malformed lines never throw even when they look like tool_result blocks", () => {
    expect(() => parseTranscriptLine("not even json {", new Set())).not.toThrow();
    expect(parseTranscriptLine("not even json {", new Set()).kind).toBe("malformed");
  });
});

describe("parseTranscriptLine — skip / malformed classification", () => {
  it.each([
    "mode",
    "ai-title",
    "system/turn_duration",
  ])("skips non-assistant/user line type %s without counting it as malformed", (type) => {
    const line = JSON.stringify({ type, sessionId: "session-1" });
    const result = parseTranscriptLine(line, new Set());
    expect(result.kind).toBe("skipped");

    const batch = parseTranscriptLines([line], new Set());
    expect(batch.malformedCount).toBe(0);
  });

  it("skips blank lines", () => {
    expect(parseTranscriptLine("", new Set()).kind).toBe("skipped");
    expect(parseTranscriptLine("   ", new Set()).kind).toBe("skipped");
  });

  it("counts invalid JSON as malformed, never throws", () => {
    expect(() => parseTranscriptLine("{not valid json", new Set())).not.toThrow();
    expect(parseTranscriptLine("{not valid json", new Set()).kind).toBe("malformed");
  });

  it("counts a structurally broken assistant line as malformed", () => {
    const line = JSON.stringify({ type: "assistant", sessionId: "session-1", message: {} });
    expect(parseTranscriptLine(line, new Set()).kind).toBe("malformed");
  });

  it("treats a partial trailing line as malformed, not a crash", () => {
    const partial = assistantLine().slice(0, -10);
    expect(() => parseTranscriptLine(partial, new Set())).not.toThrow();
    expect(parseTranscriptLine(partial, new Set()).kind).toBe("malformed");
  });
});

describe("parseTranscriptLines — batch aggregation resilience", () => {
  it("continues past a malformed line mid-batch", () => {
    const lines = [
      assistantLine({ message: { id: "msg_a", model: "m", content: [], usage: {} } }),
      "{broken",
      assistantLine({ message: { id: "msg_b", model: "m", content: [], usage: {} } }),
    ];

    const result = parseTranscriptLines(lines, new Set());
    expect(result.malformedCount).toBe(1);
    expect(result.calls).toHaveLength(2);
    expect(result.calls.map((c) => c.messageId)).toEqual(["msg_a", "msg_b"]);
  });

  it("propagates toolUseId → toolName across an assistant→user batch boundary (review #11)", () => {
    // The Bash-only exit-code fallback requires that an assistant `tool_use`
    // block (line 1) declare the tool name, then a user `tool_result` block
    // (line 2) reference that id and trigger the fallback classification.
    // This test proves the parser threads the map across lines within a
    // single batch — without that propagation the second line below would
    // default to isError: false on a genuine Bash failure.
    const assistantBashCall = assistantLine({
      message: {
        id: "msg_a",
        model: "claude-sonnet-5",
        usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: "tool_use", id: "toolu_bash_1", name: "Bash", input: { command: "ls" } }],
      },
    });
    const bashResult = userLine({
      message: {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "toolu_bash_1", content: "exit code 1" }],
      },
    });

    const result = parseTranscriptLines([assistantBashCall, bashResult], new Set());
    expect(result.toolResultBytes).toHaveLength(1);
    expect(result.toolResultBytes[0]?.isError).toBe(true);
  });

  it("warm-cache reconstruction accepts a pre-populated toolUseId map (review #11)", () => {
    // Warm-cache loads parse results for files previously parsed in earlier
    // batches. When batches span multiple `parseTranscriptLines` calls, the
    // caller can pass a pre-populated toolNameByToolUseId map so tool_result
    // records referring to tools declared in earlier batches still resolve.
    const toolNameByToolUseId = new Map([["toolu_warm", "Bash"]]);
    const bashResult = userLine({
      message: {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "toolu_warm", content: "exit code 1" }],
      },
    });
    const result = parseTranscriptLines([bashResult], new Set(), toolNameByToolUseId);
    expect(result.toolResultBytes[0]?.isError).toBe(true);
  });
});

describe("fixture tree — pins the compact-record contract", () => {
  it("clean multi-turn fixture parses to expected counts", () => {
    const lines = readFixtureLines("11111111-1111-4111-8111-111111111111.jsonl");
    const result = parseTranscriptLines(lines, new Set());

    expect(result.calls).toHaveLength(5);
    expect(result.duplicateCount).toBe(1);
    expect(result.prompts).toHaveLength(2);
    expect(result.toolResultBytes).toHaveLength(1);
    expect(result.malformedCount).toBe(0);

    expect(result.calls.some((c) => c.isSidechain)).toBe(true);
    expect(new Set(result.calls.map((c) => c.model)).size).toBeGreaterThanOrEqual(2);
    expect(result.calls.some((c) => (c.usage.cacheCreate5m ?? 0) > 0)).toBe(true);
    expect(result.calls.some((c) => (c.usage.cacheCreate1h ?? 0) > 0)).toBe(true);
  });

  it("malformed-lines fixture produces the exact expected malformed count", () => {
    const lines = readFixtureLines("22222222-2222-4222-8222-222222222222.jsonl");
    const result = parseTranscriptLines(lines, new Set());

    expect(result.malformedCount).toBe(5);
    expect(result.calls).toHaveLength(4);
  });

  it("partial-trailing-line fixture's last line is malformed, earlier lines are not", () => {
    const lines = readFixtureLines("33333333-3333-4333-8333-333333333333.jsonl");
    const seen = new Set<string>();
    const results = lines.map((line) => parseTranscriptLine(line, seen));

    expect(results.slice(0, -1).every((r) => r.kind === "call")).toBe(true);
    expect(results[results.length - 1].kind).toBe("malformed");
  });
});
