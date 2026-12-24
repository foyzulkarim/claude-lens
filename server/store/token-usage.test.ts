import { describe, expect, it } from "vitest";
import type { TokenUsage } from "../../shared/types.js";
import { selectFinalUsage, splitCacheWrite, type UsageReading } from "./token-usage.js";

function usage(cacheCreateTokens: number, cacheCreate1h?: number): TokenUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreateTokens,
    cacheCreate1h,
  };
}

describe("splitCacheWrite (#155 A1)", () => {
  it("limits a 1-hour count above the total to the total", () => {
    expect(splitCacheWrite(usage(1_000_000, 1_500_000))).toEqual({
      tokens5m: 0,
      tokens1h: 1_000_000,
    });
  });

  it("gives a negative 1-hour count a 1-hour part of 0", () => {
    expect(splitCacheWrite(usage(1_000_000, -500_000))).toEqual({
      tokens5m: 1_000_000,
      tokens1h: 0,
    });
  });

  it("keeps a total of 0 or less in the 5-minute part, so its price does not change", () => {
    expect(splitCacheWrite(usage(-100, 50))).toEqual({ tokens5m: -100, tokens1h: 0 });
    expect(splitCacheWrite(usage(0, 600_000))).toEqual({ tokens5m: 0, tokens1h: 0 });
  });

  it("treats an absent or non-finite 1-hour count as absent", () => {
    for (const count of [undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(splitCacheWrite(usage(1_000_000, count))).toEqual({
        tokens5m: 1_000_000,
        tokens1h: 0,
      });
    }
  });
});

describe("selectFinalUsage (#155 A6)", () => {
  function reading(outputTokens: number, usageMissing?: boolean): UsageReading {
    return { usage: { ...usage(0), outputTokens }, usageMissing };
  }

  it("selects the higher output count in either read order", () => {
    const partial = reading(1);
    const final = reading(500);
    expect(selectFinalUsage(partial, final)).toBe(final);
    expect(selectFinalUsage(final, partial)).toBe(final);
  });

  it("selects the later line when the counts are equal", () => {
    const later = reading(500);
    expect(selectFinalUsage(reading(500), later)).toBe(later);
  });

  it("never selects a line with no usage record over a line that has one", () => {
    const measuredZero = reading(0);
    const missing = reading(0, true);
    expect(selectFinalUsage(measuredZero, missing)).toBe(measuredZero);
    expect(selectFinalUsage(missing, measuredZero)).toBe(measuredZero);
  });
});
