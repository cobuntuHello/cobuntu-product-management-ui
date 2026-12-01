"use client";

import { createContext, useContext } from "react";
import { ChoiceSelect } from "../ui/choice-select";
import {
  rowIsDirty,
  type MemberPricingMode,
  type MemberPricingRow,
  type MemberPricingTierState,
  type RecurringScope,
} from "./PriceEditModal/member-pricing";

import { useProductT } from "../i18n/productCopy";
/**
 * Presentational member-pricing editor for a single (community-owned)
 * marketplace product tier.
 *
 * Renders one row per community segment, each with an enable toggle +
 * mode dropdown (FREE / PERCENT_OFF / FLAT_OFF / FIXED_PRICE) + value
 * + priority. For RECURRING tiers it also exposes `recurringScope`
 * (ALWAYS vs FIRST_ONLY) — i.e. does the discount apply to every
 * renewal, or only the first invoice. For one-time tiers the field
 * is hidden (it would never matter).
 *
 * **State model (post-polish):** all state — segments, rows, dirty
 * tracking, fetch + commit lifecycle — lives in PriceEditModal via
 * the helpers in ./PriceEditModal/member-pricing.ts. This component
 * is a pure prop-driven render: receives the per-tier slot + a
 * row-change callback. Stays mounted while the modal is open (no
 * longer tied to the tier card's expand/collapse state).
 */

/**
 * Whose member prices the section edits. "community" for a community-owned
 * item (the default, unchanged); "seller" for a seller's own product or course
 * priced for the community it is listed in, where the community approves the
 * prices with the listing. Provided by PriceEditModal (its
 * `memberPricingScope` prop) as context so the steps in between need no new
 * props; it only changes the copy here.
 */
export type MemberPricingScope = "community" | "seller";
export const MemberPricingScopeContext = createContext<MemberPricingScope>("community");

export interface MemberPricingSectionProps {
  /** The per-tier slot from PriceEditModal's modal-level state map. */
  state: MemberPricingTierState;
  /** Notify the modal that row `idx` changed. */
  onRowChange: (idx: number, patch: Partial<MemberPricingRow>) => void;
  currencySymbol: string;
  /** Surface the per-row recurringScope dropdown only for subscription
   *  tiers. */
  isRecurringTier: boolean;
}

export function MemberPricingSection({
  state,
  onRowChange,
  currencySymbol,
  isRecurringTier,
}: MemberPricingSectionProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const scope = useContext(MemberPricingScopeContext);
  if (state.loading) {
    return (
      <div className="pt-2 border-t border-zinc-100">
        <p className="text-[11px] text-zinc-400">{tp("common.loadingMemberPricing")}</p>
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="pt-2 border-t border-zinc-100">
        <p className="text-[11px] text-red-600">{state.error}</p>
      </div>
    );
  }

  const rows = state.rows;
  const dirtyCount = rows.filter(rowIsDirty).length;

  if (rows.length === 0) {
    return (
      <div className="pt-2 border-t border-zinc-100">
        <p className="text-[12px] font-medium text-zinc-700">{tp("memberPricingSection.memberPricing")}</p>
        <p className="text-[11px] text-zinc-500 mt-1">
          {scope === "seller"
            ? tp("memberPricingSection.thisCommunityHasnTPublished")
            : tp("memberPricingSection.noSegmentsConfiguredYetCreate")}
        </p>
      </div>
    );
  }

  return (
    <div className="pt-2 border-t border-zinc-100">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[12px] font-medium text-zinc-700">{tp("memberPricingSection.memberPricing")}</p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            {scope === "seller"
              ? tp("memberPricingSection.yourOwnDiscountForThis")
              : tp("memberPricingSection.discountThisTierForBuyers")}
          </p>
        </div>
        {dirtyCount > 0 && (
          <span
            className="text-[10px] font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full"
            title={tp("memberPricingSection.unsavedMemberPricingChangesCommit")}
          >
            {tp("memberPricingSection.unsavedCount", { count: dirtyCount })}
          </span>
        )}
      </div>
      <div className="mt-2 space-y-2">
        {rows.map((r, idx) => (
          <div key={r.segmentId} className="px-2 py-1.5 rounded bg-zinc-50/60 border border-zinc-100">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={r.enabled}
                onChange={(e) => onRowChange(idx, { enabled: e.target.checked })}
                className="w-3.5 h-3.5 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-400"
                aria-label={tp("memberPricingSection.offerMemberPricingFor", { segmentName: r.segmentName })}
              />
              <span className="text-[12px] font-medium text-zinc-700">{r.segmentName}</span>
              {!r.enabled && (
                <span className="text-[10px] text-zinc-400 ml-auto">{tp("memberPricingSection.noOverride")}</span>
              )}
              {r.enabled && (
                <span className="text-[10px] uppercase tracking-wide text-zinc-400 ml-auto">
                  {r.mode.replace(/_/g, " ").toLowerCase()}
                </span>
              )}
            </label>
            {r.enabled && (
              <div className={`grid ${isRecurringTier ? "grid-cols-[1fr_110px_70px_120px]" : "grid-cols-[1fr_120px_80px]"} gap-2 mt-2`}>
                <ChoiceSelect
                  value={r.mode}
                  onChange={(v) => onRowChange(idx, { mode: v as MemberPricingMode })}
                  ariaLabel={r.segmentName}
                  className="w-full"
                  options={[
                    { value: "FREE", label: tp("memberPricingSection.freeForTheseMembers") },
                    { value: "PERCENT_OFF", label: tp("memberPricingSection.offListPrice") },
                    { value: "FLAT_OFF", label: tp("memberPricingSection.flatAmountOff") },
                    { value: "FIXED_PRICE", label: tp("common.fixedPrice") },
                  ]}
                />
                <input
                  type="number" min="0" step={r.mode === "PERCENT_OFF" ? "1" : "0.01"}
                  value={r.value}
                  onChange={(e) => onRowChange(idx, { value: e.target.value })}
                  // FREE takes no value: the field is disabled and empty.
                  placeholder={
                    r.mode === "PERCENT_OFF" ? "20" :
                    r.mode === "FREE" ? "" :
                    `${currencySymbol}10`
                  }
                  disabled={r.mode === "FREE"}
                  className="px-3 py-2 text-[12px] text-zinc-900 placeholder:text-zinc-400 border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-400 disabled:bg-zinc-50 disabled:text-zinc-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <input
                  type="number" step="1" value={r.priority}
                  onChange={(e) => onRowChange(idx, { priority: e.target.value })}
                  placeholder="0"
                  title={tp("memberPricingSection.higherPriorityWinsWhenA")}
                  className="px-3 py-2 text-[12px] text-zinc-900 placeholder:text-zinc-400 border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                {isRecurringTier && (
                  <ChoiceSelect
                    value={r.recurringScope}
                    onChange={(v) => onRowChange(idx, { recurringScope: v as RecurringScope })}
                    ariaLabel={tp("memberPricingSection.applyDiscountToEveryRenewal")}
                    className="w-full"
                    options={[
                      { value: "ALWAYS", label: tp("memberPricingSection.everyRenewal") },
                      { value: "FIRST_ONLY", label: tp("memberPricingSection.firstInvoiceOnly") },
                    ]}
                  />
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
