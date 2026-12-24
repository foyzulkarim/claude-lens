import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ApiCall, CompactionRecord } from "../../shared/types.js";
import type {
  ParseTranscriptResult,
  PromptTextRecord,
  ToolResultBytesRecord,
} from "./parse-transcript.js";
import { isRecord } from "../util.js";

export interface WarmCacheKey {
  path: string;
  size: number;
  mtime: number;
}

export type WarmCacheEntry = ParseTranscriptResult;

export interface WarmCache {
  load(key: WarmCacheKey): Promise<WarmCacheEntry | null>;
  save(key: WarmCacheKey, entry: WarmCacheEntry): Promise<void>;
}

/**
 * Schema version baked into every saved cache header. Bump this whenever the
 * `WarmCacheEntry` shape gains/removes/renames a field that the existing
 * record-line validators below cannot tolerate. On a mismatch the entry is
 * treated as a cache miss (safe rebuild from source transcripts), not a
 * throw — see ARCH-session-detail-page.md T1 stress test: "treats old cache
 * schemas as safe misses". (#P4-5) Bump it also when the parser gives other
 * values for the same lines: version 4 rejects entries that kept the partial
 * output count of a repeated call. (#155)
 */
export const WARM_CACHE_SCHEMA_VERSION = 4;

type CacheHeader = WarmCacheKey & { version: number };

type CacheRecordLine =
  | { kind: "call"; call: ApiCall }
  | { kind: "prompt"; prompt: PromptTextRecord }
  | { kind: "tool-result-bytes"; record: ToolResultBytesRecord }
  | { kind: "compaction"; record: CompactionRecord }
  | {
      kind: "meta";
      rawLines: number;
      duplicateCount: number;
      skippedLines: number;
      malformedCount: number;
    };

// Reads `version` directly off the record (review TS-5) rather than a
// double `as unknown as Record` assertion. `WARM_CACHE_SCHEMA_VERSION` is a
// number literal, so the equality check also proves `version` is that number.
function isCacheHeader(value: unknown): value is CacheHeader {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    typeof value.size === "number" &&
    typeof value.mtime === "number" &&
    value.version === WARM_CACHE_SCHEMA_VERSION
  );
}

// Type-predicate guards (review X-5 / TS-1): narrow persisted records to their
// declared types by structural validation instead of an `as unknown as` cast.
// Every required field the serializer writes is checked; nested containers are
// confirmed to be the right kind (record / array). A failed check surfaces as a
// clean cache miss (deserializeEntry returns null → full re-parse), never a
// throw, so stricter-than-before validation only ever costs one slower boot.
function isApiCall(value: unknown): value is ApiCall {
  return (
    isRecord(value) &&
    typeof value.uuid === "string" &&
    typeof value.sessionId === "string" &&
    typeof value.messageId === "string" &&
    typeof value.timestamp === "string" &&
    typeof value.model === "string" &&
    typeof value.isSidechain === "boolean" &&
    typeof value.cwd === "string" &&
    typeof value.gitBranch === "string" &&
    typeof value.version === "string" &&
    typeof value.entrypoint === "string" &&
    isRecord(value.usage) &&
    Array.isArray(value.tools)
  );
}

// `timestamp` was added to PromptTextRecord after this cache format shipped
// (#P2-6) — tightening this check means any pre-existing on-disk cache entry
// written before that change (missing the field) now fails validation.
// That's intentional and safe: deserializeEntry returns null on any failed
// record (see below), which is a clean cache miss, not a throw — the tailer
// falls back to a full re-parse and re-saves a schema-correct entry. No data
// loss (this cache is a rebuildable derived artifact; the source-of-truth
// transcripts are never touched), just one slower boot per affected file.
function isPromptTextRecord(value: unknown): value is PromptTextRecord {
  return (
    isRecord(value) &&
    typeof value.sessionId === "string" &&
    typeof value.promptId === "string" &&
    typeof value.text === "string" &&
    typeof value.timestamp === "string"
  );
}

function isToolResultBytesRecord(value: unknown): value is ToolResultBytesRecord {
  return (
    isRecord(value) &&
    typeof value.sessionId === "string" &&
    typeof value.promptId === "string" &&
    typeof value.toolUseId === "string" &&
    typeof value.bytes === "number" &&
    typeof value.isError === "boolean" &&
    (value.isSidechain === undefined || typeof value.isSidechain === "boolean")
  );
}

// (#P4-5) Compact validation: sessionId is the only required field. Both
// optional fields may be absent on a transcript that didn't supply them.
function isCompactionRecord(value: unknown): value is CompactionRecord {
  if (!isRecord(value)) return false;
  if (typeof value.sessionId !== "string" || value.sessionId === "") return false;
  if (value.timestamp !== undefined && typeof value.timestamp !== "string") return false;
  if (value.promptId !== undefined && typeof value.promptId !== "string") return false;
  return true;
}

function keyFilePath(cacheDir: string, path: string): string {
  const hash = createHash("sha1").update(path).digest("hex").slice(0, 16);
  return join(cacheDir, `${hash}.ndjson`);
}

function serializeEntry(key: WarmCacheKey, entry: WarmCacheEntry): string {
  const header: CacheHeader = { ...key, version: WARM_CACHE_SCHEMA_VERSION };
  const lines: string[] = [JSON.stringify(header)];
  for (const call of entry.calls) {
    lines.push(JSON.stringify({ kind: "call", call } satisfies CacheRecordLine));
  }
  for (const prompt of entry.prompts) {
    lines.push(JSON.stringify({ kind: "prompt", prompt } satisfies CacheRecordLine));
  }
  for (const record of entry.toolResultBytes) {
    lines.push(JSON.stringify({ kind: "tool-result-bytes", record } satisfies CacheRecordLine));
  }
  for (const record of entry.compactions) {
    lines.push(JSON.stringify({ kind: "compaction", record } satisfies CacheRecordLine));
  }
  lines.push(
    JSON.stringify({
      kind: "meta",
      rawLines: entry.rawLines,
      duplicateCount: entry.duplicateCount,
      skippedLines: entry.skippedLines,
      malformedCount: entry.malformedCount,
    } satisfies CacheRecordLine),
  );
  return `${lines.join("\n")}\n`;
}

function deserializeEntry(raw: string, expectedKey: WarmCacheKey): WarmCacheEntry | null {
  const lines = raw.split("\n").filter((line) => line.trim() !== "");
  if (lines.length === 0) return null;

  let header: unknown;
  try {
    header = JSON.parse(lines[0] ?? "");
  } catch {
    return null;
  }
  // (#P4-5) Schema-version gate: pre-versioned entries (missing `version`
  // or carrying a lower one) are rejected as cache misses here so the
  // tailer falls back to a full re-parse. Source transcripts are never
  // mutated. See ARCH-session-detail-page.md T1 stress test.
  if (!isCacheHeader(header)) return null;
  if (
    header.path !== expectedKey.path ||
    header.size !== expectedKey.size ||
    header.mtime !== expectedKey.mtime
  ) {
    return null;
  }

  const entry: WarmCacheEntry = {
    calls: [],
    prompts: [],
    toolResultBytes: [],
    compactions: [],
    rawLines: 0,
    duplicateCount: 0,
    skippedLines: 0,
    malformedCount: 0,
  };

  for (const line of lines.slice(1)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return null;
    }
    if (!isRecord(parsed) || typeof parsed.kind !== "string") return null;

    switch (parsed.kind) {
      case "call":
        if (!isApiCall(parsed.call)) return null;
        entry.calls.push(parsed.call);
        break;
      case "prompt":
        if (!isPromptTextRecord(parsed.prompt)) return null;
        entry.prompts.push(parsed.prompt);
        break;
      case "tool-result-bytes":
        if (!isToolResultBytesRecord(parsed.record)) return null;
        entry.toolResultBytes.push(parsed.record);
        break;
      case "compaction":
        if (!isCompactionRecord(parsed.record)) return null;
        entry.compactions.push(parsed.record);
        break;
      case "meta":
        if (
          typeof parsed.rawLines !== "number" ||
          typeof parsed.duplicateCount !== "number" ||
          typeof parsed.skippedLines !== "number" ||
          typeof parsed.malformedCount !== "number"
        ) {
          return null;
        }
        entry.rawLines = parsed.rawLines;
        entry.duplicateCount = parsed.duplicateCount;
        entry.skippedLines = parsed.skippedLines;
        entry.malformedCount = parsed.malformedCount;
        break;
      default:
        return null;
    }
  }

  return entry;
}

export function createWarmCache(cacheDir?: string): WarmCache {
  const dir = cacheDir ?? join(homedir(), ".claude-lens", "cache");
  // Logged at most once per cache instance — a persistently failing warm
  // cache degrades to "every boot re-parses from scratch," which is
  // otherwise invisible to an operator.
  let warnedOnSaveFailure = false;

  return {
    async load(key: WarmCacheKey): Promise<WarmCacheEntry | null> {
      const filePath = keyFilePath(dir, key.path);
      let raw: string;
      try {
        raw = await readFile(filePath, "utf8");
      } catch {
        return null;
      }
      return deserializeEntry(raw, key);
    },

    async save(key: WarmCacheKey, entry: WarmCacheEntry): Promise<void> {
      const filePath = keyFilePath(dir, key.path);
      const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
      try {
        await mkdir(dir, { recursive: true });
        await writeFile(tmpPath, serializeEntry(key, entry), "utf8");
        await rename(tmpPath, filePath);
      } catch {
        if (!warnedOnSaveFailure) {
          warnedOnSaveFailure = true;
          console.warn(
            `[warm-cache] failed to write a cache entry under ${dir}; warm-start is unavailable this run`,
          );
        }
        try {
          await unlink(tmpPath);
        } catch {
          // best-effort cleanup only — a leftover temp file is harmless
        }
      }
    },
  };
}
