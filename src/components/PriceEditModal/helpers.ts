/**
 * Pure helpers for the PriceEditModal redesign — marketplace product
 * variant. Tracks the events package's helpers.ts (latest publish +
 * auto-schedule redesign) with these product deltas:
 *   - validateTier enforces four-of-none installments (events: three).
 *   - buildTierBody persists isRecurring + recurringInterval +
 *     accessDurationMonths in addition to the shared scheduling output.
 *   - blankTier seeds isRecurring / recurringInterval / accessDuration
 *     defaults alongside the event publish + schedule defaults.
 *   - donation loads from the product object (loadDonationFromProduct).
 */

import {
  SUPPORTED_CURRENCIES,
  TIER_NAME_MAX,
  TIER_DESCRIPTION_MAX,
  TIER_LICENSE_TERMS_MAX,
  type DonationDraft,
  type DraftTier,
} from "./types";

import { getProductT } from "../../i18n/productCopy";
export function getSymbol(code: string): string {
  return SUPPORTED_CURRENCIES.find((c) => c.code === code)?.symbol || code;
}

/** Smallest unit → display unit (e.g. 2000 cents EUR → 20). JPY has
 *  no fractional unit so the smallest unit IS the display unit. */
export function toDisplay(price: number, currency: string): number {
  return currency === "JPY" ? price : price / 100;
}

/** Display unit → smallest unit (e.g. 20 EUR → 2000 cents). */
export function toSmallestUnit(majorAmount: number, currency: string): number {
  return currency === "JPY" ? Math.round(majorAmount) : Math.round(majorAmount * 100);
}

/** Smallest unit → display-string. Used to seed input fields. Null/
 *  undefined inputs collapse to empty string so React doesn't warn
 *  about controlled/uncontrolled flips. */
export function fromSmallestUnit(
  smallestAmount: number | null | undefined,
  currency: string,
): string {
  if (smallestAmount == null) return "";
  return String(currency === "JPY" ? smallestAmount : smallestAmount / 100);
}

export type MemberPricingSource = "ITEM" | "OWN";

/**
 * Where a variant's member prices come from.
 *
 * WHY the fallback to draftMemberPricing: drafts saved before T-448 carry
 * per-variant prices and no source. The backend marks any tier that receives
 * its own rows OWN (and the migration backfilled OWN for every tier that had
 * rows), so a variant with staged rows of its own reads as OWN here too, and
 * resuming an old draft keeps the prices it had.
 */
export function tierMemberPricingSource(
  t: Pick<DraftTier, "memberPricingSource" | "draftMemberPricing">,
): MemberPricingSource {
  if (t.memberPricingSource === "OWN" || t.memberPricingSource === "ITEM") return t.memberPricingSource;
  return t.draftMemberPricing && t.draftMemberPricing.length > 0 ? "OWN" : "ITEM";
}

function newLocalId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `local-${Math.random().toString(36).slice(2)}`;
}

export interface BlankTierSeed {
  currency?: string;
  indexHint?: number;
  isRecurring?: boolean;
  recurringInterval?: string;
}

/**
 * Fill in the string fields a DraftTier is typed to have but a caller-supplied
 * tier may be missing.
 *
 * There are two ways drafts get seeded and they did not agree. The FETCHED path
 * builds each draft field by field and coalesces every optional backend column
 * (`t.licenseTerms ?? ""`). The DRAFT path — the create/edit wizard, which
 * passes `initialDraftTiers` — took the caller's objects verbatim. So a tier
 * that predates the per-variant redesign, or any consumer mapping API data
 * through a looser type, arrives with `licenseTerms` and `maxDownloads`
 * undefined.
 *
 * `validateTier` then read `.length` / `.trim()` on them and threw. That throw
 * happens inside the Save handler, on the FIRST tier it validates, so the
 * seller cannot save the product at all and the modal just stops responding to
 * Save. Nothing on screen explains it.
 *
 * Normalising here rather than only guarding in validateTier means every later
 * reader (buildTierBody, the editor's inputs) gets the same guarantee, instead
 * of each one having to remember the field might be absent.
 */
export function normalizeDraftTier(t: DraftTier): DraftTier {
  return {
    ...t,
    description: t.description ?? "",
    licenseTerms: t.licenseTerms ?? "",
    maxDownloads: t.maxDownloads ?? "",
  };
}

export function blankTier(seed: BlankTierSeed = {}): DraftTier {
  const currency = seed.currency || "EUR";
  const indexHint = seed.indexHint ?? 1;
  return {
    localId: newLocalId(),
    name: indexHint === 1 ? getProductT("marketplaceUi.productUi")("productTiersAndDonations.standard") : getProductT("marketplaceUi.productUi")("priceEditModal.variantN", { n: indexHint }),
    description: "",
    licenseTerms: "",
    maxDownloads: "",
    // "0", not "". validateTier rejects an empty price, so a blank seed made
    // Save fail with "Price required for Standard" the moment a seller added a
    // SECOND tier — a dead end they did nothing to cause. "0" renders
    // identically ("Free": both fail the price > 0 test) and saves cleanly.
    price: "0",
    currency,
    capacity: "",
    isRecurring: !!seed.isRecurring,
    recurringInterval: seed.recurringInterval || "monthly",
    hasForm: false,
    formFieldCount: 0,
    salesCount: 0,
    priceMode: "fixed",
    pwywMin: "",
    installmentEnabled: false,
    installmentTotal: "",
    installmentCount: "",
    installmentInterval: "1",
    installmentAccessMonths: "",
    files: [],
    expanded: true,
    // New tiers start published — matches the natural "create + ship"
    // flow. Hosts who want to stage a draft flip the toggle off before
    // saving. Hidden state for the auto-schedule pickers.
    publishedAt: new Date().toISOString(),
    autoScheduleEnabled: false,
    salesStartAt: "",
    salesEndAt: "",
  };
}

export function blankDonation(currency = "EUR"): DonationDraft {
  return {
    enabled: false,
    mode: "fixed",
    amounts: ["5", "10", "25"],
    minAmount: "",
    currency,
    label: "",
  };
}

/** Builds a DonationDraft from a product's donationConfig sidecar.
 *  Falls back to a blank draft (with the product's currency) when the
 *  field is missing or malformed. */
export function loadDonationFromProduct(product: { donationConfig?: unknown; currency?: string } | null | undefined): DonationDraft {
  const cfg = product?.donationConfig as Record<string, any> | undefined;
  if (!cfg || typeof cfg !== "object") {
    return blankDonation((product?.currency || "EUR").toUpperCase());
  }
  const currency: string = cfg.currency || product?.currency || "EUR";
  const mode: "fixed" | "pwyw" = cfg.mode === "pwyw" ? "pwyw" : "fixed";
  const amounts: string[] = Array.isArray(cfg.amounts) && cfg.amounts.length > 0
    ? cfg.amounts.map((a: number) => fromSmallestUnit(a, currency))
    : ["5", "10", "25"];
  const minAmount: string = cfg.minAmount != null ? fromSmallestUnit(cfg.minAmount, currency) : "";
  return {
    enabled: !!cfg.enabled,
    mode,
    amounts,
    minAmount,
    currency,
    label: cfg.label || "",
  };
}

/** Validate one tier draft. Returns null when valid, an error message
 *  otherwise. Called per-tier in the global save loop; surfacing the
 *  first failure stops the loop. Unions the event name/description
 *  length + auto-schedule rules with the product's four-of-none
 *  installment + pwyw-min rules. */
export function validateTier(t: DraftTier): string | null {
  if (!t.name.trim()) return getProductT("marketplaceUi.productUi")("common.tierNameIsRequired");
  if (t.name.length > TIER_NAME_MAX) {
    return getProductT("marketplaceUi.productUi")("validation.tierNameTooLong", { max: TIER_NAME_MAX });
  }
  // `?? ""` on each of these: validation must never be the thing that throws.
  // It runs inside the Save handler, so a TypeError here does not surface as a
  // validation message - it kills the save outright and the button goes dead.
  // normalizeDraftTier fills these at the seam; this is the belt to that brace.
  if ((t.description ?? "").length > TIER_DESCRIPTION_MAX) {
    return getProductT("marketplaceUi.productUi")("validation.descriptionTooLong", { name: t.name, max: TIER_DESCRIPTION_MAX });
  }
  if ((t.licenseTerms ?? "").length > TIER_LICENSE_TERMS_MAX) {
    return getProductT("marketplaceUi.productUi")("validation.licenseTooLong", { name: t.name, max: TIER_LICENSE_TERMS_MAX });
  }
  if ((t.maxDownloads ?? "").trim()) {
    const n = Number(t.maxDownloads);
    if (!Number.isInteger(n) || n < 1) {
      return getProductT("marketplaceUi.productUi")("validation.maxDownloads", { name: t.name });
    }
  }
  // Pay what you want takes no price: the buyer names it. The seller MAY
  // suggest one, which is where the buyer's amount starts at checkout (T-399).
  // It used to be required like a fixed price, so a seller who only wanted a
  // floor (or nothing) could not save, for a number no buyer ever saw.
  if (t.priceMode === "pwyw") {
    const suggested = (t.price ?? "").trim();
    if (suggested && (isNaN(parseFloat(suggested)) || parseFloat(suggested) < 0)) {
      return getProductT("marketplaceUi.productUi")("validation.suggestedPrice", { name: t.name });
    }
    if (t.pwywMin.trim()) {
      const min = parseFloat(t.pwywMin);
      if (isNaN(min) || min < 0) {
        return getProductT("marketplaceUi.productUi")("validation.minimumAmount", { name: t.name });
      }
      // The buyer's amount starts at the suggestion, so one under the floor
      // would open checkout on an amount it then refuses.
      if (suggested && parseFloat(suggested) > 0 && parseFloat(suggested) < min) {
        return getProductT("marketplaceUi.productUi")("validation.suggestedBelowMinimum", { name: t.name });
      }
    }
  } else if (t.price === "" || isNaN(parseFloat(t.price))) {
    return getProductT("marketplaceUi.productUi")("validation.priceRequired", { name: t.name });
  }
  if (t.installmentEnabled) {
    const total = parseFloat(t.installmentTotal);
    const count = parseInt(t.installmentCount, 10);
    const interval = parseInt(t.installmentInterval, 10);
    const access = parseInt(t.installmentAccessMonths, 10);
    if (isNaN(total) || total <= 0) {
      return getProductT("marketplaceUi.productUi")("validation.installmentTotal", { name: t.name });
    }
    if (isNaN(count) || count < 2) {
      return getProductT("marketplaceUi.productUi")("validation.installmentCount", { name: t.name });
    }
    if (isNaN(interval) || interval < 1) {
      return getProductT("marketplaceUi.productUi")("validation.installmentInterval", { name: t.name });
    }
    if (isNaN(access) || access < 1) {
      return getProductT("marketplaceUi.productUi")("validation.accessDuration", { name: t.name });
    }
  }
  // Auto-schedule sales window. Enabling it with no bounds at all is a
  // no-op (opens-on-publish + open-ended = same as off) — block it so the
  // host doesn't think they scheduled something. When both bounds are set,
  // close must be strictly after open.
  if (t.autoScheduleEnabled) {
    if (!t.salesStartAt && !t.salesEndAt) {
      return getProductT("marketplaceUi.productUi")("validation.scheduleDates", { name: t.name });
    }
    if (t.salesStartAt && t.salesEndAt) {
      const start = new Date(t.salesStartAt).getTime();
      const end = new Date(t.salesEndAt).getTime();
      if (Number.isFinite(start) && Number.isFinite(end) && end <= start) {
        return getProductT("marketplaceUi.productUi")("validation.scheduleOrder", { name: t.name });
      }
    }
  }
  return null;
}

export function validateDonation(d: DonationDraft): string | null {
  if (!d.enabled) return null;
  if (d.mode === "fixed") {
    const trimmed = d.amounts.map((a) => a.trim());
    const hasBlank = trimmed.some((a) => a === "");
    if (hasBlank) return getProductT("marketplaceUi.productUi")("validation.blankDonationAmounts");
    const invalid = trimmed.find((a) => {
      const n = parseFloat(a);
      return isNaN(n) || n <= 0;
    });
    if (invalid !== undefined) {
      return getProductT("marketplaceUi.productUi")("validation.donationAmount", { amount: invalid });
    }
    if (trimmed.length === 0) {
      return getProductT("marketplaceUi.productUi")("validation.donationAmountsRequired");
    }
  }
  if (d.mode === "pwyw" && d.minAmount.trim()) {
    const n = parseFloat(d.minAmount);
    if (isNaN(n) || n < 0) {
      return getProductT("marketplaceUi.productUi")("validation.minimumDonation");
    }
  }
  return null;
}

/** A tier is "locked" once it has paid sales — price + currency +
 *  pricing mode become immutable server-side. Brand-new tiers (no id)
 *  are never locked. */
export function isTierLocked(t: DraftTier): boolean {
  return !!t.id && t.salesCount > 0;
}

// `hasPaidTier` lived here to drive the StripeRequiredWarning gate in
// PriceEditModal. That gate is gone (it blocked EDITING a price, which is not
// when money moves — the real check belongs at listing time, server-side), and
// the helper had no other caller, so it goes with it rather than lingering as
// a plausible-looking utility someone reintroduces the same bug with. It was
// never part of the package's public API.

/** Builds the per-tier POST/PUT body. Locked tiers omit price /
 *  currency / priceMode / installment fields so the existing
 *  lock-when-sold guards don't 400 on no-op saves. Marketplace
 *  products additionally persist isRecurring / recurringInterval /
 *  accessDurationMonths, and share the event publish + auto-schedule
 *  output. */
export function buildTierBody(
  t: DraftTier,
  extras: { notifyAttendees?: boolean } = {},
): Record<string, unknown> {
  const locked = isTierLocked(t);
  const pwywMinSmallest = t.priceMode === "pwyw" && t.pwywMin.trim()
    ? toSmallestUnit(parseFloat(t.pwywMin), t.currency)
    : null;
  const installmentBody = locked
    ? {}
    : t.installmentEnabled
      ? {
          installmentTotalPrice: toSmallestUnit(parseFloat(t.installmentTotal), t.currency),
          installmentCount: parseInt(t.installmentCount, 10),
          installmentIntervalMonths: parseInt(t.installmentInterval, 10),
          accessDurationMonths: parseInt(t.installmentAccessMonths, 10),
        }
      : {
          installmentTotalPrice: null,
          installmentCount: null,
          installmentIntervalMonths: null,
          accessDurationMonths: null,
        };
  // Publish + auto-schedule. publishedAt is the source of truth:
  // null → draft; non-null ISO → published at that moment. The UI
  // toggle is just `!!publishedAt`. Auto-schedule pickers only matter
  // when the host explicitly opts in via `autoScheduleEnabled`;
  // disabled → send null for the window bounds so a previously-set
  // window doesn't keep enforcing after the host turned auto-schedule
  // off. Empty strings on the window inputs also resolve to null.
  const scheduleBody = {
    publishedAt: t.publishedAt ? new Date(t.publishedAt).toISOString() : null,
    autoScheduleEnabled: !!t.autoScheduleEnabled,
    salesStartAt: t.autoScheduleEnabled && t.salesStartAt
      ? new Date(t.salesStartAt).toISOString()
      : null,
    salesEndAt: t.autoScheduleEnabled && t.salesEndAt
      ? new Date(t.salesEndAt).toISOString()
      : null,
  };
  // Structured attributes ("Other attributes"). Map the editor's {k,v} draft
  // shape to the backend contract [{key,value}], trimming and dropping any row
  // that's missing a key or a value (the backend re-validates keys against its
  // vocabulary + caps). Always sent: an empty array clears prior attributes,
  // matching the backend's present-only update semantics.
  const attributes = (t.attrs ?? [])
    .map((a) => ({ key: (a.k || "").trim(), value: (a.v || "").trim() }))
    .filter((a) => a.key && a.value);
  // Physical shape fields, sent ONLY when set. The backend rejects
  // condition/parcelClass on a non-physical parent (no-mixing → 400), so a
  // digital variant (both unset) must omit them entirely; a physical variant
  // carries the ProductCondition enum value + STANDARD|HEAVY parcel class.
  const physicalBody = {
    ...(t.condition ? { condition: t.condition } : {}),
    ...(t.parcelSize ? { parcelClass: t.parcelSize } : {}),
  };
  // Per-tier external link deliverables. The editor holds them as URL strings;
  // the backend contract is `links: {url}[]`. Trim + drop blanks, then wrap.
  // File bytes are NOT emitted here — they ship over a multipart channel keyed
  // by tier index (the consumer reads t.files[j].file directly).
  const links = (t.links ?? [])
    .map((u) => u.trim())
    .filter(Boolean)
    .map((url) => ({ url }));
  return {
    name: t.name.trim(),
    description: t.description.trim() || null,
    attributes,
    links,
    ...physicalBody,
    // Blank → null so an empty box clears any prior terms (the backend
    // normalizeLicenseTerms does the same trim/blank→null server-side).
    licenseTerms: t.licenseTerms.trim() || null,
    // Blank → null (unlimited); otherwise a positive int. validateTier guards
    // the shape, and the backend re-validates (1..100000).
    maxDownloads: t.maxDownloads.trim() ? parseInt(t.maxDownloads, 10) : null,
    ...(locked ? {} : { price: parseFloat(t.price || "0"), currency: t.currency }),
    // "" is unlimited (null); "0" is a real cap of zero, sold out on purpose
    // (T-449), so it must reach the server as 0, never as null.
    capacity: (t.capacity ?? "").trim() !== "" ? parseInt(t.capacity, 10) : null,
    ...(locked ? {} : { priceMode: t.priceMode, pwywMinAmount: pwywMinSmallest }),
    // Marketplace recurring billing — products only. Events omit these.
    isRecurring: t.isRecurring,
    recurringInterval: t.isRecurring ? t.recurringInterval : null,
    ...installmentBody,
    ...scheduleBody,
    ...(t.sourceTierId && !t.id ? { copyFormFromTierId: t.sourceTierId } : {}),
    ...(extras.notifyAttendees ? { notifyAttendees: true } : {}),
    // Seller VAT: only a change is sent, because the server re-validates a VAT
    // setting it receives and an unrelated edit must never be refused over it.
    ...((t.vatCategory ?? null) !== (t.originalVatCategory ?? null) ? { vatCategory: t.vatCategory ?? null } : {}),
  };
}

/**
 * Build the `tiers[]` array for the create-product payload from the
 * draftMode wizard's committed drafts. Each entry is a full
 * `buildTierBody` (name/price/currency/capacity/priceMode/pwyw +
 * installments + publish/sales-window schedule), which matches the
 * backend's `ProductTierInput` shape 1:1 — `ProductService.createProduct`
 * runs each through `ProductTierHelpers.createTier`. Soft-deleted and
 * blank-name drafts are dropped so an untouched placeholder tier is never
 * sent. A per-tier registration form (`form`) and community member pricing
 * (`memberPricing[]`) are attached inline when staged on the draft — the
 * backend creates each atomically with the tier, so neither needs a saved
 * tier id any more.
 */
export function draftTiersToCreatePayload(drafts: DraftTier[]): Record<string, unknown>[] {
  return drafts
    .filter((t) => !t.deleted && t.name.trim())
    .map((t) => {
      const body = buildTierBody(t);
      // Registration form staged during create. Added HERE and not in
      // buildTierBody because that function also builds the POST/PUT bodies
      // for the tier endpoints on a SAVED product, where a form is managed
      // through its own endpoint and this key would be dead weight. Only the
      // create payload can carry a form for a tier that has no id yet.
      // Only a form of the variant's OWN (T-421): one on the product's form gets
      // it from the create body's `sharedForm`, server-side.
      if (tierFormMode(t) === "own" && t.draftForm && t.draftForm.fields?.length) body.form = t.draftForm;
      // Member (tier) pricing staged during create — same rationale as the
      // form above: only the create payload can carry per-segment overrides
      // for a tier that has no id yet. The backend creates each atomically
      // with the tier. On a SAVED product these go through the per-tier
      // member-pricing endpoint instead, so buildTierBody never emits this.
      //
      // T-448: only a variant that keeps its OWN prices sends rows (the
      // backend marks a tier that receives rows OWN). A variant on the
      // product's prices sends source ITEM and no rows, so it inherits the
      // whole item's prices, which the host writes once the product exists
      // (saveItemMemberPricing). Its staged rows stay on the draft so switching
      // back to "Its own" restores them.
      const source = tierMemberPricingSource(t);
      body.memberPricingSource = source;
      if (source === "OWN" && t.draftMemberPricing?.length) body.memberPricing = t.draftMemberPricing;
      return body;
    });
}

/**
 * The per-variant file uploads for a create request, as multipart field names.
 *
 * The backend routes each variant's deliverables by the field `tierFiles:<i>`,
 * where `i` is the index of that variant in the `tiers` JSON array it received
 * (services/core ProductService.processUploadJob → tierFilesMap → the tier's
 * CHILD product). So the index MUST be counted over the same list
 * `draftTiersToCreatePayload` emits, not over the raw drafts.
 *
 * That distinction is the whole reason this lives here rather than in each
 * consumer. The payload builder drops soft-deleted and blank-name drafts. A
 * consumer that indexed over the raw array would, for a seller who adds three
 * variants and deletes the middle one, upload the third variant's files onto
 * the SECOND variant's product — silently, with a successful save and the
 * wrong buyer receiving the wrong download. Sharing the filter with the
 * builder makes the two impossible to drift apart.
 *
 * Returns only NEW uploads (a live `File`). Existing files carry an id and are
 * already attached server-side.
 */
export function tierFileUploads(
  drafts: DraftTier[],
): Array<{ field: string; file: File }> {
  const out: Array<{ field: string; file: File }> = [];
  drafts
    .filter((t) => !t.deleted && t.name.trim())
    .forEach((t, i) => {
      (t.files ?? []).forEach((f) => {
        if (f.file) out.push({ field: `tierFiles:${i}`, file: f.file });
      });
    });
  return out;
}

/** Builds the donation-config sidecar body. Returns null when the
 *  draft is disabled — caller PUTs null to clear server state. */
export function buildDonationBody(
  d: DonationDraft,
  defaultCurrency: string,
): Record<string, unknown> | null {
  if (!d.enabled) return null;
  const currency = d.currency || defaultCurrency || "EUR";
  const base: Record<string, unknown> = {
    enabled: d.enabled,
    mode: d.mode,
    currency,
  };
  if (d.mode === "fixed") {
    base.amounts = d.amounts
      .map((a) => parseFloat(a))
      .filter((a) => !isNaN(a) && a > 0)
      .map((a) => toSmallestUnit(a, currency));
  } else if (d.mode === "pwyw") {
    const minRaw = d.minAmount ? parseFloat(d.minAmount) : null;
    if (minRaw != null && !isNaN(minRaw)) {
      base.minAmount = toSmallestUnit(minRaw, currency);
    }
  }
  if (d.label.trim()) base.label = d.label.trim();
  return base;
}

/** Detect tiers whose name or price changed materially vs the
 *  original snapshot. Drives the notify-buyers prompt. */
export function findTiersWithMaterialChanges(
  drafts: DraftTier[],
  snapshots: Map<string, { name: string; price: string; currency: string }>,
): DraftTier[] {
  return drafts.filter((t) => {
    if (!t.id || t.deleted) return false;
    const orig = snapshots.get(t.id);
    if (!orig) return false;
    const nameChanged = (orig.name || "").trim() !== (t.name || "").trim();
    const priceChanged = (orig.price || "") !== (t.price || "")
      || (orig.currency || "") !== (t.currency || "");
    return nameChanged || priceChanged;
  });
}

/** A sign-up form as the builder stores it. */
export type SignupForm = { fields: any[]; stepLabels?: string[] };

/** What a variant asks (T-421). An explicit choice wins; a variant from before
 *  the product form existed asks its own staged form, else the product's. */
export function tierFormMode(t: Pick<DraftTier, "formMode" | "draftForm">): "shared" | "own" {
  if (t.formMode) return t.formMode;
  return t.draftForm?.fields?.length ? "own" : "shared";
}

/** "Name, Email, Size": the questions a form asks, for a row's summary. */
export function formSummary(form: SignupForm | null | undefined): string {
  return (form?.fields ?? [])
    .filter((f) => f && f.type !== "SEPARATOR" && typeof f.label === "string" && f.label.trim())
    .map((f) => f.label.trim())
    .join(", ");
}

/** A form with at least one question, or null: an empty form asks nothing. */
export function nonEmptyForm(form: SignupForm | null | undefined): SignupForm | null {
  return form && Array.isArray(form.fields) && form.fields.length > 0 ? form : null;
}
