import type { TokenUsage } from "../../shared/types.js";

export function emptyUsage(): TokenUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreateTokens: 0,
    cacheCreate5m: 0,
    cacheCreate1h: 0,
    webSearchRequests: 0,
    webFetchRequests: 0,
  };
}

export function addUsage(target: TokenUsage, usage: TokenUsage): void {
  target.inputTokens += usage.inputTokens;
  target.outputTokens += usage.outputTokens;
  target.cacheReadTokens += usage.cacheReadTokens;
  target.cacheCreateTokens += usage.cacheCreateTokens;
  target.cacheCreate5m = (target.cacheCreate5m ?? 0) + (usage.cacheCreate5m ?? 0);
  target.cacheCreate1h = (target.cacheCreate1h ?? 0) + (usage.cacheCreate1h ?? 0);
  target.webSearchRequests = (target.webSearchRequests ?? 0) + (usage.webSearchRequests ?? 0);
  target.webFetchRequests = (target.webFetchRequests ?? 0) + (usage.webFetchRequests ?? 0);
}

/** The usage of one transcript line. An `ApiCall` has this shape too. */
export interface UsageReading {
  usage: TokenUsage;
  /** True when the line has no usage record. */
  usageMissing?: boolean;
}

/**
 * Selects the final usage of two lines of one call (#155). `next` is the line
 * that was read later. It wins if its output count is equal or higher, so a
 * partial line that is read again never replaces the final one. A line with no
 * usage record never wins over a line that has one.
 */
export function selectFinalUsage(current: UsageReading, next: UsageReading): UsageReading {
  if (next.usageMissing) return current;
  if (current.usageMissing) return next;
  return next.usage.outputTokens >= current.usage.outputTokens ? next : current;
}

/** Cache-write tokens, separated by how long the cache entry lasts. */
export interface CacheWriteSplit {
  tokens5m: number;
  tokens1h: number;
}

/**
 * Splits a cache write into its 5-minute and 1-hour parts (#155). The 1-hour
 * part is limited to the range from 0 to the total, and the 5-minute part is
 * the remainder, so the two always add up to `cacheCreateTokens` whatever the
 * transcript's own durations say. An absent or non-finite 1-hour count gives
 * a 1-hour part of 0. The parts are not rounded.
 */
export function splitCacheWrite(usage: TokenUsage): CacheWriteSplit {
  const total = usage.cacheCreateTokens;
  const count1h = usage.cacheCreate1h ?? 0;
  const tokens1h = Number.isFinite(count1h) ? Math.max(Math.min(count1h, total), 0) : 0;
  return { tokens5m: total - tokens1h, tokens1h };
}
