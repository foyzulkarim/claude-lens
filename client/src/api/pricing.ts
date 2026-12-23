import type { PricingResponse } from "../../../shared/pricing-contract.js";

/**
 * Thrown by `fetchPricing` on a non-2xx response or a 2xx body that fails
 * the shape guard. Mirrors `VersionApiError` (#150).
 */
export class PricingApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "PricingApiError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPricingResponse(value: unknown): value is PricingResponse {
  if (!isRecord(value) || !Array.isArray(value.rows) || !Array.isArray(value.unpricedModels)) {
    return false;
  }
  return (
    value.unpricedModels.every((model) => typeof model === "string") &&
    value.rows.every(
      (row) =>
        isRecord(row) &&
        typeof row.model === "string" &&
        (row.source === "default" || row.source === "override") &&
        isRecord(row.rate),
    )
  );
}

/**
 * The one caller of `GET /api/pricing` (#150): the effective pricing rows
 * and the observed models that have no price.
 */
export async function fetchPricing(signal?: AbortSignal): Promise<PricingResponse> {
  const response = await fetch("/api/pricing", { method: "GET", signal });
  if (!response.ok) {
    throw new PricingApiError(
      response.status,
      `GET /api/pricing failed (${response.status}): ${response.statusText}`,
    );
  }
  const body: unknown = await response.json();
  if (!isPricingResponse(body)) {
    throw new PricingApiError(response.status, "GET /api/pricing returned an unexpected shape");
  }
  return body;
}
