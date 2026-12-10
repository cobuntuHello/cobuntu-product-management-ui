"use client";

import * as React from "react";
import {
  ApprovalModal,
  MemberAccessModal,
  SettingsDrawer,
  fetchMembershipTiers,
  tierAccessSummary,
  toTierAccessValue,
  useSettingsDrawerCopy,
  type CommunityVisibility,
  type MemberAccessPatch,
  type SettingsGroup,
  type SettingsRow,
  type SettingsUnit,
} from "@cobuntu/management-ui-shared";
import { productHasPaidOffer } from "../lib/paidProduct";
import { updateProductMultipart } from "../lib/productMultipartUpdate";
import { ProductVisibilityEditModal } from "../components/ProductVisibilityEditModal";
import { ProductDistributionModal } from "../components/ProductDistributionModal";
import { ProductRefundPolicyEditModal } from "../components/ProductRefundPolicyEditModal";
import { AfterCheckoutCard } from "./sections/AfterCheckoutCard";
import { ModalShell } from "./helpers";
import { useProductManagementConfig } from "../config";
import { useProductT } from "../i18n/productCopy";
import { MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";

/**
 * The product and course manage page's Settings drawer.
 *
 * ── The shared drawer (T-444, direction C) ──────────────────────────────────
 *
 * This renders management-ui-shared's SettingsDrawer, the one events render
 * too, so the rows, their order and their words are the same on every item
 * kind. This file only decides WHICH rows exist for this product and this
 * viewer, what each says, and which modal each opens:
 *
 *   Who can find it   Visibility, Access
 *   Where people go   Landing page, After checkout
 *   How you sell      Approval, Refund policy
 *
 * Courses are products with productType COURSE and say "enrolments" where a
 * product says "purchases" (the shared copy's `unit`).
 *
 * ── Who owns it decides the access modals ───────────────────────────────────
 *
 * A COMMUNITY's own product keeps its membership-tier pickers
 * (ProductVisibilityEditModal), and those rows are a leader's: a collaborator
 * sees them locked, with a line on who can change them. The rule is the
 * read's `viewerCanConfigureAccess`, falling back to
 * `viewerCanConfigureCommunity` on a payload that predates it. Only an
 * explicit false locks.
 *
 * A MEMBER's own product (no `communityId`) used to get none of these: the
 * server refused them all. Since T-444 step 2 they are the seller's, so the
 * rows render for whoever manages it and open the shared MemberAccessModal:
 * Everyone / Members of the communities that list it / Only people with the
 * link. "Members" there means the members of each community with an ACTIVE
 * listing, named in the group's helper line. The membership upsell stays
 * community-only (`viewerCanUseUpsell`).
 *
 * ── Rows open modals; the drawer steps aside ────────────────────────────────
 *
 * Choosing a row slides the drawer out and opens its modal; closing the modal
 * brings the drawer back with fresh values. The drawer owns no form state:
 * each modal saves itself (or through `onSaveApproval`) and calls `onSaved`.
 * A modal renders only while its row is an action row, so a stale choice can
 * never surface an editor the server would refuse.
 */

type RowId = "visibility" | "access" | "landingPage" | "afterCheckout" | "approval" | "refundPolicy";

const SLIDE_MS = 300;

function reducedMotion(): boolean {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface ProductSettingsDrawerProps {
  product: any;
  communityTag: string;
  productId: string;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
  /**
   * Drops the After checkout row on a COMMUNITY-OWNED product whose viewer is
   * not a leader there (the host's MARKETPLACE_MANAGE answer). Ignored on a
   * member's own product: the host derives it from a community permission a
   * member product never needs, and its after-checkout is the seller's now.
   */
  hideAfterCheckout?: boolean;
  /** The product's `requiresApproval`. Falls back to the product's own field. */
  requiresApproval?: boolean;
  /** The community's membership tiers, for the access pickers. Fetched when absent. */
  membershipTiers?: { id: string; name: string }[];
  /** Tier ids currently granted each axis. */
  viewTierIds?: string[];
  buyTierIds?: string[];
  /**
   * Saves Approval. Omit it to drop the Approval row on a surface where the
   * viewer may not change it. A rejected promise keeps the modal open with
   * the error.
   */
  onSaveApproval?: (next: boolean) => void | Promise<void>;
  /**
   * @deprecated Ignored. Approval is a row that opens the shared ApprovalModal
   * now, which has its own words for every item kind. Kept so hosts compile.
   */
  approvalCopy?: { title: string; body: string };
}

export function ProductSettingsDrawer({
  product,
  communityTag,
  productId,
  isOpen,
  onClose,
  onSaved,
  showToast,
  hideAfterCheckout,
  requiresApproval: requiresApprovalProp,
  membershipTiers: membershipTiersProp,
  viewTierIds,
  buyTierIds,
  onSaveApproval,
}: ProductSettingsDrawerProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const { apiBaseUrl, authHeaders } = useProductManagementConfig();
  const unit: SettingsUnit = product?.productType === "COURSE" ? "enrolments" : "purchases";
  const copy = useSettingsDrawerCopy(unit);

  const isCommunityOwned = !!product?.communityId;

  /*
   * May this viewer change who can find it, the landing page and after
   * checkout. `viewerCanConfigureAccess` is the read's answer for both
   * ownership kinds; a payload that predates it falls back to
   * `viewerCanConfigureCommunity` on a community's product (T-376), and on a
   * member's product to "yes", since only someone who manages it can open
   * this drawer at all. Only an explicit false locks.
   */
  const accessFlag: boolean | undefined = typeof product?.viewerCanConfigureAccess === "boolean"
    ? product.viewerCanConfigureAccess
    : isCommunityOwned && typeof product?.viewerCanConfigureCommunity === "boolean"
      ? product.viewerCanConfigureCommunity
      : undefined;
  const locked = accessFlag === false;

  /*
   * The membership upsell: community-owned products, for a leader there. The
   * read says so in `viewerCanUseUpsell`; without it, today's rule, which is
   * that the after-checkout editor of a community's product offers it and a
   * member's product has none.
   */
  const allowUpsell = typeof product?.viewerCanUseUpsell === "boolean"
    ? product.viewerCanUseUpsell
    : isCommunityOwned;

  /*
   * ── The drawer loads its own tiers ────────────────────────────────
   *
   * It accepted a `membershipTiers` prop that nothing passed, so every access
   * picker on a manage page said "This community has no membership tiers
   * yet". Fetching here fixes both apps at once and keeps the prop as an
   * override. A member's product has no tiers, so nothing is fetched for it.
   */
  const [fetchedTiers, setFetchedTiers] = React.useState<{ id: string; name: string }[]>([]);
  React.useEffect(() => {
    if (membershipTiersProp || !isOpen || !communityTag || !isCommunityOwned) return;
    let cancelled = false;
    fetchMembershipTiers(apiBaseUrl, communityTag).then((t) => {
      if (!cancelled) setFetchedTiers(t);
    });
    return () => { cancelled = true; };
  }, [membershipTiersProp, isOpen, communityTag, apiBaseUrl, isCommunityOwned]);
  const membershipTiers = membershipTiersProp ?? fetchedTiers;

  // ── Drawer and modal, one at a time ─────────────────────────────────
  const [modal, setModal] = React.useState<RowId | null>(null);
  const [switching, setSwitching] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  React.useEffect(() => {
    if (isOpen) return;
    if (timer.current) clearTimeout(timer.current);
    setModal(null);
    setSwitching(false);
  }, [isOpen]);

  function openModal(id: RowId) {
    setSwitching(true);
    if (timer.current) clearTimeout(timer.current);
    // Let the drawer slide out first, so the two never stack.
    timer.current = setTimeout(() => {
      setSwitching(false);
      setModal(id);
    }, reducedMotion() ? 0 : SLIDE_MS);
  }
  const backToDrawer = () => setModal(null);
  const savedAndBack = () => {
    onSaved();
    setModal(null);
  };

  // ── The rows ────────────────────────────────────────────────────────
  const row = (id: RowId, label: string, value: string, kind: "action" | "locked" | "disabled"): SettingsRow =>
    kind === "action"
      ? { id, kind, label, value, icon: id, onClick: () => openModal(id) }
      : { id, kind, label, value, icon: id };
  const access: "action" | "locked" = locked ? "locked" : "action";

  const viewability: CommunityVisibility = product?.viewability === "MEMBERS_ONLY" ? "MEMBERS_ONLY" : "PUBLIC";
  const accessibility: CommunityVisibility = product?.accessibility === "MEMBERS_ONLY" ? "MEMBERS_ONLY" : "PUBLIC";
  const memberState = { viewability, accessibility, listed: product?.listed };
  const listedIn = activeListingCommunityNames(product);

  /*
   * Tier-aware summaries on a community's product. "Members only" while three
   * of five tiers are excluded describes something that is not true, so the
   * row says Everyone / All members / the tier names.
   */
  const findRows: SettingsRow[] = isCommunityOwned
    ? [
      row("visibility", copy.rows.visibility, tierAccessSummary(toTierAccessValue(viewability, viewTierIds), membershipTiers), access),
      row("access", copy.rows.access, tierAccessSummary(toTierAccessValue(accessibility, buyTierIds), membershipTiers), access),
    ]
    : [
      row("visibility", copy.rows.visibility, copy.memberVisibilityValue(memberState), access),
      row("access", copy.rows.access, copy.memberAccessValue(memberState), access),
    ];

  const communityName: string | null = product?.community?.name
    ?? (product?.creator?.isCommunity ? product.creator.name : null)
    ?? null;
  const findHelper = isCommunityOwned
    ? (communityName ? copy.appliesOn(communityName) : undefined)
    : copy.memberHelper(listedIn);
  // The leader line names community leaders, so it only explains a community's product.
  const lockedNote = locked && isCommunityOwned ? copy.lockedNote : undefined;

  const goRows: SettingsRow[] = [
    row("landingPage", copy.rows.landingPage, product?.externalDetailUrl ? copy.values.ownPage : copy.values.cobuntuPage, access),
  ];
  // Locked stays visible (the collaborator sees what is set); the host's hide
  // applies to an editable row on a community's product only.
  const showAfterCheckout = !isCommunityOwned || locked || !hideAfterCheckout;
  if (showAfterCheckout) {
    goRows.push(row("afterCheckout", copy.rows.afterCheckout, afterCheckoutValue(product?.afterCheckoutMode, copy.values), access));
  }

  const requiresApproval = requiresApprovalProp ?? !!product?.requiresApproval;
  const paid = productHasPaidOffer(product);
  const sellRows: SettingsRow[] = [];
  if (onSaveApproval) {
    sellRows.push(row("approval", copy.rows.approval, copy.approvalValue(requiresApproval), "action"));
  }
  /*
   * Refund policy is the seller's own, on every ownership kind. A free
   * product has nothing to refund: the row stays, greyed out with the reason,
   * so it is clear where it will appear once something costs money.
   */
  sellRows.push(
    paid
      ? row("refundPolicy", copy.rows.refundPolicy, refundValue(product, copy.values), "action")
      : row("refundPolicy", copy.rows.refundPolicy, copy.values.addPaidFirst, "disabled"),
  );

  const groups: SettingsGroup[] = [
    { id: "find", title: copy.groups.find, helper: findHelper, lockedNote, rows: findRows },
    { id: "go", title: copy.groups.go, lockedNote, rows: goRows },
    { id: "sell", title: copy.groups.sell, rows: sellRows },
  ];

  // A modal opens only while its row is a live action row.
  const openable = new Set<RowId>(
    groups.flatMap((g) => g.rows).filter((r) => r.kind === "action").map((r) => r.id as RowId),
  );
  const shown = (id: RowId) => modal === id && openable.has(id);

  async function saveMemberAccess(patch: MemberAccessPatch, axis: "view" | "buy") {
    await updateProductMultipart({ apiBaseUrl, authHeaders, productId, fields: { ...patch } });
    showToast(axis === "view"
      ? tp("productVisibilityEditModal.viewability.savedToast")
      : tp("productVisibilityEditModal.accessibility.savedToast"));
    onSaved();
  }

  return (
    <>
      <SettingsDrawer
        isOpen={isOpen && modal === null && !switching}
        onClose={onClose}
        groups={groups}
      />

      {isCommunityOwned && (shown("visibility") || shown("access")) && (
        <ProductVisibilityEditModal
          product={product}
          productId={productId}
          axis={modal === "visibility" ? "viewability" : "accessibility"}
          membershipTiers={membershipTiers}
          initialTierIds={modal === "visibility" ? viewTierIds : buyTierIds}
          // Always the VIEW grants, whichever axis is open: the buy modal needs
          // its ceiling, and the view modal ignores it.
          viewTierIds={viewTierIds}
          onClose={backToDrawer}
          onSaved={savedAndBack}
          showToast={showToast}
        />
      )}

      {!isCommunityOwned && (
        <>
          <MemberAccessModal
            isOpen={shown("visibility")}
            onClose={backToDrawer}
            axis="view"
            unit={unit}
            itemName={product?.name ?? ""}
            listedIn={listedIn}
            viewability={viewability}
            accessibility={accessibility}
            listed={product?.listed}
            onSave={(patch) => saveMemberAccess(patch, "view")}
          />
          <MemberAccessModal
            isOpen={shown("access")}
            onClose={backToDrawer}
            axis="buy"
            unit={unit}
            itemName={product?.name ?? ""}
            listedIn={listedIn}
            viewability={viewability}
            accessibility={accessibility}
            listed={product?.listed}
            onSave={(patch) => saveMemberAccess(patch, "buy")}
          />
        </>
      )}

      {shown("landingPage") && (
        <ProductDistributionModal
          product={product}
          communityTag={communityTag}
          productId={productId}
          onClose={backToDrawer}
          onSaved={savedAndBack}
          showToast={showToast}
        />
      )}

      {shown("afterCheckout") && (
        <ModalShell onClose={backToDrawer} width="w-[560px]">
          <AfterCheckoutCard
            communityTag={communityTag}
            productId={productId}
            allowUpsell={allowUpsell}
            initial={{
              afterCheckoutMode: product?.afterCheckoutMode ?? null,
              upsellSegmentId: product?.upsellSegmentId ?? null,
              upsellHeadline: product?.upsellHeadline ?? null,
              upsellCtaLabel: product?.upsellCtaLabel ?? null,
              postCheckoutUrl: product?.postCheckoutUrl ?? null,
            }}
            showToast={(m: string) => { showToast(m); onSaved(); }}
          />
          <div className="flex justify-end pt-4">
            <button
              type="button"
              onClick={backToDrawer}
              className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
            >
              {tp("common.close")}
            </button>
          </div>
        </ModalShell>
      )}

      {onSaveApproval && (
        <ApprovalModal
          isOpen={shown("approval")}
          onClose={backToDrawer}
          unit={unit}
          requiresApproval={requiresApproval}
          onSave={async (next) => {
            await onSaveApproval(next);
          }}
        />
      )}

      {shown("refundPolicy") && (
        <ProductRefundPolicyEditModal
          product={product}
          productId={productId}
          onClose={backToDrawer}
          onSaved={savedAndBack}
          showToast={showToast}
        />
      )}
    </>
  );
}

/**
 * The names of the communities with an ACTIVE listing of this product: who
 * "members" means on a member's own product. The read nests each listing's
 * community as `community` (`communities` on a raw row).
 */
function activeListingCommunityNames(product: any): string[] {
  const listings: any[] = Array.isArray(product?.listings) ? product.listings : [];
  const names = listings
    .filter((l) => l?.status === "ACTIVE")
    .map((l) => l?.community?.name ?? l?.communities?.name)
    .filter((n): n is string => typeof n === "string" && n.trim().length > 0);
  return Array.from(new Set(names));
}

/** The After checkout row's value, from the product's `afterCheckoutMode`. */
function afterCheckoutValue(
  mode: unknown,
  values: { normalConfirmation: string; membershipUpsell: string; sendToPage: string },
): string {
  if (mode === "MEMBERSHIP_UPSELL") return values.membershipUpsell;
  if (mode === "EXTERNAL") return values.sendToPage;
  return values.normalConfirmation;
}

/** Two presets (standard vs none); `customBuyerWindowDays === 0` is the only lever. */
function refundValue(product: any, values: { standardRefunds: string; noSelfServiceRefunds: string }): string {
  return product?.refundPolicy?.customBuyerWindowDays === 0
    ? values.noSelfServiceRefunds
    : values.standardRefunds;
}
