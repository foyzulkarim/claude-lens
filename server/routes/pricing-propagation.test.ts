import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiCall } from "../../shared/types.js";
import { buildApp } from "../app.js";
import { buildRuntimeMetadata } from "../runtime.js";
import { Store } from "../store/store.js";

// #150 A7 / R7: a pricing save via `PUT /api/config` reaches every route
// that prices calls, without a restart. Before #150, `/api/metrics` and
// `/api/cache-lab` closed over the startup table and `/api/sessions` over
// the startup pricer.

const DAY = "2026-07-14";

function call(overrides: Partial<ApiCall> = {}): ApiCall {
  return {
    uuid: "u1",
    sessionId: "s1",
    messageId: "m1",
    timestamp: `${DAY}T10:00:00.000Z`,
    model: "claude-opus-5-5",
    usage: {
      inputTokens: 1_000_000,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreateTokens: 0,
    },
    isSidechain: false,
    tools: [],
    cwd: "/repo/alpha",
    gitBranch: "main",
    version: "1.0.0",
    entrypoint: "cli",
    ...overrides,
  };
}

describe("pricing save propagation (#150)", () => {
  let app: FastifyInstance;
  let store: Store;
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "claude-lens-pricing-prop-"));
    const metadata = buildRuntimeMetadata();
    store = new Store({
      onInvalidate: () => {},
      pricer: metadata.pricer,
      pricing: metadata.pricing,
    });
    app = buildApp({
      store,
      logger: false,
      metadata,
      configPath: join(dir, "config.json"),
    });
    store.applyRecords("s1", {
      calls: [call()],
      prompts: [],
      toolResultBytes: [],
      compactions: [],
      rawLines: 1,
      skippedLines: 0,
      duplicateCount: 0,
      malformedCount: 0,
    });
  });

  afterEach(async () => {
    store.stop();
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  async function metricsCost(): Promise<number> {
    const res = await app.inject({
      method: "POST",
      url: "/api/metrics",
      payload: {
        measures: ["costComputed"],
        dimensions: ["time"],
        grain: "day",
        range: { from: `${DAY}T00:00:00.000Z`, to: `${DAY}T23:59:00.000Z` },
      },
    });
    expect(res.statusCode).toBe(200);
    return res.json()[0].points[0].value;
  }

  async function cacheLabCost(): Promise<number> {
    const res = await app.inject({
      method: "POST",
      url: "/api/cache-lab",
      payload: {
        range: { from: `${DAY}T00:00:00.000Z`, to: `${DAY}T23:59:00.000Z` },
        grain: "day",
      },
    });
    expect(res.statusCode).toBe(200);
    return res.json().economics.actualCost;
  }

  async function sessionsCost(): Promise<number> {
    const res = await app.inject({ method: "GET", url: "/api/sessions" });
    expect(res.statusCode).toBe(200);
    return res.json().items[0].costComputed;
  }

  it("Dashboard metrics, Cache Lab and Sessions all use the new rate after a save", async () => {
    // Default Opus 5.5 input rate: $4 per 1M tokens.
    expect(await metricsCost()).toBeCloseTo(4, 10);
    expect(await cacheLabCost()).toBeCloseTo(4, 10);
    expect(await sessionsCost()).toBeCloseTo(4, 10);

    const put = await app.inject({
      method: "PUT",
      url: "/api/config",
      payload: {
        budget: null,
        pricing: {
          "claude-opus-5-5": {
            input: 7,
            output: 35,
            cacheRead: 0.7,
            cacheCreate: 8.75,
          },
        },
      },
    });
    expect(put.statusCode).toBe(200);

    // `updatePricing` marks every session dirty; the debounced flush
    // recomputes them and emits `session-updated`, which makes the client
    // refetch. Flush now instead of waiting for the debounce timer.
    store.flushAll();

    expect(await metricsCost()).toBeCloseTo(7, 10);
    expect(await cacheLabCost()).toBeCloseTo(7, 10);
    expect(await sessionsCost()).toBeCloseTo(7, 10);
  });
});
