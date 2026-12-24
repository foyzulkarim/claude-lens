import type {
  HealthSnapshot,
  PremiumFileClass,
  PremiumFileHealth,
  ReconciliationRollup,
} from "../../shared/health-contract.js";
import { LOCAL_STORE_STRING_MAX } from "../../shared/local-store-contract.js";
import type {
  CacheScorecardCore,
  CacheScorecardCoreWithMeta,
} from "../../shared/scorecard-contract.js";
import { normalizeModelId, PSEUDO_MODEL_IDS } from "../../shared/pricing-contract.js";
import type { SearchIndexResponse } from "../../shared/search-index-contract.js";
import type { ScanRootConfig } from "../../shared/settings-contract.js";
import type { ApiCall, CompactionRecord, Session, Turn } from "../../shared/types.js";
import type { WsServerMessage } from "../../shared/ws-protocol.js";
import type { CostLogRow, CostSample, TurnBoundary } from "../ingest/parse-premium.js";
import type {
  ParseTranscriptResult,
  PromptTextRecord,
  ToolResultBytesRecord,
} from "../ingest/parse-transcript.js";
import { lookupRate, type PricingTable } from "../metrics/measures.js";
import type { PipelineStats } from "../pipeline-stats.js";
import { computeScorecard } from "../scorecard/engine.js";
import { buildSearchSnapshot } from "./build-search-snapshot.js";
import {
  type ContextResolver,
  deriveSession,
  type Pricer,
  type SessionSidecarFlags,
} from "./derive-session.js";
import { deriveTurns } from "./derive-turns.js";
import { createInvalidator, type Invalidator } from "./invalidation.js";
import { reconcilePremium } from "./reconcile-premium.js";
import { selectFinalUsage, type UsageReading } from "./token-usage.js";

// The in-memory columnar store (architecture §5.5, §6). Per-session raw
// arrays plus cached derived Turn[]/Session. `ingest/` is the only writer
// (applyRecords/resetSession/markSidecarPresent); everything else reads.
// Incremental updates touch only the affected session; cross-session
// aggregates (listSessions) are recomputed lazily on read, never eagerly on
// every append.

interface SessionState {
  calls: ApiCall[];
  /**
   * `ApiCall.messageId` of every call currently in `calls`, with its
   * position there (#113 AP-1, #155). Claude Code can write one call on two
   * or more lines, and only the final line has the full output count. So
   * `applyRecords` adds each call one time session-wide, not just within
   * one tailer batch's `seenMessageIds`, and uses a repeated call only to
   * update the usage at that position. A position stays correct until
   * `resetSession` clears both: `calls` only grows at its end, and
   * `reconcilePremium` keeps its order.
   *
   * The guard is session-wide because a session can span
   * multiple files (parent + sub-agent transcripts): when one file
   * truncates, `resetSession` wipes the whole session and the pipeline
   * asks every file of that session to do a full re-read to restore it
   * (`server/ingest/pipeline.ts`'s `onFileReset`). If a sibling file
   * already had an ordinary incremental read queued ahead of that full
   * re-read, its calls would otherwise land twice — once from the
   * incremental read, once from the full re-read re-parsing the same
   * bytes with a fresh per-file `seen` set. Scoped to `calls` only:
   * `promptId` is a legitimate repeat-capable key (see
   * `build-search-snapshot.ts`'s per-prompt occurrence counter), so the
   * same dedup strategy doesn't apply to `prompts`.
   */
  appliedMessageIds: Map<string, number>;
  prompts: PromptTextRecord[];
  toolResultBytes: ToolResultBytesRecord[];
  compactions: CompactionRecord[];
  sidecars: SessionSidecarFlags;
  /**
   * Parsed premium capture-file content (#P4-13). Written whole (full-replace)
   * by the pipeline on each cost/turn-boundaries/cost-log file change, and
   * consumed by `reconcile-premium.ts` during recompute to produce observed
   * values. Empty/undefined until a matching sidecar is discovered; kept
   * independent of the transcript arrays so a transcript truncation
   * (`resetSession`) never wipes premium data (they are separate files with
   * their own change events).
   */
  costSamples: CostSample[];
  turnBoundaries: TurnBoundary[];
  /** This session's row from the global `cost-log.jsonl` (L), if present. */
  costLogRow?: CostLogRow;
  turns: Turn[];
  session: Session | null;
  scorecardCore: CacheScorecardCore | null;
  /** Absolute path of this session's transcript `.jsonl` file, set by the
   * ingest pipeline when the file is first discovered (#P4-6). Used only by
   * the Turn Inspector transcript-peek route for an on-demand raw-file
   * read — never affects derived Session/Turn shape, so setting it never
   * marks the session dirty. */
  transcriptPath?: string;
  /**
   * Σ `result.rawLines` across all `applyRecords` calls on this session
   * since the last `resetSession` (#P4-14, Data Health dedup stats).
   * Incremented via `+=` per tailer batch, mirroring how the per-session
   * `costSamples` array is full-replaced by `applyCostSamples`. Used to
   * surface "raw lines → distinct calls" on the Data Health page.
   */
  rawLineCount: number;
  /**
   * Σ `result.duplicateCount` (message.id collisions the parser saw and
   * skipped) since the last `resetSession` (#P4-14). `+=` semantics —
   * tailer calls `applyRecords` once per batch with a non-cumulative
   * per-batch count, so we accumulate.
   */
  duplicateCount: number;
  /**
   * Σ `result.malformedCount` (lines the parser rejected) since the last
   * `resetSession` (#P4-14, Data Health parse-errors section). `+=`
   * semantics. The Data Health page surfaces this fleet-wide plus a
   * per-file top-N drilldown.
   */
  malformedCount: number;
}

/**
 * Coherent, read-only snapshot of one session's compact state. Returned by
 * `Store.getSessionSnapshot` after a fresh recompute, so every array and
 * the `session` rollup reflect the same revision — the Session Detail
 * projector consumes this directly without holding pointers into the live
 * Store. (#P4-5, T2)
 */
export interface SessionSnapshot {
  session: Session;
  calls: ApiCall[];
  turns: Turn[];
  prompts: PromptTextRecord[];
  toolResults: ToolResultBytesRecord[];
  compactions: CompactionRecord[];
}

/**
 * Compares a repeated reading of a call with the usage that the session has,
 * and keeps the final one (#155). Only the usage changes. The call becomes a
 * copy, because the tailer can still have to write the first object to the
 * warm cache. A call that the session does not have is ignored: after a reset,
 * a read that was already queued can arrive before the replay of its file,
 * and the replay gives all lines again.
 */
function updateUsage(state: SessionState, messageId: string, next: UsageReading): void {
  const position = state.appliedMessageIds.get(messageId);
  const call = position === undefined ? undefined : state.calls[position];
  if (position === undefined || !call) return;
  const { usage, usageMissing } = selectFinalUsage(call, next);
  if (usage === call.usage) return;
  state.calls[position] = { ...call, usage, usageMissing };
}

function emptySidecars(): SessionSidecarFlags {
  return { hasCostSamples: false, hasTurnBoundaries: false, hasCostLog: false };
}

export interface StoreOptions {
  /** Per-session debounce before a dirty session is recomputed and emitted. Default 300ms (200-500ms band per §5.5). */
  debounceMs?: number;
  onInvalidate(message: WsServerMessage): void;
  /** Optional — ships in #P2-8. Without one, costComputed stays 0 (honest "not priced yet", not fabricated). */
  pricer?: Pricer;
  /** Pricing table used to compute cacheSavingsComputed. Without one, cacheSavingsComputed stays undefined. */
  pricing?: PricingTable;
  /** Resolves context window for a model; used to compute contextPctEstimated. */
  contextResolver?: ContextResolver;
  /** Root path -> label, used to resolve `Session.host` (ARCH-settings-local-store.md). Without one, sessions fall back to their raw root path. */
  hostLabels?: Map<string, string>;
}

export class Store {
  private readonly sessions = new Map<string, SessionState>();
  private readonly invalidator: Invalidator;
  private pricer: Pricer | undefined;
  private pricing: PricingTable | undefined;
  private contextResolver: ContextResolver | undefined;
  private hostLabels: Map<string, string>;
  // Root path a session was first tailed from (#P4-15). Set once per session
  // — a session's files never move roots mid-life — and never overwritten by
  // later `applyRecords` calls (e.g. a sidecar arriving after the transcript).
  private readonly sessionRoot = new Map<string, string>();
  // Monotonic counter for `buildSearchSnapshot()` results (#P4-3). Bumps
  // on every call so the client can detect a stale index if/when the
  // server ships incremental updates.
  private searchSnapshotVersion = 0;
  // Sessions whose `applyRecords` appended at least one prompt since the
  // last debounced flush (#P4-3, ARCH A8). After the existing
  // `session-updated` fires, the onFlush hook below also emits a
  // `session-prompts-changed` for any session in this set, then clears
  // it. Bounded by the dirty-session set — never grows unboundedly.
  private readonly pendingPromptChanges = new Set<string>();
  // Per-file cumulative malformed-line counters (review E1 — Data Health
  // surfacing of `malformedCount` produced by parse-premium.ts). Keyed by
  // `${fileClass}:${filePath}` so a single global L file does not collide
  // with per-session C/B files. Cumulative across re-reads (a single
  // malformed line on re-read increments once per read); bounded by the
  // number of premium files the poller has discovered since server start.
  private readonly premiumFileHealth = new Map<string, PremiumFileHealth>();
  // Server-start wall-clock (review E1). Recorded once in the constructor
  // so the snapshot's `observedSince` matches the lifetime of the
  // per-file counters.
  private readonly observedSince = Date.now();

  constructor(options: StoreOptions) {
    this.pricer = options.pricer;
    this.pricing = options.pricing;
    this.contextResolver = options.contextResolver;
    this.hostLabels = options.hostLabels ?? new Map();
    this.invalidator = createInvalidator({
      debounceMs: options.debounceMs,
      onFlush: (message) => {
        if (message.type === "session-updated") {
          this.recompute(message.sessionId);
          // If this session's last debounce window appended prompts,
          // emit the prompt-specific invalidation after the
          // generic session-updated. The client can refetch the search
          // index only — not metrics/sessions/detail — saving a round-
          // trip on prompt-only mutations. ARCH A8: only when prompts
          // were actually appended during the window.
          if (this.pendingPromptChanges.delete(message.sessionId)) {
            options.onInvalidate({
              type: "session-prompts-changed",
              sessionId: message.sessionId,
            });
          }
        }
        options.onInvalidate(message);
      },
    });
  }
  /**
   * Swap the pricer/pricing/contextResolver and recompute all dirty sessions.
   * Enables tests to change pricing mid-session and verify recompute propagates.
   */
  updatePricing(options: {
    pricer?: Pricer;
    pricing?: PricingTable;
    contextResolver?: ContextResolver;
  }): void {
    this.pricer = options.pricer;
    this.pricing = options.pricing;
    this.contextResolver = options.contextResolver;
    // Mark all sessions dirty so next read/flush recomputes with new inputs.
    for (const sessionId of this.sessions.keys()) {
      this.invalidator.markDirty(sessionId);
    }
  }

  getPricing(): PricingTable | undefined {
    return this.pricing ? structuredClone(this.pricing) : undefined;
  }

  getPricer(): Pricer | undefined {
    return this.pricer;
  }

  /**
   * Distinct normalized model ids across every session's calls, sorted,
   * pseudo-models excluded (#150 A5). A model-string pass over calls with
   * no recompute — cheaper than `getHealthSnapshot()`. Computed on request.
   */
  getModelsSeen(): string[] {
    const seen = new Set<string>();
    for (const state of this.sessions.values()) addModelsSeen(seen, state.calls);
    return [...seen].sort();
  }

  /**
   * Swap the root->label map and refresh every session's `host` in place
   * (ARCH-settings-local-store.md). Mirrors `updatePricing`'s "relabel takes
   * effect on next read, no restart needed" contract, but — unlike
   * `updatePricing`, where every derived field can depend on the new
   * pricing — `host` is the *only* field `deriveSession` derives from
   * `hostLabels` (see derive-session.ts). Patching it directly skips a full
   * `deriveTurns`/`deriveSession` recompute for every session on a pure
   * display-label rename, which would otherwise redo real derivation work
   * for a change that doesn't touch any session's calls/turns/pricing.
   *
   * Still emits a `scanDirty` invalidation so already-mounted
   * Sessions/Dashboard pages refetch on relabel (review #19). The point of
   * this method is "no restart", which would be defeated if an open page
   * silently kept showing the old host until something unrelated triggered
   * a refetch — `markScanDirty()` is the right shape here (rare, not
   * bursty) and matches the existing `scanDirty()` broadcast semantics.
   */
  updateHostLabels(hostLabels: Map<string, string>): void {
    this.hostLabels = hostLabels;
    for (const [sessionId, state] of this.sessions) {
      if (!state.session) continue;
      const rootPath = this.sessionRoot.get(sessionId);
      const host = rootPath ? (hostLabels.get(rootPath) ?? rootPath) : undefined;
      state.session = { ...state.session, host: host ?? "unlabeled" };
    }
    this.invalidator.markScanDirty();
  }

  private stateFor(sessionId: string): SessionState {
    let state = this.sessions.get(sessionId);
    if (!state) {
      state = {
        calls: [],
        appliedMessageIds: new Map(),
        prompts: [],
        toolResultBytes: [],
        compactions: [],
        sidecars: emptySidecars(),
        costSamples: [],
        turnBoundaries: [],
        turns: [],
        session: null,
        scorecardCore: null,
        rawLineCount: 0,
        duplicateCount: 0,
        malformedCount: 0,
      };
      this.sessions.set(sessionId, state);
      this.invalidator.markAdded(sessionId);
    }
    return state;
  }

  /**
   * Append one tailer batch's parsed records for the given session. Only
   * that session is marked dirty. `rootPath` (the scan root this file was
   * discovered under) is recorded once, first-call-wins — a session's
   * `host` is resolved from this at recompute time via the live
   * `hostLabels` map, so relabeling never needs to touch `sessionRoot`.
   *
   * `rootPath` is intentionally optional (review #19) rather than
   * required as the original ARCH risk-table assumption had it — the
   * one production caller (`server/ingest/pipeline.ts`) does pass it,
   * but the per-test call sites didn't need an artificial stub, and
   * making it required would have forced ~15+ test rewrites without
   * gaining any compile-time safety on the only caller that matters.
   * The trade-off: a future caller that forgets to pass `file.root`
   * silently gets `"unlabeled"` host instead of a type error. The
   * pipeline call site is the documented contract holder; any future
   * caller must thread `file.root` from `DiscoveredFile` through here.
   */
  applyRecords(sessionId: string, result: ParseTranscriptResult, rootPath?: string): void {
    const state = this.stateFor(sessionId);
    // #113 AP-1: session-wide messageId guard, not just a bare push — see
    // `appliedMessageIds`'s doc comment on `SessionState` for why a single
    // batch's own per-file dedup isn't enough once a session can span
    // multiple files.
    for (const call of result.calls) {
      if (state.appliedMessageIds.has(call.messageId)) {
        updateUsage(state, call.messageId, call);
        continue;
      }
      state.appliedMessageIds.set(call.messageId, state.calls.length);
      state.calls.push(call);
    }
    for (const update of result.usageUpdates ?? []) {
      updateUsage(state, update.messageId, update);
    }
    state.prompts.push(...result.prompts);
    state.toolResultBytes.push(...result.toolResultBytes);
    state.compactions.push(...result.compactions);
    state.scorecardCore = null;
    // #P4-14: accumulate transcript-tier health counters additively. The
    // tailer calls applyRecords once per batch with the batch's per-line
    // counts; rolling them up gives the Data Health page its "raw lines
    // → distinct calls" stat. `resetSession` zeros these on a truncation
    // re-read, matching the `calls = []` semantics below.
    state.rawLineCount += result.rawLines;
    state.duplicateCount += result.duplicateCount;
    state.malformedCount += result.malformedCount;
    if (rootPath && !this.sessionRoot.has(sessionId)) {
      this.sessionRoot.set(sessionId, rootPath);
    }
    // Mark this session for a prompt-specific invalidation iff prompts
    // were actually appended. Reset (`resetSession`) wipes prompts but
    // does NOT add to this set — truncations ride the existing
    // `session-updated` so the client re-fetches the index naturally;
    // we don't need a parallel "prompts-removed" message.
    if (result.prompts.length > 0) {
      this.pendingPromptChanges.add(sessionId);
    }
    this.invalidator.markDirty(sessionId);
  }

  /**
   * Record that a cost-samples or turn-boundaries sidecar file exists for a
   * session (tier-detection presence only — #P4-13 parses their contents).
   * `cost-log.jsonl` is a single global file, not per-session, so it is
   * intentionally not wired through here; hasCostLog stays false until
   * #P4-13 does the per-session L-file lookup.
   */
  markSidecarPresent(sessionId: string, kind: "cost" | "turn-boundaries"): void {
    const state = this.stateFor(sessionId);
    if (kind === "cost") state.sidecars.hasCostSamples = true;
    if (kind === "turn-boundaries") state.sidecars.hasTurnBoundaries = true;
    this.invalidator.markDirty(sessionId);
  }

  /**
   * Replace a session's parsed C (`<uuid>.cost.jsonl`) cost samples (#P4-13).
   * Full-replace, not append: premium files are small and the pipeline
   * re-reads the whole file on every change, so there is no offset/dedupe
   * bookkeeping (parse-premium.ts). Setting the samples also flips the
   * `hasCostSamples` tier flag — the file's presence is what tier detection
   * means, so an empty-but-present cost file still upgrades the session's
   * `costBasis` to observed (with a $0 observed total, the honest value).
   */
  applyCostSamples(
    sessionId: string,
    samples: CostSample[],
    options?: { malformedCount?: number; filePath?: string },
  ): void {
    this.applySidecar({ kind: "costSamples", sessionId, items: samples, ...options });
  }

  /** Replace a session's parsed B (`<uuid>.turn-boundaries.jsonl`) boundaries (#P4-13). Full-replace, mirrors `applyCostSamples`. */
  applyTurnBoundaries(
    sessionId: string,
    boundaries: TurnBoundary[],
    options?: { malformedCount?: number; filePath?: string },
  ): void {
    this.applySidecar({ kind: "turnBoundaries", sessionId, items: boundaries, ...options });
  }

  /**
   * Route the parsed global `cost-log.jsonl` (L) rows to their sessions
   * (#P4-13). L has no file-level sessionId, so each row is fanned out by its
   * own `session_id`, creating session state for a session not yet seen via a
   * transcript (mirrors `markSidecarPresent`). The whole file re-parses on
   * every change, so a single L mutation re-fans across every referenced
   * session and marks each dirty — a recompute burst. L changes rarely (one
   * row per finished session), so this is accepted (#P4-13 R2); revisit only
   * if L files turn hot. Rows dropped from a later L revision leave a stale
   * `costLogRow` on their session (L is append-mostly, so not handled).
   *
   * Cold-boot fan-out: on a 10k-row L file with mostly unseen sessionIds,
   * the per-row `stateFor` would fire 10k immediate `session-added` WS
   * messages (review H2 — invalidation has no debounce on `markAdded`).
   * Pass `suppressNewSessionAdded: true` so brand-new sessions created by
   * THIS call do not emit `session-added`; the debounced `session-updated`
   * that follows the batch is the client's signal to refetch mounted
   * queries (architecture §7).
   */
  applyCostLog(rows: CostLogRow[], options?: { malformedCount?: number; filePath?: string }): void {
    for (const row of rows) {
      this.applySidecar({
        kind: "costLogRow",
        sessionId: row.sessionId,
        row,
        suppressNewSessionAdded: true,
        ...options,
      });
    }
  }

  /**
   * Shared implementation for `applyCostSamples` / `applyTurnBoundaries` /
   * per-row `applyCostLog` (review M6 — collapse the 5-line near-duplicates
   * into one helper). Also enforces a defensive `sessionId` length cap
   * (`LOCAL_STORE_STRING_MAX = 200`, mirroring the tag/host caps in
   * `shared/local-store-contract.ts`) so an attacker-controlled row with a
   * multi-MB `session_id` cannot broadcast a huge WS frame, bloat the
   * `sessions` Map, or poison a query-key prefix. `parse-premium.ts` is
   * adding the upstream cap (review M4) — this is a trust-but-verify
   * backstop, not a substitute.
   *
   * `suppressNewSessionAdded` (review H2) suppresses the immediate
   * `session-added` emission when this call creates a brand-new session.
   * Used by `applyCostLog`'s batch loop; unused by `applyCostSamples` /
   * `applyTurnBoundaries`, which create at most one session at a time.
   */
  private applySidecar(input: {
    kind: "costSamples" | "turnBoundaries" | "costLogRow";
    sessionId: string;
    items?: CostSample[] | TurnBoundary[];
    row?: CostLogRow;
    suppressNewSessionAdded?: boolean;
    /** Cumulative malformed-line count for the source file (review E1). */
    malformedCount?: number;
    /** Absolute path of the source file, required when `malformedCount` is provided. */
    filePath?: string;
  }): void {
    const { kind, sessionId } = input;
    // Defensive length cap — see JSDoc above. Empty sessionIds can never
    // produce observed sidecar data (the parser rejects "" as malformed);
    // a too-long one slips past the parser's empty-string check but would
    // blow up our Map key + WS payload. Treat both as "skip + warn", never
    // throw — the malformed-counter story stays in the parser; this is
    // strictly a safety net for defense-in-depth.
    if (sessionId.length === 0 || sessionId.length > LOCAL_STORE_STRING_MAX) {
      // eslint-disable-next-line no-console
      console.warn(
        `[store] dropping sidecar (${kind}) with invalid sessionId length ${sessionId.length}`,
      );
      return;
    }
    const isNewSession = !this.sessions.has(sessionId);
    let state = this.sessions.get(sessionId);
    if (!state) {
      state = {
        calls: [],
        appliedMessageIds: new Map(),
        prompts: [],
        toolResultBytes: [],
        compactions: [],
        sidecars: emptySidecars(),
        costSamples: [],
        turnBoundaries: [],
        turns: [],
        session: null,
        scorecardCore: null,
        rawLineCount: 0,
        duplicateCount: 0,
        malformedCount: 0,
      };
      this.sessions.set(sessionId, state);
      // First sighting: stateFor used to call `markAdded` unconditionally.
      // applyCostLog's per-row batch now suppresses it (review H2); all
      // other call sites keep the original immediate-emit behavior.
      if (!(isNewSession && input.suppressNewSessionAdded)) {
        this.invalidator.markAdded(sessionId);
      }
    }
    if (kind === "costSamples") {
      state.costSamples = input.items as CostSample[];
      state.sidecars.hasCostSamples = true;
    } else if (kind === "turnBoundaries") {
      state.turnBoundaries = input.items as TurnBoundary[];
      state.sidecars.hasTurnBoundaries = true;
    } else {
      // kind === "costLogRow"
      state.costLogRow = input.row as CostLogRow;
      state.sidecars.hasCostLog = true;
    }
    // Per-file malformed-line accumulator (review E1). Records cumulative
    // counts so the Data Health page can surface "this file has had N
    // malformed lines since server start." Cumulative across re-reads
    // because `parse-premium.ts` re-reads the whole file on every change
    // (no offset / dedupe), so the count would otherwise grow unboundedly
    // across reads; cumulative + bounded per-file keeps the operator-
    // facing signal honest.
    //
    // L (cost-log) is a single global file — the row's sessionId is
    // fan-out routing, not file ownership — so its health entry carries no
    // `sessionId`. C/B carry the sessionId from the filename.
    if (input.malformedCount !== undefined && input.filePath) {
      const fileClass: PremiumFileClass =
        kind === "costSamples"
          ? "cost"
          : kind === "turnBoundaries"
            ? "turn-boundaries"
            : "cost-log";
      if (fileClass === "cost-log") {
        this.recordPremiumFileHealth({
          filePath: input.filePath,
          fileClass,
          malformedCount: input.malformedCount,
        });
      } else {
        this.recordPremiumFileHealth({
          filePath: input.filePath,
          fileClass,
          sessionId,
          malformedCount: input.malformedCount,
        });
      }
    }
    this.invalidator.markDirty(sessionId);
  }

  /**
   * Accumulate the cumulative malformed-line count for a premium sidecar
   * file (review E1). Keyed by `${fileClass}:${filePath}` so a single
   * global L file cannot collide with per-session C/B files even when
   * paths happen to share a basename. `lastUpdated` is refreshed on every
   * call so the Data Health page can render "last seen at" alongside the
   * count.
   */
  private recordPremiumFileHealth(input: {
    filePath: string;
    fileClass: PremiumFileClass;
    sessionId?: string;
    malformedCount: number;
  }): void {
    const key = `${input.fileClass}:${input.filePath}`;
    const existing = this.premiumFileHealth.get(key);
    if (existing) {
      existing.malformedCount += input.malformedCount;
      existing.lastUpdated = Date.now();
    } else {
      this.premiumFileHealth.set(key, {
        filePath: input.filePath,
        fileClass: input.fileClass,
        ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {}),
        malformedCount: input.malformedCount,
        lastUpdated: Date.now(),
      });
    }
  }

  /**
   * Snapshot of every premium file's cumulative malformed-line count plus
   * aggregate totals (review E1 — Data Health surfacing of
   * `malformedCount`). Returned by `GET /api/health`; consumed by the
   * `DataHealth` page. The shape is read-only and defensive — never
   * returns internal references, so consumers can't mutate Store state.
   *
   * #P4-14: the snapshot is now the Data Health page's single read
   * endpoint. Every fleet-level stat the page needs is rolled up here in
   * one O(sessions) pass — no aggregation happens in the route handler.
   * The `scanRoots` and `pipelineStats` options are optional so the
   * existing #P4-13 callers (no options) still return the legacy four
   * fields; #P4-14 callers pass them to populate the §2 and §3 sections.
   */
  getHealthSnapshot(options?: {
    scanRoots?: ScanRootConfig[];
    pipelineStats?: (transcriptsParsed: number) => PipelineStats;
  }): HealthSnapshot {
    // --- (existing) premium file health (#P4-13) ---
    const files: PremiumFileHealth[] = [];
    let totalMalformedLines = 0;
    for (const entry of this.premiumFileHealth.values()) {
      files.push({ ...entry });
      totalMalformedLines += entry.malformedCount;
    }

    // --- (§1 dedup) Σ across sessions ---
    let rawLines = 0;
    let distinctCalls = 0;
    let duplicates = 0;
    let malformedLines = 0;
    // (§2 parse-errors-by-file) per-session malformed → per-file entry
    // (filePath derived from sessionRoot + `${sessionId}.jsonl`).
    const malformedByFile = new Map<string, number>();
    // (§1 pricing coverage) distinct normalized `ApiCall.model` across the
    // fleet, pseudo-models excluded (#150).
    const modelsSeen = new Set<string>();
    // (§2 sidecar coverage + §3 reconciliation) counters derived from
    // the per-session `Session` rollup; a stale session is recomputed
    // here (matching `listSessions()`'s "fresh within ~debounceMs"
    // caveat) so the snapshot reflects the latest pricing table.
    let sessionsWithObserved = 0;
    let costComputedTotal = 0;
    let costObservedTotal = 0;
    let withCostSamples = 0;
    let withTurnBoundaries = 0;
    let sessionsWithSidecars = 0;
    let transcriptsParsed = 0;

    for (const [sessionId, state] of this.sessions) {
      // Per-session try/catch (review EH-1 + X-2) — mirrors the
      // `buildSearchSnapshot` precedent (below). A single corrupt
      // session's `recompute()` throwing an `unreachable:` invariant
      // must not blank the entire Data Health page; the architecture
      // rule says `/api/health` "must never throw on partial data."
      // The next `session-updated` for this session will re-attempt.
      try {
        // Lazy recompute mirrors listSessions(): a dirty-but-not-yet-flushed
        // session's `state.session` may be null; recompute populates it
        // from current pricing + premium sidecars. Same caveat applies.
        if (!state.session) this.recompute(sessionId);
        const session = this.sessions.get(sessionId)?.session;
        if (!session) continue;
        transcriptsParsed++;
        rawLines += state.rawLineCount;
        distinctCalls += state.calls.length;
        duplicates += state.duplicateCount;
        malformedLines += state.malformedCount;
        if (state.malformedCount > 0) {
          const root = this.sessionRoot.get(sessionId);
          const filePath = root ? `${root}/${sessionId}.jsonl` : `<unknown>/${sessionId}.jsonl`;
          malformedByFile.set(
            filePath,
            (malformedByFile.get(filePath) ?? 0) + state.malformedCount,
          );
        }
        addModelsSeen(modelsSeen, state.calls);
        costComputedTotal += session.costComputed;
        if (session.costObserved !== undefined) {
          costObservedTotal += session.costObserved;
          sessionsWithObserved++;
        }
        if (state.sidecars.hasCostSamples) withCostSamples++;
        if (state.sidecars.hasTurnBoundaries) withTurnBoundaries++;
        if (
          state.sidecars.hasCostSamples ||
          state.sidecars.hasTurnBoundaries ||
          state.sidecars.hasCostLog
        ) {
          sessionsWithSidecars++;
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(
          `[health] skipping session ${sessionId} due to error:`,
          err instanceof Error ? err.message : String(err),
        );
      }
    }

    // Top-N files by malformed-line count. Bounded so a single corrupt
    // file cannot bloat the response; the page renders the full Σ in
    // the section header and the list as a drill-down table.
    const PARSE_ERRORS_TOP_N = 20;
    const parseErrorsByFile = [...malformedByFile.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, PARSE_ERRORS_TOP_N)
      .map(([filePath, count]) => ({ filePath, count }));

    const modelsSeenSorted = [...modelsSeen].sort();
    // Bind `this.pricing` to a local before the ternary so the filter
    // callback reads the local directly (review Q-003). The original
    // shape `this.pricing ? … .filter((m) => this.pricing && …)` repeated
    // the property read on every iteration and prevented TypeScript
    // from narrowing `this.pricing` inside the closure.
    const pricing = this.pricing;
    const unpricedModels = pricing
      ? modelsSeenSorted.filter((m) => !lookupRate(pricing, m))
      : modelsSeenSorted.slice();

    const stats = options?.pipelineStats?.(transcriptsParsed);
    const transcriptsFound = stats?.transcriptsFound ?? transcriptsParsed;
    const transcriptsFailed =
      stats?.transcriptsFailed ?? Math.max(0, transcriptsFound - transcriptsParsed);
    const totalSessions = transcriptsParsed;

    const reconciliation: ReconciliationRollup = {
      sessionsWithObserved,
      sessionsWithComputedOnly: Math.max(0, totalSessions - sessionsWithObserved),
      costComputed: costComputedTotal,
      costObserved: costObservedTotal,
    };

    return {
      files,
      totalMalformedLines,
      observedFileCount: files.length,
      observedSince: this.observedSince,
      dedup: { rawLines, distinctCalls, duplicates },
      parseErrors: { malformedLines, byFile: parseErrorsByFile },
      scan: {
        roots: options?.scanRoots ?? [],
        transcriptsFound,
        transcriptsParsed,
        transcriptsFailed,
        sessionsWithSidecars,
      },
      pricingCoverage: { modelsSeen: modelsSeenSorted, unpricedModels },
      sidecarCoverage: {
        total: totalSessions,
        withCost: withCostSamples,
        withBoundaries: withTurnBoundaries,
      },
      reconciliation,
      captureGaps: { sessionsWithoutObserved: reconciliation.sessionsWithComputedOnly },
    };
  }

  /**
   * Record the absolute path of a session's transcript file (#P4-6, Turn
   * Inspector's lazy transcript-peek route). Overwrites rather than
   * appends, so a rotated/replaced file's new path always wins. Does
   * **not** call `markDirty` — this is not derived-session metadata, and
   * marking it dirty would trigger a spurious recompute + WS broadcast
   * every time the poller's fast-stat loop re-touches the file.
   */
  setTranscriptPath(sessionId: string, path: string): void {
    const state = this.stateFor(sessionId);
    state.transcriptPath = path;
  }

  /** Absolute path of a session's transcript file, or `undefined` if the
   * session is unknown or no transcript file has been observed yet. */
  getTranscriptPath(sessionId: string): string | undefined {
    return this.sessions.get(sessionId)?.transcriptPath;
  }

  /** Clear a session's accumulated state (tailer file-reset/truncation path). */
  resetSession(sessionId: string): void {
    const state = this.sessions.get(sessionId);
    if (!state) return;
    state.calls = [];
    state.appliedMessageIds.clear();
    state.prompts = [];
    state.toolResultBytes = [];
    state.compactions = [];
    state.turns = [];
    state.session = null;
    state.scorecardCore = null;
    // #P4-14: zero transcript-tier health counters too. The tailer
    // re-reads the whole file from byte 0 on a truncation; without
    // this, the fleet's malformed/duplicate counts would inflate on
    // every re-read. Premium-tier counters (`costSamples`,
    // `turnBoundaries`, `costLogRow`) intentionally stay — premium
    // files are separate and don't truncate together.
    state.rawLineCount = 0;
    state.duplicateCount = 0;
    state.malformedCount = 0;
    this.invalidator.markDirty(sessionId);
  }

  /**
   * Re-derive turns + session rollup for exactly one session. Never reads or
   * writes any other session's state.
   *
   * Re-derives from that session's *full* accumulated calls/prompts every
   * time (not incrementally) — cheap at today's scale (~26 calls/session
   * avg on real data), but a marathon session's recompute cost grows with
   * its whole history, not just the delta since the last flush. Accepted
   * per architecture §5.5 (only cross-session isolation is required); worth
   * revisiting once real long-session data exists.
   */
  recompute(sessionId: string): void {
    const state = this.sessions.get(sessionId);
    if (!state) return;
    const turns = deriveTurns(state.calls, state.prompts, state.toolResultBytes);
    // Reconcile premium C/B/L content into observed annotations before
    // deriving the session (#P4-13). With no sidecar content this returns the
    // same arrays untouched (zero-cost transcript-only path); otherwise it
    // returns annotated copies of the calls/turns carrying observed fields.
    // We persist the annotated calls back onto state so fleet reads
    // (`listCalls` → metrics engine) see observed `apiMs`/`costObserved`/lines
    // too. Idempotent across recomputes: reconcile recomputes absolute values
    // from the raw samples each time, never incrementing.
    const reconciled = reconcilePremium(state.calls, turns, {
      costSamples: state.costSamples,
      turnBoundaries: state.turnBoundaries,
      costLogRow: state.costLogRow,
    });
    state.calls = reconciled.calls;
    state.turns = reconciled.turns;
    state.scorecardCore = computeScorecard(state.calls, state.turns);
    const rootPath = this.sessionRoot.get(sessionId);
    const host = rootPath ? (this.hostLabels.get(rootPath) ?? rootPath) : undefined;
    state.session = deriveSession(
      sessionId,
      state.calls,
      state.turns,
      state.sidecars,
      this.pricer,
      this.pricing,
      this.contextResolver,
      host,
      reconciled.session,
    );
  }

  getSession(sessionId: string): Session | undefined {
    return this.sessions.get(sessionId)?.session ?? undefined;
  }

  getTurns(sessionId: string): Turn[] {
    return this.sessions.get(sessionId)?.turns ?? [];
  }

  getCalls(sessionId: string): ApiCall[] {
    return this.sessions.get(sessionId)?.calls ?? [];
  }

  getScorecardCore(sessionId: string): CacheScorecardCore | undefined {
    const state = this.sessions.get(sessionId);
    if (!state) return undefined;
    if (!state.scorecardCore) this.recompute(sessionId);
    return state.scorecardCore ? structuredClone(state.scorecardCore) : undefined;
  }

  listScorecardCores(): CacheScorecardCoreWithMeta[] {
    const result: CacheScorecardCoreWithMeta[] = [];
    for (const [sessionId, state] of this.sessions) {
      // Per-session try/catch (#124 review finding #23) — mirrors the
      // `buildSearchSnapshot`/health-rollup precedent above: a single
      // corrupt session's `recompute()` throwing must not blank the
      // fleet-wide Biggest Lever card for every other session. The next
      // `session-updated` for this session will re-attempt.
      try {
        if (!state.scorecardCore || !state.session) this.recompute(sessionId);
        if (!state.scorecardCore || !state.session) continue;
        result.push({
          ...structuredClone(state.scorecardCore),
          sessionMeta: {
            sessionId,
            project: state.session.project,
            models: state.session.models.slice(),
            branch: state.session.gitBranch,
            host: state.session.host,
          },
        });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(
          `[scorecard] skipping session ${sessionId} due to error:`,
          err instanceof Error ? err.message : String(err),
        );
      }
    }
    return result;
  }

  /**
   * Lighter fleet accessor for band calibration (#124 review finding #15):
   * reads `mainThreadCalls`/`hygieneScore` directly off each cached core
   * without `structuredClone`-ing the full `writes` ledger or building a
   * `sessionMeta` object. Calibration only ever needs these two scalars per
   * session (`routes/scorecard.ts`'s `gradeableScores` filter), so the O(N×M)
   * clone `listScorecardCores()` does — proportional to total cache-writes
   * across the whole fleet — is unnecessary work on every single-session
   * scorecard request. `listScorecardCores()` remains the right call for the
   * biggest-lever route, which genuinely needs entry-level ledger data.
   */
  listScorecardScores(): Array<{
    sessionId: string;
    mainThreadCalls: number;
    hygieneScore: number | null;
  }> {
    const result: Array<{
      sessionId: string;
      mainThreadCalls: number;
      hygieneScore: number | null;
    }> = [];
    for (const [sessionId, state] of this.sessions) {
      // Same per-session isolation as `listScorecardCores` above (#124
      // review finding #23) — one corrupt session must not 500 the
      // single-session scorecard route's calibration for every session.
      try {
        if (!state.scorecardCore) this.recompute(sessionId);
        if (!state.scorecardCore) continue;
        result.push({
          sessionId,
          mainThreadCalls: state.scorecardCore.mainThreadCalls,
          hygieneScore: state.scorecardCore.hygieneScore,
        });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(
          `[scorecard] skipping session ${sessionId} due to error:`,
          err instanceof Error ? err.message : String(err),
        );
      }
    }
    return result;
  }

  /**
   * Atomic, read-only snapshot of one session's compact state. Triggers a
   * synchronous recompute before returning so every array and the session
   * rollup reflect the same revision — the Session Detail projector
   * consumes this snapshot directly and never reaches back into live
   * Store state. Unknown IDs return `undefined`; an empty-but-known session
   * returns a snapshot with empty arrays and a freshly-derived Session.
   * (#P4-5, T2)
   */
  getSessionSnapshot(sessionId: string): SessionSnapshot | undefined {
    const state = this.sessions.get(sessionId);
    if (!state) return undefined;
    this.recompute(sessionId);
    // recompute re-derives `state.session`; re-read in case it was null and
    // recompute didn't run (e.g. zero calls/session with no pricing — that
    // path still produces a Session with mostly empty fields, which is the
    // honest empty case the route must surface as 200/empty, not 404).
    const session = state.session;
    if (!session) {
      // Defensive: a known session state must always yield a Session after
      // recompute (derive-session produces a Session even with empty input).
      // If this branch ever fires, the API contract — known != undefined —
      // would break; surface it loudly so a future refactor can't drift
      // silently.
      throw new Error(
        `unreachable: known session ${sessionId} has no derived Session after recompute`,
      );
    }
    return {
      session,
      calls: state.calls.slice(),
      turns: state.turns.slice(),
      prompts: state.prompts.slice(),
      toolResults: state.toolResultBytes.slice(),
      compactions: state.compactions.slice(),
    };
  }

  /**
   * Cross-session aggregate, recomputed lazily on read rather than eagerly
   * per append (architecture §5.5).
   *
   * The staleness check (`!state.session`) only catches "never yet
   * computed" — once a session has been recomputed once, a later
   * `applyRecords`/`markSidecarPresent` marks it dirty but doesn't null
   * `state.session`, so a read here inside the pending debounce window
   * (200-500ms) can return the pre-append snapshot. That's consistent with
   * the WS-driven eventual-consistency model (the client refetches on
   * `session-updated`), not a bug — but callers should treat this as
   * "fresh within ~debounceMs," not "always current."
   *
   * Also loops every stale session synchronously with no yield between
   * them — fine at today's scale, but once a route calls this per-request
   * (#P3-1), a burst of simultaneously-stale sessions (e.g. right after
   * cold boot) would block the single-threaded event loop for the sum of
   * their recompute costs in one call. Worth a cap/paginate or a yield
   * between recomputes if profiling shows this matters at real volumes.
   */
  listSessions(): Session[] {
    const result: Session[] = [];
    for (const [sessionId, state] of this.sessions) {
      if (!state.session) this.recompute(sessionId);
      const session = this.sessions.get(sessionId)?.session;
      if (session) result.push(session);
    }
    return result;
  }

  /**
   * Cross-session raw calls, concatenated in insertion order. Calls are raw
   * (never derived), so unlike `listTurns`/`listSessions` this needs no
   * recompute — always current.
   */
  listCalls(): ApiCall[] {
    const result: ApiCall[] = [];
    for (const state of this.sessions.values()) {
      result.push(...state.calls);
    }
    return result;
  }

  /**
   * Cross-session derived turns, concatenated in insertion order. Same lazy
   * recompute + "fresh within ~debounceMs" caveat as `listSessions` above —
   * a stale session is recomputed on read here too.
   */
  listTurns(): Turn[] {
    const result: Turn[] = [];
    for (const [sessionId, state] of this.sessions) {
      if (!state.session) this.recompute(sessionId);
      result.push(...(this.sessions.get(sessionId)?.turns ?? []));
    }
    return result;
  }

  /**
   * Build a snapshot of every session's prompts suitable for the client to
   * build a MiniSearch index from (#P4-3, ARCH-p4-3-search-index.md §A1).
   * Delegates the per-session work to the pure `buildSearchSnapshot` function
   * (mirrors the cache-lab analysis convention — Store does no aggregation
   * itself, only gathers state and hands off).
   *
   * Lazy-recomputes each dirty session before snapshotting so the
   * derived `turns[]` used to resolve `turnNumber` is always fresh.
   * Same caveat as `listSessions`/`listTurns`: a session mid-debounce
   * reflects its last fully-derived state, never a half-written append.
   *
   * `version` is a monotonic per-process counter that bumps on every call
   * — the wire shape carries it so a future incremental-update client can
   * detect "the server has a fresher snapshot than the one I have."
   *
   * Per-session error handling: a single corrupted session's
   * `recompute()` throwing (e.g. an `unreachable:` invariant in
   * `deriveTurns`/`deriveSession`) is logged and skipped — search
   * degrades to "missing that one session" rather than the whole
   * 500 that would break search across every other healthy session.
   */
  buildSearchSnapshot(): SearchIndexResponse {
    const sessions: Array<{
      sessionId: string;
      cwd?: string;
      gitBranch?: string;
      prompts: PromptTextRecord[];
      turns: Turn[];
    }> = [];
    for (const [sessionId, state] of this.sessions) {
      try {
        if (!state.session) this.recompute(sessionId);
        const reifiedState = this.sessions.get(sessionId);
        const session = reifiedState?.session ?? state.session;
        sessions.push({
          sessionId,
          cwd: session?.project, // session.project is the cwd path (derived)
          gitBranch: session?.gitBranch,
          prompts: state.prompts,
          turns: state.turns,
        });
      } catch (err) {
        // Single bad session must not take down the whole search index.
        // The next `session-updated` for this session will re-attempt
        // the snapshot — and a successful recompute will lift it back
        // into the response on the next request.
        // eslint-disable-next-line no-console
        console.warn(
          `[search-index] skipping session ${sessionId} due to error:`,
          err instanceof Error ? err.message : String(err),
        );
      }
    }
    const version = ++this.searchSnapshotVersion;
    return buildSearchSnapshot({ sessions }, { version });
  }

  scanDirty(): void {
    this.invalidator.markScanDirty();
  }

  /** Force-flush every pending debounced session immediately (e.g. before a benchmark measurement or shutdown). */
  flushAll(): void {
    this.invalidator.flushAll();
  }

  stop(): void {
    this.invalidator.stop();
  }
}

/** Adds each call's normalized model id to `seen`, skipping empty ids and pseudo-models (#150). */
function addModelsSeen(seen: Set<string>, calls: readonly ApiCall[]): void {
  for (const call of calls) {
    if (!call.model || PSEUDO_MODEL_IDS.includes(call.model)) continue;
    seen.add(normalizeModelId(call.model));
  }
}
