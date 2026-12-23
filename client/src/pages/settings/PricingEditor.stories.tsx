import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactElement } from "react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import type { PricingResponse } from "../../../../shared/pricing-contract.js";
import type { AppConfig } from "../../../../shared/settings-contract.js";
import { PricingEditor } from "./PricingEditor.js";

// Storybook has no dev server, so every fetch-touching component gets a
// stub-fetch + QueryClientProvider + wouter memoryLocation decorator (same
// pattern as BurnRateCard.stories.tsx). The decorator is local to each
// storybook file rather than shared — Storybook's recommended decorator
// pattern is per-file so each story declares its own context needs.
function withFetch(impl: (input: RequestInfo | URL) => Promise<Response>) {
  return function Decorator(Story: () => ReactElement) {
    const { hook, searchHook } = memoryLocation({ path: "/settings", static: true });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    window.fetch = impl as typeof window.fetch;
    return (
      <QueryClientProvider client={queryClient}>
        <Router hook={hook} searchHook={searchHook}>
          <Story />
        </Router>
      </QueryClientProvider>
    );
  };
}

function jsonResponse(body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
}

const OPUS = { input: 4, output: 20, cacheRead: 0.2, cacheCreate: 5 };
const SONNET = { input: 2, output: 10, cacheRead: 0.1, cacheCreate: 2.5 };

/** The editor reads `/api/config` (for `budget`) and `/api/pricing` (#150). */
function byUrl(pricing: PricingResponse, config: AppConfig = { budget: 300 }) {
  return (input: RequestInfo | URL) =>
    jsonResponse(String(input).includes("/api/pricing") ? pricing : config);
}

const meta: Meta<typeof PricingEditor> = {
  title: "Settings/PricingEditor",
  component: PricingEditor,
};

export default meta;
type Story = StoryObj<typeof PricingEditor>;

export const DefaultsOnly: Story = {
  decorators: [
    withFetch(
      byUrl({
        rows: [
          { model: "claude-opus-5-5", rate: OPUS, source: "default", defaultRate: OPUS },
          { model: "claude-sonnet-5-5", rate: SONNET, source: "default", defaultRate: SONNET },
        ],
        unpricedModels: [],
      }),
    ),
  ],
};

export const OverrideAndUnpricedModel: Story = {
  decorators: [
    withFetch(
      byUrl({
        rows: [
          { model: "claude-opus-5-5", rate: OPUS, source: "default", defaultRate: OPUS },
          {
            model: "claude-sonnet-5-5",
            rate: { input: 3, output: 15, cacheRead: 0.3, cacheCreate: 3.75 },
            source: "override",
            defaultRate: SONNET,
          },
        ],
        unpricedModels: ["claude-opus-9-9"],
      }),
    ),
  ],
};

export const Loading: Story = {
  decorators: [withFetch(() => new Promise<Response>(() => {}))],
};

export const ErrorState: Story = {
  decorators: [
    withFetch(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: "server unreachable" }), { status: 500 }),
      ),
    ),
  ],
};
