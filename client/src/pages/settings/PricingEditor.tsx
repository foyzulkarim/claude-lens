import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  type ModelRate,
  type PricingResponse,
  type PricingTable,
  normalizeModelId,
  sameRate,
} from "../../../../shared/pricing-contract.js";
import { getConfig, putConfig } from "../../api/config.js";
import { fetchPricing } from "../../api/pricing.js";
import { qk } from "../../api/queryKeys.js";
import { Badge, type BadgeVariant } from "../../components/Badge.js";
import { TOGGLE_CLASS } from "../../ui/toggleStyles.js";
import { useConfigSyncedFormState } from "./useConfigSyncedFormState.js";

const RATE_FIELDS: { key: keyof ModelRate; label: string }[] = [
  { key: "input", label: "Input" },
  { key: "output", label: "Output" },
  { key: "cacheRead", label: "Cache read" },
  { key: "cacheCreate", label: "Cache write (5m)" },
];

/** The text in each rate input. An empty string means "no value yet". */
export type RateDraft = Record<keyof ModelRate, string>;

/**
 * Where a row comes from: a shipped default, a user override, an observed
 * model with no price (empty row to fill in), or a model the user just added.
 */
export type EditorRowSource = "default" | "override" | "unpriced" | "new";

export interface EditorRow {
  model: string;
  draft: RateDraft;
  source: EditorRowSource;
  /** The shipped default rate, when one exists. Drives "Reset" and the save diff. */
  defaultRate?: ModelRate;
}

const EMPTY_DRAFT: RateDraft = {
  input: "",
  output: "",
  cacheRead: "",
  cacheCreate: "",
};

function toDraft(rate: ModelRate): RateDraft {
  return {
    input: String(rate.input),
    output: String(rate.output),
    cacheRead: String(rate.cacheRead),
    cacheCreate: String(rate.cacheCreate),
  };
}

/** A complete rate when all four fields are finite numbers >= 0; otherwise null. */
export function parseDraft(draft: RateDraft): ModelRate | null {
  const rate = {} as ModelRate;
  for (const { key } of RATE_FIELDS) {
    const text = draft[key].trim();
    const n = Number(text);
    if (text === "" || !Number.isFinite(n) || n < 0) return null;
    rate[key] = n;
  }
  return rate;
}

/**
 * Seeds the editor from `GET /api/pricing` (#150 R4/R5): observed models
 * with no price first, as empty rows to fill in, then every effective row
 * with the rate `priceUsage` applies today.
 */
export function seedRows(pricing: PricingResponse): EditorRow[] {
  const unpriced: EditorRow[] = pricing.unpricedModels.map((model) => ({
    model,
    draft: { ...EMPTY_DRAFT },
    source: "unpriced",
  }));
  const priced: EditorRow[] = pricing.rows.map((row) => ({
    model: row.model,
    draft: toDraft(row.rate),
    source: row.source,
    ...(row.defaultRate ? { defaultRate: row.defaultRate } : {}),
  }));
  return [...unpriced, ...priced];
}

/**
 * The overrides to persist (#150 A6): only complete rows that differ from
 * the shipped default (or have no default). A row with an empty field is
 * not saved, and a row equal to its default is not saved, so a save without
 * edits sends no override and a later default change still reaches it.
 */
export function buildOverrides(rows: readonly EditorRow[]): PricingTable {
  const overrides: PricingTable = {};
  for (const row of rows) {
    const rate = parseDraft(row.draft);
    if (!rate) continue;
    if (row.defaultRate && sameRate(rate, row.defaultRate)) continue;
    overrides[row.model] = rate;
  }
  return overrides;
}

/**
 * Rows that block Save: the rate does not parse, and the row either had a
 * rate when loaded or the user typed in it. Saving such a row would drop
 * it from the overrides without warning (an override would disappear, or
 * a partly filled price would be lost). A fully empty unpriced or new row
 * is not incomplete; it is simply not saved.
 */
export function incompleteRows(rows: readonly EditorRow[]): string[] {
  return rows
    .filter(
      (row) =>
        parseDraft(row.draft) === null &&
        (row.source === "default" ||
          row.source === "override" ||
          Object.values(row.draft).some((text) => text.trim() !== "")),
    )
    .map((row) => row.model);
}

/** The badge a row shows, from its current draft (not only its loaded source). */
function rowBadge(row: EditorRow): { variant: BadgeVariant; label: string } {
  const rate = parseDraft(row.draft);
  if (!rate) {
    return row.source === "unpriced" || row.source === "new" || !row.defaultRate
      ? { variant: "fail", label: "no price" }
      : { variant: "neutral", label: "default" };
  }
  if (row.defaultRate && sameRate(rate, row.defaultRate)) {
    return { variant: "neutral", label: "default" };
  }
  return { variant: "computed", label: "override" };
}

/**
 * Pricing table editor (#P4-15, pages spec §10; reworked in #150). Seeds
 * from `GET /api/pricing`, so it shows the rates in effect (shipped
 * defaults merged with the user's overrides) and lists each observed model
 * that has no price as an empty row. Saving PUTs only the override rows
 * (`buildOverrides`). `budget` is echoed from the *live query cache* at
 * submit time (review #19) — closing over `configQuery.data.budget` would
 * silently revert a just-saved budget from a sibling panel.
 * `useConfigSyncedFormState` keeps unsaved edits when the pricing query
 * refetches (for example, after a WS `session-updated`).
 */
export function PricingEditor() {
  const queryClient = useQueryClient();
  // Mounted so the live `qk.config()` cache holds `budget` at save time.
  const configQuery = useQuery({
    queryKey: qk.config(),
    queryFn: ({ signal }) => getConfig(signal),
  });
  const pricingQuery = useQuery({
    queryKey: qk.pricing(),
    queryFn: ({ signal }) => fetchPricing(signal),
  });
  const [rows, setRows] = useState<EditorRow[]>([]);
  const [newModel, setNewModel] = useState("");
  const sync = useConfigSyncedFormState<EditorRow[]>({
    data: pricingQuery.data,
    apply: (data) => seedRows(data as PricingResponse),
    setRows,
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      // Read `budget` from the live cache, not the closure — the closed-over
      // snapshot is stale the moment a sibling panel saves first.
      const current = queryClient.getQueryData(qk.config());
      const budget = (current as { budget?: number | null } | undefined)?.budget ?? null;
      return putConfig({ budget, pricing: buildOverrides(rows) });
    },
    onSuccess: () => {
      sync.accept();
      // Every priced surface reads the Store's live table per request
      // (#150 A7); refetch each one so the new rates show without a reload.
      // `pricing` also clears the unpriced-model banner.
      for (const queryKey of [
        qk.prefixes.config,
        qk.prefixes.pricing,
        qk.prefixes.metrics,
        qk.prefixes.sessions,
        qk.prefixes.session,
        qk.prefixes.turnInspector,
        qk.prefixes.scorecard,
        qk.prefixes.health,
      ]) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  function updateRate(model: string, field: keyof ModelRate, value: string): void {
    sync.markDirty();
    setRows((prev) =>
      prev.map((row) =>
        row.model === model ? { ...row, draft: { ...row.draft, [field]: value } } : row,
      ),
    );
  }

  function resetRow(model: string): void {
    sync.markDirty();
    setRows((prev) =>
      prev.map((row) =>
        row.model === model && row.defaultRate ? { ...row, draft: toDraft(row.defaultRate) } : row,
      ),
    );
  }

  function removeRow(model: string): void {
    sync.markDirty();
    setRows((prev) => prev.filter((row) => row.model !== model));
  }

  function addModel(): void {
    // Normalize like the server does (`effectivePricing`), so `x[1m]` or a
    // dated id cannot add a second row that overwrites the base model's row.
    const name = normalizeModelId(newModel.trim());
    if (!name || rows.some((row) => row.model === name)) return;
    sync.markDirty();
    setRows((prev) => [...prev, { model: name, draft: { ...EMPTY_DRAFT }, source: "new" }]);
    setNewModel("");
  }

  const isPending = pricingQuery.isPending || configQuery.isPending;
  // Block only when a query has no data. A failed background refetch (for
  // example, after a WS invalidation) keeps the last data, so the table and
  // any unsaved edits stay usable.
  const loadError =
    (pricingQuery.data === undefined ? pricingQuery.error : null) ??
    (configQuery.data === undefined ? configQuery.error : null);
  const incomplete = incompleteRows(rows);
  const errorMessage = saveMutation.isError ? (saveMutation.error?.message ?? null) : null;

  return (
    <section
      data-testid="pricing-editor"
      className="rounded-md border border-slate-200 bg-white p-4 dark:border-[#232B36] dark:bg-[#151A21]"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF2]">
          Pricing table <span className="text-xs font-normal text-slate-400">$/MTok</span>
        </h2>
        <button
          type="button"
          onClick={() => saveMutation.mutate()}
          disabled={
            saveMutation.isPending || isPending || loadError !== null || incomplete.length > 0
          }
          className={TOGGLE_CLASS}
        >
          Save
        </button>
      </div>

      {isPending && !loadError && (
        <p role="status" className="mt-3 text-sm text-slate-500 dark:text-[#8B98A9]">
          Loading…
        </p>
      )}
      {loadError && (
        <p role="alert" className="mt-3 text-sm text-[#B23A3A] dark:text-[#E05252]">
          {loadError.message}
        </p>
      )}
      {incomplete.length > 0 && (
        <p
          role="status"
          data-testid="pricing-incomplete"
          className="mt-2 text-xs text-[#B23A3A] dark:text-[#E05252]"
        >
          Enter a number of 0 or more in all four rates for {incomplete.join(", ")}.
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="mt-2 text-xs text-[#B23A3A] dark:text-[#E05252]">
          {errorMessage}
        </p>
      )}

      {!isPending && !loadError && (
        <table className="mt-3 w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 dark:text-[#8A96A5]">
              <th className="py-1">Model</th>
              <th className="py-1">Source</th>
              {RATE_FIELDS.map((f) => (
                <th key={f.key} className="py-1 text-right">
                  {f.label}
                </th>
              ))}
              <th className="py-1">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const badge = rowBadge(row);
              const rate = parseDraft(row.draft);
              const canReset =
                row.defaultRate !== undefined && !(rate && sameRate(rate, row.defaultRate));
              return (
                <tr key={row.model} className="border-t border-slate-100 dark:border-[#232B36]">
                  <td className="py-1 font-mono">{row.model}</td>
                  <td className="py-1">
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </td>
                  {RATE_FIELDS.map((f) => (
                    <td key={f.key} className="py-1 text-right">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={`${row.model} ${f.label} rate`}
                        value={row.draft[f.key]}
                        onChange={(e) => updateRate(row.model, f.key, e.target.value)}
                        className="w-16 rounded border border-slate-200 bg-transparent px-1 py-0.5 text-right dark:border-[#2A323D]"
                      />
                    </td>
                  ))}
                  <td className="py-1 pl-2 text-right">
                    {canReset && (
                      <button
                        type="button"
                        onClick={() => resetRow(row.model)}
                        aria-label={`Reset ${row.model} to default`}
                        className="text-[11px] text-slate-500 underline dark:text-[#8B98A9]"
                      >
                        Reset
                      </button>
                    )}
                    {row.defaultRate === undefined && row.source !== "unpriced" && (
                      <button
                        type="button"
                        onClick={() => removeRow(row.model)}
                        aria-label={`Remove ${row.model}`}
                        className="text-[11px] text-slate-500 underline dark:text-[#8B98A9]"
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <div className="mt-3 flex items-center gap-2">
        <input
          type="text"
          placeholder="model name"
          value={newModel}
          onChange={(e) => setNewModel(e.target.value)}
          className="rounded border border-slate-200 bg-transparent px-2 py-1 text-xs dark:border-[#2A323D]"
        />
        <button type="button" onClick={addModel} className={TOGGLE_CLASS}>
          Add model
        </button>
      </div>
      <p className="mt-2 text-[11px] text-slate-400 dark:text-[#6B7684]">
        ships with list-price defaults · a model with no price adds $0 to computed cost until you
        fill in its row · an empty new row is not saved
      </p>
    </section>
  );
}
