import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PricingResponse } from "../../shared/pricing-contract.js";
import type { ApiCall } from "../../shared/types.js";
import { buildApp } from "../app.js";
import { parseTranscriptLines } from "../ingest/parse-transcript.js";
import { effectivePricing } from "../metrics/measures.js";
import { DEFAULT_PRICING_TABLE } from "../metrics/measures.js";
import { buildPricingResponse } from "./pricing.js";
import { buildRuntimeMetadata } from "../runtime.js";
import { Store } from "../store/store.js";

// GET /api/pricing (#150 A4): effective rows with their source, plus the
// observed models that have no row.

function call(model: string, n: number): ApiCall {
  return {
    uuid: `u${n}`,
    sessionId: "s1",
    messageId: `m${n}`,
    timestamp: "2026-07-14T10:00:00.000Z",
    model,
    usage: {
      inputTokens: 10,
      outputTokens: 5,
      cacheReadTokens: 0,
      cacheCreateTokens: 0,
    },
    isSidechain: false,
    tools: [],
    cwd: "/repo",
    gitBranch: "main",
    version: "1.0.0",
    entrypoint: "cli",
  };
}

describe("GET /api/pricing (#150)", () => {
  let app: FastifyInstance;
  let store: Store;
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "claude-lens-pricing-route-"));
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
      calls: [call("claude-opus-5-5[1m]", 1), call("claude-opus-9-9", 2), call("<synthetic>", 3)],
      prompts: [],
      toolResultBytes: [],
      compactions: [],
      rawLines: 3,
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

  async function getPricing(): Promise<PricingResponse> {
    const res = await app.inject({ method: "GET", url: "/api/pricing" });
    expect(res.statusCode).toBe(200);
    return res.json();
  }

  it("returns every default row as source=default, sorted by model", async () => {
    const body = await getPricing();
    expect(body.rows).toHaveLength(Object.keys(DEFAULT_PRICING_TABLE).length);
    expect(body.rows.every((row) => row.source === "default")).toBe(true);
    const models = body.rows.map((row) => row.model);
    expect(models).toEqual([...models].sort());
  });

  it("lists only the observed model with no row as unpriced", async () => {
    const body = await getPricing();
    // `claude-opus-5-5[1m]` normalizes to a priced id; `<synthetic>` is a
    // pseudo-model; `claude-opus-9-9` gets no family fallback.
    expect(body.unpricedModels).toEqual(["claude-opus-9-9"]);
  });

  it("agrees with /api/health pricing coverage", async () => {
    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.json().pricingCoverage.unpricedModels).toEqual(
      (await getPricing()).unpricedModels,
    );
  });

  it("after a save, marks the changed row as override and clears the priced model", async () => {
    const custom = { input: 1, output: 2, cacheRead: 0.1, cacheCreate: 1.25 };
    const put = await app.inject({
      method: "PUT",
      url: "/api/config",
      payload: {
        budget: null,
        pricing: { "claude-opus-9-9": custom, "claude-sonnet-5-5": custom },
      },
    });
    expect(put.statusCode).toBe(200);

    const body = await getPricing();
    expect(body.unpricedModels).toEqual([]);
    const byModel = new Map(body.rows.map((row) => [row.model, row]));
    expect(byModel.get("claude-opus-9-9")).toEqual({
      model: "claude-opus-9-9",
      rate: custom,
      source: "override",
    });
    expect(byModel.get("claude-sonnet-5-5")?.source).toBe("override");
    expect(byModel.get("claude-sonnet-5-5")?.defaultRate).toEqual(
      DEFAULT_PRICING_TABLE["claude-sonnet-5-5"],
    );
    expect(byModel.get("claude-opus-5-5")?.source).toBe("default");
  });

  it("adds no price field for 1-hour cache writes to the settings or the pricing rows (#155)", async () => {
    const priceFields = ["cacheCreate", "cacheRead", "input", "output"];
    const put = await app.inject({
      method: "PUT",
      url: "/api/config",
      payload: {
        budget: null,
        pricing: { "claude-opus-5-5": { input: 3, output: 15, cacheRead: 0.3, cacheCreate: 1 } },
      },
    });
    expect(put.statusCode).toBe(200);

    const config = await app.inject({ method: "GET", url: "/api/config" });
    expect(Object.keys(config.json().pricing["claude-opus-5-5"]).sort()).toEqual(priceFields);

    const { rows } = await getPricing();
    expect(rows.find((row) => row.model === "claude-opus-5-5")?.source).toBe("override");
    for (const row of rows) {
      expect(Object.keys(row.rate).sort()).toEqual(priceFields);
      expect(Object.keys(row.defaultRate ?? {}).sort()).toEqual(priceFields);
    }
  });

  it("keeps a 1-hour cache write on a model with no price at $0 and unpriced (#155)", async () => {
    store.resetSession("s1");
    expect((await getPricing()).unpricedModels).toEqual([]);

    const line = JSON.stringify({
      type: "assistant",
      uuid: "u-msg_w",
      sessionId: "s1",
      timestamp: "2026-07-14T00:00:01.000Z",
      isSidechain: false,
      message: {
        id: "msg_w",
        model: "claude-opus-9-9",
        stop_reason: "end_turn",
        usage: {
          cache_creation_input_tokens: 1_000_000,
          cache_creation: { ephemeral_1h_input_tokens: 1_000_000 },
        },
      },
    });
    store.applyRecords("s1", parseTranscriptLines([line], new Set()));

    const session = await app.inject({ method: "GET", url: "/api/sessions/s1" });
    expect(session.json().timeline).toHaveLength(1);
    expect(session.json().timeline[0].cost).toBe(0);
    expect((await getPricing()).unpricedModels).toEqual(["claude-opus-9-9"]);
  });
});

describe("buildPricingResponse — prototype-named keys (#150 review)", () => {
  const custom = { input: 1, output: 2, cacheRead: 0.1, cacheCreate: 1.25 };

  it("gives a 'constructor' row no defaultRate", () => {
    const table = effectivePricing(DEFAULT_PRICING_TABLE, { constructor: custom });
    const row = buildPricingResponse(table, []).rows.find((r) => r.model === "constructor");
    expect(row).toEqual({ model: "constructor", rate: custom, source: "override" });
  });

  it("ignores a '__proto__' override and keeps the table's prototype", () => {
    const overrides = JSON.parse(`{"__proto__": ${JSON.stringify(custom)}}`);
    const table = effectivePricing(DEFAULT_PRICING_TABLE, overrides);
    expect(Object.getPrototypeOf(table)).toBe(Object.prototype);
    expect(Object.keys(table)).toEqual(Object.keys(DEFAULT_PRICING_TABLE));
  });
});
