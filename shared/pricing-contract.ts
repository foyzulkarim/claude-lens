/**
 * Pricing table wire contract (ARCH-settings-local-store.md; architecture
 * §9). Moved out of `server/metrics/measures.ts` — a rate shape edited by
 * both the client's pricing editor (#P4-15) and the server's ingest pricer
 * is a contract, not server-internal code. `measures.ts` re-exports these
 * types unchanged so its 11 existing importers need no changes.
 */

/** $ per 1,000,000 tokens, per rate category. */
export interface ModelRate {
  /** $ per 1,000,000 input tokens */
  input: number;
  /** $ per 1,000,000 output tokens */
  output: number;
  /** $ per 1,000,000 cache-read tokens */
  cacheRead: number;
  /**
   * $ per 1,000,000 cache-write tokens that last 5 minutes. Writes that last
   * 1 hour cost 2x `input`; the server calculates that price (#155).
   */
  cacheCreate: number;
}

/**
 * Keyed by normalized model id (see `normalizeModelId`). A missing key means
 * unpriced -> $0, never fabricated. Look rates up only through the server's
 * `lookupRate`, which normalizes the incoming id first.
 */
export type PricingTable = Record<string, ModelRate>;

/** Where an effective pricing row comes from (#150). */
export type PricingRowSource = "default" | "override";

/** One row of the effective pricing table, as `GET /api/pricing` returns it. */
export interface PricingRow {
  /** Normalized model id. */
  model: string;
  /** The rate `priceUsage` applies to this model. */
  rate: ModelRate;
  source: PricingRowSource;
  /** The shipped default rate, when the defaults have a row for this model. Drives "reset". */
  defaultRate?: ModelRate;
}

/** `GET /api/pricing` response (#150). */
export interface PricingResponse {
  /** Effective rows (shipped defaults merged with the user's overrides), sorted by model. */
  rows: PricingRow[];
  /** Normalized model ids seen in transcripts that have no row, sorted. */
  unpricedModels: string[];
}

/**
 * Model-id slots that are not models. Claude Code stamps `<synthetic>` on
 * assistant entries it generated locally (interrupt notices, API-error
 * replies): no API call, zero tokens. They are neither priced nor unpriced,
 * so they never appear in pricing coverage or the unpriced-model banner.
 */
export const PSEUDO_MODEL_IDS: readonly string[] = ["<synthetic>"];

/**
 * Strips deployment suffixes that name the same priced model (#150):
 * a trailing context-window marker (`claude-opus-5-5[1m]`) and a trailing
 * dated snapshot (`claude-haiku-4-5-20251001`). 1M context has no
 * long-context premium on current models, so `[1m]` prices at the base rate.
 * Both regexes anchor to the end; any other string passes through unchanged.
 */
export function normalizeModelId(model: string): string {
  return model.replace(/\[[^\]]*\]$/, "").replace(/-\d{8}$/, "");
}

const RATE_FIELDS = ["input", "output", "cacheRead", "cacheCreate"] as const;

/**
 * Known model keys the server ships with default pricing entries
 * (`server/metrics/measures.ts`'s `DEFAULT_PRICING_TABLE`). The Settings
 * pricing editor gets these rows from `GET /api/pricing` (#150), not from
 * this list.
 */
export const DEFAULT_MODEL_KEYS = [
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-fable-5",
  "claude-mythos-5-2",
  "claude-mythos-5-1",
  "claude-mythos-5",
  "claude-opus-5-6",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-opus-4-8",
  "claude-opus-4-7",
  "claude-opus-4-6",
  "claude-sonnet-5-6",
  "claude-sonnet-5-5",
  "claude-sonnet-5",
  "claude-sonnet-4-6",
  "claude-haiku-5-5",
  "claude-haiku-4-5",
] as const;

/** True when all four rates are 0. On a shipped-default model this is legacy placeholder data from the pre-#150 editor. */
export function isAllZeroRate(rate: ModelRate): boolean {
  return rate.input === 0 && rate.output === 0 && rate.cacheRead === 0 && rate.cacheCreate === 0;
}

/** True when all four rates are equal. */
export function sameRate(a: ModelRate, b: ModelRate): boolean {
  return RATE_FIELDS.every((field) => a[field] === b[field]);
}

function isValidModelRate(value: unknown): value is ModelRate {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(RATE_FIELDS as readonly string[]).includes(key)) return false;
  }
  for (const field of RATE_FIELDS) {
    const v = record[field];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return false;
  }
  return true;
}

/**
 * Validates a `PUT /api/config` `pricing` field: an object keyed by model
 * name, each value a complete `ModelRate` (all 4 fields required — partial
 * rates aren't representable). Unknown fields on a rate, or a rate missing
 * a required field, are rejected so a typo surfaces as 400, not a silent
 * $0 rate.
 */
export function isValidPricingTable(value: unknown): value is PricingTable {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  for (const model of Object.keys(record)) {
    if (!isValidModelRate(record[model])) return false;
  }
  return true;
}
