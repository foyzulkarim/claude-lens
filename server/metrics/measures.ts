import type { Measure } from "../../shared/metrics-contract.js";
import type { GateSummaryLite } from "../../shared/gates-cache-contract.js";
import {
  DEFAULT_MODEL_KEYS,
  isAllZeroRate,
  type ModelRate,
  normalizeModelId,
  type PricingTable,
  PSEUDO_MODEL_IDS,
} from "../../shared/pricing-contract.js";
import type { ApiCall, Session, TokenUsage, Turn } from "../../shared/types.js";
import { groupLogicalTurns } from "../store/logical-turns.js";
import { type CacheWriteSplit, splitCacheWrite } from "../store/token-usage.js";

// ModelRate/PricingTable now live in shared/pricing-contract.ts (ARCH-settings-local-store.md
// A3) since both the client pricing editor and this module need the shape. Re-exported here so
// every existing importer of these types from this module keeps compiling unchanged.
export type { ModelRate, PricingTable };

/**
 * Builds a rate from the input/output list price and the per-model
 * cache-read price. `cacheCreate` is the price of 5-minute cache writes, 1.25x
 * input on every model. 1-hour cache writes cost 2x input; that price is
 * calculated in `write1hRate` and is not a `ModelRate` field (#155).
 */
function rate(input: number, output: number, cacheRead: number): ModelRate {
  return { input, output, cacheRead, cacheCreate: input * 1.25 };
}

/**
 * Anthropic first-party list prices, $ per 1,000,000 tokens (#150).
 * Source: platform.claude.com/docs/en/about-claude/pricing, read on
 * 2026-12-23. Cache reads are 0.025x input on Fable/Mythos 5.1+, 0.05x on
 * Opus 5.5+ and Sonnet 5.5+, and 0.1x elsewhere. Haiku 5.5 uses its
 * <=100K-token prompt rate card; longer prompts cost 5x and are understated.
 * Fast mode is not visible in transcripts and prices at the standard rate.
 */
const DEFAULT_RATES: Record<(typeof DEFAULT_MODEL_KEYS)[number], ModelRate> = {
  "claude-fable-5-2": rate(8, 40, 0.2),
  "claude-fable-5-1": rate(10, 50, 0.25),
  "claude-fable-5": rate(10, 50, 1),
  "claude-mythos-5-2": rate(8, 40, 0.2),
  "claude-mythos-5-1": rate(10, 50, 0.25),
  "claude-mythos-5": rate(10, 50, 1),
  "claude-opus-5-6": rate(4, 20, 0.2),
  "claude-opus-5-5": rate(4, 20, 0.2),
  "claude-opus-5": rate(5, 25, 0.5),
  "claude-opus-4-8": rate(5, 25, 0.5),
  "claude-opus-4-7": rate(5, 25, 0.5),
  "claude-opus-4-6": rate(5, 25, 0.5),
  "claude-sonnet-5-6": rate(2, 10, 0.1),
  "claude-sonnet-5-5": rate(2, 10, 0.1),
  "claude-sonnet-5": rate(2, 10, 0.2),
  "claude-sonnet-4-6": rate(3, 15, 0.3),
  "claude-haiku-5-5": rate(0.1, 0.5, 0.01),
  "claude-haiku-4-5": rate(1, 5, 0.1),
};

/**
 * The Opus model key — the counterfactual assumption in
 * `routingSavingsComputed`. The newest Opus in the defaults (#150 OQ3).
 */
export const OPUS_MODEL_KEY = "claude-opus-5-6";

export const DEFAULT_PRICING_TABLE: PricingTable = Object.fromEntries(
  DEFAULT_MODEL_KEYS.map((model) => [model, DEFAULT_RATES[model]]),
) as PricingTable;

/** The rate for pseudo-models (`<synthetic>`): no API call was made, so nothing was billed. */
const PSEUDO_MODEL_RATE: ModelRate = { input: 0, output: 0, cacheRead: 0, cacheCreate: 0 };

/**
 * The one pricing-table lookup (#150 A2). Normalizes the incoming model id
 * (`[1m]`, `-YYYYMMDD`) so a deployment id prices as its base model. No
 * family fallback: an id with no row is unpriced (`undefined`). A
 * pseudo-model is a known $0, not unpriced, so one locally generated entry
 * cannot turn a savings total or Cache Lab's economics into "unpriced".
 */
export function lookupRate(pricing: PricingTable, model: string): ModelRate | undefined {
  if (PSEUDO_MODEL_IDS.includes(model)) return PSEUDO_MODEL_RATE;
  const key = normalizeModelId(model);
  return Object.hasOwn(pricing, key) ? pricing[key] : undefined;
}

/**
 * Shipped defaults merged with the user's stored overrides (#150 A1).
 * Override keys are normalized. An all-zero override row for a model with
 * a shipped default is legacy placeholder data from the pre-#150 editor and
 * counts as "no override". An all-zero row for any other model is a $0
 * price the user set, and it applies. A `__proto__` key is not a model and
 * is skipped, so it cannot change the table's prototype.
 */
export function effectivePricing(
  defaults: PricingTable,
  overrides: PricingTable = {},
): PricingTable {
  const table: PricingTable = { ...defaults };
  for (const [model, override] of Object.entries(overrides)) {
    const key = normalizeModelId(model);
    if (key === "__proto__") continue;
    if (isAllZeroRate(override) && Object.hasOwn(defaults, key)) continue;
    table[key] = override;
  }
  return table;
}

/** The 1-hour cache-write price: 2x the input price, also for a custom price (#155). */
function write1hRate(rate: ModelRate): number {
  return rate.input * 2;
}

/** Cost of one call's cache write, in $ x 1,000,000. Every price formula below uses it (#155). */
function cacheWriteCost(usage: TokenUsage, rate: ModelRate): number {
  const { tokens5m, tokens1h } = splitCacheWrite(usage);
  return tokens5m * rate.cacheCreate + tokens1h * write1hRate(rate);
}

/** An already-filtered/grouped/bucketed slice of data for one (measure x group x bucket) cell. */
export interface MeasureScope {
  calls: ApiCall[];
  turns: Turn[];
  sessions: Session[];
}

export function priceCall(call: ApiCall, pricing: PricingTable): number {
  return priceUsage(call.usage, call.model, pricing);
}

/**
 * Pure (usage, model, pricing) → $ primitive. The single source of truth for
 * "how much does this token usage cost at these rates?". `priceCall` and the
 * runtime `pricer` both delegate here so a future pricing change (rounding,
 * new token category) only needs to land once. Unpriced models return 0
 * — the established convention for "no price available" (review finding #8).
 */
export function priceUsage(usage: TokenUsage, model: string, pricing: PricingTable): number {
  const rate = lookupRate(pricing, model);
  if (!rate) return 0;
  const { inputTokens, outputTokens, cacheReadTokens } = usage;
  return (
    (inputTokens * rate.input +
      outputTokens * rate.output +
      cacheReadTokens * rate.cacheRead +
      cacheWriteCost(usage, rate)) /
    1_000_000
  );
}

/**
 * The uncached-cost counterfactual for one call: price it as if no tokens were
 * served from cache — cache-read tokens are priced at the input rate instead.
 * Returns null if the call's model is unpriced.
 */
export function uncachedPrice(call: ApiCall, pricing: PricingTable): number | null {
  const rate = lookupRate(pricing, call.model);
  if (!rate) return null;
  const { inputTokens, outputTokens, cacheReadTokens } = call.usage;
  return (
    ((inputTokens + cacheReadTokens) * rate.input +
      outputTokens * rate.output +
      cacheWriteCost(call.usage, rate)) /
    1_000_000
  );
}

/**
 * The all-Opus-uncached counterfactual: prices every call at the Opus model's
 * rates with zero cache benefit. Returns null if Opus is unpriced (shouldn't
 * happen with DEFAULT_PRICING_TABLE, but defensive).
 */
function opusUncachedPrice(call: ApiCall, opusRate: ModelRate): number {
  const { inputTokens, outputTokens, cacheReadTokens } = call.usage;
  return (
    ((inputTokens + cacheReadTokens) * opusRate.input +
      outputTokens * opusRate.output +
      cacheWriteCost(call.usage, opusRate)) /
    1_000_000
  );
}

/**
 * The loss of cache tokens that were written again instead of read, in $: for
 * each duration, the write price minus the cache-read price. Each part is
 * limited to zero on its own, so a custom cache-read price above one of the
 * write prices cannot reduce the loss of the other part (#155 A3).
 */
export function rewriteLoss(split: CacheWriteSplit, rate: ModelRate): number {
  const loss5m = Math.max(rate.cacheCreate - rate.cacheRead, 0);
  const loss1h = Math.max(write1hRate(rate) - rate.cacheRead, 0);
  return (split.tokens5m * loss5m + split.tokens1h * loss1h) / 1_000_000;
}

function sumBy(calls: ApiCall[], pick: (call: ApiCall) => number): number {
  return calls.reduce((sum, call) => sum + pick(call), 0);
}

/**
 * Sums an optional observed field (#P4-13) over the scope's calls, returning
 * `null` when no call carries the field — the "no observed data → no claim"
 * convention. A call whose field is a genuine 0 still counts, so a present-but-
 * zero bucket returns 0, never null.
 */
function sumObserved(calls: ApiCall[], pick: (call: ApiCall) => number | undefined): number | null {
  let sum = 0;
  let seen = false;
  for (const call of calls) {
    const value = pick(call);
    if (value === undefined) continue;
    sum += value;
    seen = true;
  }
  return seen ? sum : null;
}

/**
 * Aggregates one measure over an already-scoped group. Activity measures
 * (token/count/cost) return 0 for an empty scope — a true "no activity"
 * fact. Measures whose backing field doesn't exist in any shipped parser yet
 * (#P4-11/#P4-13) return null — the "unavailable" signal, never fabricated
 * as 0. wallMinutes is the one turn-grain measure that's real today, since
 * Turn.startedAt/endedAt are always populated by deriveTurns.ts (unlike the
 * optional, still-unpopulated Turn.wallMs/gateStatus).
 */
export function computeMeasure(
  measure: Measure,
  scope: MeasureScope,
  pricing: PricingTable,
  /**
   * Per-session `gateSummaries` for the `gatePassRate` measure (#P4-12,
   * ARCH-p4-12 §"Metrics engine `gatePassRate` measure de-null").
   * Sessions present in `scope.sessions` but absent from this map
   * contribute 0 (no gate data) — `null` is only returned when *no*
   * session in `scope.sessions` has a summary at all.
   */
  gateSummaries: Map<string, GateSummaryLite> = new Map(),
): number | null {
  switch (measure) {
    case "costComputed":
      return sumBy(scope.calls, (call) => priceCall(call, pricing));
    case "inputTokens":
      return sumBy(scope.calls, (call) => call.usage.inputTokens);
    case "outputTokens":
      return sumBy(scope.calls, (call) => call.usage.outputTokens);
    case "cacheReadTokens":
      return sumBy(scope.calls, (call) => call.usage.cacheReadTokens);
    case "cacheCreateTokens":
      return sumBy(scope.calls, (call) => call.usage.cacheCreateTokens);
    case "apiCalls":
      return scope.calls.length;
    case "turns":
      // (#P4-5, A4) Counts logical prompt turns, not raw derived turns —
      // sidechain segments are folded under their parent prompt so the
      // Session Detail page and the dashboard's `turns` chip agree on
      // "one turn = one user prompt".
      return groupLogicalTurns(scope.turns).length;
    case "sessions":
      return scope.sessions.length;
    case "toolCalls":
      return sumBy(scope.calls, (call) => call.tools.length);
    case "cacheHitPct": {
      const input = sumBy(scope.calls, (call) => call.usage.inputTokens);
      const cacheRead = sumBy(scope.calls, (call) => call.usage.cacheReadTokens);
      const cacheCreate = sumBy(scope.calls, (call) => call.usage.cacheCreateTokens);
      const eligible = input + cacheRead + cacheCreate;
      return eligible > 0 ? cacheRead / eligible : 0;
    }
    case "wallMinutes":
      // A malformed/empty startedAt or endedAt (toStr()-coerced by the parser
      // on a bad line) makes Date.parse -> NaN; skip that turn's contribution
      // rather than let it poison the whole bucket's sum (review finding H1).
      return scope.turns.reduce((sum, turn) => {
        const ms = Date.parse(turn.endedAt) - Date.parse(turn.startedAt);
        return sum + (Number.isFinite(ms) ? ms / 60_000 : 0);
      }, 0);
    case "toolErrors": {
      // Turn-grain only: calls don't have classified tool-result failure metadata.
      // Return null for call/distribution scopes that have no turns.
      if (scope.turns.length === 0) return null;
      return scope.turns.reduce((sum, turn) => sum + (turn.errorToolResults ?? 0), 0);
    }
    case "cacheSavingsComputed": {
      // Cache savings = (uncached cost at current model rates) - (actual cost).
      // Any unpriced call makes the whole bucket's result null.
      // Returns null for a completely empty call list too (no data → no savings claim).
      if (scope.calls.length === 0) return null;
      let savings = 0;
      for (const call of scope.calls) {
        const uncached = uncachedPrice(call, pricing);
        if (uncached === null) return null; // unpriced model poisons the whole bucket
        const actual = priceCall(call, pricing);
        savings += uncached - actual;
      }
      return savings;
    }
    case "routingSavingsComputed": {
      // Routing savings = (all-Opus uncached cost) - (current-model uncached cost).
      // This is the "model mix" savings — what you'd save by routing every
      // call through its cheapest viable model with no cache benefit. It is
      // strictly non-overlapping with `cacheSavingsComputed` (which subtracts
      // actual cost): the two measures together sum exactly to the all-Opus
      // counterfactual minus actual cost, i.e.
      //   cache + routing = (currentUncached - actual) + (opusUncached - currentUncached)
      //                   = opusUncached - actual
      // (architecture decision A8, review finding #1 — the previous formula
      // subtracted `actual` from both terms and double-counted by the entire
      // cache-savings segment on any cache-using session.)
      //
      // Not clamped (#150): a model priced above the Opus counterfactual
      // (Fable, Mythos) gives a negative value. That is the true answer, and
      // clamping would break the cache + routing identity above.
      //
      // Opus is assumed to be in the pricing table (default entry always
      // present). An unpriced call's "current-model uncached" counterfactual
      // is meaningless — poison the bucket to null rather than fabricate.
      const opusRate = lookupRate(pricing, OPUS_MODEL_KEY);
      if (!opusRate || scope.calls.length === 0) return null;
      let savings = 0;
      for (const call of scope.calls) {
        const uncached = uncachedPrice(call, pricing);
        if (uncached === null) return null;
        savings += opusUncachedPrice(call, opusRate) - uncached;
      }
      return savings;
    }
    // Observed premium measures (#P4-13). Each sums the per-call observed
    // field that `reconcile-premium.ts` attributed from C samples. A bucket
    // with no observed data returns `null` (no claim) rather than a fabricated
    // 0 — only calls that actually carry the field contribute, so a genuine
    // measured 0 (present but zero) still round-trips as 0.
    case "costObserved":
      return sumObserved(scope.calls, (call) => call.costObserved);
    case "apiMs":
      return sumObserved(scope.calls, (call) => call.apiMs);
    case "linesAdded":
      return sumObserved(scope.calls, (call) => call.linesAdded);
    case "linesRemoved":
      return sumObserved(scope.calls, (call) => call.linesRemoved);
    case "gatePassRate": {
      // ARCH-p4-12 §"Metrics engine `gatePassRate` measure de-null":
      // bucket value = mean(score) across sessions in `scope.sessions`
      // that have a cached summary. `null` when no sessions in scope have
      // a summary (no data → no claim). Sessions without a summary simply
      // don't contribute — never fabricate a 0.
      let total = 0;
      let n = 0;
      for (const session of scope.sessions) {
        const summary = gateSummaries.get(session.sessionId);
        if (!summary) continue;
        total += summary.score;
        n += 1;
      }
      return n > 0 ? total / n : null;
    }
  }
}
