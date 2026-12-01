import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import type { PricingResponse } from "../../../shared/pricing-contract.js";
import { UnpricedBanner } from "./UnpricedBanner.js";

// Same window.fetch-stubbing decorator as CaptureBanner.stories.tsx — the
// banner calls fetchPricing (fetch) directly; no dev server behind Storybook.
function withFetch(impl: () => Promise<Response>) {
  return function Decorator(Story: () => ReactElement) {
    const { hook, searchHook } = memoryLocation({ path: "/", static: true });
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

function json(body: PricingResponse): () => Promise<Response> {
  return () => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
}

const meta: Meta<typeof UnpricedBanner> = {
  title: "Layout/UnpricedBanner",
  component: UnpricedBanner,
};

export default meta;
type Story = StoryObj<typeof UnpricedBanner>;

export const OneModel: Story = {
  decorators: [withFetch(json({ rows: [], unpricedModels: ["claude-opus-9-9"] }))],
};

export const SeveralModels: Story = {
  decorators: [withFetch(json({ rows: [], unpricedModels: ["claude-opus-9-9", "claude-new-1"] }))],
};

export const AllPriced: Story = {
  decorators: [withFetch(json({ rows: [], unpricedModels: [] }))],
};

export const ErrorState: Story = {
  decorators: [withFetch(() => Promise.resolve(new Response("boom", { status: 500 })))],
};
