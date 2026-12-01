import type { FastifyInstance } from "fastify";
import type { PricingResponse, PricingRow } from "../../shared/pricing-contract.js";
import { DEFAULT_PRICING_TABLE, lookupRate, type PricingTable } from "../metrics/measures.js";
import type { Store } from "../store/store.js";

// GET /api/pricing (#150 A4) — a read-only projection of the Store's
// effective pricing table plus the observed models that have no row. The
// Settings pricing editor seeds from it, and the app-wide unpriced banner
// reads it on every page. It is deliberately light: `Store.getModelsSeen()`
// is a model-string pass over calls with no session recompute, unlike
// `/api/health`'s snapshot.

export interface RegisterPricingRouteOptions {
  /**
   * Fallback table for tests whose Store has no pricing. Each request
   * reads `store.getPricing()` first, so a Settings save shows at once.
   */
  pricing?: PricingTable;
}

function sameRate(a: PricingRow["rate"], b: PricingRow["rate"] | undefined): boolean {
  return (
    b !== undefined &&
    a.input === b.input &&
    a.output === b.output &&
    a.cacheRead === b.cacheRead &&
    a.cacheCreate === b.cacheCreate
  );
}

/**
 * Builds the wire response. A row is an `override` when the shipped
 * defaults have no row for its model or a different rate; otherwise it is
 * a `default`. An unpriced model is one with no row after normalization.
 */
export function buildPricingResponse(
  pricing: PricingTable,
  modelsSeen: readonly string[],
): PricingResponse {
  const rows: PricingRow[] = Object.keys(pricing)
    .sort()
    .map((model) => {
      const rate = pricing[model] as PricingRow["rate"];
      const defaultRate = Object.hasOwn(DEFAULT_PRICING_TABLE, model)
        ? DEFAULT_PRICING_TABLE[model]
        : undefined;
      const source = sameRate(rate, defaultRate) ? "default" : "override";
      return defaultRate ? { model, rate, source, defaultRate } : { model, rate, source };
    });
  const unpricedModels = modelsSeen.filter((model) => !lookupRate(pricing, model));
  return { rows, unpricedModels };
}

export function registerPricingRoute(
  app: FastifyInstance,
  store: Store,
  options: RegisterPricingRouteOptions = {},
): void {
  app.get(
    "/api/pricing",
    async (): Promise<PricingResponse> =>
      buildPricingResponse(
        store.getPricing() ?? options.pricing ?? DEFAULT_PRICING_TABLE,
        store.getModelsSeen(),
      ),
  );
}
