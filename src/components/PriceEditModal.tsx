"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardList, Copy, Package, Plus, Wallet, X } from "lucide-react";
import { ModalHeading } from "../ui/modal-heading";
import { ModalShell as SharedModalShell, useV2Window } from "@cobuntu/management-ui-shared";
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, arrayMove,
} from "@dnd-kit/sortable";
import { ModalShell } from "../ui/modal-shell";
import { VariantDeleteButton, VariantDeleteConfirm } from "./PriceEditModal/VariantDeleteControls";
import { useProductManagementConfig, useJsonHeaders } from "../config";
// NOTE: `useStripeStatus` (the HOOK) is deliberately NOT imported here. See
// the long comment at the old gate site below for why editing a price is the
// wrong moment to check a payment account — the hook fires on MOUNT, which is
// exactly the old gate's first bug. `fetchStripeStatus` (the plain async
// function) IS used, from the new SAVE-time gate further down, which re-runs
// the check on every Save rather than once when the modal opens.
import { fetchStripeStatus, type StripeOwnerType } from "../lib/useStripeStatus";
import { MemberPricingScopeContext, type MemberPricingScope } from "./MemberPricingSection";
import {
  buildRowsFromOverrides,
  buildUpsertBody,
  findFirstValidationError,
  resetRowsBaseline,
  rowIsDirty,
  type CommunitySegment,
  type MemberPricingRow,
  type MemberPricingTierState,
} from "./PriceEditModal/member-pricing";
import {
  type DonationDraft,
  type DraftTier,
  type Tier,
  type VatOptions,
} from "./PriceEditModal/types";
import {
  blankTier,
  normalizeDraftTier,
  buildDonationBody,
  buildTierBody,
  fromSmallestUnit,
  isTierLocked,
  loadDonationFromProduct,
  nonEmptyForm,
  tierFormMode,
  toDisplay,
  validateDonation,
  validateTier,
  type SignupForm,
} from "./PriceEditModal/helpers";
import { SharedStockCard } from "./PriceEditModal/SharedStockCard";
import { ProductFormRow, ProductFormView, productFormCoverage } from "./PriceEditModal/ProductFormSection";
import { SortableTierRow } from "./PriceEditModal/TierRow";
import { StepFade } from "./PriceEditModal/_primitives";
import { VariantEditView } from "./PriceEditModal/VariantEditView";
import { StepView } from "./PriceEditModal/StepView";
import { ItemMemberPricesModal } from "./ItemMemberPricesModal";
import {
  firstInheritedOverPriceError,
  inheritedAmountOffCheck,
  inheritedPricesLine,
  itemMemberPricingSummary,
  ownRowsFirstError,
  loadItemMemberPricing,
  saveItemMemberPricing,
  saveTierMemberPricingSource,
  tierMemberPricingSource,
  type InheritedAmountOffCheck,
  type ItemMemberPrice,
} from "./itemMemberPricing";
import { variantTakesMemberPricing } from "./memberPricesRow";
import { STEP_TITLES, STEP_SUBTITLES } from "./PriceEditModal/steps";
import { FooterSlotContext } from "./PriceEditModal/footer-slot";
import { DonationsSection } from "./PriceEditModal/DonationsSection";
import { useProductT, getProductT } from "../i18n/productCopy";
// Backwards-compat export — the original module exported CURRENCIES
// directly. The constant lives on the new types module now; re-export
// it here so admin/community-app call sites importing from
// "@cobuntu/product-management-ui" don't break.
export { CURRENCIES } from "./PriceEditModal/types";

/**
 * Single source of truth for marketplace product pricing.
 *
 * Canonical for both `cobuntu-admin` (community-leader-facing) and
 * `cobuntu-community-app` (seller-facing /marketplace/[sku]/manage).
 *
 * Features:
 *   - Multi-tier pricing with capacity per tier
 *   - PWYW (pay-what-you-want) per tier with optional minimum
 *   - Recurring (subscription) tiers with weekly/monthly/yearly intervals
 *   - Installment plans (4-field: total / count / interval / access months)
 *   - Donations sidecar (separately persisted) — suggested amounts or PWYW
 *
 * UI is the redesigned three-level navigation shared with the events
 * package: Level 1 tier list → Level 2 per-tier hub → Level 3 focused
 * step. The single modal header owns the breadcrumb + ONE title + ONE
 * subtitle; steps render body-only. The footer is the modal's single
 * action bar (a `display:contents` slot lets a step portal its own
 * primary actions in, e.g. the form builder's "+ Question").
 *
 * Unlike events, products do NOT have a notify-attendees prompt (no
 * "attendees" concept) — saves go straight through.
 *
 * Per-tier publish/draft toggle (Level 2 footer) is at parity with the
 * events redesign. The product tier route persists publishedAt + the
 * auto-schedule window (salesStartAt/salesEndAt/autoScheduleEnabled) — wired
 * by the product-tier scheduling track; the PUT is no longer a no-op.
 */

// Currency table, currency conversion helpers, and the Tier /
// DraftTier / DonationDraft shapes live in ./PriceEditModal/types.ts +
// ./PriceEditModal/helpers.ts. Imported above. The standalone helper
// tests exercise them in isolation — see
// src/__tests__/PriceEditModal.helpers.test.ts.

export interface PriceEditModalProps {
  product: any;
  communityTag: string;
  productId: string;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
  /**
   * Optional. If provided, renders a "Manage details →" link inside the
   * modal pointing at the consumer app's tier-details page. The admin app
   * uses `/${tag}/marketplace/${productId}/tiers`; the community-app's URL
   * differs. If omitted, the link is hidden.
   */
  manageDetailsUrl?: string;
  /**
   * When true, the MemberPricingSection is rendered inside each tier
   * card's expanded body — letting community admins configure per-
   * segment discount overrides for this tier. Community-only feature;
   * admin app passes true (admin only edits community-owned products),
   * community-app `/manage` omits / passes false (user-owned products
   * don't get the section).
   *
   * Default: false. On the MANAGE page the section requires saved-tier ids —
   * rows are hidden for unsaved drafts (no `id`). In draftMode (create wizard)
   * the rows are editable anyway and ride the create payload; they're keyed by
   * localId there. ProductForm forwards its own showMemberPricing here.
   */
  showMemberPricing?: boolean;
  /**
   * Whose member prices these are (2026-11-09, user-owned member pricing):
   *
   *   "community" (default): a community-owned item; the leaders' segment
   *               list (GET /segments, COMMUNITY_MANAGE_TIERS), prices apply
   *               directly. Unchanged.
   *   "seller":   the seller's own product or course, priced for the members
   *               of `communityTag`, the community it is listed or created in.
   *               Tiers come from GET /member-pricing/segments (that
   *               community's public tiers; a member gets 403 on the leaders'
   *               list). The prices apply once the community approves the
   *               listing, and a change to a live listing sends it back for
   *               review, which the save reports in its toast.
   *
   * Backend: docs/features/user-owned-member-pricing.md in the backend repo.
   */
  memberPricingScope?: MemberPricingScope;
  /**
   * Draft mode — no fetches on mount, no backend writes on Save. Used by
   * the create-product flow where the product doesn't exist yet, so the
   * parent (ProductForm) owns the draft state and posts it as part of the
   * create-product payload. Mirrors the event package exactly.
   *
   * In draftMode:
   *   - No GET /tiers (initialDraftTiers seeds drafts instead)
   *   - No GET /stripe status (gate happens at the parent's submit time)
   *   - Community segments ARE fetched when showMemberPricing is on
   *     (segments predate the product), so member pricing is editable on a
   *     tier with no id; its rows are keyed by localId and folded into each
   *     draft's draftMemberPricing on Save (they ride the create payload,
   *     mirroring how the registration form does)
   *   - On Save: validate locally, then call onDraftCommit instead of
   *     POSTing
   */
  draftMode?: boolean;
  /** Initial drafts (from parent's form state). draftMode only. */
  initialDraftTiers?: DraftTier[];
  /** Initial donation (from parent's form state). draftMode only. */
  initialDraftDonation?: DonationDraft;
  /** Called on Save in draftMode. Parent persists the result in its own
   *  form state. Modal then closes via onSaved. */
  onDraftCommit?: (payload: { tiers: DraftTier[]; donation: DonationDraft; sharedForm?: SignupForm | null; stockLimit?: string }) => void;
  /**
   * draftMode only: the units / seats every variant shares, as the create wizard
   * holds them (T-442; "" = none). Present shows the shared-limit card while
   * creating and returns the value through onDraftCommit; absent hides it (v1).
   */
  initialDraftStockLimit?: string;
  /**
   * draftMode only: the product's own sign-up form as the create wizard holds
   * it (T-421; null = none yet). Present turns the product form on while
   * creating; absent keeps every form per variant (v1, Embed).
   */
  initialDraftSharedForm?: SignupForm | null;
  /** Open straight on the product's own sign-up form (the form's row). */
  openProductForm?: boolean;
  /**
   * Open the modal straight on a tier's EDIT screen (Level 2), skipping the
   * list — the tier list now lives inline in the form. Pass the tapped tier's
   * localId (edit) or a freshly-appended blank tier's localId (add). When set,
   * backing out of Level 2 closes the modal instead of returning to the list.
   */
  openTierLocalId?: string;
  /**
   * Open the modal on a BRAND NEW variant's edit screen (Level 2), skipping
   * the list -- the add-a-variant counterpart to `openTierLocalId`.
   *
   * The create wizard does this itself: it appends a blank variant to its own
   * draft state and hands the new localId to `openTierLocalId`. A manage page
   * cannot, because outside draftMode the drafts live in here and are seeded
   * from the server after mount, so there is no id for the caller to pass.
   * Without this, the manage page's "Add" would have to open the Level 1 list
   * -- the surface the inline card list exists to replace.
   *
   * Appends one blank variant and jumps to it, once, after loading settles.
   * Save POSTs it like any other new variant; backing out discards it, since
   * an untouched blank was never persisted.
   */
  openNewTier?: boolean;
  /**
   * With `openTierLocalId`: open that variant's editor scrolled to its Member
   * pricing section instead of the top. The create wizard's "Member prices"
   * row uses it; the section sits below files, links, licence, attributes,
   * price and billing mode, which is where sellers never found it.
   */
  focusMemberPricing?: boolean;
  /**
   * Product shape — selects the variant editor's shape-specific core
   * (feat/product-variants-editor). PHYSICAL → condition / parcel / stock;
   * anything else (DIGITAL, COURSE) → files / links / licence / downloads.
   * Defaults to DIGITAL so existing callers are unchanged.
   */
  productType?: "DIGITAL" | "PHYSICAL" | "COURSE";
  /**
   * Who the save-time Stripe gate (below) checks. "community" (default,
   * byte-identical to before this gate existed) checks the community's own
   * account; "personal" checks the SELLER's own account instead, for a
   * member/personal-owned listing. Mirrors ProductForm's `ownership` prop —
   * not read in draftMode, where no network check runs at all (see the gate's
   * own comment for why).
   */
  ownerType?: StripeOwnerType;
  /**
   * draftMode only (T-448): the product's member prices as the create form
   * holds them. A variant on "The product's member prices" shows what its
   * members pay under these; editing them from the variant editor hands the
   * new set to onItemMemberPricingChange. On the manage page the modal reads
   * and writes them itself through the item route.
   */
  itemMemberPricing?: ItemMemberPrice[];
  onItemMemberPricingChange?: (next: ItemMemberPrice[]) => void;
}

/**
 * Reads the backend's save-time Stripe gate (shipping separately, in
 * parallel, in the backend monorepo) off an error response, so a rejected
 * save shows a clear "connect Stripe" message instead of a generic one.
 *
 * Checks the `code` field specifically rather than shape-matching the whole
 * body — the exact response shape (`{ code, ownerType, ownerId }`) can't be
 * verified live from here, and `code` is the one field this can safely
 * depend on without over-fitting to details that might not land exactly as
 * described.
 */
function stripeNotConnectedMessage(e: unknown): string | null {
  if (e && typeof e === "object" && (e as { code?: unknown }).code === "STRIPE_NOT_CONNECTED") {
    return getProductT("marketplaceUi.productUi")("priceEditModal.connectStripeToReceivePayment");
  }
  return null;
}

export function PriceEditModal({ product, communityTag, productId, onClose, onSaved, showToast, manageDetailsUrl, showMemberPricing, memberPricingScope = "community", draftMode, initialDraftTiers, initialDraftDonation, initialDraftSharedForm, initialDraftStockLimit, openProductForm, onDraftCommit, openTierLocalId, openNewTier, focusMemberPricing, productType = "DIGITAL", ownerType = "community", itemMemberPricing, onItemMemberPricingChange }: PriceEditModalProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const isDigital = productType !== "PHYSICAL";
  const { apiBaseUrl, authHeaders } = useProductManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<DraftTier[]>([]);
  // Seller VAT options for this product (manage only; a product being created
  // has no id yet, so VAT is set afterwards from the manage page).
  const [vatOptions, setVatOptions] = useState<VatOptions | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  /**
   * Why the modal keeps its own error state instead of relying on showToast:
   * consumers were passing stubs. ProductForm passed `() => {}` and EventForm
   * passed a console.warn, so a failed Save was completely silent — the user
   * pressed Save, validation threw "Price required", the message went nowhere
   * and nothing on screen changed. Reported 2026-08-08 as "the Save button
   * does nothing". A modal has to be able to explain its own refusal without
   * depending on the host app wiring something up.
   */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [publishToggling, setPublishToggling] = useState(false);
  const [donation, setDonation] = useState<DonationDraft>(() => draftMode && initialDraftDonation ? initialDraftDonation : loadDonationFromProduct(product));
  const [donationDirty, setDonationDirty] = useState(false);
  // The units / seats all variants share (T-442). null = not offered here (v1,
  // or an older core): the card is hidden and nothing is saved.
  const [stock, setStock] = useState<{ value: string; taken: number } | null>(
    draftMode && initialDraftStockLimit !== undefined ? { value: initialDraftStockLimit, taken: 0 } : null,
  );
  const [stockDirty, setStockDirty] = useState(false);

  // Two-level navigation state (feat/product-variants-editor):
  //   activeTier=null    → Level 1 (variant list)
  //   activeTier=localId → the single-scroll variant editor (VariantEditView)
  // The old per-tier hub + drill-down step levels are gone — the whole editor
  // is one scroll now. State lives at the modal level so siblings, Add
  // Variant, and Donations disappear when the user opens a variant.
  const [activeTier, setActiveTier] = useState<string | null>(null);

  // The product's own sign-up form (T-421): every variant asks it unless it has
  // its own. On = offered here (the wizard passes its value, or a saved product's
  // endpoint answers); an older core 404s it and every form stays per variant.
  const [productForm, setProductForm] = useState<SignupForm | null>(draftMode ? nonEmptyForm(initialDraftSharedForm) : null);
  const [productFormOn, setProductFormOn] = useState<boolean>(!!draftMode && initialDraftSharedForm !== undefined);
  const [productFormView, setProductFormView] = useState(false);
  const sharedFormUrl = !draftMode && productId
    ? `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/shared-form`
    : null;

  // Drill-in sub-step within the variant editor. When set (alongside
  // activeTier), the modal swaps the single-scroll VariantEditView for a
  // focused sub-screen (Sales window / Registration form) rendered via
  // StepView — a screen swap inside the same modal, with the breadcrumb +
  // Back handling the return. null = the variant editor itself.
  const [activeStep, setActiveStep] = useState<"config" | "form" | null>(null);
  // The in-footer "Delete <variant>?" question (T-457). Any navigation drops it,
  // so it can never confirm against a different variant than the one it named.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  useEffect(() => { setConfirmingDelete(false); }, [activeTier, activeStep]);

  // Leaving a variant (opening another, or closing back to the list) must
  // drop any open sub-step so the next variant opens on its editor, not on a
  // stale sub-screen.
  useEffect(() => {
    setActiveStep(null);
  }, [activeTier]);

  // Opened directly on a tier from the form's inline list: jump to Level 2
  // (edit screen) once drafts have loaded, once. `openedDirect` also tells the
  // Level-2 back action to CLOSE the modal (the list lives in the form) rather
  // than pop to the in-modal list.
  const openedDirect = !!openTierLocalId || !!openNewTier || !!openProductForm;
  const jumpedRef = useRef(false);
  useEffect(() => {
    if (openTierLocalId && !loading && !jumpedRef.current) {
      jumpedRef.current = true;
      setActiveTier(openTierLocalId);
    }
  }, [openTierLocalId, loading]);

  // Same jump, for the product's own form.
  useEffect(() => {
    if (openProductForm && !loading && productFormOn && !jumpedRef.current) {
      jumpedRef.current = true;
      setProductFormView(true);
    }
  }, [openProductForm, loading, productFormOn]);

  // Same jump, for a variant that does not exist yet. Guarded by the SAME
  // jumpedRef as above so the two can never both fire, and so a re-render
  // cannot append a second blank. `drafts` is in the dep list because the
  // blank inherits the currency and position of what is already there, which
  // is only known once the load has populated it.
  useEffect(() => {
    if (!openNewTier || loading || jumpedRef.current) return;
    jumpedRef.current = true;
    const visibleCount = drafts.filter((x) => !x.deleted).length;
    const fresh = blankTier({ currency: drafts[0]?.currency || "EUR", indexHint: visibleCount + 1 });
    setDrafts((d) => [...d, fresh]);
    setActiveTier(fresh.localId);
  }, [openNewTier, loading, drafts]);

  // Footer "step actions" slot. A step that owns primary actions (the
  // form builder's "+ Question" etc.) portals its buttons into this DOM
  // node so the footer stays the modal's single action bar — no buttons
  // scattered through the body. Null until the footer mounts.
  const [footerSlot, setFooterSlot] = useState<HTMLElement | null>(null);

  // Member-pricing state — lifted out of MemberPricingSection so it
  // survives tier-card collapse / hub↔step navigation / any unmount.
  // Tied to the modal's lifetime, not the section's. Segments are
  // community-wide (fetched once); per-tier overrides live in the
  // map below keyed by tier id.
  const [memberPricingSegments, setMemberPricingSegments] = useState<CommunitySegment[]>([]);
  const [memberPricingByTier, setMemberPricingByTier] = useState<Map<string, MemberPricingTierState>>(new Map());

  /*
   * focusMemberPricing: once the variant's edit screen is up AND its Member
   * pricing section has rendered (it needs the community's tiers and the
   * variant's rows), scroll it to the top of the modal. Once per opening; the
   * effect re-runs as those arrive and stops as soon as the section is found.
   */
  const focusedMemberPricingRef = useRef(false);
  useEffect(() => {
    if (!focusMemberPricing || focusedMemberPricingRef.current) return;
    if (!activeTier || memberPricingSegments.length === 0) return;
    const timer = window.setTimeout(() => {
      const section = document.querySelector("[data-member-pricing-anchor]");
      if (section) {
        focusedMemberPricingRef.current = true;
        section.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusMemberPricing, activeTier, memberPricingSegments.length, memberPricingByTier]);

  // Key the per-tier member-pricing map by the tier's server id on the manage
  // page, but by its localId in draftMode — a draft tier has no server id yet,
  // so localId is the only stable handle to hang its rows on until create.
  const mpKey = useCallback(
    (d: DraftTier): string | undefined => (draftMode ? d.localId : d.id),
    [draftMode],
  );

  /*
   * The product's member prices (T-448). draftMode: the create form's staged
   * set (props). Manage: read from the item route; the window below writes it
   * straight away, as the event package's whole-event window does, because it
   * is a property of the product rather than of the variant being edited.
   */
  const [liveItemPrices, setLiveItemPrices] = useState<ItemMemberPrice[]>([]);
  const [itemPricesLoading, setItemPricesLoading] = useState(false);
  const [itemPricesError, setItemPricesError] = useState<string | null>(null);
  const [itemPricesOpen, setItemPricesOpen] = useState(false);
  const itemEndpoint = { apiBaseUrl, communityTag, productId, headers: () => jsonHeaders() };
  const reloadItemPrices = useCallback(async () => {
    setItemPricesLoading(true);
    setItemPricesError(null);
    try {
      setLiveItemPrices(await loadItemMemberPricing({ apiBaseUrl, communityTag, productId, headers: () => authHeaders() }));
    } catch (e: any) {
      setItemPricesError(e?.message || tp("itemMemberPrices.loadFailed"));
    } finally {
      setItemPricesLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBaseUrl, communityTag, productId]);
  useEffect(() => {
    if (draftMode || !showMemberPricing || !productId) return;
    void reloadItemPrices();
  }, [draftMode, showMemberPricing, productId, reloadItemPrices]);
  const itemPrices: ItemMemberPrice[] = draftMode ? (itemMemberPricing ?? []) : liveItemPrices;

  async function saveItemPrices(next: ItemMemberPrice[]) {
    if (draftMode) {
      onItemMemberPricingChange?.(next);
      setItemPricesOpen(false);
      return;
    }
    const { sentForReview } = await saveItemMemberPricing(itemEndpoint, liveItemPrices, next);
    showToast(sentForReview ? tp("itemMemberPrices.savedForReview") : tp("itemMemberPrices.saved"));
    setItemPricesOpen(false);
    await reloadItemPrices();
  }

  const updateMemberPricingRow = useCallback(
    (tierId: string, idx: number, patch: Partial<MemberPricingRow>) => {
      setMemberPricingByTier((prev) => {
        const tierState = prev.get(tierId);
        if (!tierState || tierState.loading || tierState.error) return prev;
        const newRows = tierState.rows.map((r, i) => (i === idx ? { ...r, ...patch } : r));
        const next = new Map(prev);
        next.set(tierId, { loading: false, error: null, rows: newRows });
        return next;
      });
    },
    [],
  );

  function updateDonation(patch: Partial<DonationDraft>) {
    setDonationDirty(true);
    setDonation(d => ({ ...d, ...patch }));
  }

  useEffect(() => {
    // Draft mode: parent owns the source of truth. No fetches; seed
    // drafts from initialDraftTiers (or a single blank tier).
    if (draftMode) {
      setDrafts(
        // normalizeDraftTier, because the parent's tiers do NOT go through the
        // field-by-field mapping the fetched path below applies. A tier built
        // from API data can arrive without licenseTerms / maxDownloads, and
        // Save's validation then threw on the first one - see the helper.
        initialDraftTiers && initialDraftTiers.length > 0
          ? initialDraftTiers.map(normalizeDraftTier)
          : [blankTier()],
      );
      setLoading(false);
      return;
    }
    (async () => {
      try {
        // A failure only hides the VAT section; it never blocks editing.
        fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/vat-options`, { headers: authHeaders() })
          .then(async (r) => setVatOptions(r.ok ? await r.json().catch(() => null) : null))
          .catch(() => setVatOptions(null));
        const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/tiers`, { headers: authHeaders() });
        const tiers: Tier[] = res.ok ? await res.json() : [];
        if (tiers.length === 0) {
          // Pre-fill with parent product's existing price if set.
          const parentPrice = product.price ? toDisplay(product.price, product.currency || "EUR") : "";
          setDrafts([{
            ...blankTier({
              currency: product.currency || "EUR",
              isRecurring: !!product.isRecurring,
              recurringInterval: product.recurringInterval || "monthly",
            }),
            price: parentPrice ? String(parentPrice) : "",
          }]);
        } else {
          // Probe each tier's form in parallel — there's no batch endpoint,
          // so we fetch /tiers/:id/form individually. 200 with a body =
          // linked, 200 with null body = no form. Mirrors the event
          // package's load flow exactly so the footer badge says the same
          // thing on both surfaces.
          // The shared limit (T-442). A failure hides the card, like the form.
          const stockJson: { stockLimit: number | null; taken: number } | null = await fetch(
            `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/stock-limit`, { headers: authHeaders() },
          ).then(async (r) => (r.ok ? await r.json().catch(() => null) : null)).catch(() => null);
          if (stockJson && typeof stockJson === "object" && "stockLimit" in stockJson) {
            setStock({ value: stockJson.stockLimit == null ? "" : String(stockJson.stockLimit), taken: stockJson.taken ?? 0 });
          }
          // The product's own form (T-421). A failure keeps every form per variant.
          const sharedJson: { formData: SignupForm | null } | null = await fetch(
            `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/shared-form`, { headers: authHeaders() },
          ).then(async (r) => (r.ok ? await r.json().catch(() => null) : null)).catch(() => null);
          if (sharedJson && typeof sharedJson === "object" && "formData" in sharedJson) {
            setProductFormOn(true);
            setProductForm(nonEmptyForm(sharedJson.formData));
          }
          const formChecks = await Promise.all(
            tiers.map(t => fetch(`${apiBaseUrl}/api/communities/${communityTag}/tiers/${t.id}/form`, { headers: authHeaders() })
              .then(async r => r.ok ? await r.json().catch(() => null) : null)
              .catch(() => null)),
          );
          setDrafts(tiers.map((t, i) => {
            const fields = formChecks[i]?.formData?.fields || formChecks[i]?.fields || [];
            return {
              // Saved tiers reuse their backend id as the dnd key. Stable
              // across renders + survives reorder (unlike array index).
              localId: t.id,
              id: t.id,
              name: t.name,
              description: t.description ?? "",
              licenseTerms: t.licenseTerms ?? "",
              maxDownloads: t.maxDownloads != null ? String(t.maxDownloads) : "",
              // Pay what you want with no suggestion is stored as 0: show it
              // as the blank "No suggestion" it was, not as a suggested 0.
              price: t.priceMode === "pwyw" && !t.products.price ? "" : String(toDisplay(t.products.price, t.products.currency)),
              currency: t.products.currency,
              capacity: t.capacity != null ? String(t.capacity) : "",
              isRecurring: !!t.products.isRecurring,
              recurringInterval: t.products.recurringInterval || "monthly",
              priceMode: t.priceMode === "pwyw" ? "pwyw" : "fixed",
              pwywMin: t.pwywMinAmount != null ? fromSmallestUnit(t.pwywMinAmount, t.products.currency) : "",
              salesCount: typeof t.salesCount === "number" ? t.salesCount : 0,
              // T-448: where its member prices come from, as saved. Absent
              // (an API from before T-448) stays absent, so Save never writes it.
              ...((t as any).memberPricingSource === "OWN" || (t as any).memberPricingSource === "ITEM"
                ? { memberPricingSource: (t as any).memberPricingSource, savedMemberPricingSource: (t as any).memberPricingSource }
                : {}),
              installmentEnabled: t.products.installmentTotalPrice != null,
              installmentTotal: t.products.installmentTotalPrice != null ? fromSmallestUnit(t.products.installmentTotalPrice, t.products.currency) : "",
              installmentCount: t.products.installmentCount != null ? String(t.products.installmentCount) : "",
              installmentInterval: t.products.installmentIntervalMonths != null ? String(t.products.installmentIntervalMonths) : "1",
              installmentAccessMonths: t.products.accessDurationMonths != null ? String(t.products.accessDurationMonths) : "",
              vatCategory: t.products.vatCategory ?? null,
              originalVatCategory: t.products.vatCategory ?? null,
              hasForm: fields.length > 0,
              formFieldCount: fields.length,
              // T-421: a copy of the product's form, or a form of its own.
              formMode: formChecks[i]?.followsShared === true || fields.length === 0 ? "shared" : "own",
              savedForm: fields.length > 0 ? { fields, stepLabels: formChecks[i]?.formData?.stepLabels || [] } : null,
              expanded: false,
              // Publish + auto-schedule. Saved tiers preserve their existing
              // publishedAt timestamp so unrelated edits don't overwrite the
              // original publish moment. Window bounds map straight to the
              // datetime-local-compatible ISO strings. The product tier
              // backend currently ignores these (BE track pending), so the
              // fallbacks keep the toggles in a sane "always available"
              // default for existing rows.
              publishedAt: t.publishedAt ?? null,
              autoScheduleEnabled: !!t.autoScheduleEnabled,
              salesStartAt: t.salesStartAt ?? "",
              salesEndAt: t.salesEndAt ?? "",
              // Structured attributes: server [{key,value}] → editor {k,v}.
              attrs: (t.attributes ?? []).map((a) => ({ k: a.key, v: a.value })),
              // Physical shape fields off the backing product ("" = unset).
              condition: t.products.condition ?? "",
              parcelSize: t.products.parcelClass ?? "",
              // Per-tier deliverables (feat/per-variant-deliverables). Mapped
              // defensively: the tier-read shape for existing files/links is not
              // pinned yet, so round-trip whatever the backend returns (files as
              // {id,name,url} rows carrying no live `file`; links as URL strings)
              // and fall back to empty when absent — no crash, CREATE is the
              // priority path. See VariantEditView for the editor surface.
              files: Array.isArray((t as any).files)
                ? (t as any).files.map((f: any) => ({ id: f?.id, name: f?.name ?? f?.filename ?? "File", url: f?.url }))
                : [],
              // Backing product id + the file ids present at load, so save can
              // sync new/removed files to this variant's own product via the
              // /comprehensive endpoint (bytes can't go in the JSON tier PUT).
              productId: t.products?.id,
              originalFileIds: Array.isArray((t as any).files)
                ? (t as any).files.map((f: any) => f?.id).filter(Boolean)
                : [],
              links: Array.isArray((t as any).links)
                ? (t as any).links.map((l: any) => (typeof l === "string" ? l : l?.url)).filter(Boolean)
                : [],
            };
          }));
        }
      } catch {
        setDrafts([blankTier()]);
      } finally { setLoading(false); }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, communityTag, apiBaseUrl, product.price, product.currency, product.isRecurring, product.recurringInterval, draftMode]);

  // Fetch community segments once when the modal opens with
  // showMemberPricing on. Mirrors the events package's effect.
  useEffect(() => {
    // Runs in draftMode too: community segments exist BEFORE the product
    // does (they're community-wide), so the create wizard can offer member
    // pricing on a tier that has no id yet — the overrides ride the create
    // payload (see the draftMode branch of the seeding effect + the Save
    // fold below). Only skipped when the feature is off.
    if (!showMemberPricing) return;
    let cancelled = false;
    (async () => {
      try {
        // A seller can't read the leaders' list (COMMUNITY_MANAGE_TIERS), so
        // their tiers come from the public-tiers route. See memberPricingScope.
        // A leader's come from the same route with scope=community: the
        // leaders' `segments` list needs COMMUNITY_MANAGE_TIERS, which a leader
        // who may create and price items (MARKETPLACE_MANAGE / EVENTS_MANAGE / LEARNING_MANAGE)
        // often lacks, so the section said "No segments configured yet" to
        // them (2026-11-12).
        const path = memberPricingScope === "seller"
          ? "member-pricing/segments"
          : "member-pricing/segments?scope=community";
        const res = await fetch(
          `${apiBaseUrl}/api/communities/${communityTag}/${path}`,
          { headers: authHeaders() },
        );
        if (cancelled || !res.ok) return;
        const segments: CommunitySegment[] = await res.json();
        setMemberPricingSegments(segments);
      } catch { /* silent — sections will show "No segments yet" */ }
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMemberPricing, memberPricingScope, communityTag, apiBaseUrl, draftMode]);

  // Lazy per-tier override fetch once segments are loaded.
  useEffect(() => {
    if (!showMemberPricing || memberPricingSegments.length === 0) return;
    // Draft mode: there are no server overrides to fetch (a draft tier has no
    // id). Seed each draft's rows synchronously from the member pricing it
    // already carries locally (draftMemberPricing — the exact server-shape
    // buildRowsFromOverrides accepts), keyed by localId. Skips any draft that
    // already has a slot so re-opening a tier keeps its edited rows.
    if (draftMode) {
      setMemberPricingByTier((prev) => {
        let changed = false;
        const next = new Map(prev);
        for (const d of drafts) {
          if (d.deleted || next.has(d.localId)) continue;
          next.set(d.localId, {
            loading: false,
            error: null,
            rows: buildRowsFromOverrides(memberPricingSegments, d.draftMemberPricing ?? [], d.currency),
          });
          changed = true;
        }
        return changed ? next : prev;
      });
      return;
    }
    const savedTierIds = drafts
      .filter((d) => d.id && !d.deleted)
      .map((d) => d.id!) as string[];
    for (const tierId of savedTierIds) {
      if (memberPricingByTier.has(tierId)) continue;
      setMemberPricingByTier((prev) => {
        const next = new Map(prev);
        next.set(tierId, { loading: true, error: null, rows: [] as never[] });
        return next;
      });
      const tier = drafts.find((d) => d.id === tierId);
      const currency = tier?.currency ?? "EUR";
      (async () => {
        try {
          const res = await fetch(
            `${apiBaseUrl}/api/communities/${communityTag}/tiers/${tierId}/member-pricing`,
            { headers: authHeaders() },
          );
          const overrides: any[] = res.ok ? await res.json() : [];
          const rows = buildRowsFromOverrides(memberPricingSegments, overrides, currency);
          setMemberPricingByTier((prev) => {
            const next = new Map(prev);
            next.set(tierId, { loading: false, error: null, rows });
            return next;
          });
        } catch (e: any) {
          setMemberPricingByTier((prev) => {
            const next = new Map(prev);
            next.set(tierId, { loading: false, error: e?.message || tp("priceEditModal.failedToLoad"), rows: [] as never[] });
            return next;
          });
        }
      })();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMemberPricing, memberPricingSegments, draftMode, drafts.map((d) => d.id ?? d.localId).join(",")]);

  function updateDraft(idx: number, patch: Partial<DraftTier>) {
    setDrafts(d => d.map((t, i) => i === idx ? { ...t, ...patch } : t));
  }

  /**
   * Per-tier publish toggle for the L2 (tier-hub) footer. Publishing is a
   * top-level rollout action, so the Switch hits the backend IMMEDIATELY
   * (no Save): a saved tier PUTs { publishedAt } — an ISO string to
   * publish, null to unpublish. The draft flips optimistically and
   * reverts if the request fails. A brand-new (unsaved) tier has no id to
   * PUT against, so the toggle just stages publishedAt on the draft; it
   * persists on the tier's first save.
   *
   * Backend: ProductTierService accepts `publishedAt` (along with
   * `salesStartAt`/`salesEndAt` and `autoScheduleEnabled`) — same shape
   * as EventTierService. Wired in feat/storefront-tier-sale-state (Track
   * 2a, mid-2026-06).
   */
  async function togglePublish(idx: number) {
    const tier = drafts[idx];
    if (!tier) return;
    const prevPublishedAt = tier.publishedAt;
    const nextPublishedAt = tier.publishedAt ? null : new Date().toISOString();
    updateDraft(idx, { publishedAt: nextPublishedAt });
    if (!tier.id) return; // unsaved → persists when the tier is first saved
    setPublishToggling(true);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/tiers/${tier.id}`,
        { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ publishedAt: nextPublishedAt }) },
      );
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || "Failed to update publish state");
      }
      showToast(nextPublishedAt ? tp("priceEditModal.tierPublished") : tp("priceEditModal.tierUnpublished"));
    } catch (e: any) {
      updateDraft(idx, { publishedAt: prevPublishedAt }); // revert optimistic flip
      showToast(e.message || tp("priceEditModal.failedToUpdatePublishState"));
    } finally {
      setPublishToggling(false);
    }
  }

  function addTier() {
    const base = drafts[0];
    setDrafts(d => [
      ...d,
      blankTier({
        currency: base?.currency || "EUR",
        isRecurring: !!base?.isRecurring,
        recurringInterval: base?.recurringInterval || "monthly",
        indexHint: d.filter(x => !x.deleted).length + 1,
      }),
    ]);
  }
  function removeTier(idx: number) {
    setDrafts(d => {
      const t = d[idx];
      if (!t.id) return d.filter((_, i) => i !== idx);
      return d.map((x, i) => i === idx ? { ...x, deleted: true } : x);
    });
  }

  /**
   * Duplicate an existing (persisted) tier via the backend's
   * `copyFromTierId` shortcut. The backend clones name/price/currency/
   * recurring config under the same parent product, fresh sku, capacity
   * reset. Refreshes the local list with the new tier returned.
   */
  async function duplicateTier(idx: number) {
    const src = drafts[idx];
    if (!src?.id) {
      showToast(tp("priceEditModal.saveTheTierBeforeDuplicating"));
      return;
    }
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/tiers`,
        { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ copyFromTierId: src.id }) },
      );
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || "Failed to duplicate tier");
      }
      const newTier: Tier = await res.json();
      setDrafts(d => [...d, {
        localId: newTier.id,
        id: newTier.id,
        name: newTier.name,
        description: newTier.description ?? "",
        // Backend's cloneTier copies licenseTerms + maxDownloads across.
        licenseTerms: newTier.licenseTerms ?? "",
        maxDownloads: newTier.maxDownloads != null ? String(newTier.maxDownloads) : "",
        price: newTier.priceMode === "pwyw" && !newTier.products.price ? "" : String(toDisplay(newTier.products.price, newTier.products.currency)),
        currency: newTier.products.currency,
        capacity: newTier.capacity != null ? String(newTier.capacity) : "",
        isRecurring: !!newTier.products.isRecurring,
        recurringInterval: newTier.products.recurringInterval || "monthly",
        priceMode: newTier.priceMode === "pwyw" ? "pwyw" : "fixed",
        pwywMin: newTier.pwywMinAmount != null ? fromSmallestUnit(newTier.pwywMinAmount, newTier.products.currency) : "",
        salesCount: 0,
        // Backend's cloneTier carries the installment plan over, so
        // hydrate from the cloned response (admin's intuition is that
        // "Duplicate" gives a fully-configured copy).
        installmentEnabled: newTier.products.installmentTotalPrice != null,
        installmentTotal: newTier.products.installmentTotalPrice != null ? fromSmallestUnit(newTier.products.installmentTotalPrice, newTier.products.currency) : "",
        installmentCount: newTier.products.installmentCount != null ? String(newTier.products.installmentCount) : "",
        installmentInterval: newTier.products.installmentIntervalMonths != null ? String(newTier.products.installmentIntervalMonths) : "1",
        installmentAccessMonths: newTier.products.accessDurationMonths != null ? String(newTier.products.accessDurationMonths) : "",
        // Backend's clone doesn't carry tier_forms across — the new tier
        // starts blank. Footer renders the "Add →" state until the seller
        // builds one.
        hasForm: false,
        formFieldCount: 0,
        expanded: false,
        // Scheduling defaults for the cloned row (BE track pending).
        publishedAt: newTier.publishedAt ?? null,
        autoScheduleEnabled: !!newTier.autoScheduleEnabled,
        salesStartAt: newTier.salesStartAt ?? "",
        salesEndAt: newTier.salesEndAt ?? "",
      }]);
    } catch (e: any) {
      showToast(e.message || tp("priceEditModal.failedToDuplicateTier"));
    }
  }

  /**
   * DnD reorder. On drag-end we shuffle `drafts` locally for instant
   * feedback, then PUT /tiers/reorder with the new id order to
   * persist. Only saved tiers can be reordered server-side; unsaved
   * drafts keep their local order until they're created.
   */
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  async function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const visibleIds = drafts.filter(d => !d.deleted).map(d => d.localId);
    const oldIndex = visibleIds.indexOf(String(active.id));
    const newIndex = visibleIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const reorderedVisible = arrayMove(
      drafts.filter(d => !d.deleted),
      oldIndex, newIndex,
    );
    // Merge reordered visible drafts back with any soft-deleted ones (kept
    // out of view but still tracked so DELETE fires on save).
    const deleted = drafts.filter(d => d.deleted);
    setDrafts([...reorderedVisible, ...deleted]);

    // Persist the new order if all the reordered tiers are saved already.
    const ids = reorderedVisible.map(t => t.id).filter((id): id is string => !!id);
    if (ids.length === reorderedVisible.length) {
      try {
        await fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/tiers/reorder`, {
          method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ tierIds: ids }),
        });
      } catch { /* non-fatal — next save will retry */ }
    }
  }

  const visible = drafts.map((t, idx) => ({ ...t, _idx: idx })).filter(t => !t.deleted);
  // How the product's amount off sits on a variant (T-448): free for some
  // memberships (a warning), or more than the variant costs (an error that
  // Save refuses, as the backend does).
  const amountOffFor = (t: DraftTier): InheritedAmountOffCheck =>
    showMemberPricing && memberPricingSegments.length > 0 && variantTakesMemberPricing(t)
      ? inheritedAmountOffCheck(itemPrices, memberPricingSegments, t, tp)
      : { free: [], errors: [], rowErrors: [] };
  const freeWarningsFor = (t: DraftTier): string[] => amountOffFor(t).free;

  // Member-pricing fetches are async per saved tier. If the seller clicks
  // Save before any of them resolve, the save loop iterates an incomplete
  // map and silently omits per-tier overrides. Block Save until every
  // saved tier either has its rows loaded or has errored (errored slots
  // are skipped by the save loop, so they're safe to allow). Only matters
  // when showMemberPricing is on.
  //
  // CRITICAL: gate on `memberPricingSegments.length > 0`. When a community has
  // NO segments the per-tier fetch effect returns early (nothing to fetch), so
  // `memberPricingByTier` never populates and a saved tier's state stays
  // undefined — which read as "still loading" forever, permanently DISABLING
  // Save (clicking it did nothing, no toast). With no segments there is
  // nothing to load or commit, so it must not be pending. (A saved tier + a
  // community with no membership segments = every no-segment community could
  // not save product/event tiers.)
  const memberPricingPending = !!showMemberPricing && memberPricingSegments.length > 0 && drafts.some((d) => {
    if (!d.id || d.deleted) return false;
    const state = memberPricingByTier.get(d.id);
    return !state || state.loading;
  });

  /**
   * A variant's own rows, as Save judges them: the list's rules first (an
   * amount off above the variant's price, a row switched on with no value),
   * then the older basic checks, on EDITED rows only. A variant re-priced
   * below an amount off it already had keeps the error on that row in the
   * list, but an untouched row never blocks Save (as in the events package).
   */
  const ownMemberPricesSaveError = (rows: MemberPricingRow[], d: DraftTier): string | null =>
    ownRowsFirstError(rows, d, tp) ?? findFirstValidationError(rows.filter(rowIsDirty));

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      // Validate tiers — pure helper returns the first failure message,
      // or null when the draft is valid. Four-of-none installment rules
      // + pwyw min bounds live in helpers.ts so they're test-covered in
      // isolation (PriceEditModal.helpers.test.ts).
      for (const t of drafts.filter(x => !x.deleted)) {
        const err = validateTier(t);
        if (err) {
          // Open the tier that failed: opened straight onto another variant,
          // the failing one is not on screen and the error points at nothing
          // the seller can reach. Same fix as the events package (PBN Bug 1,
          // 2026-11-05: "Price required for Standard, but there is no
          // Standard").
          setActiveTier(t.localId);
          throw new Error(err);
        }
      }
      const donationErr = validateDonation(donation);
      if (donationErr) throw new Error(donationErr);
      // A variant's own member prices (T-448), before anything is written: an
      // amount off above the variant's price, or a row that is not a price
      // yet, refuses the whole Save with the list's own message.
      // Only rows the person edited are judged (ownMemberPricesSaveError), so
      // an old row never blocks saving something else.
      for (const d of drafts) {
        if (d.deleted || tierMemberPricingSource(d) !== "OWN") continue;
        const key = mpKey(d);
        const state = key ? memberPricingByTier.get(key) : undefined;
        if (!state || state.loading || state.error) continue;
        const err = ownMemberPricesSaveError(state.rows, d);
        if (err) {
          setActiveTier(d.localId);
          throw new Error(err);
        }
      }
      // The product's amount off above a variant that inherits it (T-448):
      // the backend refuses it, so Save does too, naming the variant.
      if (showMemberPricing && memberPricingSegments.length > 0) {
        const over = firstInheritedOverPriceError(
          drafts.filter((d) => !d.deleted && variantTakesMemberPricing(d)),
          itemPrices, memberPricingSegments, tp,
        );
        if (over) {
          setActiveTier(over.tier.localId);
          throw new Error(over.message);
        }
      }

      /*
       * ── Save-time Stripe gate (NOT draftMode) ──────────────────────────
       *
       * This is a NEW gate, scoped to avoid all three bugs the removed gate
       * had (see the "NO STRIPE GATE HERE" comment below, kept for the
       * draftMode/mount-time case it still documents):
       *
       *   1. WRONG MOMENT — fixed by living HERE, inside Save, not in an
       *      effect that runs on mount. Nothing above this point has made a
       *      network request about Stripe; a seller editing a price that
       *      isn't actually being changed to something that needs a payment
       *      account never triggers it.
       *   2. WRONG ACCOUNT — fixed by `ownerType`: a personal/member-owned
       *      listing checks the SELLER's own account (/api/users/me/stripe/
       *      status), not the community's.
       *   3. FALSE POSITIVE FROM A GENERIC 403 — fixed by only ever reading
       *      `known` from `fetchStripeStatus`'s own response, never a side
       *      effect of some OTHER request 403ing. A 403/network failure on
       *      the status check itself collapses to `known: false`, which
       *      this gate treats as "can't tell" and lets the save proceed —
       *      the backend's own listing-time check (companion change, in
       *      flight separately) is the real enforcement; this is UI-side
       *      guidance, not the source of truth, so it must never block on a
       *      guess.
       *
       * Only runs when the save actually needs a payment account — a tier
       * that charges (fixed price or PWYW) or an enabled donation — so an
       * edit to a free tier's capacity/form/license never asks about Stripe
       * at all, same as before this gate existed.
       *
       * Skipped entirely in draftMode: the create wizard's own config is a
       * zero-API stub (see ProductForm's DRAFT_CONFIG_STUB doc comment) —
       * calling a real endpoint here would violate that contract. The
       * create wizard's "Paid"/"Free with donations" preset cards already
       * gate at their own layer (ProductForm's `needsStripe` + the
       * DonationsField wrapper's guarded `onUpdate`) using the SAME
       * ownership-aware source, so draft-mode sellers are still covered.
       */
      if (!draftMode) {
        const needsPaymentAccount = drafts.some((t) =>
          !t.deleted && (t.priceMode === "pwyw" || (!!t.price && parseFloat(t.price) > 0)),
        ) || donation.enabled;
        if (needsPaymentAccount) {
          const status = await fetchStripeStatus({ apiBaseUrl, authHeaders }, { communityTag, ownerType });
          if (status.known && !status.connected) {
            throw new Error(
              "Connect Stripe before saving a priced tier or enabled donation for this listing.",
            );
          }
        }
      }

      // Draft mode: hand the validated drafts to the parent and close. No
      // backend writes — the parent (ProductForm) owns the source of truth
      // and POSTs these as part of the create-product payload. Member pricing
      // now rides that payload too (the backend accepts it inline on create),
      // so before committing we FOLD each draft's member-pricing rows into its
      // draftMemberPricing — exactly mirroring how draftForm rides create.
      if (draftMode) {
        const liveDrafts = drafts.filter((d) => !d.deleted);
        const foldedDrafts = liveDrafts.map((d) => {
          const state = memberPricingByTier.get(d.localId);
          // No slot (segments never loaded / community has none) or an errored
          // slot → nothing the user could have configured; leave the draft's
          // existing draftMemberPricing untouched.
          if (!state || state.loading || state.error) return d;
          // On the product's prices (T-448): its own rows are not sent (see
          // draftTiersToCreatePayload), so they are neither validated nor
          // folded; the draft keeps what it had for a switch back.
          if (tierMemberPricingSource(d) === "ITEM") return d;
          // Same validation the manage path runs before its network writes.
          const valErr = ownMemberPricesSaveError(state.rows, d);
          if (valErr) {
            setActiveTier(d.localId);
            throw new Error(valErr);
          }
          // Keep enabled rows (a disabled row is "no override"). Each enabled
          // row is either freshly turned on (dirty) or seeded from a prior
          // draftMemberPricing (already set) — both belong in the payload.
          // Map through the SAME buildUpsertBody the manage path uses so the
          // cents conversion + mode rules have one source of truth.
          const memberPricing = state.rows
            .filter((r) => r.enabled)
            .map((r) => buildUpsertBody(r, d.currency, d.isRecurring));
          return { ...d, draftMemberPricing: memberPricing.length ? memberPricing : null };
        });
        onDraftCommit?.({
          tiers: foldedDrafts, donation,
          ...(initialDraftSharedForm !== undefined ? { sharedForm: productForm } : {}),
          ...(initialDraftStockLimit !== undefined && stock ? { stockLimit: stock.value } : {}),
        });
        showToast(tp("priceEditModal.pricingSaved"));
        onSaved();
        return;
      }

      // Sync a variant's FILE deliverables to its own (child) product on the
      // manage page. Bytes can't ride the JSON tier PUT, so new/removed files
      // go through the same /comprehensive channel EditProductDrawer uses,
      // targeting the tier's child product id. Links ride the JSON PUT (the
      // backend tier-update diffs them); this handles files only.
      const syncTierFiles = async (childProductId: string, t: DraftTier) => {
        const files = t.files ?? [];
        const newFiles = files.filter((f) => f.file);
        const keptIds = files.filter((f) => f.id).map((f) => f.id as string);
        const removedIds = (t.originalFileIds ?? []).filter((id) => !keptIds.includes(id));
        if (newFiles.length === 0 && removedIds.length === 0) return;
        const fd = new FormData();
        for (const f of newFiles) if (f.file) fd.append("attachments", f.file);
        if (removedIds.length) fd.append("attachmentsToDelete", JSON.stringify(removedIds));
        // Multipart: auth header only (browser sets the multipart boundary).
        const res = await fetch(`${apiBaseUrl}/api/users/me/products/${childProductId}/comprehensive`, { method: "PUT", headers: authHeaders(), body: fd });
        if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || `Failed to save files for "${t.name}"`); }
        const { jobId } = await res.json();
        for (let i = 0; i < 60; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          const s = await fetch(`${apiBaseUrl}/api/users/me/products/update/status/${jobId}`, { headers: authHeaders() });
          if (s.ok) {
            const st = await s.json();
            if (st.status === "completed") return;
            if (st.status === "failed") throw new Error(st.error || `File update failed for "${t.name}"`);
          }
        }
      };

      // Tier writes
      for (const t of drafts) {
        const body = buildTierBody(t);
        if (t.deleted && t.id) {
          const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/tiers/${t.id}`, { method: "DELETE", headers: authHeaders() });
          if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(stripeNotConnectedMessage(e) || e.error || `Failed to delete "${t.name}"`); }
        } else if (t.id) {
          const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/tiers/${t.id}`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify(body) });
          if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(stripeNotConnectedMessage(e) || e.error || `Failed to update "${t.name}"`); }
          // Files: JSON PUT above handled scalars + links; sync files to the
          // variant's child product.
          if (t.productId) await syncTierFiles(t.productId, t);
        } else if (!t.deleted) {
          const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/tiers`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify(t.memberPricingSource ? { ...body, memberPricingSource: t.memberPricingSource } : body) });
          if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(stripeNotConnectedMessage(e) || e.error || `Failed to create "${t.name}"`); }
          // A tier created on manage: pull its new child product id from the
          // response so any files added in the same session get uploaded.
          const created = await res.json().catch(() => null);
          const newChildId = created?.products?.id ?? created?.productId;
          if (newChildId) await syncTierFiles(newChildId, t);
        }
      }

      // Commit member-pricing overrides from the modal-level state
      // map. The map outlives any tier-card unmount, so dirty rows
      // survive the user collapsing a tier between edit and Save.
      // Done AFTER tier writes so brand-new tiers — which can't have
      // overrides until their POST returns a tier id — aren't a
      // concern (we iterate by tierId; new tiers without an id don't
      // appear in the map). Product-specific delta vs events: the
      // upsert body carries recurringScope for subscription tiers.
      const memberPricingResets: Array<[string, MemberPricingRow[]]> = [];
      // Seller scope: the backend answers sentForReview when a change sent
      // the live listing back to the community's review queue.
      let sentForReview = false;
      for (const [tierId, tierState] of memberPricingByTier) {
        if (tierState.loading || tierState.error) continue;
        const tier = drafts.find((d) => d.id === tierId);
        // A variant on the product's prices (T-448): its own rows are kept
        // server-side for a switch back, but nothing edited here is written
        // (or validated: a half-typed row left behind must not block Save).
        if (tier && tierMemberPricingSource(tier) === "ITEM") continue;
        const valErr = tier ? ownMemberPricesSaveError(tierState.rows, tier) : findFirstValidationError(tierState.rows.filter(rowIsDirty));
        if (valErr) {
          if (tier) setActiveTier(tier.localId);
          throw new Error(valErr);
        }
        const dirtyRows = tierState.rows.filter(rowIsDirty);
        if (dirtyRows.length === 0) continue;

        const currency = tier?.currency ?? "EUR";
        const isRecurringTier = !!tier?.isRecurring;
        for (const r of dirtyRows) {
          if (r.initial?.enabled && !r.enabled && r.initial.id) {
            const res = await fetch(
              `${apiBaseUrl}/api/communities/${communityTag}/tiers/${tierId}/member-pricing/${r.initial.id}`,
              { method: "DELETE", headers: authHeaders() },
            );
            if (!res.ok) {
              const e = await res.json().catch(() => ({}));
              throw new Error(e.error || `Failed to remove override for ${r.segmentName}`);
            }
            if ((await res.json().catch(() => null))?.sentForReview) sentForReview = true;
            continue;
          }
          if (r.enabled) {
            const body = buildUpsertBody(r, currency, isRecurringTier);
            const res = await fetch(
              `${apiBaseUrl}/api/communities/${communityTag}/tiers/${tierId}/member-pricing`,
              { method: "POST", headers: jsonHeaders(), body: JSON.stringify(body) },
            );
            if (!res.ok) {
              const e = await res.json().catch(() => ({}));
              throw new Error(e.error || `Failed to save override for ${r.segmentName}`);
            }
            if ((await res.json().catch(() => null))?.sentForReview) sentForReview = true;
          }
        }
        memberPricingResets.push([tierId, resetRowsBaseline(tierState.rows)]);
      }
      // "This variant uses" changed (T-448). After the rows: writing a tier's
      // own rows already makes it OWN, so this only ever adds the switch back
      // to the product's prices, or OWN with no rows (no member price).
      for (const d of drafts) {
        if (!d.id || d.deleted || !d.memberPricingSource) continue;
        if (d.memberPricingSource === d.savedMemberPricingSource) continue;
        const out = await saveTierMemberPricingSource(
          { apiBaseUrl, communityTag, headers: () => jsonHeaders() }, d.id, d.memberPricingSource,
        );
        if (out.sentForReview) sentForReview = true;
      }
      if (memberPricingResets.length > 0) {
        setMemberPricingByTier((prev) => {
          const next = new Map(prev);
          for (const [tierId, rows] of memberPricingResets) {
            next.set(tierId, { loading: false, error: null, rows });
          }
          return next;
        });
      }

      // Donation sidecar. PUT receives null when disabled so the
      // backend clears server state.
      if (donationDirty) {
        const donationBody = buildDonationBody(donation, drafts[0]?.currency || "EUR");
        const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/donations`, {
          method: "PUT",
          headers: jsonHeaders(),
          body: JSON.stringify(donationBody),
        });
        if (!res.ok) {
          const e = await res.json().catch(() => ({}));
          throw new Error(stripeNotConnectedMessage(e) || e.error || "Failed to save donation settings");
        }
      }

      // The shared limit, its own PUT like donations (T-442).
      if (stockDirty && stock) {
        const n = stock.value.trim() === "" ? null : Number(stock.value);
        const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/stock-limit`, {
          method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ stockLimit: n }),
        });
        if (!res.ok) {
          const e = await res.json().catch(() => ({}));
          throw new Error(e.error || tp("sharedStock.saveFailed"));
        }
      }

      showToast(sentForReview
        ? tp("priceEditModal.pricingUpdatedYourListingIs")
        : tp("priceEditModal.pricingUpdated"));
      onSaved();
    } catch (e: any) {
      const msg = e?.message || tp("priceEditModal.failedToSave");
      setSaveError(msg);
      showToast(msg);
    }
    finally { setSaving(false); }
  }

  const isEmpty = drafts.every(t => t.deleted) || (drafts.length === 1 && !drafts[0].id && !drafts[0].price);

  // Active draft for L2 / L3 takeover views. Keyed by tier.localId
  // (NOT tier.id) so brand-new unsaved tiers work the same way.
  const activeDraft = activeTier
    ? drafts.find(d => d.localId === activeTier && !d.deleted)
    : null;
  // The map key for the active draft's member pricing (localId in draftMode,
  // server id on manage). undefined for an unsaved tier on the manage page —
  // which is what keeps the Members step's "Save tier first" placeholder there.
  const activeMpKey = activeDraft ? mpKey(activeDraft) : undefined;

  function activeIdx(): number | null {
    if (!activeDraft) return null;
    const idx = drafts.findIndex(d => d.localId === activeDraft.localId);
    return idx >= 0 ? idx : null;
  }

  // ─── The product's own form (T-421) ────────────────────────────────
  const [productFormFrom, setProductFormFrom] = useState<string | null>(null);
  function openProductFormView(fromTier: string | null) {
    setProductFormFrom(fromTier);
    setActiveStep(null);
    setActiveTier(null);
    setProductFormView(true);
  }
  function closeProductFormView() {
    setProductFormView(false);
    if (openProductForm) { onClose(); return; }
    if (productFormFrom) setActiveTier(productFormFrom);
    setProductFormFrom(null);
  }
  /** The product's form changed: variants that ask it now ask the new one. */
  function onProductFormChange(next: SignupForm | null) {
    const form = nonEmptyForm(next);
    setProductForm(form);
    if (!draftMode) {
      setDrafts((ds) => ds.map((d) => (d.id && tierFormMode(d) === "shared"
        ? { ...d, hasForm: !!form, formFieldCount: form?.fields.length ?? 0, savedForm: form }
        : d)));
    }
  }
  /** "This variant asks": the product's form, or one of its own (a copy to start). */
  async function chooseFormMode(localId: string, mode: "shared" | "own") {
    const d = drafts.find((x) => x.localId === localId);
    if (!d || tierFormMode(d) === mode) return;
    const copy = productForm ? { fields: productForm.fields.map((f) => ({ ...f })), stepLabels: productForm.stepLabels ?? [] } : null;
    const patch = (p: Partial<DraftTier>) => setDrafts((ds) => ds.map((x) => (x.localId === localId ? { ...x, ...p } : x)));
    if (draftMode || !d.id) {
      patch(mode === "own"
        ? { formMode: "own", draftForm: d.draftForm?.fields?.length ? d.draftForm : copy }
        : { formMode: "shared" });
      return;
    }
    try {
      const res = mode === "shared"
        ? await fetch(`${apiBaseUrl}/api/communities/${communityTag}/tiers/${d.id}/form/follow-shared`, { method: "PUT", headers: jsonHeaders() })
        : copy
          ? await fetch(`${apiBaseUrl}/api/communities/${communityTag}/tiers/${d.id}/form`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify(copy) })
          : null;
      if (res && !res.ok) throw new Error(String(res.status));
      patch(mode === "shared"
        ? { formMode: "shared", hasForm: !!productForm, formFieldCount: productForm?.fields.length ?? 0, savedForm: productForm }
        : { formMode: "own", hasForm: !!copy, formFieldCount: copy?.fields.length ?? 0, savedForm: copy });
    } catch {
      showToast(tp("sharedForm.modeFailed"));
    }
  }
  const coverage = productFormCoverage(visible, tierFormMode);

  // ─── Header model — ONE title + ONE subtitle per level, plus a
  // breadcrumb trail so the user always knows where they are and can hop
  // back. Two levels now:
  //   L1 (variant list): no breadcrumb · title "Pricing tiers" / "Edit
  //                      pricing" / "Add pricing" · descriptive subtitle.
  //   Variant editor:    breadcrumb [Pricing tiers] (unless opened direct) ·
  //                      title = variant name · "Buyers pick one at checkout."
  const tierName = activeDraft?.name?.trim() || tp("priceEditModal.untitledVariant");
  const title = productFormView
    ? tp("sharedForm.title")
    : activeDraft && activeStep
      ? tp(`priceEditModal.steps.${activeStep}.title`)
      : activeDraft
        ? tierName
        : isEmpty
          ? tp("priceEditModal.addPricing")
          : visible.length === 1
            ? tp("priceEditModal.editPricing")
            : tp("priceEditModal.pricingTiers");
  const subtitle = productFormView
    ? tp("sharedForm.subtitle")
    : activeDraft && activeStep
      ? tp(`priceEditModal.steps.${activeStep}.subtitle`)
      : activeDraft
        ? tp("priceEditModal.buyersPickOneAtCheckout")
        : tp("priceEditModal.tiersDonationsAndPerTier");

  // Breadcrumb — "Pricing tiers" returns to the list (unless opened directly
  // on a variant, where the list lives in the form so there is nothing to
  // return to). From a drill-in sub-step, the variant-name crumb returns to
  // the variant editor.
  const crumbs: Array<{ label: string; onClick?: () => void }> = [];
  if (productFormView && !openProductForm) {
    const from = productFormFrom ? drafts.find((d) => d.localId === productFormFrom) : null;
    crumbs.push({ label: from ? (from.name.trim() || tp("priceEditModal.untitledVariant")) : tp("priceEditModal.pricingTiers"), onClick: closeProductFormView });
  }
  if (activeDraft) {
    if (!openedDirect) {
      crumbs.push({
        label: tp("priceEditModal.pricingTiers"),
        onClick: () => {
          setActiveStep(null);
          setActiveTier(null);
        },
      });
    }
    if (activeStep) {
      crumbs.push({ label: tierName, onClick: () => setActiveStep(null) });
    }
  }

  // NO MOUNT-TIME STRIPE GATE HERE — deliberately. This used to replace the
  // whole tier editor with a "Connect Stripe" warning whenever the community
  // had no connected account and any tier was paid. That was wrong three
  // times over. (A SAVE-time gate now exists — see `save()` above — built
  // specifically to avoid all three; opening/editing the editor itself still
  // makes no Stripe-related request.)
  //
  //   1. WRONG MOMENT. Editing a price is not when money moves. The gate
  //      belongs where an item becomes BUYABLE — at listing — which is where
  //      the backend already moved it (see the core repo's
  //      stripe-gate-moves-to-listing test and the comment in
  //      EventLifecycleService). Blocking the editor stranded work someone had
  //      already done: you could create a paid product, then be locked out of
  //      fixing a typo in its price.
  //
  //   2. WRONG ACCOUNT, AND UNFIXABLE. It tested the COMMUNITY's account while
  //      the "Connect Stripe" button it offered links to the current USER's
  //      payouts onboarding. Completing that flow could never satisfy the check
  //      that raised it — a dead end by construction.
  //
  //   3. USUALLY NOT EVEN TRUE. The status endpoint behind `stripe` is gated on
  //      ACCESS_ADMIN_APP, and the hook maps any error to
  //      `chargesEnabled: false`. For every non-admin member the 403 read as
  //      "this community has no payment account" — regardless of the facts.
  //
  // The real constraint is narrower than the old gate implied: the community's
  // account is NOT in the checkout path (the buyer pays the platform; payouts
  // are separate transfers), so it is needed only to receive COMMISSION. The
  // server enforces exactly that, at listing time, where it can see the rate.
  // A 0%-commission community carrying paid member listings is legitimate.

  // The v2 creation wizard's variant editor is the "Edit ticket" board for
  // products: the shared Playful shell supplies the badge, title and footer.
  const v2 = useV2Window();
  const v2Edit = v2 && !!activeDraft && !activeStep && !productFormView;
  // Why the open variant cannot be deleted, or null when it can (T-457). The
  // last variant and a variant with sales get the same treatment: Delete stays
  // visible but disabled, with this reason beside it.
  const deleteBlockedReason = !activeDraft
    ? null
    : visible.length <= 1
      ? tp(productType === "COURSE" ? "priceEditModal.deleteLastCourse" : "priceEditModal.deleteLastProduct")
      : isTierLocked(activeDraft)
        ? tp("priceEditModal.refundAllSalesBeforeDeleting")
        : null;
  const confirmDeleteActive = () => {
    setConfirmingDelete(false);
    if (!activeDraft || deleteBlockedReason) return;
    const idx = activeIdx();
    if (idx != null) { removeTier(idx); setActiveTier(null); }
  };
  const deleteConfirmRow = activeDraft ? (
    <VariantDeleteConfirm
      name={activeDraft.name.trim() || tp("priceEditModal.untitledVariant")}
      onCancel={() => setConfirmingDelete(false)}
      onConfirm={confirmDeleteActive}
    />
  ) : null;
  const v2Footer = confirmingDelete ? (
    <div className="flex items-center gap-2">{deleteConfirmRow}</div>
  ) : (
    <div className="flex flex-wrap items-center gap-1">
      {activeDraft?.id && (
        <button type="button" className="cw2-gbtn" onClick={() => { const idx = activeIdx(); if (idx != null) void duplicateTier(idx); }}>
          <Copy size={16} />{tp("priceEditModal.v2Duplicate")}
        </button>
      )}
      <VariantDeleteButton blockedReason={deleteBlockedReason} onDelete={() => setConfirmingDelete(true)} />
      <span className="flex-1" />
      <button type="button" className="cw2-pribtn" onClick={save} disabled={saving || loading || memberPricingPending}>
        {saving ? tp("common.saving") : tp("common.save")}
      </button>
    </div>
  );
  const Shell = v2Edit ? SharedModalShell : ModalShell;
  const shellProps = v2Edit
    ? { title: tp("priceEditModal.v2EditVariant"), subtitle: tp("priceEditModal.v2EditVariantSub"), icon: <Package size={26} />, footer: v2Footer, maxHeight: "90vh" }
    : {};

  return (
    <Shell onClose={onClose} width="w-[600px]" {...shellProps}>
      <MemberPricingScopeContext.Provider value={memberPricingScope}>
      <FooterSlotContext.Provider value={footerSlot}>
      <div className="relative flex flex-col max-h-[78vh]">
      {/* Circular close — muted bg, top-right of the modal. */}
      {!v2Edit && <button
        type="button"
        onClick={onClose}
        aria-label={tp("common.close")}
        className="absolute -top-1 -right-1 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 hover:bg-zinc-200 transition-colors cursor-pointer"
      >
        <X className="h-[18px] w-[18px]" />
      </button>}
      {/* ─── Header ─── ONE breadcrumb + ONE title + ONE subtitle. */}
      {!v2Edit && <div className="shrink-0 mb-4 pr-9">
        {crumbs.length > 0 && (
          <nav className="flex items-center flex-wrap gap-1 mb-1.5 text-[12px]" aria-label={tp("priceEditModal.breadcrumb")}>
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <span className="text-zinc-300" aria-hidden>›</span>}
                <button
                  type="button"
                  onClick={c.onClick}
                  className="text-zinc-500 hover:text-zinc-900 hover:underline cursor-pointer transition-colors"
                >
                  {c.label}
                </button>
              </span>
            ))}
          </nav>
        )}
        {/* The window leads with its icon (refined look): the variant being
            edited, the sign-up form, or the pricing list. */}
        <ModalHeading
          icon={productFormView ? <ClipboardList /> : activeDraft ? <Package /> : <Wallet />}
          title={title}
          subtitle={subtitle || undefined}
        />
      </div>}

      {/* Body — the sole flexible region; scrolls when a level's content
          is taller than the fixed column. */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
      {/* Cross-fade between levels/steps. Keyed on the current view so
          each navigation re-mounts and animates in (see StepFade). */}
      <StepFade stepKey={`${productFormView ? "product-form" : activeTier ?? "list"}:${activeStep ?? "editor"}:${loading ? "loading" : "ready"}`}>
      {loading ? (
        <div className="py-12 text-center text-[13px] text-zinc-400">{tp("common.loading")}</div>
      ) : productFormView ? (
        <ProductFormView
          form={productForm}
          following={coverage.following}
          own={coverage.own}
          communityTag={communityTag}
          showToast={showToast}
          draftMode={!!draftMode}
          formUrl={sharedFormUrl}
          onChange={onProductFormChange}
        />
      ) : activeDraft && activeStep ? (
        // Drill-in sub-step: a focused sub-screen (Sales window / Registration
        // form) INSIDE the modal, swapped in for the variant editor. Edits the
        // same draft tier via onUpdate; Back / breadcrumb return to the editor.
        <StepView
          t={activeDraft}
          step={activeStep}
          communityTag={communityTag}
          onUpdate={(patch) => {
            const idx = activeIdx();
            if (idx != null) updateDraft(idx, patch);
          }}
          draftMode={draftMode}
          showMemberPricing={!!showMemberPricing}
          memberPricingState={activeMpKey ? memberPricingByTier.get(activeMpKey) : undefined}
          onMemberPricingRowChange={
            activeMpKey
              ? (idx, patch) => updateMemberPricingRow(activeMpKey, idx, patch)
              : undefined
          }
          showToast={showToast}
        />
      ) : activeDraft ? (
        // The single-scroll variant editor. Keyed on localId so its local UI
        // state (form builder) resets when moving to another variant. Hides
        // siblings + Add Variant + Donations.
        <VariantEditView
          key={activeDraft.localId}
          t={activeDraft}
          isDigital={isDigital}
          isCourse={productType === "COURSE"}
          communityTag={communityTag}
          onUpdate={(patch) => {
            const idx = activeIdx();
            if (idx != null) updateDraft(idx, patch);
          }}
          draftMode={draftMode}
          showMemberPricing={!!showMemberPricing}
          memberPricingState={activeMpKey ? memberPricingByTier.get(activeMpKey) : undefined}
          onMemberPricingRowChange={
            activeMpKey
              ? (idx, patch) => updateMemberPricingRow(activeMpKey, idx, patch)
              : undefined
          }
          showToast={showToast}
          vatOptions={draftMode ? null : vatOptions}
          onTogglePublish={() => {
            const idx = activeIdx();
            if (idx != null) togglePublish(idx);
          }}
          publishToggling={publishToggling}
          onOpenStep={setActiveStep}
          sharedStockLimit={stock && stock.value.trim() !== "" ? parseInt(stock.value, 10) : null}
          memberPrices={showMemberPricing && memberPricingSegments.length > 0 && variantTakesMemberPricing(activeDraft) ? {
            source: tierMemberPricingSource(activeDraft),
            onChooseSource: (source) => {
              const idx = activeIdx();
              if (idx != null) updateDraft(idx, { memberPricingSource: source });
            },
            line: itemPrices.length === 0
              ? null
              : inheritedPricesLine(itemPrices, memberPricingSegments, activeDraft, tp)
                ?? itemMemberPricingSummary(itemPrices, memberPricingSegments, activeDraft.currency || "EUR", tp),
            onOpenItemPrices: () => setItemPricesOpen(true),
            segments: memberPricingSegments,
            freeWarnings: freeWarningsFor(activeDraft),
            overPriceErrors: amountOffFor(activeDraft).errors,
          } : null}
          productForm={productFormOn && (draftMode || activeDraft.id) ? {
            form: productForm,
            mode: tierFormMode(activeDraft),
            onChooseMode: (mode) => { void chooseFormMode(activeDraft.localId, mode); },
            onOpenProductForm: () => openProductFormView(activeDraft.localId),
          } : null}
        />
      ) : (
        // L1: default tier list. Add tier + Donations + Save.
        <div className="space-y-3">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={visible.map(t => t.localId)} strategy={verticalListSortingStrategy}>
              {visible.map(t => (
                <SortableTierRow
                  key={t.localId}
                  t={t}
                  onSelect={() => setActiveTier(t.localId)}
                  warnings={freeWarningsFor(t).map((name) => tp("itemMemberPrices.wouldBeFreeRow", { name }))}
                  errors={amountOffFor(t).rowErrors}
                />
              ))}
            </SortableContext>
          </DndContext>

          {/* The product's own sign-up form (T-421): asked by every variant that
              has none of its own. */}
          {productFormOn && (
            <ProductFormRow form={productForm} ownNames={coverage.own} onOpen={() => openProductFormView(null)} />
          )}

          {/* The units / seats all variants share (T-442): whichever fills first
              stops sales. Whole-product, so it lives here, not in a variant. */}
          {stock && (
            <SharedStockCard
              value={stock.value}
              taken={stock.taken}
              isCourse={productType === "COURSE"}
              variantCapacities={visible.map((d) => (d.capacity.trim() === "" ? null : parseInt(d.capacity, 10)))}
              onChange={(next) => {
                setStock((c) => (c ? { ...c, value: next } : c));
                setStockDirty(true);
                // No contradictions (approved 28 Nov): lowering the shared limit
                // below a variant's own lowers that variant to match.
                const n = parseInt(next, 10);
                if (Number.isFinite(n) && n > 0) {
                  setDrafts((ds) => ds.map((d) => {
                    const own = parseInt(d.capacity, 10);
                    return d.capacity.trim() !== "" && Number.isFinite(own) && own > n ? { ...d, capacity: String(n) } : d;
                  }));
                }
              }}
            />
          )}

          <div className="flex items-center justify-between pt-1">
            {/* Add tier — appends a draft AND auto-navigates into its
                hub view, matching the user's intent of "create + edit". */}
            <button
              onClick={() => {
                addTier();
                // After addTier updates drafts, the new tier sits at the
                // end. Use a microtask to read the next-state localId.
                setTimeout(() => {
                  setDrafts((curr) => {
                    const last = curr[curr.length - 1];
                    if (last) setActiveTier(last.localId);
                    return curr;
                  });
                }, 0);
              }}
              className="flex items-center gap-1.5 text-[12px] font-medium text-zinc-700 hover:text-zinc-900 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {tp("common.addVariant")}
            </button>
            {manageDetailsUrl && (
              <a href={manageDetailsUrl} className="text-[12px] text-zinc-500 hover:text-zinc-900 no-underline">
                {tp("priceEditModal.manageDetails")}
              </a>
            )}
          </div>

          {/* Whole-listing divider — separates the per-variant tiers above
              from the listing-level Donations below. Without this label the
              donations card reads as "just another tier row" and sellers
              drilling into a variant conclude the feature is gone (it isn't —
              donations is product/event-wide, so it only lives here on the
              list, never inside a variant editor). */}
          <div className="flex items-center gap-2 pt-2">
            <div className="h-px flex-1 bg-zinc-100" />
            <span className="text-[12.5px] font-medium text-zinc-400">{tp("priceEditModal.wholeListing")}</span>
            <div className="h-px flex-1 bg-zinc-100" />
          </div>

          {/* Donations sidecar — independent of tiers. Saved via PUT
              /donations alongside tier writes when changed. DonationsSection is
              bare (the create wizard renders it inside a modal via
              DonationsField), so wrap it in a card for this inline manage list. */}
          <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-4">
            <DonationsSection
              donation={donation}
              onUpdate={updateDonation}
              defaultCurrency={drafts[0]?.currency || "EUR"}
            />
          </div>
        </div>
      )}
      </StepFade>
      </div>

      {/* ─── Footer ─── Modal-level navigation + Save.
          Variant editor:  [Cancel] [Delete] [Save]  (equal thirds; two
                           equal — [Cancel] [Save] — when the variant can't
                           be deleted, i.e. it's the only one).
          Variant list:    [Cancel]                  [Save]
          Cancel = muted, Delete = red, Save = primary. The form builder's
          own actions ("+ Question" etc.) portal into the footer slot. */}
      {saveError && (
        <div
          role="alert"
          className="shrink-0 mt-4 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700 ring-1 ring-red-100"
        >
          {saveError}
        </div>
      )}
      {v2Edit ? null : productFormView || (activeDraft && activeStep) ? (
        // Drill-in sub-step footer: Back returns to the variant editor (not the
        // list / close). Save still commits the whole tier — the sub-step edits
        // the same draft. The footer slot stays so FormStep's "+ Question"
        // action still portals in, left of Save.
        <div className="shrink-0 flex items-center gap-2 mt-4 pt-4 border-t border-zinc-100">
          {/* Form builder actions ("+ Question") portal here, kept to the left
              so Back + Save stay together on the right. */}
          <div ref={setFooterSlot} className="contents" />
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => (productFormView ? closeProductFormView() : setActiveStep(null))}
            className="px-4 py-2 text-[13px] font-medium text-zinc-700 bg-zinc-100 rounded-lg hover:bg-zinc-200 cursor-pointer transition-colors"
          >
            {tp("common.back")}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || loading || memberPricingPending}
            title={memberPricingPending ? tp("common.loadingMemberPricing") : undefined}
            className="px-4 py-2 text-[13px] font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:opacity-30 cursor-pointer transition-colors"
          >
            {saving ? tp("common.saving") : tp("common.save")}
          </button>
        </div>
      ) : activeDraft && confirmingDelete ? (
        <div className="shrink-0 flex items-center gap-2 mt-4 pt-4 border-t border-zinc-100">{deleteConfirmRow}</div>
      ) : activeDraft ? (
        // Cancel | Delete | Save. Delete is always there (T-457): disabled with
        // its reason on the last variant or one with sales, otherwise it asks
        // in place before removing anything.
        <div className="shrink-0 mt-4 pt-4 border-t border-zinc-100">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => (openedDirect ? onClose() : setActiveTier(null))}
              className="flex-1 basis-0 px-4 py-2 text-[13px] font-medium text-center bg-zinc-100 text-zinc-700 rounded-lg hover:bg-zinc-200 cursor-pointer transition-colors"
            >
              {tp("common.cancel")}
            </button>
            {!deleteBlockedReason && <VariantDeleteButton blockedReason={null} onDelete={() => setConfirmingDelete(true)} />}
            {/* Form builder actions portal here (see footer-slot.tsx). */}
            <div ref={setFooterSlot} className="contents" />
            <button
              type="button"
              onClick={save}
              disabled={saving || loading || memberPricingPending}
              title={memberPricingPending ? tp("common.loadingMemberPricing") : undefined}
              className="flex-1 basis-0 px-4 py-2 text-[13px] font-medium text-center bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:opacity-30 cursor-pointer transition-colors"
            >
              {saving ? tp("common.saving") : tp("common.save")}
            </button>
          </div>
          {deleteBlockedReason && (
            <div className="mt-2 flex items-center gap-1">
              <VariantDeleteButton blockedReason={deleteBlockedReason} onDelete={() => undefined} />
            </div>
          )}
        </div>
      ) : (
        <div className="shrink-0 flex items-center gap-2 mt-4 pt-4 border-t border-zinc-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-[13px] font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
          >
            {tp("common.cancel")}
          </button>
          <div className="flex-1" />
          <div ref={setFooterSlot} className="contents" />
          <button
            type="button"
            onClick={save}
            disabled={saving || loading || memberPricingPending}
            title={memberPricingPending ? tp("common.loadingMemberPricing") : undefined}
            className="px-4 py-2 text-[13px] font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:opacity-30 cursor-pointer transition-colors"
          >
            {saving ? tp("common.saving") : tp("common.save")}
          </button>
        </div>
      )}
      </div>
      </FooterSlotContext.Provider>
      {/* The product's member prices (T-448), over this window. */}
      {itemPricesOpen && (
        <ItemMemberPricesModal
          segments={memberPricingSegments}
          value={itemPrices}
          currency={drafts.find((d) => !d.deleted)?.currency || product.currency || "EUR"}
          tiers={drafts.map((d) => ({ ...d, key: d.localId }))}
          scope={memberPricingScope}
          loading={!draftMode && itemPricesLoading}
          loadError={!draftMode ? itemPricesError : null}
          onSave={saveItemPrices}
          onClose={() => setItemPricesOpen(false)}
          onEditTier={(localId) => { setItemPricesOpen(false); setActiveStep(null); setActiveTier(localId); }}
        />
      )}
      </MemberPricingScopeContext.Provider>
    </Shell>
  );
}
