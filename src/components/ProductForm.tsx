"use client";

import { formVariantsHavePaid } from "../lib/paidProduct";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "../ui/dialog";
import { EventTags } from "../ui/event-tags";
import { descriptionToPlainText } from "../lib/htmlToPlainText";
import { LISTING_NAME_MAX, NAME_COUNTER_FROM, listingNameTooLong } from "../lib/listingNameLimit";
import { DescriptionDialog, MediaManager, coverFromProduct, type FramedPhoto, type MediaCover } from "@cobuntu/management-ui-shared";
import { type MediaItem } from "../ui/sortable-media-gallery";
import { COVER_SIZE_HINT } from "../lib/coverFormat";
import { replaceWithCrop } from "../lib/replaceWithCrop";
import { type UploadedFile } from "../ui/file-upload-zone";
import { cn } from "../ui/utils";
import { PriceEditModal } from "./PriceEditModal";
import type { MemberPricingScope } from "./MemberPricingSection";
import { ProductManagementConfigProvider } from "../config";
import { type DraftTier, type DonationDraft } from "./PriceEditModal/types";
import { parseCapacity } from "./PriceEditModal/CapacityControl";
import { blankTier, blankDonation, formSummary, tierFormMode } from "./PriceEditModal/helpers";
import { DonationsField } from "./PriceEditModal/DonationsField";
import { CategoryPickerRow, type CategoryOption } from "./CategoryPickerRow";
import { WizardStepBanner, DismissibleTipBanner } from "./wizard-banners";
import { useStripeStatus } from "../lib/useStripeStatus";
import {
  type ProductConditionValue, type ParcelClassValue,
} from "./PhysicalDetailsFields";
import {
  MembershipTierPicker,
  toTierAccessValue,
  fromTierAccessValue,
  tierAccessSummary,
  ceilingFor,
  clampToCeiling,
  tierAccessConsequence,
  type TierAccessValue,
  type MembershipTier,
  PolicyIcon,
  AudienceMeter,
  tierAccessLevel,
  RefundPolicyField,
  type RefundPolicyValue,
  DiscardPrompt,
  ConfirmLeaveModal,
} from "@cobuntu/management-ui-shared";
import {
  FileText, Tag as TagIcon,
  Layers, MousePointerClick, ChevronRight, ClipboardList,
  Eye, EyeOff, UserCheck, Shield, ShieldCheck, Repeat,
  Image as ImageIcon, Plus, Check, X,
  PenLine, Wallet, Gift, CreditCard, AlertCircle, ListChecks, BadgePercent, CircleCheck, Users, Banknote, Heart,
} from "lucide-react";
import { ValueLinesModal, sumValueLines, formatMoney, type ValueLine, AccessSummaryCard } from "@cobuntu/management-ui-shared";
import { LearnPointsModal } from "./LearnPointsModal";
import { cleanLearnPoints } from "../lib/learnPoints";
import { SectionLabel, V2AddButton, V2Row, V2TicketRow, V2ToggleRow, V2WindowProvider, WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { StripeOwnerBanner, StripeOwnerPair, StripeOwnerProvider, type StripeOwnerValue } from "../ui/stripe-owner";
import { V2Section } from "../ui/v2-section";
import { StockWindow } from "./StockWindow";
import { CurrencyWindow, currencyDisplayName, currencySymbol } from "./CurrencyWindow";
import { stockOutcome } from "./PriceEditModal/SharedStockCard";
import { variantTakesMemberPricing } from "./memberPricesRow";
import type { CommunitySegment } from "./PriceEditModal/member-pricing";
import { ItemMemberPricesModal } from "./ItemMemberPricesModal";
import { firstInheritedOverPriceError, inheritedAmountOffCheck, itemMemberPricingSummary, tierMemberPricingSource, type ItemMemberPrice } from "./itemMemberPricing";
import { MemberPriceError, MemberPriceWarning } from "./MemberPriceList";

import { useProductT, getProductT } from "../i18n/productCopy";
// draftMode makes ZERO API calls (mount fetch, member-pricing fetch, and
// FormStep's load/persist are all gated on `!draftMode` or a saved tier id),
// so the create-time wizard needs only a stub config to satisfy
// useProductManagementConfig — no provider wiring in the consumer apps. The
// real connected-Stripe check happens at the parent's create-product submit.
const DRAFT_CONFIG_STUB = {
  apiBaseUrl: "",
  authHeaders: () => ({}),
  stripeConnectUrl: () => "",
};

// ─── Currencies ────────────────────────────────────────────────

const SUPPORTED_CURRENCIES = [
  { code: "EUR", name: "Euro", symbol: "€", flag: "🇪🇺" },
  { code: "USD", name: "US Dollar", symbol: "$", flag: "🇺🇸" },
  { code: "GBP", name: "British Pound", symbol: "£", flag: "🇬🇧" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$", flag: "🇧🇷" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF", flag: "🇨🇭" },
  { code: "CAD", name: "Canadian Dollar", symbol: "$", flag: "🇨🇦" },
  { code: "AUD", name: "Australian Dollar", symbol: "$", flag: "🇦🇺" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", flag: "🇯🇵" },
];

function getCurrencySymbol(code: string): string {
  return SUPPORTED_CURRENCIES.find(c => c.code === code)?.symbol || code;
}

/**
 * The variant row's price line and fact strip (feat/variant-row-facts).
 *
 * Sellers were missing that capacity, files, a licence and stock are configured
 * INSIDE a variant — the row only showed a name + price, so those felt absent.
 * The card now surfaces whatever the variant has set, so the properties are
 * visible and the row plainly reads "open me to edit". Facts render only when
 * present, so a bare free variant stays a one-liner.
 */
function variantPriceLabel(t: DraftTier): string {
  if (t.priceMode === "pwyw") return getProductT("marketplaceUi.productUi")("common.payWhatYouWant");
  // A BLANK price is not free: it is unfinished, and Save refuses it ("Price
  // required for ..."). Reading "Free" hid the one variant that needed a
  // price (PBN Bug 1, 2026-11-05).
  if ((t.price ?? "").trim() === "") return getProductT("marketplaceUi.productUi")("productForm.priceNeeded");
  const p = parseFloat(t.price);
  if (Number.isNaN(p)) return getProductT("marketplaceUi.productUi")("productForm.priceNeeded");
  // Zero is an amount like any other (€0), never "Free".
  const base = `${getCurrencySymbol(t.currency)}${p <= 0 ? "0" : t.price}`;
  return t.isRecurring ? `${base}/${t.recurringInterval || "mo"}` : base;
}
/**
 * The fact strip under each variant card.
 *
 * Curated-always, rest when-set: the core properties a buyer should learn ARE
 * editable (so they discover them) show even when unset — "Capacity: Unlimited",
 * "Sign-up form: Not set". The niche / type-specific ones only appear once set,
 * so the strip teaches without turning into clutter.
 *
 * Type-aware: "Files" and "Licence" are digital-only, so on a PHYSICAL product
 * they are dropped (showing "Files: None" on a boxed item would mislead, not
 * teach). Condition/Postage are the physical-shape fields and stay when-set per
 * the product decision.
 */
function variantFacts(t: DraftTier, isPhysical: boolean): { k: string; v: string }[] {
  const out: { k: string; v: string }[] = [];

  // ── Curated — always shown, so buyers discover the knob even when it's unset.
  // 0 is a real cap (sold out on purpose), not "unlimited" (T-449).
  const cap = parseCapacity(t.capacity);
  out.push({ k: getProductT("marketplaceUi.productUi")("productForm.capacity"), v: cap != null ? String(cap) : getProductT("marketplaceUi.productUi")("common.unlimited") });

  if (!isPhysical) {
    const fileCount = (t.files?.length ?? 0) + (t.links?.length ?? 0);
    out.push({ k: getProductT("marketplaceUi.productUi")("productForm.files"), v: fileCount > 0 ? String(fileCount) : getProductT("marketplaceUi.productUi")("productForm.none") });
    out.push({ k: getProductT("marketplaceUi.productUi")("productForm.licence"), v: (t.licenseTerms && t.licenseTerms.trim()) ? getProductT("marketplaceUi.productUi")("productForm.set") : getProductT("marketplaceUi.productUi")("common.notSet") });
  }

  const formCount = t.draftForm?.fields?.length ?? t.formFieldCount ?? 0;
  out.push({ k: getProductT("marketplaceUi.productUi")("productForm.signUpForm"), v: formCount > 0 ? getProductT("marketplaceUi.productUi")("productForm.questionCount", { count: formCount }) : getProductT("marketplaceUi.productUi")("common.notSet") });

  // ── Niche / type-specific — only once set, to keep the strip from bloating.
  const dl = parseInt(t.maxDownloads, 10);
  if (!isPhysical && t.maxDownloads && !Number.isNaN(dl) && dl > 0) out.push({ k: getProductT("marketplaceUi.productUi")("productForm.downloads"), v: getProductT("marketplaceUi.productUi")("productForm.downloadsMax", { count: dl }) });
  if (isPhysical && t.condition && t.condition.trim()) out.push({ k: getProductT("marketplaceUi.productUi")("productForm.condition"), v: t.condition });
  if (isPhysical && t.parcelSize && t.parcelSize.trim()) out.push({ k: getProductT("marketplaceUi.productUi")("productForm.postage"), v: t.parcelSize });
  if (t.attrs && t.attrs.length > 0) out.push({ k: getProductT("marketplaceUi.productUi")("productForm.attributes"), v: String(t.attrs.length) });
  return out;
}

// ─── Types ─────────────────────────────────────────────────────

interface Tag { id: string; name: string; }

/**
 * The words this form uses for the thing being sold.
 *
 * ── Why a prop and not a `noun` string ─────────────────────────────────────
 *
 * The form says "product" in six places, and the course wizard renders the
 * same form for something nobody calls a product. Passing a single noun and
 * interpolating it would produce "Add tags to help people discover your
 * course" correctly and "About your product" only by luck - the sentences
 * differ by more than one word, and a template that pretends otherwise reads
 * like a translation.
 *
 * So each string is overridable and every one defaults to what it says today.
 * A consumer that passes nothing is byte-identical to before, which is what
 * makes this safe to land under the marketplace.
 *
 * These are NOT translated, and neither are the strings they replace: this
 * package hardcodes its English. That is a real gap and a separate piece of
 * work; naming it here so the next person does not assume the override is the
 * thing that broke i18n.
 */
export interface ProductFormLabels {
  namePlaceholder?: string;
  descriptionTitle?: string;
  descriptionHint?: string;
  descriptionPlaceholder?: string;
  tagsTitle?: string;
  tagsHint?: string;
  ctaHint?: string;
  /**
   * The decorative lead-in banner above the name field (feat/wizard-presets-
   * and-banners). Not part of DEFAULT_LABELS below: its default text is
   * derived from `productType` (product vs course), not a single fixed
   * string, so it is computed inline where `productType` is in scope rather
   * than baked into this static map.
   */
  basicsBannerTitle?: string;
  basicsBannerSubtitle?: string;
  /** The banner above the pricing-step preset cards. Same reasoning as above. */
  pricingBannerTitle?: string;
  pricingBannerSubtitle?: string;
  /** The banner above the Policies & access (settings) step. Same reasoning as above. */
  settingsBannerTitle?: string;
  settingsBannerSubtitle?: string;
}

const DEFAULT_LABELS: Required<Pick<ProductFormLabels,
  "namePlaceholder" | "descriptionTitle" | "descriptionHint" | "descriptionPlaceholder" | "tagsTitle" | "tagsHint" | "ctaHint">> = {
  namePlaceholder: "Product Name",
  descriptionTitle: "Product Description",
  descriptionHint: "Describe your product. What will customers get?",
  descriptionPlaceholder: "Write your product description...",
  tagsTitle: "Product Tags",
  tagsHint: "Add tags to help people discover your product.",
  ctaHint: "The action button on your product card. Default: \u201cBuy Now\u201d. Max 15 characters.",
};

/** DEFAULT_LABELS in the host's language (its English stays the fallback). */
function defaultLabels(tp: (key: string) => string): typeof DEFAULT_LABELS {
  return {
    namePlaceholder: tp("productForm.namePlaceholder"),
    descriptionTitle: tp("productForm.descriptionTitle"),
    descriptionHint: tp("productForm.descriptionHint"),
    descriptionPlaceholder: tp("productForm.descriptionPlaceholder"),
    tagsTitle: tp("productForm.tagsTitle"),
    tagsHint: tp("productForm.tagsHint"),
    ctaHint: tp("productForm.ctaHint"),
  };
}

export interface ProductFormData {
  /**
   * The product's (or course's) own sign-up form (T-421), set on the v2
   * Variants & sign-up step: asked by every variant without its own, variants
   * added later too. null = no questions. Emitted on the v2 slices only.
   */
  sharedForm?: { fields: any[]; stepLabels?: string[] } | null;
  /** The units / seats all variants share (T-442), "" = none. v2 slices only. */
  stockLimit?: string;
  name: string;
  description: string;
  tags: Tag[];
  /** Community taxonomy. null = unfiled. Sub-category is only ever set with its parent. */
  categoryId: string | null;
  subCategoryId: string | null;
  mediaItems: MediaItem[];
  /**
   * The made cover the seller chose over the photos (backend
   * docs/features/listing-covers.md): one of the nine ids, or null for "the
   * first photo is the cover". Present only once the seller changed it, or
   * when `initialData` carried it, so a form that never offered the picker
   * never clears a stored choice. Sent as the `coverStyle` form field ("" for
   * null).
   */
  coverStyle?: string | null;
  productFiles: UploadedFile[];
  /** External link deliverables staged on the form — revealed to verified
   *  buyers post-purchase (feat/create-form-link). Persisted on create via the
   *  upload job's `links` field. Empty for physical products. */
  links: { label: string; url: string }[];
  isPaid: boolean;
  price: string;
  currency: string;
  isRecurring: boolean;
  recurringInterval: "monthly" | "yearly";
  ctaText: string;
  // View gate — who can see the product detail page. MEMBERS_ONLY hides
  // the product from non-members entirely (404). Backend column added
  // 2026-05-20 by feat/visibility-overrides; backend defaults to the
  // community's effective MARKETPLACE visibility when omitted on create.
  viewability: "PUBLIC" | "MEMBERS_ONLY";
  // Action gate — who can purchase. MEMBERS_ONLY blocks non-member
  // checkout (finances service rejects with 403). Same default
  // resolution as viewability.
  accessibility: "PUBLIC" | "MEMBERS_ONLY";
  /**
   * Membership tiers granted view / buy access, refining the two gates above.
   *
   * EMPTY means "every tier", not "nobody" - the same rule the backend
   * applies, where no rows means unrestricted. That is what lets every
   * listing predating this feature keep working with no backfill.
   */
  viewTierIds: string[];
  buyTierIds: string[];
  /**
   * Buyer-approval gate. When true, a purchase lands in PENDING escrow until
   * the seller approves (paid → funds held; free → entitlement gate). Mirrors
   * the event Require-Approval toggle; backend column products.requiresApproval.
   */
  requiresApproval?: boolean;
  /**
   * The seller's answer to "can a buyer who owns this buy it again?", or
   * undefined when they have not given one.
   *
   * THREE states, not two, and the third is why this is optional rather than
   * defaulted. undefined means the column stays NULL, which the backend reads
   * as "work it out from the listing" (a course or a digital product with
   * files cannot be re-bought; anything else can). Emitting a concrete boolean
   * for an untouched switch would freeze that derivation for ever, on every
   * product anyone happens to open the form for.
   */
  allowRepeatPurchase?: boolean;
  /**
   * The seller's refund policy. null = Standard (platform default window);
   * { mode:'default', customBuyerWindowDays:0 } = no self-service refunds. The
   * create DTO + comprehensive update both accept it.
   */
  refundPolicy?: RefundPolicyValue;
  /**
   * What the buyer gets, each line with a value in cents (PBN feedback L2).
   * The page shows them as a value stack ending with the member discount,
   * which comes from member pricing, so only the lines are edited here.
   * Always emitted; create sends it only when non-empty, edit only on change.
   */
  valueLines?: ValueLine[];
  /**
   * A COURSE's "What you will learn": short plain-text points (up to 8 of 120
   * characters, docs/features/course-learn-points.md in the backend). Emitted
   * always; create sends it only when non-empty, edit only on change. Ignored
   * for anything but a course (the backend refuses it there).
   */
  learnPoints?: string[];
  /**
   * The RESOLVED answer as the backend currently sees it, seeding the switch.
   * Read-only: the form never emits this. It exists so the switch can show the
   * truth for a listing whose seller has said nothing, WITHOUT this component
   * reimplementing the derivation and drifting from it.
   */
  canRepeatPurchase?: boolean;
  /**
   * Tier list — populated only when the consumer renders this form with
   * `showTiers={true}` AND the user has flipped on multi-tier mode.
   * Single-price mode leaves this empty and uses `price` / `currency`
   * instead. The two modes are mutually exclusive; the backend rejects
   * a payload that sends both.
   */
  tiers: DraftTier[];
  /**
   * Donation sidecar. Always present but `enabled: false` by default —
   * the parent emits `donationDraftToPayload(donation)` which returns
   * `null` for disabled donations.
   */
  donation: DonationDraft;
  /**
   * Always null now. It carried the old "Member prices" step's first error;
   * that step is gone (T-448) and the whole-item window refuses to save an
   * invalid price itself. Still emitted so hosts that read it keep compiling.
   */
  memberPricingError?: string | null;
  /**
   * The product's (course's) member prices, set once for every paid variant
   * that inherits them (T-448), as the item route takes them (money in the
   * smallest unit). The create request has no field for these, so the host
   * writes them with saveItemMemberPricing once the product id exists (after
   * the listing request, for a seller's own product). Empty when none.
   */
  itemMemberPricing?: ItemMemberPrice[];
  /**
   * Physical-only. NULL on every other product type, and that is enforced
   * rather than assumed: the backend normaliser THROWS if a digital product
   * carries either, so the emit below nulls them whenever productType is not
   * PHYSICAL. A consumer can append whatever this form emits without checking.
   */
  condition: ProductConditionValue | null;
  parcelClass: ParcelClassValue | null;
  // (viewability + accessibility declared above — both default PUBLIC.)
}

export interface ProductFormProps {
  communityTag: string;
  /**
   * Caller-supplied Stripe-connected status that overrides this form's own
   * internal `useStripeStatus(communityTag)` check for the "Paid" preset
   * card gating.
   *
   * Why this exists: `useStripeStatus` hits the COMMUNITY-scoped, admin-gated
   * `GET /api/communities/:communityTag/stripe/connected` endpoint. A seller
   * who has genuinely connected Stripe but is not a community admin gets a
   * 403 there, which collapses to `connected: false` — the "Paid" card then
   * shows locked even though Stripe is really connected. Host apps that
   * already know the real, USER-scoped answer (e.g. via
   * `GET /api/users/me/stripe/status`) pass it here instead of letting this
   * form re-derive a wrong one.
   *
   * Omitted → byte-identical to before: the form still calls
   * `useStripeStatus` itself and uses its result unchanged.
   */
  stripeStatusOverride?: {
    connected: boolean;
    connectUrl?: string | null;
    /**
     * The leave-for-Stripe pop-up's words when the account is not the
     * viewer's own: a COMMUNITY-owned listing pays out to the community, so the
     * pop-up says the community needs Stripe and connectUrl opens the
     * community's Stripe setup. Each field omitted keeps the default wording.
     */
    copy?: { title?: string; message?: string; confirm?: string };
  };
  /**
   * Who the "Paid" / "Free with donations" Stripe gate is actually about.
   *
   * "community" (default — byte-identical to before) checks the community's
   * own Stripe account via `useStripeStatus`. "personal" is for a member/
   * personal-owned listing, where it is the SELLER's own account that matters
   * — this threads through to `useStripeStatus`'s ownerType so the internal
   * check hits `/api/users/me/stripe/status` instead of the community-scoped,
   * admin-gated endpoint. Irrelevant when `stripeStatusOverride` is supplied,
   * since the host app has already resolved the correct answer itself.
   */
  ownership?: "community" | "personal";
  /**
   * Whose picture and name the creation wizard's Stripe banner shows beside the Stripe tile:
   * the seller's own on a personal product, the community's on a community-owned one. Only
   * the wizard's pages draw it; the manage form ignores these.
   */
  userName?: string;
  userAvatar?: string | null;
  communityName?: string;
  communityIcon?: string | null;
  /**
   * Override the words this form uses for the thing being sold.
   *
   * Omitted everywhere except the course wizard, which renders this form for
   * something nobody calls a product. Every key defaults to what it says
   * today, so an omitted prop is byte-identical to before.
   */
  labels?: ProductFormLabels;
  /**
   * The community's product categories, loaded by the CONSUMER.
   *
   * Not fetched here on purpose: the create wizard runs against a stub config
   * with an empty apiBaseUrl and makes zero API calls, which is what lets
   * consumers embed this form without wiring a provider. The row hides itself
   * when this is empty or omitted, so a community with no taxonomy sees no
   * picker rather than an empty one.
   */
  categories?: CategoryOption[];
  initialData?: Partial<ProductFormData>;
  /**
   * The product's id: the wizard's draft row (which the created product keeps)
   * or the product being edited. Given, the photos offer the cover picker, and
   * the made cover shown is the one the product has (it is picked from the
   * id). Absent, the first photo is the cover, as before.
   */
  listingId?: string;
  onChange?: (data: ProductFormData) => void;
  showErrors?: boolean;
  /**
   * When true, paid products can opt into multiple price tiers + a
   * donation sidecar via an "Advanced pricing" toggle. Defaults to
   * `false` so existing callers keep the simple single-price form.
   */
  showTiers?: boolean;
  /**
   * When true, the built-in Visibility section (viewability + accessibility)
   * is NOT rendered — the consumer takes over rendering it elsewhere (e.g. a
   * right-column config panel) and owns those two values at submit. The form
   * still emits its default PUBLIC/PUBLIC in onChange; the consumer overrides.
   */
  hideVisibility?: boolean;
  /**
   * The community's membership tiers, for the access picker. Passed in, not
   * fetched: the form makes no API calls of its own, and an empty list simply
   * renders "no membership tiers yet".
   */
  membershipTiers?: MembershipTier[];
  /** Tier ids currently granted view / buy access, from the listing. */
  initialViewTierIds?: string[];
  initialBuyTierIds?: string[];
  /**
   * When true, the built-in Buyer-approval section is NOT rendered — the
   * consumer owns the requireApproval toggle elsewhere (e.g. a shared
   * "Product Options" config card) and stamps it at submit. The form still
   * emits `requiresApproval` in onChange; the consumer overrides. Mirrors
   * hideVisibility.
   */
  hideApproval?: boolean;
  /**
   * When true, the "Can be bought more than once" (repeat-purchase) row is NOT
   * rendered AND the form stamps `allowRepeatPurchase: false` in onChange.
   *
   * For COURSES: a course is always bought once — a second purchase grants a
   * learner nothing new — so the toggle is a decision with one right answer.
   * Hiding it removes the clutter and guarantees the correct value regardless of
   * any stale draft/initialData. Default false keeps products (digital/physical)
   * showing the toggle as before.
   */
  hideRepeatPurchase?: boolean;
  /**
   * What is being sold. Drives the physical-only row, and nothing else.
   *
   * Defaults to DIGITAL so every existing caller is byte-identical: the row
   * does not render and both physical fields emit null. The community app's
   * create wizard passes the seller's choice from its type step; the admin
   * passes the product's own type when editing.
   */
  productType?: "DIGITAL" | "PHYSICAL" | "COURSE";
  /**
   * When true (default), the form renders its own "Link deliverables" section
   * (staged into ProductFormData.links, persisted on create). The EDIT drawer
   * passes false — it manages links itself against the live product, so the
   * form must not render a second, conflicting section there.
   */
  showLinkDeliverables?: boolean;
  /**
   * Which half of the form to render, so a wizard can spread ONE mounted
   * instance across two steps without splitting its state:
   *   - "listing"  → name, photos, description, tags, category, CTA
   *   - "commerce" → postage/condition, stock, files, links, pricing tiers,
   *                  per-tier license, approval, community access
   *   - "all" (default) → everything, one page. The manage/edit drawer and the
   *                  admin single-page form pass nothing and get "all", so they
   *                  are unaffected.
   * Only VISIBLE blocks change; state, onChange, and every modal stay mounted
   * regardless of page, so opening a dialog on one page and switching pages
   * never loses its contents.
   */
  /**
   * Creation wizard v2 (T-445) adds three slices: "details" (= listing),
   * "tickets" (variants & sign-up: the variants, approval and refunds) and
   * "access" (access & purchases: who can see it and buy it, the summary of
   * what that adds up to, and repeat purchase). The older slices and "all"
   * (manage drawer, admin) are unchanged.
   */
  page?: "listing" | "commerce" | "settings" | "members" | "all" | "details" | "tickets" | "access";
  /**
   * No effect; accepted so existing hosts keep compiling.
   *
   * WHY a no-op: it used to move member prices onto a wizard step of their own
   * (page="members") and hide the row and the variant editor's section. The v2
   * wizard has no such step, so a host passing true lost member prices
   * entirely. Since T-448 they are one "Member prices" row for the whole
   * product, always on the variants step, with each variant choosing the
   * product's prices or its own in its editor.
   */
  memberPricesStep?: boolean;
  /**
   * Surfaces community member (tier) pricing inside the draftMode tier wizard
   * so per-segment discount overrides can be configured at CREATE time (they
   * ride the create payload, created atomically with each tier). Community-
   * owned products only — the consumer passes its own ownership signal
   * (e.g. `isCommunityOwned`). Off → the section is not rendered, matching a
   * member selling their own product. Default false.
   *
   * Since 2026-11-09 a member's own product can carry member prices too, for
   * the members of the community it is created in; pass
   * `memberPricingScope="seller"` with it.
   */
  showMemberPricing?: boolean;
  /**
   * Whose member prices the tier editor sets; see PriceEditModal's prop of
   * the same name. Defaults from `ownership` ("personal" → "seller"), which
   * hosts that don't pass `ownership` should not rely on: pass it explicitly.
   */
  memberPricingScope?: MemberPricingScope;
  /**
   * The API the member-pricing reads go to, for a host whose API is NOT its
   * same origin with a cookie session (the admin app: another host, Bearer
   * token). It feeds the memberships list for the "Member prices" row and the
   * draft tier editor's own-prices section. Omitted, both stay same-origin
   * with no headers, as the community app needs.
   *
   * Only the member-pricing reads use it: the draft editor still makes no
   * other call (every other one needs a saved product).
   */
  memberPricingApi?: { apiBaseUrl: string; authHeaders: () => Record<string, string> };
  /**
   * The currency a NEW item starts in (T-519). A saved draft keeps its own
   * (`initialData.currency`). Omitted: EUR, the backend's default. It used to
   * be USD, which priced euro communities' products in dollars without anyone
   * choosing it.
   */
  defaultCurrency?: string;
}

// ─── Component ─────────────────────────────────────────────────

/**
 * The form, with every dialog opened from it taking the playful window look when
 * it is one of the wizard's slices (V2WindowProvider crosses portals). On the
 * single-page form and in the manage drawer it is off.
 */
export function ProductForm(props: ProductFormProps) {
  const inWizard = props.page === "details" || props.page === "tickets" || props.page === "access";
  return (
    <V2WindowProvider on={inWizard}>
      <ProductFormInner {...props} />
    </V2WindowProvider>
  );
}

function ProductFormInner({ communityTag, initialData, listingId, onChange, showErrors, showTiers, hideVisibility, hideApproval, hideRepeatPurchase, categories, membershipTiers = [], initialViewTierIds, initialBuyTierIds, productType = "DIGITAL", showLinkDeliverables = true, page = "all", showMemberPricing = false, memberPricingScope, labels, stripeStatusOverride, ownership = "community", memberPricingApi, defaultCurrency, userName, userAvatar, communityName, communityIcon }: ProductFormProps) {
  const tp = useProductT("marketplaceUi.productUi");
  /* Merged once rather than at each use, so a partial override cannot leave
   * one string reading "course" beside another still reading "product". */
  const L = { ...defaultLabels(tp), ...(labels ?? {}) };
  /*
   * The product/course copy-swap mechanism, reused rather than reinvented.
   *
   * `productType === "COURSE"` is the SAME flag `hideRepeatPurchase` already
   * keys off of above (the course wizard passes it for the identical reason:
   * one form, two nouns). The two new wizard banners below interpolate this
   * noun into their default copy instead of hardcoding "product", while
   * still going through `labels` first so a consumer can override the exact
   * wording (e.g. a non-English-shaped sentence) without this component
   * needing to know every caller's phrasing.
   */
  const noun = productType === "COURSE" ? "course" : "product";
  const basicsBannerTitle = labels?.basicsBannerTitle ?? tp("productForm.letSStartWithThe");
  const basicsBannerSubtitle = labels?.basicsBannerSubtitle ?? tp("productForm.giveYourANamePeople", { noun: noun });
  const pricingBannerTitle = labels?.pricingBannerTitle ?? tp("productForm.configureYourSBusinessModel", { noun: noun });
  const pricingBannerSubtitle = labels?.pricingBannerSubtitle ?? tp("productForm.chooseHowPeopleCanGet");
  const settingsBannerTitle = labels?.settingsBannerTitle ?? tp("productForm.setYourSPolicies", { noun: noun });
  const settingsBannerSubtitle = labels?.settingsBannerSubtitle ?? tp("productForm.chooseHowBuyersInteractWith");
  // Form state
  const [name, setName] = useState(initialData?.name || "");
  const [description, setDescription] = useState(initialData?.description || "");
  // Collapsed-row preview. htmlToPlainText, not an inline tag-strip: the rich
  // text editor emits &nbsp; for runs of spaces, and stripping tags alone left
  // those entities rendering literally as "Test&nbsp;product" in the row under
  // the field the seller had just filled in (reported 2026-08-08).
  const descriptionPreview = descriptionToPlainText(description);
  const [tags, setTags] = useState<Tag[]>(initialData?.tags || []);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>(initialData?.mediaItems || []);
  /*
   * THE COVER CHOICE (ProductFormData.coverStyle). `coverStyleSent` records
   * that the seller changed it (or the caller seeded it), so the field is
   * emitted only then. The made cover is drawn from the name, the kind and the
   * seller this form shows.
   */
  const [coverStyle, setCoverStyle] = useState<string | null>(initialData?.coverStyle ?? null);
  const coverStyleSent = useRef(initialData?.coverStyle !== undefined);
  const chooseCoverStyle = useCallback((next: string | null) => {
    coverStyleSent.current = true;
    setCoverStyle(next);
  }, []);
  const imagesCover = useMemo<MediaCover | null>(() => listingId ? {
    listing: coverFromProduct(
      { id: listingId, name, productType },
      { sellerName: (ownership === "community" ? communityName : userName) ?? null },
    ),
    style: coverStyle,
    onStyleChange: chooseCoverStyle,
  } : null, [listingId, name, productType, ownership, communityName, userName, coverStyle, chooseCoverStyle]);
  // Deliverables (files / external links / licence) now live INSIDE each
  // variant (VariantEditView), not at the product level, so the old
  // product-level productFiles / links state and their modals are gone. The
  // ProductFormData fields remain (other code may reference the type) but the
  // form emits them as empty arrays — the per-tier data travels on `tiers`.
  const [isPaid, setIsPaid] = useState(initialData?.isPaid || false);
  const [price, setPrice] = useState(initialData?.price || "");
  const [currency, setCurrency] = useState(initialData?.currency || defaultCurrency || "EUR");
  const [isRecurring, setIsRecurring] = useState(initialData?.isRecurring || false);
  const [recurringInterval, setRecurringInterval] = useState<"monthly" | "yearly">(initialData?.recurringInterval || "monthly");
  const [ctaText, setCtaText] = useState(initialData?.ctaText || "");
  const [viewability, setViewability] = useState<"PUBLIC" | "MEMBERS_ONLY">(initialData?.viewability || "PUBLIC");
  /*
   * The picker's own shape. MEMBERS_ONLY with no granted tiers reads as "all
   * members", never as an empty selection - the no-backfill rule surfacing in
   * the UI, and why every product that predates this opens as All members.
   */
  const [viewAccess, setViewAccess] = useState<TierAccessValue>(
    toTierAccessValue(initialData?.viewability ?? "PUBLIC", initialViewTierIds),
  );
  const [buyAccess, setBuyAccess] = useState<TierAccessValue>(
    toTierAccessValue(initialData?.accessibility ?? "PUBLIC", initialBuyTierIds),
  );
  /* One translation for both the payload and the icons, so they cannot drift. */
  const viewResolved = fromTierAccessValue(viewAccess);
  const buyResolved = fromTierAccessValue(buyAccess);
  /*
   * ── Buying is a subset of seeing ──────────────────────────────────
   *
   * These were two independent pieces of state, so "visible to Founding
   * only" plus "anyone can buy it" was reachable and saveable. Not a hole -
   * the view gate runs first, so a non-member never reaches the buy button -
   * but the card asserted something untrue, and whoever set it believed they
   * had opened sales to the public.
   *
   * The buy picker is handed a ceiling instead of being validated after the
   * fact: an option the view setting excludes is never offered. Narrowing
   * view drags buy back with it, which is why view goes through a setter
   * rather than being set directly.
   */
  const buyCeiling = ceilingFor(viewAccess);
  const changeViewAccess = (next: TierAccessValue) => {
    setViewAccess(next);
    setBuyAccess((prev) => clampToCeiling(prev, ceilingFor(next)));
  };
  const [accessibility, setAccessibility] = useState<"PUBLIC" | "MEMBERS_ONLY">(initialData?.accessibility || "PUBLIC");
  const [requiresApproval, setRequiresApproval] = useState(initialData?.requiresApproval || false);
  /*
   * Refund policy, seeded from initialData so an untouched form re-emits exactly
   * what the product already had (no accidental reset on edit). null = Standard
   * (platform default); { customBuyerWindowDays: 0 } = no self-service refunds.
   * The create DTO + the comprehensive update both accept `refundPolicy`.
   */
  const [refundPolicy, setRefundPolicy] = useState<RefundPolicyValue>(
    (initialData as { refundPolicy?: RefundPolicyValue } | undefined)?.refundPolicy ?? null,
  );
  /*
   * undefined until the seller touches it, so an untouched switch emits
   * NOTHING and the column stays NULL. `??` and not `||`: an existing "no"
   * is false, and `||` would read that as untouched and silently re-derive it.
   */
  const [allowRepeatPurchase, setAllowRepeatPurchase] = useState<boolean | undefined>(
    initialData?.allowRepeatPurchase,
  );
  /* What the switch SHOWS: the seller's answer if they gave one, else the
     backend's resolved value, else yes. Never a local re-derivation. */
  const repeatShown = allowRepeatPurchase ?? initialData?.canRepeatPurchase ?? true;

  // Multi-tier mode — opt-in even when `showTiers` is true. Single-price
  // stays the default so the simple "I just want one price" path doesn't
  // get blown up with tier cards.
  const [multiTier, setMultiTier] = useState(initialData?.tiers && initialData.tiers.length > 0);
  const [tiers, setTiers] = useState<DraftTier[]>(initialData?.tiers && initialData.tiers.length > 0 ? initialData.tiers : [blankTier({ currency })]);
  const [donation, setDonation] = useState<DonationDraft>(initialData?.donation || blankDonation(currency));
  // The product's own sign-up form (T-421), edited inside the variant editor.
  const [sharedForm, setSharedForm] = useState<{ fields: any[]; stepLabels?: string[] } | null>(initialData?.sharedForm ?? null);
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [stockLimit, setStockLimit] = useState<string>(initialData?.stockLimit ?? "");

  /*
   * ── Pricing presets ("Free" / "Paid" / "Free with donations") ──────────
   *
   * A three-card quick-setup row above the variant list, so a seller who
   * just wants "free" or "paid" never has to open the tier editor to get
   * there. It writes the SAME state the tier editor and the donations field
   * write (tiers[].price, donation.enabled) — there is no separate preset
   * state to drift from the real config.
   */
  type PricingPreset = "free" | "paid" | "donations";

  /*
   * Dirty = the seller has touched tier/donation config manually (via the
   * tier editor or the donations field) since the last preset applied.
   * Pristine (false) is also true on first render, before anything has been
   * configured at all — a fresh "Standard" / price "0" tier has nothing to
   * lose, so the very first preset tap should never need a confirm.
   */
  const [pricingDirty, setPricingDirty] = useState(false);
  /* The preset awaiting a discard-confirm, or null when none is pending. */
  const [pendingPreset, setPendingPreset] = useState<PricingPreset | null>(null);
  /* Confirm before leaving the wizard for Stripe Connect onboarding — a
     seller tapping "Paid" with no warning and landing on another site was a
     jarring pattern interrupt (feedback). */
  const [confirmingStripeLeave, setConfirmingStripeLeave] = useState(false);

  /*
   * Derived fresh on every render from the actual tier/donation state —
   * never written to directly — so the card highlight cannot disagree with
   * what the tier editor or the donations field just changed underneath it.
   * Checked against the FIRST tier only: presets are a single-price quick
   * path, and a seller who has gone multi-tier with divergent prices has
   * moved past what three cards can represent (their variants keep working;
   * the cards just stop claiming to summarize them precisely).
   */
  function pricingPresetFor(ts: DraftTier[], d: DonationDraft): PricingPreset {
    const p = parseFloat(ts[0]?.price ?? "0");
    const hasPrice = !Number.isNaN(p) && p > 0;
    // Paid wins even with donations also enabled — spelled out in the spec
    // this implements: a paid tier plus donations is closest to "Paid".
    if (hasPrice) return "paid";
    return d.enabled ? "donations" : "free";
  }
  const activePricingPreset = pricingPresetFor(tiers, donation);

  function applyPricingPreset(preset: PricingPreset) {
    if (preset === "paid") {
      // Never fabricate a price. A tier that already has one keeps it;
      // an unpriced/free one is cleared to "" so the seller's own number is
      // the first thing that lands there, not an invented default.
      const firstTierHadNoPrice = !(parseFloat(tiers[0]?.price || "0") > 0);
      setTiers((ts) => ts.map((t) => ({
        ...t,
        price: parseFloat(t.price || "0") > 0 ? t.price : "",
      })));
      setDonation((d) => ({ ...d, enabled: false }));
      /*
       * Clearing the price leaves the card un-highlighted (the derived
       * "selected" state only flips once a price > 0 exists) and nothing
       * else on screen changes -- tapping "Paid" looked like it did nothing
       * (feedback). Opening the price editor right away gives the seller
       * somewhere to actually type the amount, instead of a silent no-op.
       */
      if (firstTierHadNoPrice && tiers[0]) openTierEditor(tiers[0].localId);
    } else {
      setTiers((ts) => ts.map((t) => ({ ...t, price: "0" })));
      setDonation((d) => ({ ...d, enabled: preset === "donations" }));
    }
    setPricingDirty(false);
  }

  /*
   * The tap handler every preset card calls. Applies immediately when there
   * is nothing to lose (pristine, or the tapped preset is already the active
   * one) and only interrupts with DiscardPrompt when the seller manually
   * configured something that preset would overwrite.
   */
  function tapPricingPreset(preset: PricingPreset) {
    if (!pricingDirty || activePricingPreset === preset) {
      applyPricingPreset(preset);
      return;
    }
    setPendingPreset(preset);
  }

  /* Stripe-connected gate for the "Paid" card — see ../lib/useStripeStatus
   * for why this is a local hook rather than a cross-package dependency.
   *
   * Called UNCONDITIONALLY (even when `stripeStatusOverride` is supplied) so
   * hook-call order never depends on a prop — React requires the same hooks
   * in the same order on every render, and gating this behind a prop check
   * would violate that. When an override is passed, its result is simply not
   * used below; `stripeStatus` is computed from the override instead.
   *
   * Why an override exists at all: this hook hits the COMMUNITY-scoped,
   * admin-gated `/api/communities/:communityTag/stripe/connected` endpoint.
   * A seller with Stripe genuinely connected, but who is not a community
   * admin, gets a 403 there, which this hook correctly collapses to
   * `connected: false` for safety — but that is the WRONG answer for the
   * "Paid" preset gate, which cares whether *this seller* can charge, not
   * whether they admin the community. A host app that already computed the
   * correct user-scoped answer (e.g. via `GET /api/users/me/stripe/status`)
   * passes it as `stripeStatusOverride` instead of letting this mismatched
   * check override it. */
  const internalStripeStatus = useStripeStatus(communityTag, ownership === "personal" ? "personal" : "community");
  const stripeStatus = stripeStatusOverride
    ? {
        connected: stripeStatusOverride.connected,
        loading: false,
        known: true,
        connectUrl: stripeStatusOverride.connectUrl ?? internalStripeStatus.connectUrl,
      }
    : internalStripeStatus;

  /*
   * Whose account would be paid, for the wizard's Stripe banner and the variant
   * window's notice. Only the creation wizard's pages get it; the manage form keeps
   * its plain notice. The banner itself shows only on a PROVEN "not connected"
   * (`known`), never on a failed or forbidden lookup.
   */
  const v2Slices = page === "details" || page === "tickets" || page === "access";
  const stripeOwnerValue: StripeOwnerValue | null = v2Slices
    ? {
        ownership: ownership === "personal" ? "personal" : "community",
        userName,
        userAvatar,
        communityName,
        communityIcon,
        connectUrl: stripeStatus.connectUrl || null,
        connected: !!stripeStatus.connected,
      }
    : null;
  const stripeBannerOwner = stripeOwnerValue && stripeStatus.known && !stripeStatus.connected ? stripeOwnerValue : null;

  // Dismissible "Good to know" tip at the foot of the pricing step. Local
  // state only — see wizard-banners.tsx's DismissibleTipBanner doc comment
  // for why this does not persist across remounts.
  const [pricingTipDismissed, setPricingTipDismissed] = useState(false);

  // UI state
  const [isDescriptionOpen, setIsDescriptionOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(initialData?.categoryId ?? null);
  const [subCategoryId, setSubCategoryId] = useState<string | null>(initialData?.subCategoryId ?? null);
  const [isTagsOpen, setIsTagsOpen] = useState(false);
  const [valueLines, setValueLines] = useState<ValueLine[]>(initialData?.valueLines ?? []);
  const [isValueLinesOpen, setIsValueLinesOpen] = useState(false);
  const [learnPoints, setLearnPoints] = useState<string[]>(() => cleanLearnPoints(initialData?.learnPoints));
  const [isLearnPointsOpen, setIsLearnPointsOpen] = useState(false);
  const [isStockOpen, setIsStockOpen] = useState(false);
  const [isCurrencyOpen, setIsCurrencyOpen] = useState(false);
  const [isCtaOpen, setIsCtaOpen] = useState(false);

  /*
   * Condition, parcel size and stock are NOT product-level facts, and this
   * form no longer asks for them. Every one of them is a property of a single
   * VARIANT: a variant owns its own `products` row (product_tiers.productId is
   * unique) carrying condition/parcelClass/shippingPrice, and its stock is
   * `product_tiers.capacity`. The variant editor already asks for all three
   * (its "The item" block and its Stock stepper), the buyer's detail page
   * describes the SELECTED variant, and checkout charges postage off
   * `selectedTier.products.shippingPrice`.
   *
   * They used to render here for the single-variant case, hidden once Advanced
   * pricing was on. That escape hatch is gone: the redesigned form ALWAYS seeds
   * a variant ("Standard"), so there is no longer a shape where the parent row
   * is the thing being bought. Left on the form they were a second control
   * writing a row nobody reads, and a seller who set a condition here watched
   * the variant keep its own.
   *
   * `condition` / `parcelClass` are still EMITTED, unchanged, from whatever the
   * product already had. Dropping them from the payload would have this form
   * silently clear a stored value on every edit, which is a different bug.
   */
  const condition = initialData?.condition ?? null;
  const parcelClass: ParcelClassValue = initialData?.parcelClass ?? "STANDARD";
  const isPhysical = productType === "PHYSICAL";

  // ─── Photos (MediaManager, see the Photos section below) ───
  /*
   * A framed photo becomes a gallery item kept as a FILE until save (the
   * consumer uploads `item.file`, lib/productMediaUpload). Re-framing or
   * replacing a photo that was already SAVED makes it a new, unsaved item in
   * the same slot (replaceWithCrop): saved photos are never re-uploaded, so
   * keeping the old id would show the new framing and save the old one.
   */
  function commitPhoto(photo: FramedPhoto, replacing?: MediaItem): MediaItem {
    if (replacing) return replaceWithCrop(replacing, photo.dataUrl);
    return { id: crypto.randomUUID(), preview: photo.dataUrl, type: "image", file: photo.file };
  }
  // Tier wizard (the shared PriceEditModal in draftMode). Opened from the
  // Advanced-pricing summary row; commits drafts back into `tiers`/`donation`.
  const [showTierModal, setShowTierModal] = useState(false);
  // Which tier the modal opens on (edit an existing one, or a freshly-added
  // blank). The tier LIST lives inline in this form now, so the modal jumps
  // straight to the per-tier edit screen.
  const [editTierLocalId, setEditTierLocalId] = useState<string | undefined>(undefined);
  // Open the editor scrolled to its Member pricing section (the pricing
  // step's "Member prices" row) rather than at the top.
  const [focusMemberPricing, setFocusMemberPricing] = useState(false);
  const openTierEditor = (localId: string, atMemberPricing = false) => {
    setMultiTier(true);
    setEditTierLocalId(localId);
    setFocusMemberPricing(atMemberPricing);
    setShowTierModal(true);
  };

  /*
   * The community's tiers, for the "Member prices" row and step: the row shows
   * only when there is a tier to price for, and names them in its summary; the
   * step lists them. The same same-origin read the tier editor makes in draft
   * mode (a seller reads the community's public tiers, a leader every tier).
   *
   * A leader's list is `member-pricing/segments?scope=community`, NOT the
   * leaders' `segments` route: that one is the tier ADMIN list and needs
   * COMMUNITY_MANAGE_TIERS, while creating the item needs only *_CREATE, so a
   * leader who could create the item got a 403 here and member pricing hid
   * itself without a word (Pathseekers, 2026-11-12).
   *
   * Read ONCE per community and scope rather than on every page switch, and
   * with a status, so the step can tell "still loading" and "did not load"
   * from "this community has no tiers" instead of showing nothing for all three.
   */
  /*
   * The draft tier editor's config: the zero-call stub, pointed at the host's
   * API when it gave one, so a variant's own member prices can list the
   * community's memberships there too (its only call in draft mode).
   */
  const draftConfig = useMemo(
    () => (memberPricingApi
      ? { ...DRAFT_CONFIG_STUB, apiBaseUrl: memberPricingApi.apiBaseUrl, authHeaders: () => memberPricingApi.authHeaders() }
      : DRAFT_CONFIG_STUB),
    [memberPricingApi],
  );
  const effectiveMemberPricingScope: MemberPricingScope =
    memberPricingScope ?? (ownership === "personal" ? "seller" : "community");
  const [pricingSegments, setPricingSegments] = useState<CommunitySegment[]>([]);
  const [segmentsStatus, setSegmentsStatus] = useState<"loading" | "ready" | "error">("loading");
  const segmentsReload = 0;
  const fetchedSegmentsKey = useRef<string | null>(null);
  const wantsSegments = !!showMemberPricing && !!showTiers && !!communityTag
    && (page === "all" || page === "commerce" || page === "tickets");
  const segmentsKey = `${communityTag}|${effectiveMemberPricingScope}|${segmentsReload}`;
  useEffect(() => {
    if (!wantsSegments || fetchedSegmentsKey.current === segmentsKey) return;
    fetchedSegmentsKey.current = segmentsKey;
    let cancelled = false;
    let done = false;
    setSegmentsStatus("loading");
    const path = effectiveMemberPricingScope === "seller"
      ? "member-pricing/segments"
      : "member-pricing/segments?scope=community";
    fetch(
      `${memberPricingApi?.apiBaseUrl ?? ""}/api/communities/${encodeURIComponent(communityTag)}/${path}`,
      memberPricingApi ? { headers: memberPricingApi.authHeaders() } : undefined,
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => {
        done = true;
        if (cancelled) return;
        setPricingSegments(Array.isArray(d) ? d : []);
        setSegmentsStatus("ready");
      })
      .catch(() => {
        done = true;
        if (cancelled) return;
        // Not remembered as fetched, so "Try again" (or coming back) re-reads.
        fetchedSegmentsKey.current = null;
        setSegmentsStatus("error");
      });
    return () => {
      cancelled = true;
      // Left mid-flight (a page switch): forget it, so the next visit reads again.
      if (!done) fetchedSegmentsKey.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsSegments, segmentsKey]);

  /*
   * The product's (course's) member prices (T-448): one set for every paid
   * variant that takes the product's prices, now and later. Held here while
   * creating and emitted as `itemMemberPricing`; the host writes them once the
   * product exists. A variant that keeps its own prices carries them on its
   * draft (draftMemberPricing) as before.
   */
  const [itemMemberPricing, setItemMemberPricing] = useState<ItemMemberPrice[]>(
    () => (Array.isArray(initialData?.itemMemberPricing) ? initialData!.itemMemberPricing! : []),
  );
  const [isItemPricesOpen, setIsItemPricesOpen] = useState(false);
  /*
   * The product's amount off above a variant that inherits it (T-448): the
   * backend refuses it, so the wizard does not move on. Emitted as
   * memberPricingError, which the hosts' Next and final commit already refuse
   * on and show; the variant's row says it too. An amount off EQUAL to the
   * price is allowed (a warning, freeWarningLines).
   */
  const memberPricingError: string | null = showMemberPricing && pricingSegments.length > 0
    ? firstInheritedOverPriceError(
      tiers.filter((t) => !t.deleted && variantTakesMemberPricing(t)),
      itemMemberPricing, pricingSegments, tp,
    )?.message ?? null
    : null;

  /**
   * A tier being added but not yet committed.
   *
   * It is NOT written into `tiers` up front. It used to be — addAndEditTier
   * appended a blankTier and then opened the modal — and since the modal's
   * direct-open footer says "Cancel" and only calls onClose(), backing out left
   * that tier behind. Every one was named "Standard" (blankTier defaults to
   * indexHint 1), so cancelling three times produced three identical rows.
   * Reported 2026-08-09 as "opening/closing the modal creates a new tier".
   *
   * onDraftCommit is now the only thing that writes `tiers`.
   */
  const [pendingNewTier, setPendingNewTier] = useState<DraftTier | null>(null);

  const addAndEditTier = () => {
    // indexHint from the current count, so the second tier is "Tier 2" rather
    // than a second "Standard".
    const nt = blankTier({ currency, indexHint: tiers.filter(t => !t.deleted).length + 1 });
    setPendingNewTier(nt);
    openTierEditor(nt.localId);
  };

  /** Shared by every path that closes the modal — commit or not. */
  const closeTierModal = () => {
    setShowTierModal(false);
    setProductFormOpen(false);
    setPendingNewTier(null);
    setEditTierLocalId(undefined);
    setFocusMemberPricing(false);
  };

  // Notify parent
  useEffect(() => {
    /*
     * `isPaid` and "should we send tiers" are two different questions. They
     * used to be one, and that silently threw away work.
     *
     * isPaid stays strictly PRICE-derived: it drives the Stripe gate and the
     * disabled state on Submit, so a free tier must never flip it true or a
     * seller with no Stripe account gets blocked from a free listing.
     *
     * What changed is the second question. The old rule emitted
     * `tiers: paid ? named : []`, so a FREE tier carrying a capacity and a
     * registration form emitted ZERO tiers and both were discarded — "free
     * product, 50 seats, with an application form" was configurable and
     * unsavable. A tier is now submitted when the seller actually configured
     * it: it charges, or it caps supply, or it asks questions, or they named
     * it something of their own. The untouched seed tier still emits nothing,
     * so a plain free product is unchanged.
     *
     * The backend already supports all of this — it accepts a zero-price tier,
     * requires no Stripe for one, persists capacity and the form, and enforces
     * stock inside the free-checkout transaction.
     */
    /* A parcel has no download channel — see the `tiers:` emit below. */
    const withoutDigitalDelivery = (t: DraftTier): DraftTier =>
      isPhysical ? { ...t, files: [], links: [] } : t;
    /*
     * A variant that stopped charging (set back to free after its member
     * prices were set) shows no member prices section, so its rows could
     * neither be seen nor removed. Free variants never get a member price
     * (T-448), so they are dropped on emit, like the deliverables above: set a
     * price again and they come back.
     */
    const withoutStrayMemberPricing = (t: DraftTier): DraftTier =>
      t.draftMemberPricing && !variantTakesMemberPricing(t)
        ? { ...t, draftMemberPricing: null }
        : t;

    const named = tiers.filter(t => !t.deleted && t.name.trim());
    const paid = named.some(t => t.priceMode === "pwyw" || (!!t.price && parseFloat(t.price) > 0));
    onChange?.({
      name, description, tags, categoryId, subCategoryId, mediaItems,
      ...(coverStyleSent.current ? { coverStyle } : {}),
      /*
       * Product-level deliverables are retired: files, external links, and the
       * licence now live INSIDE each variant (VariantEditView → the DraftTier
       * files/links/licenseTerms). These two fields stay on ProductFormData for
       * type compatibility but the form no longer populates them — the per-tier
       * data travels on `tiers` below (File objects intact on tiers[i].files[j]).
       */
      productFiles: [],
      links: [],
      isPaid: paid,
      price: "",
      currency,
      isRecurring: false,
      recurringInterval, ctaText,
      /*
       * Derived from the picker, which is the source of truth for both axes.
       * The stored shape is an enum plus grant rows; deriving here rather than
       * tracking the enum separately is what stops the summary and the rows
       * disagreeing.
       */
      viewability: viewResolved.visibility,
      accessibility: buyResolved.visibility,
      viewTierIds: viewResolved.tierIds,
      buyTierIds: buyResolved.tierIds,
      requiresApproval,
      // Seeded from initialData, so an untouched edit re-emits the same value and
      // a create emits null (= platform default / Standard).
      refundPolicy,
      valueLines,
      // A non-course never carries the list, whatever a stale draft held.
      learnPoints: productType === "COURSE" ? learnPoints : [],
      // Spread, not a key: an untouched switch must not put the field in the
      // payload at all, or the backend records an answer nobody gave. A course
      // (hideRepeatPurchase) always stamps false — it is bought once, and the
      // toggle is hidden, so the value must not depend on a stale draft.
      ...(hideRepeatPurchase
        ? { allowRepeatPurchase: false }
        : allowRepeatPurchase === undefined
          ? {}
          : { allowRepeatPurchase }),
      /*
       * NULLED for anything that is not physical, and this is the guard, not a
       * tidy-up. normalisePhysicalFields THROWS a ValidationError when a
       * digital product arrives carrying `condition` or `parcelClass` — it
       * refuses to silently drop them, because dropping quietly is how a caller
       * ships believing it set something. So the form must not emit them.
       *
       * Doing it HERE rather than at each consumer's submit is the same
       * argument the normaliser itself makes: two consumers remembering the
       * same rule is one consumer eventually forgetting it. Whatever this form
       * emits is safe to append as-is.
       */
      condition: isPhysical ? condition : null,
      parcelClass: isPhysical ? parcelClass : null,
      /*
       * Every named tier, free or paid, touched or not — not only the "real"
       * ones.
       *
       * This used to emit `[]` for a tier nobody had customized beyond its
       * auto-seeded name ("Standard", price "0"), on the theory that an
       * entirely untouched tier wasn't worth sending. That was fine while a
       * product could legitimately have zero tiers. It stopped being fine the
       * day at least one tier became a hard requirement to publish
       * (2026-10-31): the untouched "Standard" seed is exactly what satisfies
       * that requirement for a plain free product, and dropping it at emit
       * made the wizard's own "Add at least one variant" check fail against a
       * tier it was looking straight at on screen — a free product with one
       * never-edited tier could be seen, but never submitted. `named` is the
       * same bar `configuredTiers` already uses for what the UI even shows as
       * a tier card, so emit now agrees with what's on screen.
       *
       * `withoutDigitalDelivery` when the product is physical: the deliverables
       * that used to hang off the product now hang off each VARIANT, and the
       * rule that protected them has to move with them.
       *
       * The rule: files and external links are DELIVERY, not description. They
       * land in a private bucket and are handed to the buyer on purchase. A
       * seller who fills in a variant while the listing is Digital, then steps
       * back and switches it to Physical, can no longer see those rows — the
       * variant editor renders the physical shape core instead. Emitting them
       * anyway ships the parcel buyer a download the seller believes they
       * removed, with nothing on screen having said so.
       *
       * Emptied on EMIT, not cleared from state, exactly as the product-level
       * rule did: switch back to Digital and the deliverables are still there.
       */
      tiers: named.map(withoutDigitalDelivery).map(withoutStrayMemberPricing),
      donation,
      memberPricingError,
      itemMemberPricing: showMemberPricing ? itemMemberPricing : [],
      // v2 slices only (T-421); the drawer and admin ("all") keep per-variant forms.
      ...(page === "details" || page === "tickets" || page === "access" ? { sharedForm, stockLimit } : {}),
    });
  }, [name, description, tags, categoryId, subCategoryId, mediaItems, currency, recurringInterval, ctaText, viewAccess, buyAccess, requiresApproval, refundPolicy, valueLines, learnPoints, allowRepeatPurchase, hideRepeatPurchase, tiers, donation, condition, parcelClass, isPhysical, memberPricingError, sharedForm, stockLimit, itemMemberPricing, showMemberPricing, coverStyle]); // eslint-disable-line react-hooks/exhaustive-deps

  // Configured tiers drive the Pricing row summary + tier cards. A blank
  // seed tier ("Standard") counts once the user has named it.
  const configuredTiers = tiers.filter(t => !t.deleted && t.name.trim());
  // The variants a member price applies to (see variantTakesMemberPricing).
  const memberPricedTiers = configuredTiers.filter(variantTakesMemberPricing);
  /*
   * The whole product's "Member prices" row (T-448). Shown once the community
   * has a membership to price for; while every variant is free it stays,
   * greyed, saying a paid variant comes first (free variants never get a
   * member price), so the option is never a surprise.
   */
  const showMemberPricesRow = !!showMemberPricing && pricingSegments.length > 0;
  const memberPricesRowEnabled = memberPricedTiers.length > 0;
  const itemPricesSummary = itemMemberPricingSummary(itemMemberPricing, pricingSegments, currency, tp);
  const memberPricesRowSub = !memberPricesRowEnabled
    ? tp("itemMemberPrices.rowNeedsPaid")
    : itemPricesSummary ?? tp("itemMemberPrices.rowOff");
  // "Own member prices" on a paid variant that keeps its own (decision 3).
  const ownPricesNote = (t: DraftTier): string | null =>
    showMemberPricesRow && variantTakesMemberPricing(t) && tierMemberPricingSource(t) === "OWN"
      ? tp("itemMemberPrices.ownRowSub")
      : null;
  const openItemPrices = () => { if (memberPricesRowEnabled) setIsItemPricesOpen(true); };
  /*
   * The product's amount off against a variant's price (a variant added or
   * re-priced after the prices were set), on the variant's row and in its
   * editor: more than the price is an error ("VIPs gets €50 off, more than
   * this variant costs", and Next refuses, see memberPricingError); exactly
   * the price is a warning ("VIPs would get this variant free").
   */
  const freeWarningLines = (t: DraftTier) => {
    if (!showMemberPricesRow || !variantTakesMemberPricing(t)) return [];
    const check = inheritedAmountOffCheck(itemMemberPricing, pricingSegments, t, tp);
    return [
      ...check.rowErrors.map((line) => (
        <MemberPriceError key={`over-${line}`} row testId="variant-row-over-price-error">{line}</MemberPriceError>
      )),
      ...check.free.map((name) => (
        <MemberPriceWarning key={name} row testId="variant-row-free-warning">{tp("itemMemberPrices.wouldBeFreeRow", { name })}</MemberPriceWarning>
      )),
    ];
  };

  /*
   * Name length. The counter stays hidden until the last fifth of the budget,
   * so a seller typing a normal title never sees a number at all -- it appears
   * when it starts to matter, which is also the moment a paste blows past it.
   */
  const nameLeft = LISTING_NAME_MAX - name.trim().length;
  const nameTooLong = listingNameTooLong(name);

  // Which page's blocks to render. Default "all" → all true → byte-identical to
  // before, so the drawer and admin single-page form are unaffected. The wizard
  // splits the form across pages: "listing" (details), "commerce" (variants +
  // pricing + donations) and "settings" ("Policies & access" — approval +
  // repeat-purchase). Explicit membership rather than `!== x` so a new page can
  // never silently fall into a block it does not own.
  const showListing = page === "all" || page === "listing" || page === "details";
  const showCommerce = page === "all" || page === "commerce" || page === "tickets";
  const showSettings = page === "all" || page === "settings";
  // v2 splits the settings slice the way it did for events: approval and
  // refunds decide who gets in and on what terms, so they go with the
  // variants; who can see it, who can buy it and repeat purchase are the
  // access step ("Access & purchases" on the canvas).
  const showApproval = showSettings || page === "tickets";
  const showRefunds = showSettings || page === "tickets";
  const showRepeat = showSettings || page === "access";
  const showCommunityAccess = (page === "all" || page === "commerce" || page === "access") && !hideVisibility;

  /*
   * "What buyers get", each line with a value (PBN feedback L2). The lines carry
   * money, so while creating they are asked for on the pricing step and nowhere
   * else: the v2 step draws its own row under "Optional", the older wizard
   * (page="commerce") draws this one beside Donations. The details step never
   * asks. The one-page form (page="all", editing) keeps it with the details.
   */
  const valueLinesRow = (
    <button type="button" onClick={() => setIsValueLinesOpen(true)}
      className="group w-full flex items-center gap-3 rounded-[14px] bg-white border border-black/[.08] px-4 py-3 text-left transition-[border-color] duration-150 hover:border-black/[.2] cursor-pointer">
      {valueLines.length > 0 ? (
        <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-4 w-4" strokeWidth={3.5} /></span>
      ) : (
        <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-black/[.06] text-black/[.64] shrink-0"><ListChecks className="h-4 w-4" /></span>
      )}
      <span className="flex-1 min-w-0">
        <span className={`block text-sm truncate ${valueLines.length > 0 ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{valueLines.length > 0 ? tp("productForm.whatBuyersGet") : tp("productForm.addWhatBuyersGet")}</span>
        <span className={`block text-[12.5px] truncate ${valueLines.length > 0 ? "text-zinc-500" : "text-zinc-400"}`}>
          {valueLines.length > 0
            ? `${valueLines.length} ${valueLines.length === 1 ? "line" : "lines"} · ${formatMoney(sumValueLines(valueLines), currency)} total value`
            : tp("productForm.listWhatSIncludedAnd")}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
    </button>
  );

  return (
    <StripeOwnerProvider value={stripeOwnerValue}>
    <div className="space-y-6">
      {showListing && (<>
      {/* ─── Basics banner ─── purely decorative lead-in, no input of its
           own; sits above the name field it introduces. Copy swaps
           product/course via the same `productType` flag the rest of this
           form already keys off of (see `noun` above). */}
      {/* Pencil glyph — "naming/starting" the listing, not a generic
          decorative icon. Each banner's icon must read as the step it
          sits above (basics vs pricing), never interchangeable. */}
      {/* The v2 wizard's step title already says this; the lead-in only stays on the older pages. */}
      {page !== "details" && (
        <WizardStepBanner
          icon={<PenLine className="h-[18px] w-[18px]" />}
          title={basicsBannerTitle}
          subtitle={basicsBannerSubtitle}
        />
      )}

      {/* ─── Product name — big inline title (borderless, matches event) ─── */}
      <div>
        {/*
          * In the wizard the name is the one field people skipped: it read as a pale
          * heading, not an input. It now has a label, a visible box and an ink border on
          * focus, and it takes the cursor on load. A press of Next with no name shows the
          * red line (showErrors) and the wizard scrolls here. Manage keeps the plain title.
          */}
        {page === "details" ? (
          <>
            <div className="mb-2 flex items-baseline justify-between">
              <label htmlFor="product-name" className="text-[13px] font-semibold text-zinc-900">{L.namePlaceholder}</label>
              <span className="text-xs text-zinc-500">{tp("productForm.nameRequiredTag")}</span>
            </div>
            <input
              id="product-name"
              autoFocus={!initialData?.name}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={tp("productForm.namePlaceholderWizard", { noun })}
              aria-invalid={nameTooLong || (showErrors && !name.trim()) || undefined}
              aria-required="true"
              className={`h-[60px] w-full rounded-xl border-2 bg-white px-4 text-[22px] font-semibold text-zinc-900 outline-none transition-shadow placeholder:font-medium placeholder:text-zinc-400 focus:shadow-[0_0_0_4px_rgba(24,24,27,.08)] ${
                showErrors && !name.trim() ? "border-red-600" : "border-zinc-300 focus:border-zinc-900"
              }`}
            />
            {showErrors && !name.trim() ? (
              <p className="mt-2 text-[13px] font-medium text-red-600" role="alert">{tp("productForm.nameRequiredShort")}</p>
            ) : (
              <p className="mt-2 text-[13px] text-zinc-500">{tp("productForm.nameHelper")}</p>
            )}
          </>
        ) : (
        <input id="product-name" value={name} onChange={e => setName(e.target.value)} placeholder={L.namePlaceholder}
          aria-invalid={nameTooLong || undefined}
          className="w-full text-[28px] font-bold text-zinc-900 placeholder:text-zinc-300 bg-transparent border-none outline-none p-0 leading-tight" />
        )}
        {/* Soft, rounded error treatment matching the form's language
            elsewhere (rounded pills/badges, muted tints) instead of a
            sharp-cornered box or a plain triangle-and-text row. Icon +
            message together, never color alone. Validation logic
            unchanged — still only shows when showErrors && no name. */}
        {page !== "details" && showErrors && !name.trim() && (
          <p className="inline-flex items-center gap-1.5 mt-2 text-[13px] font-medium text-amber-700">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {tp("productForm.giveYourProductAName")}
          </p>
        )}
        {/*
          * Silent until it is nearly relevant, then a countdown, then a plain
          * statement of how much has to go. Absent entirely for the ordinary
          * short title, which is almost every title.
          */}
        {nameLeft <= NAME_COUNTER_FROM && (
          <p className={`mt-2 text-[13px] tabular-nums ${nameTooLong ? "text-red-600 font-medium" : "text-zinc-400"}`}>
            {nameTooLong
              ? `${-nameLeft} too many. A name this long is a description, not a title.`
              : `${nameLeft} left`}
          </p>
        )}
      </div>

      {/* ─── Photos ─── the shared MediaManager (@cobuntu/management-ui-shared):
           one wide drop area, an upload modal with drag and drop, each photo
           framed after at 4:3 (the shape every card shows the cover in, see
           lib/coverFormat), then reorder by drag, re-frame, replace, make
           cover or remove. Photos stay files until the product is saved. */}
      <MediaManager
        items={mediaItems}
        onChange={setMediaItems}
        aspect={4 / 3}
        maxItems={5}
        hint={tp("productForm.bestAt", { size: COVER_SIZE_HINT })}
        commit={commitPhoto}
        cover={imagesCover}
      />
      </>)}

      {/* ─── Detail rows — done-states (check + snippet when filled) + hover
           motion. Split into a LISTING group (description · tags · category ·
           CTA) and a COMMERCE group (postage · stock · files · links) so the
           create wizard can show each on its own step via `page`; "all" renders
           both, listing first. ─── */}
      {showListing && (
      <div className="space-y-2.5">
        <button type="button" onClick={() => setIsDescriptionOpen(true)}
          className="group w-full flex items-center gap-3 rounded-[14px] bg-white border border-black/[.08] px-4 py-3 text-left transition-[border-color] duration-150 hover:border-black/[.2] cursor-pointer">
          {descriptionPreview ? (
            <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-4 w-4" strokeWidth={3.5} /></span>
          ) : (
            // Colored badge, not a flat icon — distinct accent per row type
            // so the list reads as several kinds of thing, not one repeated
            // glyph (feat/wizard-presets-and-banners).
            <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-black/[.06] text-black/[.64] shrink-0"><FileText className="h-4 w-4" /></span>
          )}
          <span className="flex-1 min-w-0">
            <span className={`block text-sm truncate ${descriptionPreview ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{descriptionPreview ? tp("common.description") : tp("productForm.addDescription")}</span>
            {/* Subtitle in BOTH states — L.descriptionHint explains what the
                field is for when unanswered, so an empty row isn't bare. */}
            <span className={`block text-[12.5px] truncate ${descriptionPreview ? "text-zinc-500" : "text-zinc-400"}`}>
              {descriptionPreview || L.descriptionHint}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
        </button>

        {/* Category above tags: categories take priority (a product's single
            primary classification) over tags (secondary, free-form, many
            per product) -- swapped from the original description/tags/
            category order per the user's explicit call. */}
        <CategoryPickerRow
          categories={categories ?? []}
          categoryId={categoryId}
          subCategoryId={subCategoryId}
          noun="product"
          onChange={({ categoryId: c, subCategoryId: sc }) => {
            setCategoryId(c);
            setSubCategoryId(sc);
          }}
        />

        <button type="button" onClick={() => setIsTagsOpen(true)}
          className="group w-full flex items-center gap-3 rounded-[14px] bg-white border border-black/[.08] px-4 py-3 text-left transition-[border-color] duration-150 hover:border-black/[.2] cursor-pointer">
          {tags.length > 0 ? (
            <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-4 w-4" strokeWidth={3.5} /></span>
          ) : (
            <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-black/[.06] text-black/[.64] shrink-0"><TagIcon className="h-4 w-4" /></span>
          )}
          <span className="flex-1 min-w-0">
            <span className={`block text-sm truncate ${tags.length > 0 ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{tags.length > 0 ? tp("common.tags") : tp("productForm.addTags")}</span>
            <span className={`block text-[12.5px] truncate ${tags.length > 0 ? "text-zinc-500" : "text-zinc-400"}`}>
              {tags.length > 0 ? tags.map(t => t.name).join(" · ") : L.tagsHint}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
        </button>

        {/* A course's "What you will learn", between Tags and the call to action.
            Optional, so it never blocks creating a course; it travels with the
            rest of the draft. Courses only: the backend refuses it elsewhere. */}
        {productType === "COURSE" && (
          <button type="button" onClick={() => setIsLearnPointsOpen(true)}
            className="group w-full flex items-center gap-3 rounded-[14px] bg-white border border-black/[.08] px-4 py-3 text-left transition-[border-color] duration-150 hover:border-black/[.2] cursor-pointer">
            {learnPoints.length > 0 ? (
              <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-4 w-4" strokeWidth={3} /></span>
            ) : (
              <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-black/[.06] text-black/[.64] shrink-0"><ListChecks className="h-4 w-4" /></span>
            )}
            <span className="flex-1 min-w-0">
              <span className={`block text-sm truncate ${learnPoints.length > 0 ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{learnPoints.length > 0 ? tp("learnPoints.title") : tp("learnPoints.addTitle")}</span>
              <span className={`block text-[12.5px] truncate ${learnPoints.length > 0 ? "text-zinc-500" : "text-zinc-400"}`}>
                {learnPoints.length > 0 ? learnPoints.join(" · ") : tp("learnPoints.hint")}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
          </button>
        )}

        {/* Not in the creation wizards: there the row belongs to the pricing step. */}
        {page === "all" && valueLinesRow}

        <button type="button" onClick={() => setIsCtaOpen(true)}
          className="group w-full flex items-center gap-3 rounded-[14px] bg-white border border-black/[.08] px-4 py-3 text-left transition-[border-color] duration-150 hover:border-black/[.2] cursor-pointer">
          {ctaText.trim() ? (
            <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full shrink-0" style={{ background: "var(--brand-color, #18181b)", color: "var(--brand-on, #fff)" }}><Check className="h-4 w-4" strokeWidth={3.5} /></span>
          ) : (
            <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full bg-black/[.06] text-black/[.64] shrink-0"><MousePointerClick className="h-4 w-4" /></span>
          )}
          <span className="flex-1 min-w-0">
            <span className={`block text-sm truncate ${ctaText.trim() ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{tp("productForm.callToActionLabel")}<span className="font-normal text-zinc-400 text-[12.5px]">{ctaText.trim() ? "" : ` · ${tp("common.optional")}`}</span></span>
            {/* L.ctaHint is long — truncate rather than shorten, matching how
                the answered-state summary line already truncates. */}
            <span className={`block text-[12.5px] truncate ${ctaText.trim() ? "text-zinc-500" : "text-zinc-400"}`}>
              {ctaText.trim() ? `“${ctaText}”` : L.ctaHint}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
        </button>
      </div>
      )}

      {showCommerce && (
      <div className="space-y-2.5">
        {/* Condition, parcel size and stock used to render here for the
            single-variant case. They are per-VARIANT facts and the variant
            editor owns all three - see the note beside `condition` above. */}
        {/* Files, external links, and the licence that governs them are no
            longer product-level rows: every deliverable now lives INSIDE its
            variant (VariantEditView's Files / External links / Licence
            sections), reached by tapping a tier in the Pricing card below. */}
      </div>
      )}

      {/* ─── Product Options ─── one card, hairline-divided rows (mirrors the
           event "Event Options" card). Pricing is the first row and opens the
           SAME tier wizard events use. Visibility rows drop when
           `hideVisibility`; the approval row drops when `hideApproval`. */}
      {/* The "Product Options" eyebrow was removed 2026-08-09 — the rows say
          what they are, and the label was the only thing separating this card
          from the detail rows above it. */}
      {/* ─── Variants & sign-up (creation wizard v2) ──────────────────────────
          Built to the approved playful board, the twin of the events Tickets &
          sign-up step: the three entry cards; VARIANTS as slim rows with a dashed
          "Add variant"; FOR THE WHOLE PRODUCT / COURSE (stock or places, the
          sign-up form, approval); OPTIONAL (member prices, what buyers get,
          donations). The expanded variant card with its fact strip, the pricing
          banner, the tip and the separate approval card are not on this step.
          Every other page keeps the layout below. */}
      {page === "tickets" && showTiers && (() => {
        const isCourse = productType === "COURSE";
        const stockNum = stockLimit.trim() !== "" ? parseInt(stockLimit, 10) : null;
        const hasStock = stockNum != null && Number.isFinite(stockNum);
        const own = tiers.filter((t) => t.name.trim() && tierFormMode(t) === "own").map((t) => t.name.trim());
        const asks = formSummary(sharedForm);
        const formTitle = tp(isCourse ? "productForm.courseFormRow" : "productForm.productFormRow");
        const stockSub = (() => {
          if (!hasStock) return tp("productForm.stockOff");
          const o = stockOutcome(stockNum as number, configuredTiers.map((t) => parseCapacity(t.capacity)));
          return o.kind === "over" ? tp("sharedStock.outcomeOver", { total: o.total, limit: o.limit })
            : o.kind === "under" ? tp("sharedStock.outcomeUnder", { total: o.total, limit: o.limit })
            : o.kind === "uncapped" ? tp("sharedStock.outcomeUncapped", { limit: o.limit })
            : tp("sharedStock.hintSet");
        })();
        return (
          <div className="cw2 space-y-0" data-testid="variants-step-v2">
            <WizardMotionStyles />
            {/* No account to be paid into yet: say whose it is, with the pair of icons. */}
            {stripeBannerOwner && <StripeOwnerBanner owner={stripeBannerOwner} />}

            <V2Section first title={tp("productForm.sectionVariants")} sub={tp("productForm.sectionVariantsSub")}>
              {configuredTiers.map((t) => {
                // T-449: "" is unlimited; any number, 0 included, is a cap.
                const capN = parseCapacity(t.capacity);
                const cap = capN ?? 0;
                const hasCap = capN != null;
                const limit = hasCap && (hasStock ? Math.min(cap, stockNum as number) : cap) === 0
                  ? tp("productForm.variantSoldOut")
                  : hasStock
                    ? (hasCap ? tp("productForm.variantUpTo", { count: Math.min(cap, stockNum as number), total: stockNum as number }) : tp("productForm.variantAnyOf", { total: stockNum as number }))
                    : hasCap ? tp("productForm.variantLimit", { count: cap }) : tp("productForm.variantUnlimited");
                const form = tierFormMode(t) === "own" ? tp("productForm.variantOwnForm") : sharedForm ? formTitle : null;
                const blank = (t.price ?? "").trim() === "";
                const published = t.publishedAt !== null && t.publishedAt !== undefined;
                return (
                  <V2TicketRow
                    key={t.localId}
                    icon={<Layers size={19} strokeWidth={1.9} />}
                    name={t.name.trim() || tp("productForm.unnamedVariant")}
                    sub={(() => {
                      const line = [limit, form, ownPricesNote(t), published ? null : tp("productForm.variantDraft")].filter(Boolean).join(" · ");
                      const warn = freeWarningLines(t);
                      return warn.length === 0 ? line : <>{line}{warn}</>;
                    })()}
                    price={variantPriceLabel(t)}
                    priceNeeded={blank}
                    onClick={() => openTierEditor(t.localId)}
                  />
                );
              })}
              <V2AddButton onClick={addAndEditTier}>{tp("common.addVariant")}</V2AddButton>

              {/* T-519: ONE currency for the whole item, set here and nowhere
                  else in the wizard. Saving it rewrites every variant, the
                  donation and the member prices, so a checkout never mixes
                  currencies. Per-variant currencies are a later step. */}
              <V2Row
                icon={<Banknote size={19} strokeWidth={1.9} />}
                tint="indigo"
                title={tp("productForm.currencyRowTitle")}
                sub={tp("productForm.currencyRowSub", { currency: currencyDisplayName(currency), symbol: currencySymbol(currency) })}
                onClick={() => setIsCurrencyOpen(true)}
                testId="currency-row"
              />
            </V2Section>

            <V2Section title={tp("productForm.sectionDonations")} sub={tp("productForm.sectionDonationsSub")}>
              {/* One plain row, like capacity. It opens a window that holds the
                  on/off switch and every setting (T-529); nothing expands here. */}
              <div className="cw2-don">
                <DonationsField
                  renderRow={(row) => (
                    <V2Row
                      icon={<Heart size={19} strokeWidth={1.9} />}
                      tint="capacity"
                      title={row.title}
                      sub={row.sub}
                      value={row.value}
                      onClick={row.onOpen}
                      testId="donations-row"
                    />
                  )}
                  stripePair={stripeOwnerValue ? <StripeOwnerPair owner={stripeOwnerValue} size={36} ring="#fff" /> : undefined}
                  donation={donation}
                  onUpdate={(patch) => {
                    setDonation((d) => ({ ...d, ...patch }));
                    setPricingDirty(true);
                  }}
                  defaultCurrency={currency}
                  stripeConnected={stripeStatus.connected}
                  onNeedsStripe={() => {
                    if (stripeStatus.connectUrl) setConfirmingStripeLeave(true);
                  }}
                />
              </div>
            </V2Section>

            <V2Section title={tp("productForm.sectionRegistration")} sub={tp("productForm.sectionRegistrationSub")}>
              <V2Row
                icon={<Users size={19} strokeWidth={1.9} />}
                tint="capacity"
                title={tp(isCourse ? "productForm.placesRowTitle" : "productForm.stockRowTitle")}
                sub={stockSub}
                value={hasStock ? tp(isCourse ? "productForm.placesCount" : "productForm.stockInTotal", { count: stockNum as number }) : undefined}
                onClick={() => setIsStockOpen(true)}
                testId="shared-stock-row"
              />
              <V2Row
                icon={<ClipboardList size={19} strokeWidth={1.9} />}
                tint="form"
                title={formTitle}
                sub={`${asks || tp("sharedForm.rowEmpty")}${own.length > 0 ? ` · ${tp("sharedForm.rowOwn", { tickets: own.join(", "), count: own.length })}` : ""}`}
                onClick={() => { setEditTierLocalId(undefined); setProductFormOpen(true); setShowTierModal(true); }}
                testId="product-form-row"
              />
              <V2ToggleRow
                icon={<CircleCheck size={19} strokeWidth={1.9} />}
                tint="approval"
                title={tp("productForm.requireApprovalRow")}
                sub={requiresApproval ? tp("productForm.buyersApplyAndYouApprove") : tp(isCourse ? "productForm.anyoneCanEnrol" : "productForm.anyoneCanBuyStraightAway")}
                checked={requiresApproval}
                onToggle={() => setRequiresApproval(!requiresApproval)}
                testId="approval-row"
              />
            </V2Section>

            <V2Section title={tp("productForm.sectionExtras")} sub={tp("productForm.sectionExtrasSub")}>
              {/* T-448: the product's member prices, for every paid variant that
                  takes them, now and later. Greyed while every variant is free. */}
              {showMemberPricesRow && (memberPricesRowEnabled ? (
                <V2Row
                  icon={<BadgePercent size={19} strokeWidth={1.9} />}
                  tint="memberPrices"
                  title={tp("itemMemberPrices.rowTitle")}
                  sub={memberPricesRowSub}
                  onClick={openItemPrices}
                  testId="member-prices-row"
                />
              ) : (
                <button
                  type="button"
                  className="cw2-row"
                  disabled
                  aria-disabled="true"
                  data-testid="member-prices-row"
                  style={{ cursor: "default", background: "var(--mg-wash,#fafafa)" }}
                >
                  <span className="cw2-bub" aria-hidden style={{ background: "var(--mg-well-flat,#f4f4f5)", color: "#a1a1aa" }}>
                    <BadgePercent size={19} strokeWidth={1.9} />
                  </span>
                  <span className="cw2-t" style={{ color: "#a1a1aa" }}>
                    <b style={{ color: "#a1a1aa" }}>{tp("itemMemberPrices.rowTitle")}</b>
                    <span style={{ color: "#a1a1aa" }}>{memberPricesRowSub}</span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-zinc-200" aria-hidden />
                </button>
              ))}
              <V2Row
                icon={<ListChecks size={19} strokeWidth={1.9} />}
                tint="included"
                title={valueLines.length > 0 ? tp("productForm.whatBuyersGet") : tp(isCourse ? "productForm.addWhatLearnersGet" : "productForm.addWhatBuyersGet")}
                sub={valueLines.length > 0
                  ? `${valueLines.length} ${valueLines.length === 1 ? "line" : "lines"} · ${formatMoney(sumValueLines(valueLines), currency)} total value`
                  : tp("productForm.listWhatSIncludedAnd")}
                onClick={() => setIsValueLinesOpen(true)}
                testId="what-buyers-get-row"
              />
            </V2Section>

            {showRefunds && (multiTier ? formVariantsHavePaid(tiers) : Number(price) > 0) && (
              <div className="mt-8">
                <SectionLabel className="mb-2">{tp("productForm.refunds")}</SectionLabel>
                <RefundPolicyField value={refundPolicy} onChange={setRefundPolicy} anchor="PURCHASE" />
              </div>
            )}
          </div>
        );
      })()}

      {isCurrencyOpen && (
        <CurrencyWindow
          value={currency}
          isCourse={productType === "COURSE"}
          onSave={(next) => {
            // The item and everything priced inside it move together: the
            // create payload carries `currency` and each tier's own, and a
            // tier left behind would sell in the old currency.
            setCurrency(next);
            setTiers((ts) => ts.map((t) => ({ ...t, currency: next })));
            setDonation((d) => ({ ...d, currency: next }));
            setIsCurrencyOpen(false);
          }}
          onClose={() => setIsCurrencyOpen(false)}
        />
      )}

      {isStockOpen && (
        <StockWindow
          value={stockLimit}
          taken={0}
          isCourse={productType === "COURSE"}
          variantCapacities={configuredTiers.map((t) => (t.capacity.trim() === "" ? null : parseInt(t.capacity, 10)))}
          onSave={(next) => {
            setStockLimit(next);
            // No contradictions: lowering the shared limit below a variant's own
            // brings that variant down to match.
            const n = parseInt(next, 10);
            if (Number.isFinite(n) && n > 0) {
              setTiers((ts) => ts.map((t) => {
                const ownCap = parseInt(t.capacity, 10);
                return t.capacity.trim() !== "" && Number.isFinite(ownCap) && ownCap > n ? { ...t, capacity: String(n) } : t;
              }));
            }
            setPricingDirty(true);
            setIsStockOpen(false);
          }}
          onClose={() => setIsStockOpen(false)}
        />
      )}

      {page !== "tickets" && (showCommerce || showSettings || page === "access") && (showTiers || !hideVisibility || !hideApproval || !hideRepeatPurchase || page === "access") && (
        <div className="space-y-6">
          {/*
            * ── Variants ──
            *
            * The old in-card "Variants" title + subtext and the enclosing
            * wrapper card are GONE (feat/wizard-presets-and-banners). The
            * step this renders inside already carries its own title/subtitle
            * above the stepper (per the product spec), so a second "Variants"
            * header here was a redundant restatement, not new information.
            * The wrapper card is gone too — each tier keeps only its OWN
            * card, so a one-variant product (the common case) no longer
            * shows a card inside a card. "Add variant" moves to sit directly
            * below the last tier card, unwrapped, losing its dashed-border
            * treatment (that border read as "the edge of the variants panel",
            * which no longer exists) but keeping the dashed OUTLINE on the
            * button itself so it still reads as "add", not as a fourth tier.
            */}
          {showCommerce && showTiers && (
            <div className="space-y-3">
              {/* ── Pricing banner + quick-setup presets ──
                  Sits below the step's own title and above the tier cards.
                  The three cards write the SAME state the tier editor and
                  the donations field do (see the preset helpers above) —
                  there is no separate "preset" value stored anywhere. */}
              <WizardStepBanner
                icon={<Wallet className="h-[18px] w-[18px]" />}
                title={pricingBannerTitle}
                subtitle={pricingBannerSubtitle}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-stretch">
                {([
                  {
                    kind: "free" as const, label: tp("common.free"), icon: Gift,
                    desc: tp("productForm.noPaymentRequiredToGet"),
                    cardSelected: "cursor-pointer border-[var(--brand-color,#151515)] bg-white shadow-[inset_0_0_0_1px_var(--brand-color,#151515)]",
                    badgeSelected: "bg-[var(--brand-color,#151515)] text-white",
                  },
                  {
                    kind: "paid" as const, label: tp("productForm.paid"), icon: Wallet,
                    desc: tp("productForm.buyersPayToGetAccess"),
                    cardSelected: "cursor-pointer border-[var(--brand-color,#151515)] bg-white shadow-[inset_0_0_0_1px_var(--brand-color,#151515)]",
                    badgeSelected: "bg-[var(--brand-color,#151515)] text-white",
                  },
                  {
                    kind: "donations" as const, label: tp("productForm.freeWithDonations"), icon: CreditCard,
                    desc: tp("productForm.freeWithAnOptionalTip"),
                    cardSelected: "cursor-pointer border-[var(--brand-color,#151515)] bg-white shadow-[inset_0_0_0_1px_var(--brand-color,#151515)]",
                    badgeSelected: "bg-[var(--brand-color,#151515)] text-white",
                  },
                  // Explicit per-card classnames, not an interpolated
                  // `border-${accent}-300` string: Tailwind only generates
                  // the classes it can see literally in source, so a
                  // template-built class name would be silently absent from
                  // the built CSS.
                ]).map(({ kind, label, icon: PresetIcon, desc, cardSelected, badgeSelected }) => {
                  const selected = activePricingPreset === kind;
                  // "Paid" AND "Free with donations" both need a connected
                  // Stripe account — a donation is charged through the same
                  // Connect account a priced tier is. The card itself stays a
                  // real click target either way (feedback: a dead disabled
                  // card with nothing to click was a worse experience than
                  // one that guides the seller to connect Stripe). Only the
                  // VISUAL treatment is muted/locked.
                  const needsStripe = (kind === "paid" || kind === "donations") && !stripeStatus.connected;
                  return (
                    <button
                      key={kind}
                      type="button"
                      aria-label={label}
                      onClick={() => {
                        if (needsStripe) {
                          // Redirecting straight to Stripe with no warning is
                          // a jarring pattern interrupt (feedback) — confirm
                          // first instead of leaving immediately.
                          if (stripeStatus.connectUrl) setConfirmingStripeLeave(true);
                          return;
                        }
                        tapPricingPreset(kind);
                      }}
                      aria-pressed={selected}
                      className={cn(
                        "group h-full flex flex-col items-start text-left rounded-[14px] border px-3.5 py-3 transition-[border-color,box-shadow] duration-150 cursor-pointer",
                        needsStripe
                          ? "border-black/[.08] bg-black/[.02] hover:border-black/[.2]"
                          : selected
                            ? cardSelected
                            : "border-black/[.08] bg-white hover:border-black/[.2]",
                      )}
                    >
                      {/* Bigger icon + badge — a real visual anchor for the
                          card, not a tiny decoration. Same fixed size and top
                          position on every card so the three stay aligned
                          regardless of label/description length. */}
                      <span className={cn(
                        "flex items-center justify-center w-10 h-10 rounded-full mb-2 shrink-0",
                        needsStripe ? "bg-black/[.06] text-black/[.32]" : selected ? badgeSelected : "bg-black/[.06] text-black/[.64]",
                      )}>
                        <PresetIcon className="h-5 w-5" />
                      </span>
                      <p className={cn("text-[13px] font-semibold", needsStripe ? "text-zinc-500" : "text-zinc-800")}>{label}</p>
                      <p className={cn("text-[11.5px] mt-0.5 leading-snug", needsStripe ? "text-zinc-400" : "text-zinc-500")}>
                        {needsStripe ? tp("productForm.connectStripeToSellFor") : desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {configuredTiers.length > 0 && (
                <div className="space-y-2">
                  {configuredTiers.map((t, i) => (
                    /* The whole row opens the tier editor. The publish switch
                       that used to sit here is gone — publishing a tier lives
                       inside that editor's Availability section, so a second
                       copy here was one control writing another's value. */
                    /* An expanded, clickable card: the whole row opens the tier
                       editor, with a chevron as the drill-in cue. Name + price on
                       top, then a fact strip that surfaces capacity / files /
                       licence / stock so sellers see what lives inside and that
                       the row is editable. The strip wraps responsively and
                       renders only set facts. */
                    <button key={i} type="button" onClick={() => openTierEditor(t.localId)}
                      className="group w-full text-left rounded-xl bg-white border border-zinc-100 hover:bg-zinc-50 hover:border-zinc-200 transition-all duration-150 cursor-pointer overflow-hidden">
                      <div className="flex items-center gap-3 px-4 py-3">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-zinc-200 text-zinc-600">
                          <Layers className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[14px] font-semibold text-zinc-800 truncate">{t.name.trim() || tp("productForm.unnamedVariant")}</p>
                          <p className="text-[12px] text-zinc-400 mt-0.5 truncate">{variantPriceLabel(t)}</p>
                          {freeWarningLines(t)}
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
                      </div>
                      <div className="flex flex-wrap border-t border-zinc-100">
                        {variantFacts(t, isPhysical).map((f) => (
                          <div key={f.k} className="flex-1 min-w-[110px] px-4 py-2.5 border-r border-zinc-100 last:border-r-0">
                            <p className="text-[12.5px] font-medium text-zinc-400">{f.k}</p>
                            <p className="text-[13px] font-medium text-zinc-800 mt-0.5 tabular-nums">{f.v}</p>
                          </div>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              )}
              <button type="button" onClick={addAndEditTier}
                onMouseEnter={e => { const b = "var(--brand-color, #b8336a)"; e.currentTarget.style.color = b; e.currentTarget.style.borderColor = "color-mix(in srgb, var(--brand-color, #b8336a) 35%, transparent)"; e.currentTarget.style.background = "color-mix(in srgb, var(--brand-color, #b8336a) 6%, transparent)"; }}
                onMouseLeave={e => { e.currentTarget.style.color = ""; e.currentTarget.style.borderColor = ""; e.currentTarget.style.background = ""; }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium text-zinc-500 border border-dashed border-zinc-200 rounded-xl cursor-pointer transition-all duration-150">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                {tp("common.addVariant")}
              </button>

              {/* ── Member prices ── for the whole product (T-448): one row,
                  inherited by every paid variant that takes the product's
                  prices. Greyed while every variant is free. */}
              {showMemberPricesRow && (
                <button type="button" onClick={openItemPrices} disabled={!memberPricesRowEnabled} data-testid="member-prices-row"
                  className="group w-full flex items-center gap-3 px-4 py-3 rounded-[14px] bg-white border border-black/[.08] text-left transition-[border-color] duration-150 enabled:hover:border-black/[.2] enabled:cursor-pointer disabled:opacity-60">
                  <span className="flex items-center justify-center w-[30px] h-[30px] rounded-full shrink-0" style={memberPricesRowEnabled ? { background: "var(--mg-warn-wash,#fef3c7)", color: "var(--mg-warn,#b45309)" } : { background: "var(--mg-well-flat,#f4f4f5)", color: "#a1a1aa" }}><BadgePercent className="h-4 w-4" /></span>
                  <span className="flex-1 min-w-0">
                    <span className={`block text-sm truncate ${itemPricesSummary && memberPricesRowEnabled ? "font-medium text-zinc-800" : "text-zinc-500"}`}>{tp("itemMemberPrices.rowTitle")}</span>
                    <span className="block text-[12.5px] truncate text-zinc-500">{memberPricesRowSub}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400" />
                </button>
              )}
            </div>
          )}

          {page === "commerce" && valueLinesRow}

          {/* ─── Donations ─── listing-level; opens a modal (desktop) / drawer
              (mobile). Commerce page, beside variants & pricing. */}
          {showCommerce && (
            <DonationsField
              donation={donation}
              onUpdate={(patch) => {
                setDonation((d) => ({ ...d, ...patch }));
                // Manual edit via the donations field — same dirty rule as
                // the tier editor above.
                setPricingDirty(true);
              }}
              defaultCurrency={currency}
              /*
               * Same Stripe gate as the "Free with donations" preset card
               * above, applied here too: a seller can also reach donations
               * directly (the row's own switch / Edit), bypassing the preset
               * tiles entirely. Blocks the save, not just the visual —
               * DonationsField refuses every patch (enabling, amounts, goal)
               * while disconnected, rather than decorating a control that
               * still writes.
               */
              stripeConnected={stripeStatus.connected}
              onNeedsStripe={() => {
                if (stripeStatus.connectUrl) setConfirmingStripeLeave(true);
              }}
            />
          )}

          {/* ── Pricing tip ── very bottom of the step, below Donations (not
              between "Add variant" and Donations as before), dismissible.
              "Variants, files, licence or stock" names what THIS wizard's
              pricing step can actually configure later — not events' "ticket
              types / capacity / sign-up form" wording, which doesn't
              describe a product or course. */}
          {showCommerce && showTiers && !pricingTipDismissed && (
            <DismissibleTipBanner
              body={tp("productForm.youCanAlwaysAddMore")}
              onDismiss={() => setPricingTipDismissed(true)}
            />
          )}

          {/* ─── Policies & access banner ─── purely decorative lead-in,
              same pattern as the basics/pricing banners, sitting above this
              step's first row. Shield glyph for "policies & access" — distinct
              from PenLine (basics) and Wallet (pricing), so each banner's
              icon reflects its OWN step rather than a shared decoration. */}
          {showSettings && (
            <WizardStepBanner
              icon={<Shield className="h-[18px] w-[18px]" />}
              title={settingsBannerTitle}
              subtitle={settingsBannerSubtitle}
            />
          )}

          {/* ─── Approval ───
              NOT community-scoped. requiresApproval is outside
              COMMUNITY_SCOPED_PRODUCT_FIELDS, so a member selling their own
              product may set it. Its own card, never the community one. */}
          {showApproval && !hideApproval && (
            <div>
              <p className="text-[12.5px] font-medium text-zinc-400 mb-2">{tp("productForm.approval")}</p>
              <div className="rounded-[14px] bg-white border border-black/[.08] divide-y divide-black/[.08] overflow-hidden">

              {/* Buyer applies, seller approves; the payment is held meanwhile.
                  Icon badge + title/subtitle + "Recommended for…" pill mirrors
                  the visual treatment this wizard's other banners/cards already
                  use (WizardStepBanner's tinted icon circle, the pricing preset
                  cards' badges) — this was the one toggle row still a bare
                  label+switch with no visual anchor. ShieldCheck (not the
                  Shield used by the step banner above) so the row reads as
                  "approval granted/verified" rather than reusing the step's own
                  glyph. The pill is static copy, not conditional on current
                  state — it's a recommendation about WHEN to turn this on, not
                  a description of the current setting (that's the subtitle's
                  job), so it shows regardless of whether approval is currently
                  required. */}
              <div
                onClick={() => setRequiresApproval(!requiresApproval)}
                className="w-full flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-zinc-100/60 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex items-center justify-center w-9 h-9 rounded-full bg-black/[.06] text-black/[.64] shrink-0">
                    <ShieldCheck className="h-[18px] w-[18px]" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-sm font-medium text-zinc-800">{tp("productForm.requireApproval")}</span>
                    {/*
                      * What is true RIGHT NOW, not what the feature is.
                      *
                      * This described the switch in both positions, which the
                      * switch's own label already does -- so reading it told
                      * you nothing about which way it was set. The held
                      * payment is the part worth keeping, and it only applies
                      * when approval is ON, so it is said there and nowhere
                      * else.
                      */}
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {requiresApproval
                        ? tp("productForm.buyersApplyAndYouApprove")
                        : tp("productForm.anyoneCanBuyStraightAway")}
                    </p>
                    <span className="inline-flex items-center mt-1.5 px-2 py-0.5 rounded-full bg-zinc-100 text-[10px] font-medium text-zinc-500">
                      {tp("productForm.recommendedForPrivate", { noun })}
                    </span>
                  </div>
                </div>
                <Switch checked={requiresApproval} onCheckedChange={setRequiresApproval} onClick={e => e.stopPropagation()} />
              </div>
              </div>
            </div>
          )}

          {/* ─── Purchases ───
              Its own card rather than a second row under Approval: approval is
              about who may buy, this is about what an owner is shown after
              they already have. Hidden for a course (`hideRepeatPurchase`),
              which is always bought once; gated on `showSettings` so it rides
              the "Policies & access" step with Approval, not commerce. */}
          {showRepeat && !hideRepeatPurchase && (
          <div>
            <p className="text-[12.5px] font-medium text-zinc-400 mb-2">{tp("productForm.purchases")}</p>
            <div className="rounded-[14px] bg-white border border-black/[.08] divide-y divide-black/[.08] overflow-hidden">
              <div
                onClick={() => setAllowRepeatPurchase(!repeatShown)}
                className="w-full flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-zinc-100/60 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Was a bare icon, no badge at all — the one row on this
                      step with no colored anchor, matching feedback. */}
                  <span className="flex items-center justify-center w-9 h-9 rounded-full bg-black/[.06] text-black/[.64] shrink-0">
                    <Repeat className="h-[18px] w-[18px]" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-sm font-medium text-zinc-800">{tp("productForm.canBeBoughtMoreThan")}</span>
                    {/*
                      * The longest line on the step, replaced by the outcome.
                      *
                      * It ran to two wrapped lines and spent them teaching the
                      * setting from both sides at once -- "On for anything
                      * delivered per purchase ... Off for a download or a
                      * course ...". A reader who has already set the switch is
                      * being told about the position they did not pick, and
                      * the cap that stopped it crowding the toggle was there
                      * because the text was too long for the row at all.
                      *
                      * Each position now says what happens in it, which is
                      * also short enough that the measure cap is no longer
                      * doing anything.
                      */}
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {repeatShown
                        ? tp("productForm.buyersCanBuyItAgain")
                        : tp("productForm.ownersAreSentToWhat")}
                    </p>
                  </div>
                </div>
                <Switch checked={repeatShown} onCheckedChange={setAllowRepeatPurchase} onClick={e => e.stopPropagation()} />
              </div>
            </div>
          </div>
          )}

          {/* ─── Refunds ─── the seller's own policy (like approval), the SAME
              control the manage page's refund modal uses (RefundPolicyField).
              Standard = platform default window; None = buyers contact the seller.
              Always on the settings page for every sellable artifact. */}

          {showRefunds && (multiTier ? formVariantsHavePaid(tiers) : Number(price) > 0) && (
          <div>
            <p className="text-[12.5px] font-medium text-zinc-400 mb-2">{tp("productForm.refunds")}</p>
            <RefundPolicyField value={refundPolicy} onChange={setRefundPolicy} anchor="PURCHASE" />
          </div>
          )}

          {/* ─── Community access ───
              Visibility and Purchase exist ONLY because a community owns this
              product: the backend refuses both on a personal one
              (COMMUNITY_SCOPED_PRODUCT_FIELDS, 403). They used to sit in the
              card above and simply vanish for a member seller, which read as
              two missing features rather than one rule.

              No eyebrow on the Pricing card above: that label was removed
              deliberately on 2026-08-09 because it was the only thing
              separating the card from the detail rows. These two are new
              groups, and the label IS the explanation. */}
          {showCommunityAccess && (
            <div>
              <p className="text-[12.5px] font-medium text-zinc-400 mb-2">{tp("productForm.communityAccess")}</p>
              <div className="rounded-[14px] bg-white border border-black/[.08] divide-y divide-black/[.08] overflow-hidden">

                {/* Who can SEE it. Public and All members are shortcuts that
                    imply every membership tier below them, so picking either
                    ticks and freezes the rows - "frozen" there means already
                    included, unlike the card-level rule where a capability you
                    cannot have is not rendered at all. */}
                <div className="px-5 py-4">
                  {/* Same signals as the event form's policy rows: the glyph
                      says what the control governs, a lock appears on it once
                      the thing stops being public, and the meter says how much
                      of the audience is included.

                      The glyph no longer flips between Eye and EyeOff. That
                      pair is binary, so it said "public or not" and nothing
                      about how far from public -- and it left the row with no
                      stable symbol of its own, which is what made this header
                      and the "Who can buy it" one below it hard to tell apart
                      at a glance. */}
                  <div className="flex items-center gap-3 mb-3 min-w-0">
                    <PolicyIcon
                      icon={<Eye className="h-[18px] w-[18px] text-zinc-400 shrink-0" />}
                      level={tierAccessLevel(viewAccess)}
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-sm font-medium text-zinc-800">{tp("productForm.whoCanSeeIt")}</span>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{tierAccessSummary(viewAccess, membershipTiers)}</p>
                    </div>
                    <AudienceMeter level={tierAccessLevel(viewAccess)} />
                  </div>
                  <MembershipTierPicker
                    value={viewAccess}
                    onChange={changeViewAccess}
                    tiers={membershipTiers}
                    publicLabel={tp("productForm.anyoneIncludingPeopleWhoAre")}
                  />
                </div>

                {/* Who can BUY. Separate axis on purpose: showing a product to
                    every member while selling it to one tier is the case the
                    feature exists for. */}
                <div className="px-5 py-4">
                  <div className="flex items-center gap-3 mb-3 min-w-0">
                    <PolicyIcon
                      icon={<UserCheck className="h-[18px] w-[18px] text-zinc-400 shrink-0" />}
                      level={tierAccessLevel(buyAccess)}
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-sm font-medium text-zinc-800">{tp("productForm.whoCanBuyIt")}</span>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{tierAccessSummary(buyAccess, membershipTiers)}</p>
                    </div>
                    <AudienceMeter level={tierAccessLevel(buyAccess)} />
                  </div>
                  <MembershipTierPicker
                    value={buyAccess}
                    onChange={setBuyAccess}
                    tiers={membershipTiers}
                    publicLabel={tp("productForm.anyoneCanBuyItMembers")}
                    ceiling={buyCeiling}
                  />
                </div>
              </div>
              {/* The two questions read back as ONE rule. The card asks them in
                  two groups and never stated the combined result, which is
                  exactly where "visible to Founding, buyable by anyone" hid.
                  Null for a fully public product - that needs no narrating. */}
              {tierAccessConsequence(viewAccess, buyAccess, membershipTiers) && (
                <p className="text-[11px] text-zinc-500 mt-2 px-1 leading-relaxed">
                  {tierAccessConsequence(viewAccess, buyAccess, membershipTiers)}
                </p>
              )}
              <p className="text-[11px] text-zinc-400 mt-2 px-1">
                {tp("productForm.availableBecauseThisCommunityOwns")}
              </p>
            </div>
          )}

          {/* Creation wizard v2: what the two access answers add up to, as two
              paths (members, everyone else). The access step only. A member's
              own item is open to everyone: the community it is listed in
              decides nothing here. */}
          {page === "access" && (
            <AccessSummaryCard
              kind={productType === "COURSE" ? "course" : "product"}
              see={!hideVisibility && viewAccess.mode !== "public" ? "members" : "everyone"}
              act={!hideVisibility && buyAccess.mode !== "public" ? "members" : "anyone"}
            />
          )}

        </div>
      )}


      {/* ─── Description Editor Dialog ─── */}
      {/* The shared dialog (events, products and courses use the same one).
          It edits a draft, so Cancel now really discards: the old dialog wrote
          every keystroke straight into the form, and Cancel did what Done did. */}
      <DescriptionDialog
        open={isDescriptionOpen}
        title={L.descriptionTitle}
        subtitle={L.descriptionHint}
        value={description}
        placeholder={L.descriptionPlaceholder}
        cancelLabel={tp("common.cancel")}
        doneLabel="Done"
        onCancel={() => setIsDescriptionOpen(false)}
        onDone={(next) => { setDescription(next); setIsDescriptionOpen(false); }}
      />

      {/* Postage & condition are inline now (see the commerce group above), so
          there is no dialog here. */}

      {isLearnPointsOpen && (
        <LearnPointsModal
          initial={learnPoints}
          onSave={(points) => { setLearnPoints(points); setIsLearnPointsOpen(false); }}
          onClose={() => setIsLearnPointsOpen(false)}
        />
      )}
      {isValueLinesOpen && (
        <ValueLinesModal
          initial={valueLines}
          currency={currency}
          onSave={(lines) => { setValueLines(lines); setIsValueLinesOpen(false); }}
          onClose={() => setIsValueLinesOpen(false)}
        />
      )}

      {/* ─── Tags Modal ─── (matches the event Tags tap-row → modal) */}
      <Dialog open={isTagsOpen} onOpenChange={setIsTagsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{L.tagsTitle}</DialogTitle>
            <DialogDescription>{L.tagsHint}</DialogDescription>
          </DialogHeader>
          <EventTags selectedTags={tags} onTagsChange={setTags} placeholder={tp("common.searchTags")} />
          <DialogFooter>
            <Button onClick={() => setIsTagsOpen(false)}>{tp("common.done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* Files / Link-deliverables / License modals removed — deliverables are
          per-variant now and edited inside VariantEditView (opened from the
          Pricing card's tier rows). */}

      {/* ─── Call to Action Label Modal ─── (CTA text) */}
      <Dialog open={isCtaOpen} onOpenChange={setIsCtaOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tp("productForm.callToActionLabel")}</DialogTitle>
            <DialogDescription>{L.ctaHint}</DialogDescription>
          </DialogHeader>
          <Input value={ctaText} onChange={e => setCtaText(e.target.value)} placeholder={tp("productForm.buyNow")} maxLength={15} />
          <DialogFooter>
            <Button onClick={() => setIsCtaOpen(false)}>{tp("common.done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Tier wizard (draftMode) ─── the same PriceEditModal events use,
          seeded from this form's own draft state. draftMode → no backend
          WRITES; on Save it hands the drafts back via onDraftCommit and the
          parent POSTs them as part of the create-product payload. When
          showMemberPricing is on (community-owned), the modal reads community
          segments and folds per-tier member pricing into the create payload
          too. Per-tier registration forms ride the payload the same way. */}
      {showTierModal && (
        <ProductManagementConfigProvider value={draftConfig}>
          <PriceEditModal
            product={{ price: 0, currency, isRecurring, recurringInterval }}
            communityTag={communityTag}
            productId=""
            draftMode
            initialDraftTiers={pendingNewTier ? [...tiers, pendingNewTier] : tiers}
            initialDraftDonation={donation}
            productType={productType}
            openTierLocalId={editTierLocalId}
            focusMemberPricing={focusMemberPricing}
            // v2's variants step holds the product's own sign-up form (T-421).
            {...(page === "tickets" ? { initialDraftSharedForm: sharedForm, initialDraftStockLimit: stockLimit } : {})}
            openProductForm={productFormOpen}
            onDraftCommit={({ tiers: nextTiers, donation: nextDonation, sharedForm: nextShared, stockLimit: nextStock }) => {
              if (nextStock !== undefined) setStockLimit(nextStock);
              setTiers(nextTiers);
              setDonation(nextDonation);
              if (nextShared !== undefined) setSharedForm(nextShared);
              // Manual edit via the tier editor — the next preset tap must
              // confirm before it overwrites this.
              setPricingDirty(true);
            }}
            onClose={closeTierModal}
            onSaved={closeTierModal}
            /*
             * Deliberate no-op: ProductForm has no toast host of its own, and
             * inventing one here would collide with whatever the consuming app
             * already renders. Safe only because PriceEditModal surfaces its
             * own failures inline (see saveError there) — until 2026-08-08 it
             * did not, and this stub silently swallowed "Price required",
             * which is what made Save look dead. If a consumer wants toasts,
             * the fix is to thread its own through, not to fill this in.
             */
            showToast={() => {}}
            showMemberPricing={showMemberPricing}
            // T-448: the variant editor reads the product's prices for its
            // "The product's member prices" line and can edit them in place.
            itemMemberPricing={itemMemberPricing}
            onItemMemberPricingChange={setItemMemberPricing}
            // A personal product priced in the create flow is the seller's
            // own: its tiers come from the community's public list.
            memberPricingScope={effectiveMemberPricingScope}
          />
        </ProductManagementConfigProvider>
      )}

      {/* ─── Member prices for the whole product (T-448) ─── staged here and
          written by the host once the product exists (itemMemberPricing). */}
      {isItemPricesOpen && (
        <ItemMemberPricesModal
          segments={pricingSegments}
          value={itemMemberPricing}
          currency={currency}
          tiers={configuredTiers.map((t) => ({ ...t, key: t.localId }))}
          scope={effectiveMemberPricingScope}
          onSave={(next) => { setItemMemberPricing(next); setIsItemPricesOpen(false); }}
          onClose={() => setIsItemPricesOpen(false)}
          onEditTier={(localId) => { setIsItemPricesOpen(false); openTierEditor(localId, true); }}
        />
      )}

      {/* ─── Pricing-preset discard guard ───
          Only raised when the seller manually configured something a preset
          tap would overwrite (pricingDirty) and the tapped preset is not
          already the active one — see tapPricingPreset above. */}
      <DiscardPrompt
        open={pendingPreset !== null}
        onCancel={() => setPendingPreset(null)}
        onConfirm={() => {
          if (pendingPreset) applyPricingPreset(pendingPreset);
          setPendingPreset(null);
        }}
        title={tp("productForm.replaceYourPricingSetup")}
        message={tp("productForm.switchingToThisPresetWill")}
        confirmLabel={tp("productForm.usePreset")}
        cancelLabel={tp("productForm.keepMySetup")}
      />

      <ConfirmLeaveModal
        open={confirmingStripeLeave}
        onCancel={() => setConfirmingStripeLeave(false)}
        onConfirm={() => {
          setConfirmingStripeLeave(false);
          if (stripeStatus.connectUrl) window.location.href = stripeStatus.connectUrl;
        }}
        title={stripeStatusOverride?.copy?.title ?? tp("productForm.connectStripeToAcceptPayments")}
        message={stripeStatusOverride?.copy?.message ?? tp("productForm.youLlBeTakenTo")}
        confirmLabel={stripeStatusOverride?.copy?.confirm ?? tp("productForm.continueToStripe")}
        cancelLabel={tp("productForm.notNow")}
      />
    </div>
    </StripeOwnerProvider>
  );
}
