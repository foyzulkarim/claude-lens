import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { fetchPricing } from "../api/pricing.js";
import { qk } from "../api/queryKeys.js";

/**
 * App-wide prompt for observed models with no price (#150 R3). A model
 * with no pricing row is unpriced: its calls add $0 to every computed
 * cost and never get a fabricated or fallback rate. The banner names each
 * such model on every page until the user saves a price in Settings.
 *
 * Renders nothing while loading, on error, or when every model is priced —
 * same "nothing on load/error" rule as the dashboard `CaptureBanner`.
 * Model ids come from transcripts (untrusted input) and render as text only.
 */
export function UnpricedBanner() {
  const { data } = useQuery({
    queryKey: qk.pricing(),
    queryFn: ({ signal }) => fetchPricing(signal),
  });

  const models = data?.unpricedModels ?? [];
  if (models.length === 0) return null;

  const names = models.join(", ");
  const message =
    models.length === 1 ? `Model ${names} has no price.` : `Models ${names} have no price.`;

  return (
    <div
      role="status"
      data-testid="unpriced-banner"
      className="flex items-center justify-between gap-3 border-b border-[#B42318]/40 bg-[#B42318]/5 px-4 py-2 text-sm dark:border-[#F97066]/30 dark:bg-[#F97066]/5"
    >
      <p className="min-w-0 text-slate-900 dark:text-[#E8EDF2]">
        <span aria-hidden="true">🔴 </span>
        {message} Computed cost leaves out {models.length === 1 ? "its" : "their"} calls.
      </p>
      <Link
        href="/settings"
        className="shrink-0 rounded border border-[#B42318]/70 px-3 py-1 text-xs font-medium text-[#B42318] dark:border-[#F97066]/40 dark:text-[#F97066]"
      >
        Set it in Settings →
      </Link>
    </div>
  );
}
