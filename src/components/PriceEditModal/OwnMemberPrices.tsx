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
import type { CommunitySegment, MemberPricingRow, MemberPricingTierState } from "./member-pricing";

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
    return <p className="text-[14px] text-[#b42318]" data-testid="own-member-prices">{state.error}</p>;
  }

  const currency = t.currency || "EUR";
  const price = tierPriceMinor(t);
  const self = price == null ? null : { name: t.name.trim() || tp("productForm.unnamedVariant"), priceMinor: price };
  const views = ownDraftRows(state.rows, price, currency);
  const errors = ownRowErrors(state.rows, t, tp);
  const results = views.map((r, i) => (errors[i] ? null : resultLine(r, self, currency)));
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
        />
      )}
    </div>
  );
}
