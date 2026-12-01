"use client";

import * as React from "react";
import { BadgePercent, ChevronRight, Ticket } from "lucide-react";
import { ModalShell as SharedModalShell } from "@cobuntu/management-ui-shared";
import { useProductT } from "../i18n/productCopy";
import type { CommunitySegment } from "./PriceEditModal/member-pricing";
import type { MemberPricingScope } from "./MemberPricingSection";
import { MemberPriceList } from "./MemberPriceList";
import {
  draftRowError,
  draftRowsFromItemPrices,
  draftRowsToItemPrices,
  inheritingTiers,
  itemPricesEqual,
  lowestInheriting,
  resultLine,
  tierMemberPricingSource,
  tierPriceMinor,
  type ItemMemberPrice,
  type ItemPriceDraftRow,
} from "./itemMemberPricing";
import type { DraftTier } from "./PriceEditModal/types";

/** A variant as the window needs it: enough to tell inheriting from own. */
export type ItemPricesTier = Pick<DraftTier, "name" | "price" | "currency" | "memberPricingSource" | "draftMemberPricing" | "deleted"> & {
  /** What onEditTier hands back (a localId in the wizard, a tier id on manage). */
  key: string;
};

export interface ItemMemberPricesModalProps {
  /** The community's memberships, free and paid alike (a free one can get a member price too). */
  segments: CommunitySegment[];
  /** The saved (or staged) whole-item rows. */
  value: ItemMemberPrice[];
  currency: string;
  tiers: ItemPricesTier[];
  scope: MemberPricingScope;
  /** Rows still loading (manage page). */
  loading?: boolean;
  loadError?: string | null;
  /**
   * Persist `next`. Resolve to close; throw to keep the window open with the
   * message. "Turn off" calls this with [].
   */
  onSave: (next: ItemMemberPrice[]) => Promise<void> | void;
  onClose: () => void;
  /** "Edit" on a variant that keeps its own member prices. */
  onEditTier?: (key: string) => void;
}

const ACCENT = "#cc8450";

/**
 * "Member prices" for the whole product or course (T-448, boards
 * T448-WholeModal / T448-WholeModalPersonal): one flat list of the community's
 * memberships; a membership that is off is one line, one that is on shows
 * "% off | € off", one value with its unit, and what the first inheriting paid
 * variant then costs. Save stays off until something changed and while any
 * row shows an error; "Turn off" clears every membership.
 */
export function ItemMemberPricesModal({
  segments, value, currency, tiers, scope, loading, loadError, onSave, onClose, onEditTier,
}: ItemMemberPricesModalProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const inheriting = React.useMemo(() => inheritingTiers(tiers), [tiers]);
  const first = inheriting[0] ?? null;
  const lowest = lowestInheriting(inheriting);
  // A saved FIXED_PRICE row reads as the amount off on the first inheriting price.
  const seed = React.useCallback(
    () => draftRowsFromItemPrices(segments, value, currency, first?.priceMinor ?? null),
    [segments, value, currency, first?.priceMinor],
  );
  const [rows, setRows] = React.useState<ItemPriceDraftRow[]>(seed);
  // Segments or saved rows arriving after open (manage page) re-seed an untouched window.
  const touched = React.useRef(false);
  React.useEffect(() => {
    if (!touched.current) setRows(seed());
  }, [seed]);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const patch = (segmentId: string, p: Partial<ItemPriceDraftRow>) => {
    touched.current = true;
    setSaveError(null);
    setRows((rs) => rs.map((r) => (r.segmentId === segmentId ? { ...r, ...p } : r)));
  };

  // An amount off above the cheapest inheriting variant is refused (the backend
  // refuses it too), with the line that names the membership and the variant.
  const nameOf = (id: string) => segments.find((s) => s.id === id)?.name || tp("memberPrices.aTier");
  const errors = rows.map((r) => draftRowError(r, lowest, currency, tp, nameOf(r.segmentId)));
  const hasError = errors.some(Boolean);
  // A row switched on with nothing typed is not an error, but it is not a price either.
  const incomplete = rows.some((r) => r.on && r.value.trim() === "");
  const next = draftRowsToItemPrices(rows, currency);
  const changed = !itemPricesEqual(value, next);
  const canSave = changed && !hasError && !incomplete && !saving && !loading;

  const run = async (out: ItemMemberPrice[]) => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(out);
    } catch (e: any) {
      setSaveError(e?.message || tp("itemMemberPrices.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const own = tiers.filter((t) => !t.deleted && t.name?.trim() && tierPriceMinor(t) != null && tierMemberPricingSource(t) === "OWN");

  return (
    <SharedModalShell
      onClose={onClose}
      width="w-full sm:w-[600px]"
      maxHeight="90vh"
      icon={<BadgePercent />}
      title={tp("itemMemberPrices.title")}
      subtitle={tp("itemMemberPrices.subtitle")}
      footer={
        <div className="flex items-center gap-2" data-testid="item-member-prices-footer">
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => void run([])}
              disabled={saving}
              className="h-11 px-3.5 -ml-3.5 rounded-[10px] text-[14px] font-medium text-zinc-700 cursor-pointer disabled:opacity-50"
            >
              {tp("itemMemberPrices.turnOff")}
            </button>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => void run(next)}
            disabled={!canSave}
            className="h-11 px-7 rounded-[10px] text-[15px] font-semibold cursor-pointer disabled:cursor-default"
            style={canSave ? { background: ACCENT, color: "#fff" } : { background: "#e4e4e7", color: "#a1a1aa" }}
          >
            {saving ? tp("itemMemberPrices.saving") : tp("itemMemberPrices.save")}
          </button>
        </div>
      }
    >
      <div data-testid="item-member-prices">
        {scope === "seller" && (
          <p className="m-0 mb-3.5 text-[14px] leading-normal text-zinc-600">{tp("itemMemberPrices.sellerNote")}</p>
        )}
        {loading ? (
          <p className="text-[14px] text-zinc-500">{tp("itemMemberPrices.loading")}</p>
        ) : loadError ? (
          <p className="text-[14px] text-[#b42318]">{loadError}</p>
        ) : segments.length === 0 ? (
          <p className="text-[14px] text-zinc-500">
            {scope === "seller" ? tp("itemMemberPrices.noPublicMemberships") : tp("itemMemberPrices.noMemberships")}
          </p>
        ) : (
          <MemberPriceList
            segments={segments}
            rows={rows}
            errors={errors}
            results={rows.map((r, i) => (errors[i] ? null : resultLine(r, first, currency)))}
            currency={currency}
            onPatch={patch}
          />
        )}

        {/* Variants that keep their own member prices are not touched by this window; say so, with a way there. */}
        {own.map((t) => (
          <div key={t.key} className="flex items-center gap-2.5 mt-3 px-1 text-[13.5px] text-zinc-600" data-testid="item-prices-own-line">
            <Ticket size={16} color="#b45309" aria-hidden className="shrink-0" />
            <span className="flex-1 min-w-0">{tp("itemMemberPrices.keepsOwn", { name: t.name.trim() })}</span>
            {onEditTier && (
              <button
                type="button"
                onClick={() => onEditTier(t.key)}
                className="inline-flex items-center h-11 font-semibold cursor-pointer"
                style={{ color: "#8f5c38" }}
              >
                {tp("itemMemberPrices.edit")}
                <ChevronRight size={15} aria-hidden />
              </button>
            )}
          </div>
        ))}

        {saveError && (
          <p role="alert" className="mt-3 text-[13px]" style={{ color: "#b42318" }}>{saveError}</p>
        )}
      </div>
    </SharedModalShell>
  );
}
