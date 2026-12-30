"use client";

import { useState } from "react";
import { useV2Window } from "@cobuntu/management-ui-shared";
import {
  ChevronRight, Calendar, ClipboardList, Eye, EyeOff, Info,
  File as FileIcon, Upload, Link as LinkIcon, X, Plus, Lock, Pencil, BadgePercent,
} from "lucide-react";
import { ChoiceSelect } from "../../ui/choice-select";
import {
  Eyebrow, StepInput, StepTextarea, Stepper, Switch,
} from "./_primitives";
import { CapacityControl } from "./CapacityControl";
import { BasicsStep } from "./steps/BasicsStep";
import { OwnMemberPrices } from "./OwnMemberPrices";
import { MemberPriceError, MemberPriceWarning } from "../MemberPriceList";
import { VatSection } from "./VatSection";
import type { VatOptions } from "./types";
import {
  TIER_NAME_MAX, TIER_DESCRIPTION_MAX, TIER_LICENSE_TERMS_MAX,
  VARIANT_CONDITIONS, VARIANT_PARCELS, VARIANT_ATTR_KEYS,
  type DraftTier, type TierFile,
} from "./types";
import { isTierLocked, formSummary, type SignupForm } from "./helpers";
import type { CommunitySegment, MemberPricingRow, MemberPricingTierState } from "./member-pricing";

import { useProductT } from "../../i18n/productCopy";
import { StripeOwnerNotice, useStripeOwner } from "../../ui/stripe-owner";
import { currencyDisplayName } from "../CurrencyWindow";
/**
 * VariantEditView — the single-scroll variant editor body
 * (feat/product-variants-editor).
 *
 * Replaces the old per-tier hub (TierEditView) + drill-down step (StepView)
 * levels with ONE scrolling editor per variant, faithful to the finished
 * prototype (product-builder-app.html → variantModal()). The variant LIST
 * level is unchanged and still lives in PriceEditModal; this is what opens
 * when a variant is tapped.
 *
 * Section order matches the prototype exactly:
 *   1. Variant name (+ N/80 counter)
 *   2. Description (+ N/200 counter, "Markdown · optional")
 *   3. Shape-specific core — physical (condition / parcel / stock) or
 *      digital (files / links / licence / downloads-per-file)
 *   4. Other attributes (controlled-vocabulary key/value rows)
 *   5+6. Pricing + Billing mode — reuses the existing, tested BasicsStep
 *        (pricing model, price+currency, PWYW min, billing radios, installment
 *        schedule, member pricing) rather than re-authoring that surface.
 *   7. Advanced — drill-in rows (sales window / registration form) that open
 *      as sub-screens INSIDE the modal (ConfigStep / FormStep rendered by
 *      PriceEditModal's StepView), not inline accordions. Capacity is a
 *      stepper in the shape core, not an Advanced row.
 *   8. Availability — the Published card + info note.
 *
 * Data flow is preserved: Stock→capacity, Licence→licenseTerms,
 * Downloads-per-file→maxDownloads, and the pricing/publish/schedule/form
 * fields are the same DraftTier fields as before.
 *
 * PERSISTENCE, since this said the opposite for a while and sent at least one
 * reader off to rebuild what already existed:
 *
 *   - attrs → `attributes`, condition, parcelSize → `parcelClass`, and links →
 *     `links: [{url}]` ARE emitted by buildTierBody and persisted. The backend
 *     validates attribute keys against its vocabulary and creates/replaces
 *     per-tier LINK rows.
 *   - files are the exception, and deliberately so: bytes cannot ride the JSON
 *     tier body, so they ship over a multipart channel keyed by tier index
 *     (`tierFiles:<index>`) that the CONSUMER app assembles from
 *     `t.files[j].file`. A consumer that does not send that channel drops the
 *     file while saving everything else on the variant.
 *
 * See types.ts and helpers.ts (buildTierBody).
 *
 * The footer (Cancel | Delete | Save) is owned by PriceEditModal.
 */

export interface VariantEditViewProps {
  t: DraftTier;
  onUpdate: (patch: Partial<DraftTier>) => void;
  /** false → physical shape core; true → digital shape core. */
  isDigital: boolean;
  /** A course counts places; a product counts stock. */
  isCourse?: boolean;
  communityTag: string;
  draftMode?: boolean;
  showMemberPricing?: boolean;
  memberPricingState?: MemberPricingTierState;
  onMemberPricingRowChange?: (idx: number, patch: Partial<MemberPricingRow>) => void;
  showToast?: (msg: string) => void;
  /** Availability card publish toggle. */
  onTogglePublish?: () => void;
  publishToggling?: boolean;
  /**
   * Open one of the Advanced sections as a drill-in sub-screen inside the
   * modal (breadcrumb + Back), instead of expanding inline. The modal renders
   * the step body via StepView and owns the header/footer navigation.
   */
  onOpenStep: (step: "config" | "form") => void;
  /**
   * The product's own sign-up form (T-421), when there is one to offer: the
   * variant then asks either it or a form of its own. Absent keeps the
   * per-variant "Registration form" row.
   */
  /** The product's shared limit (T-442), when set: a variant cannot ask for more. */
  sharedStockLimit?: number | null;
  productForm?: {
    form: SignupForm | null;
    mode: "shared" | "own";
    onChooseMode: (mode: "shared" | "own") => void;
    onOpenProductForm: () => void;
  } | null;
  /** Seller VAT options for this product: undefined = loading, null = not offered. */
  vatOptions?: VatOptions | null;
  /**
   * T-448: where this variant's member prices come from. Present when member
   * pricing is on, the community has memberships and the variant charges (a
   * free variant never gets a member price). "ITEM" shows what members pay
   * under the product's prices (a row that opens them); "OWN" shows the
   * variant's own editor. Absent keeps the older section inside More pricing.
   */
  memberPrices?: {
    source: "ITEM" | "OWN";
    onChooseSource: (source: "ITEM" | "OWN") => void;
    /** "Creators membership €32 · Pathseekers Coach €28", or null when the product has none. */
    line: string | null;
    onOpenItemPrices: () => void;
    /** The community's memberships, for the OWN list's names and free/paid line. */
    segments?: CommunitySegment[];
    /**
     * Memberships the product's amount off makes this variant free for (an
     * amount off exactly its price, see inheritedAmountOffCheck): a warning,
     * in the board's error line.
     */
    freeWarnings?: string[];
    /**
     * The product's amounts off that are MORE than this variant costs, as full
     * lines ("VIPs gets €50 off, more than Standard costs (€40). ..."). An
     * error: Save refuses while there is one, as the backend does.
     */
    overPriceErrors?: string[];
  } | null;
}

export function VariantEditView({
  t,
  onUpdate,
  isDigital,
  isCourse,
  communityTag,
  draftMode,
  showMemberPricing,
  memberPricingState,
  onMemberPricingRowChange,
  showToast,
  onTogglePublish,
  vatOptions,
  publishToggling,
  onOpenStep,
  productForm,
  sharedStockLimit,
  memberPrices,
}: VariantEditViewProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const v2 = useV2Window();
  const stripeOwner = useStripeOwner();
  const [morePricing, setMorePricing] = useState(false);
  const [nameFocused, setNameFocused] = useState(false);
  const locked = isTierLocked(t);

  const attrs = t.attrs ?? [];
  const files = t.files ?? [];
  const links = t.links ?? [];

  const patchAttrs = (next: { k: string; v: string }[]) => onUpdate({ attrs: next });
  const patchFiles = (next: TierFile[]) => onUpdate({ files: next });
  const patchLinks = (next: string[]) => onUpdate({ links: next });

  // ── Advanced row values ──
  const salesVal = t.autoScheduleEnabled ? tp("common.scheduled") : tp("common.alwaysOn");
  const formCount = t.id
    ? (t.hasForm ? t.formFieldCount : 0)
    : (t.draftForm?.fields?.length ?? 0);
  const formVal = formCount > 0 ? `${formCount} question${formCount !== 1 ? "s" : ""}` : tp("common.none");

  return (
    <div className="space-y-5">
      {locked && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50/70 border border-amber-100">
          <Lock className="w-3.5 h-3.5 mt-0.5 text-amber-600 shrink-0" />
          <p className="text-[12px] text-amber-700">
            <span className="font-medium">{`${t.salesCount} sale${t.salesCount !== 1 ? "s" : ""}`}</span>
            {". Price, currency, and installment plan are locked. Refund all sales first to change them."}
          </p>
        </div>
      )}

      {v2 ? (
        <>
        {/* The stub keeps its two halves (VARIANT | PRICE), torn apart.
            The name reads as a field you can type in: a framed box with a
            pencil that takes the brown focus edge (board EditTicket-StubFocus),
            and the price is the amount, big and bold, with the currency
            small beside it. The description moved out of the stub into its
            own box below, where there is room to write (board EditTicket-Full). */}
        <div className="cw2-ticketcard cw2-wrise" data-testid="variant-card-v2">
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 py-[18px] pl-[22px] pr-5">
            <label htmlFor="variant-v2-name" className="text-[12.5px] font-medium text-zinc-400">{tp("variantEditView.variantNameV2")}</label>
            <span
              className="flex h-[46px] items-center gap-2 rounded-[12px] border bg-white px-3 transition-colors"
              style={nameFocused ? { borderColor: "#cc8450", boxShadow: "0 0 0 3px color-mix(in srgb,#cc8450 14%,transparent)" } : { borderColor: "color-mix(in srgb,var(--mg-ink,#151515) 12%,transparent)" }}
            >
              <input
                id="variant-v2-name" value={t.name} maxLength={TIER_NAME_MAX}
                onChange={(e) => onUpdate({ name: e.target.value })}
                onFocus={() => setNameFocused(true)}
                onBlur={() => setNameFocused(false)}
                placeholder={tp("variantEditView.eGBlueMOr")}
                className="cw2-bare min-w-0 flex-1 text-zinc-900" style={{ fontSize: 19, fontWeight: 600 }}
              />
              <Pencil aria-hidden size={15} className="flex-none" style={{ color: nameFocused ? "#cc8450" : "#a1a1aa" }} />
            </span>
            {nameFocused && (
              <span className="text-right text-[12px] tabular-nums text-zinc-500" data-testid="variant-name-count">
                {`${t.name.length} / ${TIER_NAME_MAX}`}
              </span>
            )}
          </div>
          <span aria-hidden className="cw2-tear" />
          <div className="flex w-[200px] max-w-[42%] flex-none flex-col items-center justify-center gap-1 px-[14px] py-[18px]">
            <label htmlFor="variant-v2-price" className="text-[12.5px] font-medium text-zinc-400">{tp("variantEditView.priceV2")}</label>
            {t.priceMode === "pwyw" ? (
              <span className="text-[18px] font-bold text-zinc-900">{tp("variantEditView.anyAmountV2")}</span>
            ) : (
              <span className="flex items-start gap-[3px] whitespace-nowrap leading-none">
                <span className="mt-1 text-[17px] font-semibold text-zinc-600" data-testid="variant-price-currency">{currencySymbolV2(t.currency)}</span>
                <input
                  id="variant-v2-price" value={t.price} inputMode="decimal" placeholder="0" disabled={locked}
                  onChange={(e) => onUpdate({ price: e.target.value.replace(/[^0-9.,]/g, "") })}
                  className="cw2-bare text-zinc-900 tabular-nums"
                  // Sized to its digits so the amount stays centred under PRICE.
                  style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-.01em", width: `${Math.max(1, (t.price || "0").length) + 0.4}ch`, maxWidth: 150 }}
                />
              </span>
            )}
            {/* T-519: the currency belongs to the whole item and is set on the
                Pricing step's Currency row, so the wizard's variant says where,
                rather than offering a second control that could split it. */}
            {draftMode && (
              <span className="text-center text-[12px] leading-snug text-zinc-500" data-testid="variant-currency-hint">
                {tp(isCourse ? "variantEditView.currencySetForCourse" : "variantEditView.currencySetForProduct", { currency: currencyDisplayName(t.currency || "EUR") })}
              </span>
            )}
          </div>
        </div>
        {/* A price above zero and the account that would be paid is not connected: say whose
            it is. Saving still works; the variant stays a draft until it is. */}
        {stripeOwner && !stripeOwner.connected && (t.priceMode === "pwyw" || parseFloat((t.price || "0").replace(",", ".")) > 0) && (
          <StripeOwnerNotice owner={stripeOwner} />
        )}
        <div>
          <label htmlFor="variant-v2-desc" className="mb-2 block text-[12.5px] font-medium text-zinc-400">{tp("variantEditView.descriptionV2")}</label>
          <textarea
            id="variant-v2-desc" value={t.description} maxLength={TIER_DESCRIPTION_MAX}
            onChange={(e) => onUpdate({ description: e.target.value })}
            placeholder={tp("variantEditView.descriptionPlaceholderV2")}
            className="block min-h-[96px] w-full resize-y rounded-[12px] border border-black/[.12] bg-white px-[14px] py-3 text-[14px] leading-[1.5] text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-[#cc8450]"
          />
          <div className="mt-1.5 text-right text-[12px] tabular-nums text-zinc-500" data-testid="variant-desc-count">
            {`${t.description.length} / ${TIER_DESCRIPTION_MAX}`}
          </div>
        </div>
        </>
      ) : (
        <>
      {/* 1 · Variant name */}
      <div>
        <Eyebrow count={t.name.length} max={TIER_NAME_MAX}
          help="What distinguishes this variant, e.g. “Blue / M” for a physical option or “Personal” for a licence.">
          {tp("variantEditView.variantName")}
        </Eyebrow>
        <div className="mt-1">
          <StepInput type="text" value={t.name} maxLength={TIER_NAME_MAX}
            onChange={(e) => onUpdate({ name: e.target.value })}
            placeholder={tp("variantEditView.eGBlueMOr")} />
        </div>
      </div>

      {/* 2 · Description */}
      <div>
        <Eyebrow count={t.description.length} max={TIER_DESCRIPTION_MAX}
          help="What this variant is. Markdown supported: bold, lists, links.">
          {tp("variantEditView.descriptionMarkdownOptional")}
        </Eyebrow>
        <div className="mt-1">
          <StepTextarea value={t.description} maxLength={TIER_DESCRIPTION_MAX}
            onChange={(e) => onUpdate({ description: e.target.value })}
            placeholder={tp("variantEditView.whatThisVariantIsBold")} rows={3} />
        </div>
      </div>

        </>
      )}

      {/* 3 · Stock / Places (T-449): an explicit Unlimited | Limited choice,
          where Limited may be 0. Directly under the description, as in the
          event ticket editor: the cap is a core fact of the variant. */}
      <CapacityControl
        value={t.capacity}
        onChange={(v) => onUpdate({ capacity: v })}
        sold={isTierLocked(t) ? t.salesCount : 0}
        max={sharedStockLimit ?? undefined}
        isCourse={isCourse}
      />

      {/* 4 · Shape-specific core */}
      {isDigital ? (
        <DigitalCore
          t={t}
          onUpdate={onUpdate}
          files={files}
          links={links}
          patchFiles={patchFiles}
          patchLinks={patchLinks}
        />
      ) : (
        <PhysicalCore t={t} onUpdate={onUpdate} />
      )}

      {/* 4 · Other attributes */}
      <div>
        <Eyebrow>{tp("variantEditView.otherAttributes")}</Eyebrow>
        <p className="text-[12px] text-zinc-500 mt-1 mb-2 leading-relaxed">
          {isDigital
            ? tp("variantEditView.beyondTheDeliverablesAboveAttributes")
            : tp("variantEditView.beyondConditionParcelAboveAttributes")}
          {" Leave empty for a single-variant product."}
        </p>
        <div className="space-y-1.5">
          {attrs.map((a, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <ChoiceSelect
                  value={a.k}
                  onChange={(v) => patchAttrs(attrs.map((x, xi) => (xi === i ? { ...x, k: v } : x)))}
                  placeholder={tp("variantEditView.attribute")}
                  ariaLabel={tp("variantEditView.attribute")}
                  className="w-full"
                  options={VARIANT_ATTR_KEYS.map((k) => ({ value: k, label: tp(`variantAttrKeys.${k.replace(/\s+/g, "")}`) }))}
                />
              </div>
              <div className="flex-1 min-w-0">
                <StepInput type="text" value={a.v} placeholder={tp("variantEditView.valueEGBlue")}
                  onChange={(e) => patchAttrs(attrs.map((x, xi) => (xi === i ? { ...x, v: e.target.value } : x)))} />
              </div>
              <button type="button" aria-label={tp("variantEditView.removeAttribute")}
                onClick={() => patchAttrs(attrs.filter((_, xi) => xi !== i))}
                className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer shrink-0">
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <AddButton label={tp("variantEditView.addAttribute")} onClick={() => patchAttrs([...attrs, { k: "", v: "" }])} />
      </div>

      {/* 5 + 6 · Pricing + Billing mode — the existing pricing surface. */}
      <div className={v2 ? "cw2-morepricing" : undefined}>
        {v2 ? (
          <button type="button" className="cw2-tile" aria-expanded={morePricing} onClick={() => setMorePricing((x) => !x)}>
            <span className="cw2-tt"><b>{tp("variantEditView.morePricingV2")}</b></span>
            <ChevronRight className={`h-4 w-4 text-zinc-400 transition-transform ${morePricing ? "rotate-90" : ""}`} />
          </button>
        ) : (
          <Eyebrow>{tp("common.pricing")}</Eyebrow>
        )}
        <div className={v2 ? (morePricing ? "mt-3 rounded-2xl bg-[color:var(--mg-paper,#fff)] p-4" : "hidden") : "mt-2"}>
          <BasicsStep
            t={t}
            onUpdate={onUpdate}
            // The member section below replaces this one when it renders (T-448).
            showMemberPricing={showMemberPricing && !memberPrices}
            memberPricingState={memberPricingState}
            onMemberPricingRowChange={onMemberPricingRowChange}
            showToast={showToast}
            draftMode={draftMode}
          />
        </div>
      </div>

      {/* Seller VAT — renders nothing until the product's options are known. */}
      <VatSection t={t} onUpdate={onUpdate} options={vatOptions} locked={isTierLocked(t)} />

      {/* 7 · Advanced — drill-in rows. Each opens as a sub-screen INSIDE the
          modal (ConfigStep / FormStep via StepView), with a breadcrumb + Back,
          rather than expanding inline. Capacity stays a stepper in the shape
          core (physical: Stock; digital: Capacity) — not a row here. */}
      <div>
        <Eyebrow>{tp("common.advanced")}</Eyebrow>
        <div className="mt-1.5 space-y-2">
          <AdvancedRow
            icon={<Calendar className="h-[17px] w-[17px]" />}
            label={tp("common.salesWindow")}
            value={salesVal}
            onClick={() => onOpenStep("config")}
          />

          {!productForm && (
          <AdvancedRow
            icon={<ClipboardList className="h-[17px] w-[17px]" />}
            label={tp("common.registrationForm")}
            value={formVal}
            onClick={() => onOpenStep("form")}
          />
          )}
        </div>
      </div>

      {/* Sign-up form (T-421): this variant asks the product's form, or one of
          its own that replaces it for this variant only. */}
      {productForm && (
        <div>
          <Eyebrow>{tp("sharedForm.signupForm")}</Eyebrow>
          <div className="mt-1.5 space-y-2">
            <div className="w-full flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-2.5">
              <ClipboardList className="h-[17px] w-[17px] text-zinc-400 shrink-0" />
              <span className="text-sm flex-1 text-zinc-700">{tp("sharedForm.variantAsks")}</span>
              <ChoiceSelect
                value={productForm.mode}
                onChange={(v) => productForm.onChooseMode(v === "own" ? "own" : "shared")}
                ariaLabel={tp("sharedForm.variantAsks")}
                options={[
                  { value: "shared", label: tp("sharedForm.productsForm") },
                  { value: "own", label: tp("sharedForm.ownForm") },
                ]}
              />
            </div>
            <AdvancedRow
              icon={<ClipboardList className="h-[17px] w-[17px]" />}
              label={tp("sharedForm.questions")}
              value={formSummary(productForm.mode === "own" ? (t.id ? t.savedForm : t.draftForm) : productForm.form) || tp("sharedForm.noQuestions")}
              onClick={() => (productForm.mode === "own" ? onOpenStep("form") : productForm.onOpenProductForm())}
            />
          </div>
        </div>
      )}

      {/* Member prices (T-448): the product's (the default, inherited by every
          paid variant, now and later) or its own. data-member-pricing-anchor:
          where the wizard's "Edit" on a variant with its own prices scrolls to. */}
      {memberPrices && (
        <div className="scroll-mt-4" data-member-pricing-anchor="" data-testid="variant-member-prices">
          <Eyebrow>{tp("itemMemberPrices.editorSection")}</Eyebrow>
          <div className="mt-1.5 space-y-2">
            <div className="w-full flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-2.5">
              <BadgePercent className="h-[17px] w-[17px] text-zinc-400 shrink-0" />
              <span className="text-sm flex-1 text-zinc-700">{tp("itemMemberPrices.variantUses")}</span>
              <ChoiceSelect
                value={memberPrices.source}
                onChange={(v) => memberPrices.onChooseSource(v === "OWN" ? "OWN" : "ITEM")}
                ariaLabel={tp("itemMemberPrices.variantUses")}
                testId="variant-member-prices-source"
                options={[
                  { value: "ITEM", label: tp(isCourse ? "itemMemberPrices.fromCourse" : "itemMemberPrices.fromProduct") },
                  { value: "OWN", label: tp("itemMemberPrices.itsOwn") },
                ]}
              />
            </div>
            {memberPrices.source === "ITEM" ? (
              <button
                type="button"
                onClick={memberPrices.onOpenItemPrices}
                data-testid="variant-inherited-prices"
                className="w-full flex items-center gap-3 px-4 py-3 text-left border border-zinc-200 bg-white rounded-xl transition-colors hover:border-zinc-300 cursor-pointer min-h-[44px]"
              >
                <BadgePercent className="h-[17px] w-[17px] text-zinc-400 shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] font-medium text-zinc-900">{tp("itemMemberPrices.pricesRow")}</span>
                  <span className="block text-[12.5px] text-zinc-500">{memberPrices.line ?? tp("itemMemberPrices.rowOff")}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300" />
              </button>
            ) : (
              <OwnMemberPrices
                t={t}
                segments={memberPrices.segments ?? []}
                state={memberPricingState}
                onRowChange={onMemberPricingRowChange}
                draftMode={draftMode}
              />
            )}
            {/* An inherited amount off above this variant's price is an error
                (Save refuses it); one exactly its price makes it free for those
                members, a warning. Both said where they can be fixed. */}
            {memberPrices.source === "ITEM" && (memberPrices.overPriceErrors ?? []).map((line) => (
              <MemberPriceError key={line} testId="variant-over-price-error">{line}</MemberPriceError>
            ))}
            {memberPrices.source === "ITEM" && (memberPrices.freeWarnings ?? []).map((name) => (
              <MemberPriceWarning key={name} testId="variant-free-warning">
                {tp("itemMemberPrices.wouldBeFree", { name })}
              </MemberPriceWarning>
            ))}
          </div>
        </div>
      )}

      {/* 8 · Availability — the Published card + info note. */}
      {onTogglePublish && (
        <div>
          <Eyebrow>{tp("common.availability")}</Eyebrow>
          <div className="mt-1.5 rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="text-zinc-500 shrink-0">
                {t.publishedAt ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-semibold text-zinc-900">{t.publishedAt ? tp("common.published") : tp("common.draft")}</p>
                <p className="text-[12.5px] text-zinc-500 mt-0.5">
                  {t.publishedAt
                    ? tp("variantEditView.buyersCanSeeAndChoose")
                    : tp("common.hiddenFromBuyers")}
                </p>
              </div>
              <Switch
                checked={!!t.publishedAt}
                disabled={!!publishToggling}
                onChange={() => onTogglePublish()}
                label={tp("common.published")}
              />
            </div>
          </div>
          <div
            className="flex items-start gap-2.5 mt-3 px-4 py-3 rounded-xl"
            style={{
              borderLeft: "3px solid var(--brand-color, #71717a)",
              background: "color-mix(in srgb, var(--brand-color, #71717a) 6%, transparent)",
            }}
          >
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" style={{ color: "var(--brand-color, #71717a)" }} />
            <p className="text-[12.5px] text-zinc-600 leading-relaxed">
              {draftMode
                ? <><span className="font-medium text-zinc-800">{tp("variantEditView.thisChoiceIsSavedWith")}</span> {tp("variantEditView.nothingGoesLiveUntilYou")}</>
                : tp("common.changesTakeEffectNow")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Physical shape core ──────────────────────────────────────────────── */
function PhysicalCore({ t, onUpdate }: { t: DraftTier; onUpdate: (p: Partial<DraftTier>) => void }) {
  const tp = useProductT("marketplaceUi.productUi");
  const condition = t.condition ?? "";
  return (
    <div className="space-y-3.5">
      <p className="text-[12.5px] font-medium text-zinc-400">
        {tp("variantEditView.theItemEveryPhysicalProduct")}
      </p>
      <div>
        <label className="block text-[12.5px] font-medium text-zinc-500 mb-1.5">{tp("common.condition")}</label>
        <ChoiceSelect
          value={condition}
          onChange={(v) => onUpdate({ condition: v })}
          ariaLabel={tp("common.condition")}
          className="w-full"
          options={VARIANT_CONDITIONS.map(([val]) => ({
            value: val,
            label: val ? tp(`physicalDetailsFields.${val}.label`) : tp("physicalDetailsFields.notSpecified"),
          }))}
        />
      </div>
      <div>
        <label className="block text-[12.5px] font-medium text-zinc-500 mb-1.5">{tp("common.parcelSize")}</label>
        <ChoiceSelect
          value={t.parcelSize || "STANDARD"}
          onChange={(v) => onUpdate({ parcelSize: v })}
          ariaLabel={tp("common.parcelSize")}
          className="w-full"
          options={VARIANT_PARCELS.map(([val]) => ({
            value: val,
            label: `${tp(`physicalDetailsFields.${val}.label`)} · ${tp(`physicalDetailsFields.${val}.weight`)}`,
          }))}
        />
      </div>
    </div>
  );
}

/* ── Digital shape core ───────────────────────────────────────────────── */
function DigitalCore({
  t, onUpdate, files, links, patchFiles, patchLinks,
}: {
  t: DraftTier;
  onUpdate: (p: Partial<DraftTier>) => void;
  files: TierFile[];
  links: string[];
  patchFiles: (next: TierFile[]) => void;
  patchLinks: (next: string[]) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const [dragActive, setDragActive] = useState(false);
  // Append picked/dropped files as TierFile rows carrying the live File object.
  const addFiles = (picked: File[]) => {
    if (picked.length) patchFiles([...files, ...picked.map((file) => ({ name: file.name, file }))]);
  };
  return (
    <div className="space-y-4">
      {/* Files — a REAL file picker. Selecting files appends TierFile rows that
          carry the live File object; the create flow reads t.files[j].file and
          streams the bytes over the multipart channel keyed by tier index.
          Existing files (edit mode) come through as {id,name,url} rows with no
          `file` — shown but not re-uploaded. */}
      <div>
        <label className="block text-[12.5px] font-medium text-zinc-500 mb-1.5">{tp("common.files")}</label>
        {files.length > 0 && (
          <div className="space-y-1.5 mb-2.5">
            {files.map((f, i) => (
              <div key={i} className="flex items-center gap-2.5 rounded-lg border border-zinc-200 bg-white px-3 py-2">
                <FileIcon className="h-[18px] w-[18px] shrink-0" style={{ color: "var(--brand-color, #71717a)" }} />
                <input
                  value={f.name}
                  placeholder={tp("variantEditView.nameThisFile")}
                  onChange={(e) => patchFiles(files.map((x, xi) => (xi === i ? { ...x, name: e.target.value } : x)))}
                  className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] text-zinc-900 placeholder:text-zinc-400 py-0.5"
                />
                {f.file && (
                  <span className="text-[11.5px] text-zinc-400 shrink-0">
                    {(f.file.size / 1024 / 1024).toFixed(1)} MB
                  </span>
                )}
                <button type="button" aria-label={tp("variantEditView.removeFile")}
                  onClick={() => patchFiles(files.filter((_, xi) => xi !== i))}
                  className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer shrink-0">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        <label
          onDragOver={(e) => { e.preventDefault(); if (!dragActive) setDragActive(true); }}
          onDragLeave={(e) => { e.preventDefault(); setDragActive(false); }}
          onDrop={(e) => { e.preventDefault(); setDragActive(false); addFiles(Array.from(e.dataTransfer.files ?? [])); }}
          className={`flex w-full items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3.5 text-left transition-colors cursor-pointer ${dragActive ? "border-[var(--brand-color,#71717a)] bg-[color-mix(in_srgb,var(--brand-color,#71717a)_6%,transparent)]" : "border-zinc-200 bg-zinc-50 hover:border-zinc-300"}`}
        >
          <input
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              // Reset so re-picking the same file fires onChange again.
              e.target.value = "";
            }}
          />
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-500">
            <Upload className="h-[18px] w-[18px]" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-[13px] font-semibold text-zinc-700">{tp("variantEditView.dragFilesHereOrBrowse")}</span>
            <span className="text-[11.5px] text-zinc-400">{tp("variantEditView.pdfZipMp4ImagesThis")}</span>
          </span>
        </label>
      </div>

      {/* External links */}
      <div>
        <label className="block text-[12.5px] font-medium text-zinc-500 mb-1.5">{tp("variantEditView.externalLinks")}</label>
        <div className="space-y-1.5">
          {links.map((l, i) => (
            <div key={i} className="flex items-center gap-2.5">
              <LinkIcon className="h-4 w-4 text-zinc-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <StepInput type="url" value={l} placeholder="https://…"
                  onChange={(e) => patchLinks(links.map((x, xi) => (xi === i ? e.target.value : x)))} />
              </div>
              <button type="button" aria-label={tp("common.removeLink")}
                onClick={() => patchLinks(links.filter((_, xi) => xi !== i))}
                className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer shrink-0">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <AddButton label={tp("common.addLink")} onClick={() => patchLinks([...links, ""])} />
        <p className="text-[11.5px] text-zinc-400 mt-1.5 leading-relaxed">
          {tp("variantEditView.anythingHostedElsewhereTheBuyer")}
        </p>
      </div>

      {/* Licence → licenseTerms */}
      <div>
        <label className="block text-[12.5px] font-medium text-zinc-500 mb-1.5">{tp("common.licence")}</label>
        <StepInput type="text" value={t.licenseTerms} maxLength={TIER_LICENSE_TERMS_MAX}
          onChange={(e) => onUpdate({ licenseTerms: e.target.value })}
          placeholder={tp("variantEditView.eGPersonalUse")} />
      </div>

      {/* Downloads per file → maxDownloads — only when >=1 file exists. */}
      {files.length > 0 && (
        <div>
          <label className="block text-[12.5px] font-medium text-zinc-500 mb-1.5">{tp("variantEditView.downloadsPerFilePerBuyer")}</label>
          <Stepper
            value={t.maxDownloads}
            onChange={(v) => onUpdate({ maxDownloads: v })}
            placeholder={tp("common.unlimited")}
            min={0}
            ariaLabel="Downloads per file, per buyer"
          />
          <p className="text-[11.5px] text-zinc-400 mt-2 leading-relaxed">
            {tp("variantEditView.countedSeparatelyForEachFile")}
          </p>
        </div>
      )}

    </div>
  );
}

/* ── Advanced drill-in row ─────────────────────────────────────────────
   A tappable row (icon + label + current-value summary + chevron) that opens
   its section as a sub-screen inside the modal, rather than expanding inline.
   Same card styling as the other tappable rows in this view. */
function AdvancedRow({
  icon, label, value, onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-4 py-3 text-left border border-zinc-200 bg-white rounded-xl transition-colors hover:border-zinc-300 cursor-pointer"
    >
      <span className="text-zinc-500 shrink-0">{icon}</span>
      <span className="flex-1 text-[14px] font-medium text-zinc-900">{label}</span>
      <span className="text-[13px] text-zinc-500">{value}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300" />
    </button>
  );
}

/* ── Dashed "+ Add …" button ──────────────────────────────────────────── */
function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-200 px-3 py-2.5 text-[13px] font-medium text-zinc-500 transition-colors hover:border-zinc-300 hover:text-zinc-700 cursor-pointer"
    >
      <Plus className="h-4 w-4" /> {label}
    </button>
  );
}

/** Currency symbol for a code ("EUR" -> "€"); falls back to the code. */
function currencySymbolV2(code: string): string {
  try {
    const part = new Intl.NumberFormat("en", { style: "currency", currency: code || "EUR" })
      .formatToParts(0).find((x) => x.type === "currency");
    return part?.value ?? code;
  } catch {
    return code;
  }
}
