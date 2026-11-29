"use client";

import { Eyebrow, Stepper } from "./_primitives";
import { useProductT } from "../../i18n/productCopy";

/**
 * The units (or course seats) all of a product's variants share (T-442, the
 * products twin of the event capacity card). Two limits, like events: each
 * variant keeps its own optional stock; this is the room. A unit needs room in
 * both, and whichever fills first stops sales. The hint says which.
 */
export type StockOutcome =
  | { kind: "over"; total: number; limit: number }
  | { kind: "uncapped"; limit: number }
  | { kind: "under"; total: number; limit: number }
  | { kind: "exact"; limit: number };

export function stockOutcome(limit: number, variantCapacities: Array<number | null>): StockOutcome {
  if (variantCapacities.length === 0 || variantCapacities.some((c) => c == null)) return { kind: "uncapped", limit };
  const total = (variantCapacities as number[]).reduce((n, c) => n + c, 0);
  if (total > limit) return { kind: "over", total, limit };
  if (total < limit) return { kind: "under", total, limit };
  return { kind: "exact", limit };
}

export function SharedStockCard({
  value, onChange, taken, isCourse, variantCapacities,
}: {
  value: string;
  onChange: (next: string) => void;
  taken: number;
  isCourse: boolean;
  variantCapacities: Array<number | null>;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const limit = value.trim() === "" ? null : parseInt(value, 10);
  const set = limit != null && Number.isFinite(limit);
  const left = set ? Math.max(0, (limit as number) - taken) : 0;
  let hint = tp("sharedStock.hintNotSet");
  if (set) {
    const o = stockOutcome(limit as number, variantCapacities);
    hint = o.kind === "over" ? tp("sharedStock.outcomeOver", { total: o.total, limit: o.limit })
      : o.kind === "under" ? tp("sharedStock.outcomeUnder", { total: o.total, limit: o.limit })
      : o.kind === "uncapped" ? tp("sharedStock.outcomeUncapped", { limit: o.limit })
      : tp("sharedStock.hintSet");
  }
  const label = tp(isCourse ? "sharedStock.labelSeats" : "sharedStock.labelUnits");
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-4" data-testid="shared-stock-card">
      <Eyebrow help={tp(isCourse ? "sharedStock.helpSeats" : "sharedStock.helpUnits")}>{label}</Eyebrow>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Stepper value={value} onChange={onChange} placeholder={tp("sharedStock.notSet")} min={Math.max(1, taken)} ariaLabel={label} />
        {set && (
          <span className="text-[12px] font-medium text-zinc-700 tabular-nums" data-testid="shared-stock-status">
            {left === 0
              ? tp("sharedStock.statusFull", { taken, limit: limit as number })
              : tp("sharedStock.status", { taken, limit: limit as number, left })}
          </span>
        )}
      </div>
      <p className="text-[12px] text-zinc-500 mt-1.5 leading-relaxed">{hint}</p>
    </div>
  );
}
