// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import type { ModelRate, PricingResponse } from "../../../../shared/pricing-contract.js";
import type { AppConfig } from "../../../../shared/settings-contract.js";

const getConfigMock = vi.fn<(signal?: AbortSignal) => Promise<AppConfig>>();
const putConfigMock = vi.fn<(patch: Partial<AppConfig>) => Promise<AppConfig>>();
vi.mock("../../api/config.js", () => ({
  getConfig: (signal?: AbortSignal) => getConfigMock(signal),
  putConfig: (patch: Partial<AppConfig>) => putConfigMock(patch),
}));
const fetchPricingMock = vi.fn<() => Promise<PricingResponse>>();
vi.mock("../../api/pricing.js", () => ({
  fetchPricing: () => fetchPricingMock(),
}));

const { PricingEditor, buildOverrides, parseDraft, seedRows } = await import("./PricingEditor.js");

const OPUS: ModelRate = {
  input: 4,
  output: 20,
  cacheRead: 0.2,
  cacheCreate: 5,
};
const SONNET: ModelRate = {
  input: 2,
  output: 10,
  cacheRead: 0.1,
  cacheCreate: 2.5,
};
const CUSTOM: ModelRate = {
  input: 1,
  output: 2,
  cacheRead: 0.1,
  cacheCreate: 1.25,
};

const PRICING: PricingResponse = {
  rows: [
    {
      model: "claude-opus-5-5",
      rate: OPUS,
      source: "default",
      defaultRate: OPUS,
    },
    {
      model: "claude-sonnet-5-5",
      rate: CUSTOM,
      source: "override",
      defaultRate: SONNET,
    },
  ],
  unpricedModels: ["claude-opus-9-9"],
};

function renderEditor() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { hook, searchHook } = memoryLocation({
    path: "/settings",
    static: true,
  });
  return render(
    (
      <QueryClientProvider client={queryClient}>
        <Router hook={hook} searchHook={searchHook}>
          <PricingEditor />
        </Router>
      </QueryClientProvider>
    ) as ReactElement,
  );
}

function rateInput(model: string, label: string): HTMLInputElement {
  return screen.getByLabelText(`${model} ${label} rate`) as HTMLInputElement;
}

beforeEach(() => {
  getConfigMock.mockReset();
  putConfigMock.mockReset();
  fetchPricingMock.mockReset();
  getConfigMock.mockResolvedValue({ budget: 300 });
  putConfigMock.mockResolvedValue({ budget: 300 });
  fetchPricingMock.mockResolvedValue(structuredClone(PRICING));
});

afterEach(() => {
  cleanup();
});

describe("PricingEditor helpers (#150)", () => {
  it("parseDraft needs all four fields as finite numbers >= 0", () => {
    expect(
      parseDraft({
        input: "1",
        output: "2",
        cacheRead: "0.1",
        cacheCreate: "1.25",
      }),
    ).toEqual(CUSTOM);
    expect(
      parseDraft({
        input: "",
        output: "2",
        cacheRead: "0.1",
        cacheCreate: "1.25",
      }),
    ).toBeNull();
    expect(
      parseDraft({
        input: "-1",
        output: "2",
        cacheRead: "0.1",
        cacheCreate: "1.25",
      }),
    ).toBeNull();
  });

  it("a save without edits sends only the existing overrides", () => {
    expect(buildOverrides(seedRows(PRICING))).toEqual({
      "claude-sonnet-5-5": CUSTOM,
    });
  });
});

describe("PricingEditor (#150)", () => {
  it("shows the effective rates, a source badge, and an empty row for the unpriced model", async () => {
    renderEditor();
    expect(await screen.findByText("claude-opus-9-9")).toBeInTheDocument();
    expect(rateInput("claude-opus-5-5", "Input").value).toBe("4");
    expect(rateInput("claude-sonnet-5-5", "Input").value).toBe("1");
    expect(rateInput("claude-opus-9-9", "Input").value).toBe("");
    expect(screen.getByText("no price")).toBeInTheDocument();
    expect(screen.getByText("override")).toBeInTheDocument();
    expect(screen.getByText("default")).toBeInTheDocument();
  });

  it("the cache-write label names the 5-minute duration (#155 R5.1)", async () => {
    renderEditor();
    expect(await screen.findByText("Cache write (5m)")).toBeVisible();
    expect(rateInput("claude-opus-5-5", "Cache write (5m)").value).toBe("5");
  });

  it("a model row has four price inputs and none for a 1-hour price (#155 R5.2)", async () => {
    renderEditor();
    const row = (await screen.findByText("claude-opus-5-5")).closest("tr") as HTMLTableRowElement;
    const names = within(row)
      .getAllByRole("spinbutton")
      .map((input) => input.getAttribute("aria-label"));
    expect(names).toEqual([
      "claude-opus-5-5 Input rate",
      "claude-opus-5-5 Output rate",
      "claude-opus-5-5 Cache read rate",
      "claude-opus-5-5 Cache write (5m) rate",
    ]);
    expect(screen.queryByLabelText(/1h|1-hour/i)).toBeNull();
  });

  it("saves the filled unpriced row and keeps the budget; skips unfilled rows", async () => {
    renderEditor();
    await screen.findByText("claude-opus-9-9");
    fireEvent.change(rateInput("claude-opus-9-9", "Input"), {
      target: { value: "1" },
    });
    fireEvent.change(rateInput("claude-opus-9-9", "Output"), {
      target: { value: "2" },
    });
    fireEvent.change(rateInput("claude-opus-9-9", "Cache read"), {
      target: { value: "0.1" },
    });
    fireEvent.change(rateInput("claude-opus-9-9", "Cache write (5m)"), {
      target: { value: "1.25" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(putConfigMock).toHaveBeenCalledTimes(1));
    expect(putConfigMock).toHaveBeenCalledWith({
      budget: 300,
      pricing: { "claude-sonnet-5-5": CUSTOM, "claude-opus-9-9": CUSTOM },
    });
  });

  it("Reset puts an override back to its default, so the save drops that row", async () => {
    renderEditor();
    await screen.findByText("claude-opus-9-9");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Reset claude-sonnet-5-5 to default",
      }),
    );
    expect(rateInput("claude-sonnet-5-5", "Input").value).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(putConfigMock).toHaveBeenCalledTimes(1));
    expect(putConfigMock).toHaveBeenCalledWith({ budget: 300, pricing: {} });
  });

  it("an edit equal to the default is not saved as an override", async () => {
    renderEditor();
    await screen.findByText("claude-opus-9-9");
    fireEvent.change(rateInput("claude-opus-5-5", "Input"), {
      target: { value: "5" },
    });
    fireEvent.change(rateInput("claude-opus-5-5", "Input"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(putConfigMock).toHaveBeenCalledTimes(1));
    expect(putConfigMock.mock.calls[0]?.[0].pricing).not.toHaveProperty("claude-opus-5-5");
  });

  it("blocks Save and names the row when a saved override has a cleared field", async () => {
    renderEditor();
    await screen.findByText("claude-opus-9-9");
    fireEvent.change(rateInput("claude-sonnet-5-5", "Output"), {
      target: { value: "" },
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByTestId("pricing-incomplete")).toHaveTextContent("claude-sonnet-5-5");
  });

  it("blocks Save when an unpriced row is only partly filled", async () => {
    renderEditor();
    await screen.findByText("claude-opus-9-9");
    fireEvent.change(rateInput("claude-opus-9-9", "Input"), {
      target: { value: "1" },
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByTestId("pricing-incomplete")).toHaveTextContent("claude-opus-9-9");
  });

  it("Add model normalizes the id, so a deployment id cannot add a second row for a priced model", async () => {
    renderEditor();
    await screen.findByText("claude-opus-9-9");
    const nameInput = screen.getByPlaceholderText("model name");
    const add = screen.getByRole("button", { name: "Add model" });

    fireEvent.change(nameInput, { target: { value: "claude-opus-5-5[1m]" } });
    fireEvent.click(add);
    expect(screen.queryByText("claude-opus-5-5[1m]")).toBeNull();
    expect(screen.getAllByText("claude-opus-5-5")).toHaveLength(1);

    fireEvent.change(nameInput, { target: { value: "claude-new-1-20270101" } });
    fireEvent.click(add);
    expect(screen.getByText("claude-new-1")).toBeInTheDocument();
  });

  it("keeps the table and Save when a background refetch of /api/pricing fails", async () => {
    renderEditor();
    await screen.findByText("claude-opus-9-9");
    fetchPricingMock.mockRejectedValue(new Error("pricing unavailable"));
    // A save invalidates the pricing query, which starts the failing refetch.
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchPricingMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("claude-opus-5-5")).toBeInTheDocument();
  });

  it("shows the load error and disables Save when /api/pricing fails", async () => {
    fetchPricingMock.mockRejectedValue(new Error("pricing unavailable"));
    renderEditor();
    expect(await screen.findByRole("alert")).toHaveTextContent("pricing unavailable");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
