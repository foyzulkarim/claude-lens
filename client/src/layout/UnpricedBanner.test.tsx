// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import type { PricingResponse } from "../../../shared/pricing-contract.js";

const fetchPricingMock = vi.fn<() => Promise<PricingResponse>>();
vi.mock("../api/pricing.js", () => ({
  fetchPricing: () => fetchPricingMock(),
}));

const { UnpricedBanner } = await import("./UnpricedBanner.js");

function renderBanner() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { hook, searchHook } = memoryLocation({ path: "/", record: true });
  return render(
    (
      <QueryClientProvider client={queryClient}>
        <Router hook={hook} searchHook={searchHook}>
          <UnpricedBanner />
        </Router>
      </QueryClientProvider>
    ) as ReactElement,
  );
}

beforeEach(() => {
  fetchPricingMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("UnpricedBanner (#150)", () => {
  it("names one unpriced model and links to Settings", async () => {
    fetchPricingMock.mockResolvedValue({ rows: [], unpricedModels: ["claude-opus-9-9"] });
    renderBanner();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Model claude-opus-9-9 has no price.",
    );
    expect(screen.getByRole("link", { name: "Set it in Settings →" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("names every unpriced model when there are several", async () => {
    fetchPricingMock.mockResolvedValue({ rows: [], unpricedModels: ["model-a", "model-b"] });
    renderBanner();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Models model-a, model-b have no price.",
    );
  });

  it("renders nothing when every model is priced", async () => {
    fetchPricingMock.mockResolvedValue({ rows: [], unpricedModels: [] });
    renderBanner();
    await waitFor(() => expect(fetchPricingMock).toHaveBeenCalled());
    expect(screen.queryByTestId("unpriced-banner")).not.toBeInTheDocument();
  });

  it("renders nothing on error", async () => {
    fetchPricingMock.mockRejectedValue(new Error("offline"));
    renderBanner();
    await waitFor(() => expect(fetchPricingMock).toHaveBeenCalled());
    expect(screen.queryByTestId("unpriced-banner")).not.toBeInTheDocument();
  });

  it("renders a model id as text, not markup", async () => {
    fetchPricingMock.mockResolvedValue({ rows: [], unpricedModels: ["<b>x</b>"] });
    renderBanner();
    expect(await screen.findByRole("status")).toHaveTextContent("Model <b>x</b> has no price.");
  });
});
