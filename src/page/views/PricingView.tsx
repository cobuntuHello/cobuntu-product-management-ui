"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgePercent, ChevronRight, Layers } from "lucide-react";
import { DiscountCodesSection, PricingSectionHeading } from "@cobuntu/management-ui-shared";
import { PriceEditModal } from "../../components/PriceEditModal";
import {
  getSymbol,
  toDisplay,
  loadDonationFromProduct,
  buildDonationBody,
} from "../../components/PriceEditModal/helpers";
import { DonationsHeading, DonationsSection } from "../../components/PriceEditModal/DonationsSection";
import type { DonationDraft } from "../../components/PriceEditModal/types";
import { useProductManagementConfig, useJsonHeaders } from "../../config";
import { useCan } from "../../lib/manageAccess";
import type { MemberPricingScope } from "../../components/MemberPricingSection";
import type { CommunitySegment } from "../../components/PriceEditModal/member-pricing";
import { ItemMemberPricesModal, type ItemPricesTier } from "../../components/ItemMemberPricesModal";
import {
  inheritedAmountOffCheck,
  itemMemberPricingSummary,
  loadItemMemberPricing,
  saveItemMemberPricing,
  type InheritedAmountOffCheck,
  type ItemMemberPrice,
} from "../../components/itemMemberPricing";

import { useProductT, getProductT } from "../../i18n/productCopy";
import { MemberPriceError, MemberPriceWarning } from "../../components/MemberPriceList";
/**
 * PRICING TAB — the variant list, as the create wizard shows it.
 *
 * Variants were reachable from Details through one small "price" control on the
 * product card, which opened PriceEditModal on its Level 1 list: a column of
 * compact rows. The create wizard had already moved past that to a full-width
 * card per variant — name, price, and a fact strip showing what lives inside —
 * with the whole card as the tap target into that variant's editor.
 *
 * So a seller met two different models for the same object depending on whether
 * the product existed yet, and the worse one was the one they returned to for
 * the rest of its life. This is the wizard's pattern, on the manage page.
 *
 * The event package got the same tab first (cobuntu-event-management-ui#187).
 * This is deliberately its sibling rather than a shared component: the two
 * fact strips differ because the objects differ (tickets have capacity and a
 * sign-up form; variants have files, a licence and a physical shape), and the
 * two packages are versioned independently, so sharing it would couple their
 * release cycles for the sake of ~40 lines of markup.
 *
 * COURSES COME THROUGH HERE TOO. A course is a product with
 * productType: COURSE — @cobuntu/course-management-ui owns only the curriculum
 * builder, while the form and this manage page come from this package. So this
 * one view serves products and courses, and `productType` is forwarded to the
 * modal so it keeps whatever type-specific behaviour it already has.
 *
 * WHAT DIFFERS FROM THE WIZARD, AND HAS TO
 *
 * The wizard runs PriceEditModal in `draftMode`: no fetches, no writes, the
 * parent owns the drafts until the create payload posts. Here the product
 * exists, so the modal runs in its normal mode and each Save is a real write.
 * The pixels match; the data flow is inverted.
 *
 * `openTierLocalId` is what lands the card on that variant's editor instead of
 * the list. It already existed for the wizard and works unchanged outside
 * draftMode, because saved tiers reuse their backend id as `localId`
 * (PriceEditModal:305).
 *
 * The facts come from `product.tiers`, which the page already holds, so this
 * view carries no loading state of its own. That bounds what it can report:
 * file counts and attribute counts live on the modal's own richer fetch, not
 * in this payload, so they are not claimed here rather than being rendered as
 * a confident "None".
 */

export interface PricingViewProps {
  product: any;
  communityTag: string;
  productId: string;
  /** Where the PUBLIC page lives ("/learning/" for a course), for a code's share link. Defaults to the marketplace. */
  publicUrlBase?: string;
  /** Refetch after a write so the cards reflect what was saved. */
  onUpdate: () => void;
  showToast: (msg: string) => void;
  /** Community-owned products, or a seller's product listed in this community. */
  showMemberPricing?: boolean;
  /** See PriceEditModal's memberPricingScope. */
  memberPricingScope?: MemberPricingScope;
}

/** One fact-strip cell, matching the wizard's. */
function Fact({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <div className="flex-1 min-w-[110px] px-4 py-2.5 border-r border-zinc-100 last:border-r-0">
      <p className="text-[12.5px] font-medium text-zinc-400">{k}</p>
      <p
        className="text-[13px] font-medium mt-0.5 tabular-nums"
        style={{ color: color ?? "#27272a" }}
      >
        {v}
      </p>
    </div>
  );
}

/**
 * The price line, mirroring the wizard's variantPriceLabel but reading the
 * SAVED shape: pay-what-you-want, then a recurring suffix, then free.
 *
 * Prices arrive in the SMALLEST UNIT. toDisplay is the same conversion the
 * modal applies when it loads these rows, so the card and the editor cannot
 * disagree — reading the raw column renders 2500 as "2500.00" instead of
 * "25.00", which is a hundredfold error on the one number a seller checks and
 * looks perfectly fine on screen.
 */
function priceLabel(t: any): string {
  const cur = t?.products?.currency || "EUR";
  if (t?.priceMode === "pwyw") return getProductT("marketplaceUi.productUi")("common.payWhatYouWant");
  const minor = Number(t?.products?.price ?? 0);
  // Zero shows as an amount in the item's currency (€0.00), never "Free".
  const amount = Number.isFinite(minor) && minor > 0 ? minor : 0;
  const base = `${getSymbol(cur)}${toDisplay(amount, cur).toFixed(2)}`;
  return t?.products?.isRecurring
    ? `${base}/${t.products.recurringInterval === "yearly" ? "yr" : "mo"}`
    : base;
}

export function PricingView({
  product,
  communityTag,
  productId,
  publicUrlBase = "/marketplace/",
  onUpdate,
  showToast,
  showMemberPricing,
  memberPricingScope,
}: PricingViewProps) {
  const tp = useProductT("marketplaceUi.productUi");
  /** A tier id, "__new__", or null. */
  const [editingTier, setEditingTier] = useState<string | null>(null);

  /*
   * READ-ONLY GATE.
   *
   * A community leader whose community merely CARRIES someone else's product
   * is not its seller and must not reprice it. The cards stay visible — what a
   * product costs is not a secret from the leader listing it — but every
   * opener is blocked and the Add affordance is withheld, rather than opening
   * an editor whose Save the API would refuse.
   */
  const canEdit = useCan("pricing");
  const openTier = (key: string) => {
    if (!canEdit) return;
    setEditingTier(key);
  };

  /*
   * DONATIONS — the "whole listing" sidecar, as the wizard shows it.
   *
   * The wizard's pricing step is variants AND donations: DonationsField sits
   * directly under the variant list. This tab shipped with the variant half
   * only, which made it a near-copy of that step rather than the same one.
   *
   * On the manage page the editor already existed, but inside
   * PriceEditModal's Level 1 list -- the surface these cards deliberately
   * skip. So it stayed reachable (Details -> the small price control) and was
   * missing from the tab that is now its natural home.
   *
   * Independent of variants, and saved independently through its own
   * PUT /donations, which is what the modal does. `donationDirty` keeps an
   * untouched visit from issuing a write -- and from sending a cleared config
   * for a seller who only came to look.
   */
  const { apiBaseUrl } = useProductManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const [donation, setDonation] = useState<DonationDraft>(() => loadDonationFromProduct(product));
  const [donationDirty, setDonationDirty] = useState(false);
  const [savingDonation, setSavingDonation] = useState(false);

  const updateDonation = (patch: Partial<DonationDraft>) => {
    if (!canEdit) return;
    setDonationDirty(true);
    setDonation((d) => ({ ...d, ...patch }));
  };

  const saveDonation = async () => {
    if (!canEdit || !donationDirty || savingDonation) return;
    setSavingDonation(true);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/donations`,
        {
          method: "PUT",
          headers: jsonHeaders(),
          body: JSON.stringify(buildDonationBody(donation, tiers[0]?.products?.currency || "EUR")),
        },
      );
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || "Failed to save donation settings");
      }
      setDonationDirty(false);
      showToast(tp("pricingView.donationsUpdated"));
      onUpdate();
    } catch (e: any) {
      showToast(e?.message || tp("pricingView.failedToSaveDonationSettings"));
    } finally {
      setSavingDonation(false);
    }
  };

  const tiers: any[] = Array.isArray(product?.tiers) ? product.tiers : [];
  const productType: string = product?.productType || "DIGITAL";
  const isPhysical = productType === "PHYSICAL";
  const currency: string = tiers[0]?.products?.currency || product?.currency || "EUR";

  /*
   * MEMBER PRICES FOR THE WHOLE PRODUCT (T-448).
   *
   * One set, inherited by every paid variant that has not chosen its own, now
   * and later. Read and written through the item route
   * (/products/:productId/member-pricing; a course is a product). The window
   * saves on its own Save, like donations above, because it belongs to the
   * product rather than to any variant.
   */
  const scope: MemberPricingScope = memberPricingScope ?? "community";
  const memberPricesOn = !!showMemberPricing && canEdit;
  const [segments, setSegments] = useState<CommunitySegment[]>([]);
  const [itemPrices, setItemPrices] = useState<ItemMemberPrice[]>([]);
  const [itemPricesLoading, setItemPricesLoading] = useState(false);
  const [itemPricesError, setItemPricesError] = useState<string | null>(null);
  const [itemPricesOpen, setItemPricesOpen] = useState(false);
  const endpoint = { apiBaseUrl, communityTag, productId, headers: () => jsonHeaders() };
  const reloadItemPrices = useCallback(async () => {
    setItemPricesLoading(true);
    setItemPricesError(null);
    try {
      setItemPrices(await loadItemMemberPricing({ apiBaseUrl, communityTag, productId, headers: () => jsonHeaders() }));
    } catch (e: any) {
      setItemPricesError(e?.message || tp("itemMemberPrices.loadFailed"));
    } finally {
      setItemPricesLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBaseUrl, communityTag, productId]);
  useEffect(() => {
    if (!memberPricesOn) return;
    let cancelled = false;
    // The same tier lists the variant editor reads (see PriceEditModal).
    const path = scope === "seller" ? "member-pricing/segments" : "member-pricing/segments?scope=community";
    fetch(`${apiBaseUrl}/api/communities/${communityTag}/${path}`, { headers: jsonHeaders() })
      .then(async (r) => (r.ok ? r.json() : []))
      .then((d) => { if (!cancelled) setSegments(Array.isArray(d) ? d : []); })
      .catch(() => { if (!cancelled) setSegments([]); });
    void reloadItemPrices();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberPricesOn, scope, apiBaseUrl, communityTag, productId]);

  // The variants as the window reads them: price in display units, as the editor holds it.
  const pricedTiers: ItemPricesTier[] = tiers.map((t: any): ItemPricesTier => {
    const cur = t?.products?.currency || currency;
    const minor = Number(t?.products?.price ?? 0);
    return {
      key: t.id,
      name: t?.name ?? "",
      price: minor > 0 ? String(toDisplay(minor, cur)) : "0",
      currency: cur,
      memberPricingSource: t?.memberPricingSource === "OWN" ? "OWN" : "ITEM",
    };
  });
  const anyPaid = pricedTiers.some((t) => parseFloat(t.price) > 0);
  // The product's amount off against this variant's price (added or re-priced
  // after it was set): exactly the price makes it free for those members (a
  // warning); more than the price is an error the backend refuses, and the
  // variant editor's Save refuses it until it is fixed.
  const amountOff = (tierId: string): InheritedAmountOffCheck => {
    const pt = pricedTiers.find((x) => x.key === tierId);
    return memberPricesOn && segments.length > 0 && pt
      ? inheritedAmountOffCheck(itemPrices, segments, pt, tp)
      : { free: [], errors: [], rowErrors: [] };
  };
  const itemSummary = itemMemberPricingSummary(itemPrices, segments, currency, tp);
  const saveItemPrices = async (next: ItemMemberPrice[]) => {
    const { sentForReview } = await saveItemMemberPricing(endpoint, itemPrices, next);
    showToast(sentForReview ? tp("itemMemberPrices.savedForReview") : tp("itemMemberPrices.saved"));
    setItemPricesOpen(false);
    await reloadItemPrices();
    onUpdate();
  };

  const close = () => setEditingTier(null);
  const saved = () => {
    setEditingTier(null);
    onUpdate();
  };

  return (
    <div className="space-y-6">
      {/* No card around these sections.
          The variant cards are the objects on this page; wrapping them in
          another bordered surface nested a card inside a card and made the
          real ones read as list rows rather than as the things you open. */}
      <div>
        {/* The one heading style every Pricing section shares (approved redesign, 2026-11-16). */}
        <PricingSectionHeading
          title={tp("pricingView.variants")}
          description={tp("pricingView.eachVariantIsAVersion", { kind: isPhysical ? "physical" : "digital" })}
        />

        {tiers.length > 0 && (
          <div className="space-y-2 mb-3">
            {tiers.map((t: any) => {
              const cap = t?.capacity != null ? Number(t.capacity) : null;
              // `tier_forms` is the relation, `formId` the denormalised column.
              // Either means a form is linked.
              const hasForm = (t?.tier_forms && t.tier_forms.length > 0) || !!t?.formId;
              const published = !!t?.publishedAt;

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openTier(t.id)}
                  className="group w-full text-left rounded-xl bg-white border border-zinc-100 hover:bg-zinc-50 hover:border-zinc-200 transition-all duration-150 cursor-pointer overflow-hidden"
                >
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-zinc-200 text-zinc-600">
                      <Layers className="h-3.5 w-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-zinc-800 truncate">
                        {t?.name?.trim() || tp("common.unnamedVariant")}
                      </p>
                      <p className="text-[12px] text-zinc-400 mt-0.5 truncate">
                        {priceLabel(t)}
                        {memberPricesOn && segments.length > 0 && Number(t?.products?.price ?? 0) > 0
                          && t?.memberPricingSource === "OWN"
                          ? ` · ${tp("itemMemberPrices.ownRowSub")}` : ""}
                      </p>
                      {amountOff(t.id).rowErrors.map((line) => (
                        <MemberPriceError key={line} row testId="pricing-variant-over-price-error">{line}</MemberPriceError>
                      ))}
                      {amountOff(t.id).free.map((name) => (
                        // Blocks nothing, so amber (MemberPriceWarning), never the red error (T-448).
                        <MemberPriceWarning key={name} row testId="pricing-variant-free-warning">
                          {tp("itemMemberPrices.wouldBeFreeRow", { name })}
                        </MemberPriceWarning>
                      ))}
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
                  </div>
                  {/* Curated-always, as in the wizard: the knobs a seller should
                      discover show even when unset. Licence is digital-only --
                      "Licence: Not set" on a boxed item would mislead rather
                      than teach. */}
                  <div className="flex flex-wrap border-t border-zinc-100">
                    {/* 0 is a real cap (sold out), only null is unlimited (T-449). */}
                    <Fact k="Capacity" v={cap != null && Number.isFinite(cap) ? String(cap) : tp("common.unlimited")} />
                    {!isPhysical && (
                      <Fact
                        k="Licence"
                        v={t?.licenseTerms && String(t.licenseTerms).trim() ? tp("common.set") : tp("common.notSet")}
                      />
                    )}
                    <Fact k="Sign-up form" v={hasForm ? tp("common.linked") : tp("common.notSet")} />
                    <Fact
                      k="Status"
                      v={published ? tp("common.published") : tp("common.draft")}
                      color={published ? "#15803d" : "#a16207"}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {canEdit && (
          /* Same dashed affordance and brand-tinted hover as the wizard. Inline
             handlers rather than Tailwind variants because the brand colour is
             a CSS custom property set per community, which arbitrary variants
             cannot read at build time. */
          <button
            type="button"
            onClick={() => openTier("__new__")}
            onMouseEnter={(e) => {
              const b = "var(--brand-color, #b8336a)";
              e.currentTarget.style.color = b;
              e.currentTarget.style.borderColor =
                "color-mix(in srgb, var(--brand-color, #b8336a) 35%, transparent)";
              e.currentTarget.style.background =
                "color-mix(in srgb, var(--brand-color, #b8336a) 6%, transparent)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = "";
              e.currentTarget.style.borderColor = "";
              e.currentTarget.style.background = "";
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium text-zinc-500 border border-dashed border-zinc-200 rounded-xl cursor-pointer transition-all duration-150"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            {tp("common.addVariant")}
          </button>
        )}
      </div>

      {memberPricesOn && segments.length > 0 && (
        <div>
          <PricingSectionHeading title={tp("itemMemberPrices.rowTitle")} description={tp("itemMemberPrices.manageHint")} />
          <button
            type="button"
            onClick={() => anyPaid && setItemPricesOpen(true)}
            disabled={!anyPaid}
            data-testid="manage-member-prices-row"
            className="group w-full flex items-center gap-3 px-4 py-3 text-left rounded-xl bg-white border border-zinc-100 enabled:hover:bg-zinc-50 enabled:hover:border-zinc-200 enabled:cursor-pointer transition-all duration-150 disabled:opacity-60 min-h-[44px]"
          >
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={anyPaid ? { background: "#fef3c7", color: "#b45309" } : { background: "#f4f4f5", color: "#a1a1aa" }}
            >
              <BadgePercent className="h-4 w-4" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[14px] font-semibold text-zinc-800">{tp("itemMemberPrices.rowTitle")}</span>
              <span className="block text-[12px] text-zinc-500 mt-0.5 truncate">
                {!anyPaid ? tp("itemMemberPrices.rowNeedsPaid") : itemSummary ?? tp("itemMemberPrices.rowOff")}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300" />
          </button>
        </div>
      )}

      {/*
        * Title OUTSIDE the card, same placement as "Variants" above — a
        * SectionCard title renders inside its own bordered header row,
        * which reads as the card's OWN heading rather than this page's
        * section heading sitting consistently above each block the way
        * "Variants" already does.
        */}
      {/* "Donations" once: the heading carries the title and the explainer. */}
      <div className="-mb-2">
        <DonationsHeading />
      </div>

      {/*
        * DonationsSection ships as body-only (no outer card) precisely so it
        * can drop into different chrome — the create wizard's modal via
        * DonationsField, and this bordered card here. Unlike the variant
        * list above, donations is ONE settings block, not a list of
        * card-like objects, so there's no card-in-a-card problem to avoid.
        */}
      {/* A plain settings row between two hairlines, not a card (approved redesign). */}
      <div className="border-y border-zinc-200 py-4">
        <DonationsSection
          donation={donation}
          onUpdate={updateDonation}
          defaultCurrency={tiers[0]?.products?.currency || "EUR"}
        />
        {/* Its own Save: donations persist through their own endpoint, not
            with the variants. Shown only once something changed, so a host who
            came to look cannot write a cleared config. */}
        {canEdit && donationDirty && (
          <div className="flex justify-end pt-3">
            <button
              type="button"
              onClick={saveDonation}
              disabled={savingDonation}
              className="px-4 py-2 text-[13px] font-medium rounded-lg bg-zinc-900 text-white cursor-pointer disabled:opacity-40"
            >
              {savingDonation ? tp("common.saving") : tp("pricingView.saveDonations")}
            </button>
          </div>
        )}
      </div>

      {/*
        * Discount codes (backend docs/features/discount-codes.md, Phase 3).
        * The card loads its own codes and renders nothing where codes are off
        * for this community, so it needs only the endpoint. For editors only:
        * codes are the seller's, not something a viewer reads.
        */}
      {canEdit && (
        <DiscountCodesSection
          endpoint={{ apiBaseUrl, communityTag, item: { kind: "product", id: productId }, headers: () => jsonHeaders() }}
          itemName={product?.name ?? ""}
          // Each tier's currency: an amount off is in the currency of the tiers it covers.
          tiers={tiers.map((t: any) => ({ id: t.id, name: t.name, currency: t.products?.currency || product?.currency || undefined }))}
          currency={tiers[0]?.products?.currency || product?.currency || "EUR"}
          tierNoun="variant"
          // A saved code's share link (?code=, T-368): the same public page
          // the Details tab's copy-link points at.
          itemUrl={`https://${communityTag}.cobuntu.com${publicUrlBase}${encodeURIComponent(product?.id ?? productId)}`}
        />
      )}

      {itemPricesOpen && (
        <ItemMemberPricesModal
          segments={segments}
          value={itemPrices}
          currency={currency}
          tiers={pricedTiers}
          scope={scope}
          loading={itemPricesLoading}
          loadError={itemPricesError}
          onSave={saveItemPrices}
          onClose={() => setItemPricesOpen(false)}
          onEditTier={(id) => { setItemPricesOpen(false); openTier(id); }}
        />
      )}

      {editingTier && (
        <PriceEditModal
          product={product}
          productId={productId}
          communityTag={communityTag}
          onClose={close}
          onSaved={saved}
          showToast={showToast}
          productType={productType as any}
          /* Straight to the variant's editor, skipping the modal's own list --
             the list is this page now. "__new__" appends a blank variant and
             opens it, which is what the wizard's Add does. */
          openTierLocalId={editingTier === "__new__" ? undefined : editingTier}
          openNewTier={editingTier === "__new__"}
          showMemberPricing={showMemberPricing}
          memberPricingScope={memberPricingScope}
        />
      )}
    </div>
  );
}
