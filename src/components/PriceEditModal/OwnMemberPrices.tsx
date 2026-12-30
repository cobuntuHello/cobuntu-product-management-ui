"use client";

import { useContext } from "react";
import { useProductT } from "../../i18n/productCopy";
import { MemberPricingScopeContext } from "../MemberPricingSection";
import { MemberPriceList } from "../MemberPriceList";
import {
  ownDraftRows,
  ownRowErrors,
  ownRowPatch,
  resultLine,
  tierPriceMinor,
} from "../itemMemberPricing";
import type { DraftTier } from "./types";
import type { CommunitySegment, MemberPricingRow, MemberPricingTierState, RecurringScope } from "./member-pricing";

export interface OwnMemberPricesProps {
  t: DraftTier;
  /** The community's memberships (names and the free/paid line). */
  segments: CommunitySegment[];
  /** This variant's slot in PriceEditModal's per-tier state. */
  state?: MemberPricingTierState;
  onRowChange?: (idx: number, patch: Partial<MemberPricingRow>) => void;
  draftMode?: boolean;
}

/**
 * A variant's own member prices (T-448, board T448-EditTicketOwn): the same
 * flat list as the whole-item window, one row per membership with its switch,
 * "% off | € off" and one value, and under the list what the first membership
 * that is on pays: "VIP €80 → €60 for Creators membership".
 *
 * The rows are still the variant's own (MemberPricingRow in PriceEditModal's
 * per-tier state), saved per tier with memberPricingSource OWN exactly as
 * before; ownDraftRows / ownRowPatch translate between the two shapes.
 *
 * A subscription variant also says, under each membership that is on, whether
 * the member price holds on every renewal or only the first invoice
 * (recurringScope, saved with the row as the older editor did). Priority is
 * kept as saved and not offered: it only decides between two rows for the
 * same membership, so it shows only on a variant that already has those.
 */
export function OwnMemberPrices({ t, segments, state, onRowChange, draftMode }: OwnMemberPricesProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const scope = useContext(MemberPricingScopeContext);

  // On the manage page a variant that was never saved has no id to hang its
  // rows on yet. While creating (draftMode) the rows ride the create payload.
  if (!t.id && !draftMode) {
    return (
      <div className="px-4 py-6 rounded-xl border border-dashed border-zinc-300 text-center" data-testid="own-member-prices">
        <p className="text-[13px] font-medium text-zinc-700">{tp("common.saveTierFirst")}</p>
        <p className="text-[12px] text-zinc-500 mt-1">{tp("membersStep.memberPricingOverridesNeedA")}</p>
      </div>
    );
  }
  if (!state) return null;
  if (state.loading) {
    return <p className="text-[14px] text-zinc-500" data-testid="own-member-prices">{tp("itemMemberPrices.loading")}</p>;
  }
  if (state.error) {
    return <p className="text-[14px] text-[color:var(--mg-danger,#b42318)]" data-testid="own-member-prices">{state.error}</p>;
  }

  const currency = t.currency || "EUR";
  const price = tierPriceMinor(t);
  const self = price == null ? null : { name: t.name.trim() || tp("productForm.unnamedVariant"), priceMinor: price };
  const views = ownDraftRows(state.rows, price, currency);
  const errors = ownRowErrors(state.rows, t, tp);
  const results = views.map((r, i) => (errors[i] ? null : resultLine(r, self, currency)));
  const recurring = !!t.isRecurring;
  // Priority only means something between two rows for one membership.
  const perSegment = new Map<string, number>();
  for (const r of state.rows) perSegment.set(r.segmentId, (perSegment.get(r.segmentId) ?? 0) + 1);
  const showPriority = (segmentId: string) => (perSegment.get(segmentId) ?? 0) > 1;
  // Names come from the rows when the community's list does not carry one.
  const listSegments = state.rows.map((r) => {
    const s = segments.find((x) => x.id === r.segmentId);
    return { id: r.segmentId, name: s?.name || r.segmentName, isFree: s?.isFree };
  });

  return (
    <div data-testid="own-member-prices">
      {scope === "seller" && (
        <p className="m-0 mb-3 text-[13.5px] leading-normal text-zinc-600">{tp("memberPricingSection.yourOwnDiscountForThis")}</p>
      )}
      {state.rows.length === 0 ? (
        <p className="text-[14px] text-zinc-500">
          {scope === "seller" ? tp("itemMemberPrices.noPublicMemberships") : tp("itemMemberPrices.noMemberships")}
        </p>
      ) : (
        <MemberPriceList
          segments={listSegments}
          rows={views}
          errors={errors}
          results={results}
          currency={currency}
          resultPlacement="below"
          onPatch={(segmentId, p) => {
            const idx = state.rows.findIndex((r) => r.segmentId === segmentId);
            if (idx >= 0) onRowChange?.(idx, ownRowPatch(views[idx], p));
          }}
          renderRowExtra={(_view, idx) => {
            const row = state.rows[idx];
            if (!row || (!recurring && !showPriority(row.segmentId))) return null;
            const name = listSegments[idx]?.name ?? row.segmentName;
            return (
              <div className="flex items-center gap-2.5 flex-wrap mb-1.5">
                {recurring && (
                  <RenewalScopeControl
                    value={row.recurringScope}
                    label={tp("itemMemberPrices.renewalScopeLabel")}
                    testId={`renewal-scope-${row.segmentId}`}
                    options={[
                      { value: "ALWAYS", label: tp("itemMemberPrices.everyRenewal") },
                      { value: "FIRST_ONLY", label: tp("itemMemberPrices.firstInvoiceOnly") },
                    ]}
                    onChange={(recurringScope) => onRowChange?.(idx, { recurringScope })}
                  />
                )}
                {showPriority(row.segmentId) && (
                  <label className="inline-flex items-center gap-2 text-[13px] text-zinc-600" title={tp("memberPricingSection.higherPriorityWinsWhenA")}>
                    {tp("itemMemberPrices.priorityLabel")}
                    <input
                      type="text"
                      inputMode="numeric"
                      value={row.priority}
                      aria-label={`${tp("itemMemberPrices.priorityLabel")} ${name}`}
                      onChange={(e) => onRowChange?.(idx, { priority: e.target.value.replace(/[^0-9-]/g, "") })}
                      className="h-11 w-[72px] rounded-xl border border-black/[.12] bg-white px-3 text-[15px] font-semibold text-zinc-900 outline-none focus:border-[#cc8450]"
                    />
                  </label>
                )}
              </div>
            );
          }}
        />
      )}
    </div>
  );
}

/**
 * "Every renewal | First invoice only": the same segmented look as the list's
 * "% off | € off", with 44px buttons. Not a native select.
 */
function RenewalScopeControl({
  value, label, options, onChange, testId,
}: {
  value: RecurringScope;
  label: string;
  options: Array<{ value: RecurringScope; label: string }>;
  onChange: (v: RecurringScope) => void;
  testId?: string;
}) {
  return (
    <span role="group" aria-label={label} data-testid={testId} className="inline-flex gap-0.5 p-[3px] rounded-xl bg-[color:var(--mg-well-flat,#f4f4f5)]">
      {options.map((o) => {
        const pressed = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => pressed || onChange(o.value)}
            className="flex items-center h-11 px-3 rounded-[9px] text-[13.5px] cursor-pointer"
            style={pressed
              ? { background: "var(--mg-paper,#fff)", color: "var(--mg-ink,#18181b)", fontWeight: 600, boxShadow: "0 1px 2px rgba(0,0,0,.08)" }
              : { color: "var(--mg-ink2,#52525b)", fontWeight: 500 }}
          >
            {o.label}
          </button>
        );
      })}
    </span>
  );
}
