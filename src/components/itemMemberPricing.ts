/**
 * Whole-item member prices (T-448): the product's (or course's) member prices,
 * set once "for the whole product / course" and inherited by every paid
 * variant, including variants added later. A variant can keep its own prices
 * instead (memberPricingSource OWN).
 *
 * Backend contract (docs/features/item-member-pricing.md in the backend repo):
 *   GET/POST/PUT/DELETE /api/communities/:tag/products/:productId/member-pricing[/:id]
 *     rows { id, segmentId, mode, value, recurringScope, priority }; POST upserts
 *     by segmentId; seller writes answer { sentForReview }.
 *   product_tiers.memberPricingSource: "ITEM" (default) | "OWN".
 *   PUT /api/communities/:tag/tiers/:tierId/member-pricing-source { source }.
 * A course is a product (productType COURSE), so it uses the products route.
 *
 * Pure helpers here (summaries, the window's validation, the write plan) so the
 * rules are testable without rendering anything; the network lives in
 * saveItemMemberPricing at the bottom.
 */
import type { DraftTier } from "./PriceEditModal/types";
import { percentOffValue, rowIsDirty, type CommunitySegment, type MemberPricingMode, type MemberPricingRow, type MemberPricingUpsert } from "./PriceEditModal/member-pricing";
import { getSymbol, toDisplay, toSmallestUnit, tierMemberPricingSource, type MemberPricingSource } from "./PriceEditModal/helpers";
import { getProductT, type ProductT } from "../i18n/productCopy";

export type { MemberPricingSource };
export { tierMemberPricingSource, percentOffValue };

/** One saved (or staged) whole-item row. Money values are in the smallest unit. */
export interface ItemMemberPrice extends MemberPricingUpsert {
  id?: string;
}

/**
 * The variant's price in the smallest unit when it charges a known amount, else
 * null. Pay what you want counts at its suggested price when there is one. A
 * blank price is "still being set", not free, and has no amount yet.
 */
export function tierPriceMinor(t: Pick<DraftTier, "price" | "currency">): number | null {
  const raw = (t.price ?? "").trim();
  if (raw === "") return null;
  const p = parseFloat(raw);
  if (!Number.isFinite(p) || p <= 0) return null;
  return toSmallestUnit(p, t.currency || "EUR");
}

/** "€40", "€12.50": the whole number when there are no cents, as the boards write prices. */
export function shortMoney(minor: number, currency: string): string {
  const major = toDisplay(minor, currency);
  const text = Number.isInteger(major) ? String(major) : major.toFixed(2);
  return `${getSymbol(currency)}${text}`;
}

/**
 * What a member pays on `priceMinor` under one row: exactly what checkout
 * charges. A mirror of applyOverrideToPrice in the backend (finances'
 * MemberPricingResolver and core's memberPriceForPublicApi):
 *
 *   FREE        0
 *   PERCENT_OFF floor(price * (100 - value) / 100)
 *   FLAT_OFF    max(0, price - value)
 *   FIXED_PRICE value
 *
 * WHY floor and the integer form: checkout floors (the host absorbs a sub-cent
 * remainder, the buyer never pays a fraction more), and `price * (1 - v/100)`
 * picks up float error besides. Rounding here showed 1255 cents at 30% off as
 * €8.79 while checkout charged €8.78.
 */
export function applyMemberPrice(priceMinor: number, row: Pick<MemberPricingUpsert, "mode" | "value">): number {
  const v = Number(row.value ?? 0);
  switch (row.mode) {
    case "FREE":
      return 0;
    case "PERCENT_OFF":
      return Math.floor((priceMinor * (100 - v)) / 100);
    case "FLAT_OFF":
      return Math.max(0, priceMinor - v);
    case "FIXED_PRICE":
    default:
      return v;
  }
}

/**
 * How the whole item's "amount off" rows sit on ONE variant that inherits them
 * (source ITEM, a known price). The backend refuses an item FLAT_OFF GREATER
 * than the cheapest inheriting paid variant (an equal one is allowed), and the
 * editors agree with it:
 *
 *   - `errors`: an amount off ABOVE the variant's price. Blocks moving on in
 *     the create wizard and saving in the variant editor, with the full line
 *     naming the membership, the amount, the variant and its price.
 *   - `free`: an amount off EXACTLY the price. Allowed, but members then pay
 *     nothing, which the editors say as a warning ("would get this variant
 *     free").
 *
 * The whole-item window caps an amount off at the cheapest inheriting variant
 * when it saves, but a variant added or re-priced later can still fall under
 * it, and checkout would then charge members nothing, silently. FREE and 100%
 * off are deliberate and are not reported.
 */
export interface InheritedAmountOffCheck {
  /** Membership names the amount off makes this variant free for (a warning). */
  free: string[];
  /** One error line per amount off above the variant's price (editor, Save, Next). */
  errors: string[];
  /** The same errors, short, for a variant's row in a list ("VIPs gets €50 off, more than this variant costs"). */
  rowErrors: string[];
}

export function inheritedAmountOffCheck(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<DraftTier, "price" | "currency" | "memberPricingSource" | "draftMemberPricing"> & { name?: string },
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): InheritedAmountOffCheck {
  const out: InheritedAmountOffCheck = { free: [], errors: [], rowErrors: [] };
  if (tierMemberPricingSource(t) !== "ITEM") return out;
  const price = tierPriceMinor(t);
  if (price == null) return out;
  const currency = t.currency || "EUR";
  const variant = (t.name ?? "").trim() || tp("productForm.unnamedVariant");
  for (const r of orderBySegments(rows.filter((x) => !!x?.segmentId), segments)) {
    if (r.mode !== "FLAT_OFF") continue;
    const off = Number(r.value ?? 0);
    const name = segmentName(segments, r.segmentId, tp);
    if (off === price) out.free.push(name);
    else if (off > price) {
      const amount = shortMoney(off, currency);
      out.errors.push(tp("itemMemberPrices.overPrice", { name, amount, variant, price: shortMoney(price, currency) }));
      out.rowErrors.push(tp("itemMemberPrices.overPriceRow", { name, amount }));
    }
  }
  return out;
}

/**
 * The memberships an inherited amount off makes this variant free for: an
 * amount off EXACTLY its price (a warning). One that is more than the price is
 * an error instead, see inheritedOverPriceErrors.
 */
export function inheritedFreeMemberships(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<DraftTier, "price" | "currency" | "memberPricingSource" | "draftMemberPricing"> & { name?: string },
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): string[] {
  return inheritedAmountOffCheck(rows, segments, t, tp).free;
}

/**
 * "Creators membership gets €50 off, more than Standard costs (€40). Lower the
 * amount off or give this variant its own member prices." for every inherited
 * amount off above this variant's price. Empty when there is none.
 */
export function inheritedOverPriceErrors(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<DraftTier, "price" | "currency" | "memberPricingSource" | "draftMemberPricing"> & { name?: string },
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): string[] {
  return inheritedAmountOffCheck(rows, segments, t, tp).errors;
}

/**
 * The first variant an inherited amount off is more than, with its error, or
 * null. What the wizard's Next (ProductFormData.memberPricingError) and the
 * variant editor's Save refuse on. Deleted and unnamed variants do not count.
 */
export function firstInheritedOverPriceError<T extends Pick<DraftTier, "name" | "price" | "currency" | "memberPricingSource" | "draftMemberPricing" | "deleted">>(
  tiers: T[],
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): { tier: T; message: string } | null {
  for (const t of tiers) {
    if (t.deleted || !t.name?.trim()) continue;
    const [message] = inheritedOverPriceErrors(rows, segments, t, tp);
    if (message) return { tier: t, message };
  }
  return null;
}

function orderBySegments<T extends { segmentId: string }>(rows: T[], segments: Pick<CommunitySegment, "id">[]): T[] {
  const pos = new Map(segments.map((s, i) => [s.id, i]));
  return [...rows].sort((a, b) => (pos.get(a.segmentId) ?? 1e9) - (pos.get(b.segmentId) ?? 1e9));
}

function segmentName(segments: Pick<CommunitySegment, "id" | "name">[], id: string, tp: ProductT): string {
  return segments.find((s) => s.id === id)?.name || tp("memberPrices.aTier");
}

/**
 * The "Member prices" row's summary: "Creators membership 20% off · Pathseekers
 * Coach €5 off". Null when nothing is set (the row then says it is off).
 */
export function itemMemberPricingSummary(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  currency: string,
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): string | null {
  const live = rows.filter((r) => !!r?.segmentId);
  if (live.length === 0) return null;
  return orderBySegments(live, segments)
    .map((r) => {
      const name = segmentName(segments, r.segmentId, tp);
      const v = r.mode === "PERCENT_OFF" ? percentOffValue(r.value ?? 0) ?? 0 : Number(r.value ?? 0);
      const what = r.mode === "FREE" || (r.mode === "PERCENT_OFF" && v >= 100)
        ? tp("memberPrices.free")
        : r.mode === "PERCENT_OFF"
          ? tp("memberPrices.percentOff", { value: v })
          : r.mode === "FLAT_OFF"
            ? tp("memberPrices.amountOff", { amount: shortMoney(v, currency) })
            : shortMoney(v, currency);
      return `${name} ${what}`;
    })
    .join(" · ");
}

/**
 * What members pay for ONE variant under the whole item's prices, for the
 * variant editor's read-only "Prices" line: "Creators membership €32 ·
 * Pathseekers Coach €28". Null when nothing is set or the variant has no price.
 */
export function inheritedPricesLine(
  rows: ItemMemberPrice[],
  segments: Pick<CommunitySegment, "id" | "name">[],
  t: Pick<DraftTier, "price" | "currency">,
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): string | null {
  const price = tierPriceMinor(t);
  const live = rows.filter((r) => !!r?.segmentId);
  if (price == null || live.length === 0) return null;
  const currency = t.currency || "EUR";
  return orderBySegments(live, segments)
    .map((r) => {
      const after = applyMemberPrice(price, r);
      return `${segmentName(segments, r.segmentId, tp)} ${after === 0 ? tp("memberPrices.free") : shortMoney(after, currency)}`;
    })
    .join(" · ");
}

// ─── The whole-item window's own state ─────────────────────────────────────

/** "% off" or "€ off": the only two kinds the window offers. */
export type ItemDiscountKind = "percent" | "amount";

export interface ItemPriceDraftRow {
  segmentId: string;
  on: boolean;
  kind: ItemDiscountKind;
  /** As typed: a percent, or an amount in display units ("5", "2.50"). */
  value: string;
  /** The saved row's id, when there is one. */
  id?: string;
}

/**
 * One draft row per membership, in the community's order. A saved FREE row
 * reads as 100% off ("Free for members"), the same thing said the window's way.
 * A FIXED_PRICE row (only ever written through the API) shows as the amount off
 * it is on the first inheriting variant's price, so nothing silently changes
 * until the person edits it; an untouched row is never re-written.
 */
export function draftRowsFromItemPrices(
  segments: Pick<CommunitySegment, "id">[],
  rows: ItemMemberPrice[],
  currency: string,
  refPriceMinor: number | null = null,
): ItemPriceDraftRow[] {
  const bySeg = new Map(rows.map((r) => [r.segmentId, r]));
  return segments.map((s) => {
    const r = bySeg.get(s.id);
    if (!r) return { segmentId: s.id, on: false, kind: "percent", value: "" };
    const v = Number(r.value ?? 0);
    if (r.mode === "FREE") return { segmentId: s.id, on: true, kind: "percent", value: "100", id: r.id };
    if (r.mode === "PERCENT_OFF") return { segmentId: s.id, on: true, kind: "percent", value: String(v), id: r.id };
    const off = r.mode === "FLAT_OFF" ? v : Math.max(0, (refPriceMinor ?? v) - v);
    return { segmentId: s.id, on: true, kind: "amount", value: String(toDisplay(off, currency)), id: r.id };
  });
}

/** The row as the API takes it, or null while it is off or not a number yet. */
export function draftRowToItemPrice(row: ItemPriceDraftRow, currency: string): ItemMemberPrice | null {
  if (!row.on) return null;
  const n = parseFloat(row.value.trim().replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const mode: MemberPricingMode = row.kind === "percent" ? "PERCENT_OFF" : "FLAT_OFF";
  // A percent is saved as the whole percent the screen shows (percentOffValue).
  const value = row.kind === "percent" ? percentOffValue(n)! : toSmallestUnit(n, currency);
  return { segmentId: row.segmentId, mode, value, ...(row.id ? { id: row.id } : {}) };
}

export function draftRowsToItemPrices(rows: ItemPriceDraftRow[], currency: string): ItemMemberPrice[] {
  return rows.map((r) => draftRowToItemPrice(r, currency)).filter((r): r is ItemMemberPrice => r !== null);
}

/** A paid variant that takes the whole item's prices, with its amount. */
export interface InheritingTier {
  name: string;
  priceMinor: number;
}

/**
 * The paid variants that inherit (source ITEM with a price), in list order.
 * The window shows its result line for the first and caps an amount off at the
 * lowest, so no inheriting variant can go below zero.
 */
export function inheritingTiers(
  tiers: Array<Pick<DraftTier, "name" | "price" | "currency" | "memberPricingSource" | "draftMemberPricing" | "deleted">>,
): InheritingTier[] {
  const out: InheritingTier[] = [];
  for (const t of tiers) {
    if (t.deleted || !t.name?.trim()) continue;
    if (tierMemberPricingSource(t) !== "ITEM") continue;
    const p = tierPriceMinor(t);
    if (p == null) continue;
    out.push({ name: t.name.trim(), priceMinor: p });
  }
  return out;
}

export function lowestInheriting(tiers: InheritingTier[]): InheritingTier | null {
  return tiers.reduce<InheritingTier | null>((lo, t) => (lo == null || t.priceMinor < lo.priceMinor ? t : lo), null);
}

/**
 * The row's error, or null. Over 100% is never a price, and a percent is judged
 * as the whole percent it saves as (percentOffValue): 0.4 is 0%, not a
 * discount, so it gets "Enter a discount above 0." and Save stays off (core
 * refuses a 0% row with a 400); 0.5 is 1% and is fine. An
 * amount off larger than the cheapest inheriting variant would take that
 * variant below zero, which the board words as "Standard is €40, so the
 * discount can go up to €40." An empty value is not an error yet (the person
 * has just switched the row on); it only keeps Save off.
 */
export function draftRowError(
  row: ItemPriceDraftRow,
  lowest: InheritingTier | null,
  currency: string,
  tp: ProductT = getProductT("marketplaceUi.productUi"),
  /**
   * The membership's name, from the whole-item window: an amount off above the
   * cheapest inheriting variant then reads as the line the variant editor and
   * the wizard show ("VIPs gets €50 off, more than Standard costs (€40). ...").
   * Omitted for a variant's own rows, where "give this variant its own member
   * prices" would make no sense.
   */
  membershipName?: string,
): string | null {
  if (!row.on || row.value.trim() === "") return null;
  const n = parseFloat(row.value.trim().replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return tp("itemMemberPrices.errPositive");
  if (row.kind === "percent") {
    const pct = percentOffValue(n)!;
    if (pct <= 0) return tp("itemMemberPrices.errPositive");
    if (pct > 100) return tp("itemMemberPrices.errPercent");
    return null;
  }
  const off = toSmallestUnit(n, currency);
  if (lowest && off > lowest.priceMinor) {
    const price = shortMoney(lowest.priceMinor, currency);
    if (membershipName != null) {
      return tp("itemMemberPrices.overPrice", {
        name: membershipName, amount: shortMoney(off, currency), variant: lowest.name, price,
      });
    }
    return tp("itemMemberPrices.errAmount", { name: lowest.name, price });
  }
  return null;
}

/** "Standard €40 → €32", or "Standard €40 → Free for members" at 100% off. */
export function resultLine(
  row: ItemPriceDraftRow,
  first: InheritingTier | null,
  currency: string,
): { before: string; after: number } | null {
  if (!first || !row.on) return null;
  const p = draftRowToItemPrice(row, currency);
  if (!p) return null;
  return { before: `${first.name} ${shortMoney(first.priceMinor, currency)}`, after: applyMemberPrice(first.priceMinor, p) };
}

function sameTerms(a: ItemMemberPrice, b: ItemMemberPrice): boolean {
  return a.mode === b.mode && Number(a.value ?? 0) === Number(b.value ?? 0);
}

/**
 * The writes that take `before` to `after`: an upsert (POST, keyed by
 * segmentId) for every new or changed membership and a DELETE for every one
 * switched off. Unchanged rows are not written, so opening the window and
 * pressing Save on a seller's live listing never sends it back for review.
 */
export function planItemPriceWrites(
  before: ItemMemberPrice[],
  after: ItemMemberPrice[],
): { upserts: ItemMemberPrice[]; deletes: string[] } {
  const was = new Map(before.map((r) => [r.segmentId, r]));
  const now = new Map(after.map((r) => [r.segmentId, r]));
  const upserts: ItemMemberPrice[] = [];
  const deletes: string[] = [];
  for (const r of after) {
    const prev = was.get(r.segmentId);
    if (!prev || !sameTerms(prev, r)) upserts.push(r);
  }
  for (const r of before) {
    if (!now.has(r.segmentId) && r.id) deletes.push(r.id);
  }
  return { upserts, deletes };
}

export function itemPricesEqual(a: ItemMemberPrice[], b: ItemMemberPrice[]): boolean {
  const { upserts, deletes } = planItemPriceWrites(a, b);
  return upserts.length === 0 && deletes.length === 0 && a.length === b.length;
}

// ─── A variant's OWN prices, in the same list ──────────────────────────────
//
// A variant that keeps its own member prices (board T448-EditTicketOwn) is
// edited with the same flat list as the whole-item window. Its rows still live
// in PriceEditModal's per-tier state (MemberPricingRow, saved per tier by
// buildUpsertBody), so these two functions translate between the two shapes.
// A row the person does not touch keeps its saved mode (FREE, FIXED_PRICE) and
// is never re-written; editing one turns it into "% off" or "amount off".

/** The list's view of a variant's own rows. `priceMinor`: the variant's price, when known. */
export function ownDraftRows(rows: MemberPricingRow[], priceMinor: number | null, currency: string): ItemPriceDraftRow[] {
  return rows.map((r): ItemPriceDraftRow => {
    const base = { segmentId: r.segmentId, on: r.enabled, ...(r.id ? { id: r.id } : {}) };
    if (r.mode === "FREE") return { ...base, kind: "percent", value: "100" };
    if (r.mode === "PERCENT_OFF") return { ...base, kind: "percent", value: r.value };
    if (r.mode === "FIXED_PRICE" && priceMinor != null && r.value.trim() !== "") {
      const fixed = toSmallestUnit(parseFloat(r.value) || 0, currency);
      return { ...base, kind: "amount", value: String(toDisplay(Math.max(0, priceMinor - fixed), currency)) };
    }
    return { ...base, kind: "amount", value: r.value };
  });
}

/** A change made in the list, as the patch PriceEditModal applies to the variant's row. */
export function ownRowPatch(view: ItemPriceDraftRow, p: Partial<ItemPriceDraftRow>): Partial<MemberPricingRow> {
  const out: Partial<MemberPricingRow> = {};
  if (p.on !== undefined) out.enabled = p.on;
  if (p.kind !== undefined || p.value !== undefined) {
    const kind = p.kind ?? view.kind;
    out.mode = kind === "percent" ? "PERCENT_OFF" : "FLAT_OFF";
    out.value = p.value ?? view.value;
  }
  return out;
}

/**
 * Each own row's error as the list shows it, or null: the same rules as the
 * whole-item window, with the variant itself as the price an amount off may
 * not exceed. A saved FREE or FIXED_PRICE row nobody has edited is left alone
 * (a fixed price above the list price is allowed by the API and is not an
 * "amount off" at all).
 */
export function ownRowErrors(
  rows: MemberPricingRow[],
  t: Pick<DraftTier, "name" | "price" | "currency">,
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): Array<string | null> {
  const currency = t.currency || "EUR";
  const price = tierPriceMinor(t);
  const self = price == null ? null : { name: t.name.trim(), priceMinor: price };
  const views = ownDraftRows(rows, price, currency);
  return rows.map((r, i) =>
    r.mode === "PERCENT_OFF" || r.mode === "FLAT_OFF" ? draftRowError(views[i], self, currency, tp) : null,
  );
}

/**
 * The first error on the own rows the person EDITED, or null; Save refuses
 * while there is one. Rows left as they were are not judged (the events
 * package does the same): a variant re-priced below an amount off it already
 * had still shows the error on that row (ownRowErrors), but an old row never
 * blocks saving something else. A row switched on with nothing typed is not a
 * price yet.
 */
export function ownRowsFirstError(
  rows: MemberPricingRow[],
  t: Pick<DraftTier, "name" | "price" | "currency">,
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): string | null {
  const errors = ownRowErrors(rows, t, tp);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r.enabled || !rowIsDirty(r)) continue;
    if ((r.mode === "PERCENT_OFF" || r.mode === "FLAT_OFF") && r.value.trim() === "") return tp("itemMemberPrices.errPositive");
    if (errors[i]) return errors[i];
  }
  return null;
}

// ─── Network ──────────────────────────────────────────────────────────────

export interface ItemPricingEndpoint {
  apiBaseUrl: string;
  communityTag: string;
  productId: string;
  /** JSON headers (Content-Type + auth). */
  headers: () => Record<string, string>;
  /** Defaults to the global fetch; tests pass their own. */
  fetchImpl?: typeof fetch;
}

function itemBase(e: ItemPricingEndpoint): string {
  return `${e.apiBaseUrl}/api/communities/${encodeURIComponent(e.communityTag)}/products/${encodeURIComponent(e.productId)}/member-pricing`;
}

/** The product's saved rows, as { id, segmentId, mode, value }. */
export async function loadItemMemberPricing(e: ItemPricingEndpoint): Promise<ItemMemberPrice[]> {
  const f = e.fetchImpl ?? fetch;
  const res = await f(itemBase(e), { headers: e.headers() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `Failed to load member prices (${res.status})`);
  }
  const rows: any[] = await res.json();
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    id: r.id,
    segmentId: r.segmentId,
    mode: r.mode,
    value: r.value ?? 0,
  }));
}

/**
 * Write the difference between `before` and `after` (see planItemPriceWrites).
 *
 * This is also what a host calls right after creating a product with the
 * wizard's staged prices (ProductFormData.itemMemberPricing, before = []):
 * the create endpoint carries per-variant prices inline but has no field for
 * the whole item's, so they go through the item route once the id exists.
 * For a seller's own product that is after its listing request, because the
 * route only lets a seller price an item listed in that community.
 */
export async function saveItemMemberPricing(
  e: ItemPricingEndpoint,
  before: ItemMemberPrice[],
  after: ItemMemberPrice[],
): Promise<{ sentForReview: boolean }> {
  const f = e.fetchImpl ?? fetch;
  const { upserts, deletes } = planItemPriceWrites(before, after);
  let sentForReview = false;
  for (const r of upserts) {
    const res = await f(itemBase(e), {
      method: "POST",
      headers: e.headers(),
      body: JSON.stringify({ segmentId: r.segmentId, mode: r.mode, value: r.value ?? 0 }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || `Failed to save member prices (${res.status})`);
    if (body?.sentForReview) sentForReview = true;
  }
  for (const id of deletes) {
    const res = await f(`${itemBase(e)}/${encodeURIComponent(id)}`, { method: "DELETE", headers: e.headers() });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || `Failed to remove a member price (${res.status})`);
    if (body?.sentForReview) sentForReview = true;
  }
  return { sentForReview };
}

/**
 * saveItemMemberPricing for a host that has just created the item: never
 * throws, and says whether the prices saved, so the host can show the notice
 * (`itemMemberPricesNotSavedMessage`) instead of failing silently. The item
 * exists either way; the prices can be set again on its Pricing tab.
 */
export async function trySaveItemMemberPricing(
  e: ItemPricingEndpoint,
  before: ItemMemberPrice[],
  after: ItemMemberPrice[],
): Promise<{ saved: true; sentForReview: boolean } | { saved: false; error: string }> {
  try {
    const { sentForReview } = await saveItemMemberPricing(e, before, after);
    return { saved: true, sentForReview };
  } catch (err: any) {
    return { saved: false, error: err?.message || "Failed to save member prices" };
  }
}

/**
 * "It was created, but its member prices did not save. Set them again on its
 * Pricing tab." The notice the admin's create wizard shows (its
 * common.memberPricesNotSaved), in the host's language when it has the key.
 */
export function itemMemberPricesNotSavedMessage(tp: ProductT = getProductT("marketplaceUi.productUi")): string {
  return tp("itemMemberPrices.notSaved");
}

/**
 * The notice for a member's own product or course that leaves the create flow
 * before its listing request: the whole item's member prices are only written
 * once it is listed in a community (the item route refuses a seller's item
 * that is not), so they were not saved. Same words as the events package's
 * notice for an event:
 *
 *   Member prices not saved yet
 *   Member prices only apply once your product is listed in a community. Send
 *   the listing request and set them again on its Pricing tab.
 */
export function itemMemberPricesNotListedCopy(
  kind: "product" | "course" = "product",
  tp: ProductT = getProductT("marketplaceUi.productUi"),
): { title: string; body: string } {
  return {
    title: tp("itemMemberPrices.notListedTitle"),
    body: tp(NOT_LISTED_BODY[kind] ?? NOT_LISTED_BODY.product),
  };
}

const NOT_LISTED_BODY: Record<"product" | "course", string> = {
  product: "itemMemberPrices.notListedBodyProduct",
  course: "itemMemberPrices.notListedBodyCourse",
};

/** PUT /tiers/:tierId/member-pricing-source. */
export async function saveTierMemberPricingSource(
  e: Omit<ItemPricingEndpoint, "productId">,
  tierId: string,
  source: MemberPricingSource,
): Promise<{ sentForReview: boolean }> {
  const f = e.fetchImpl ?? fetch;
  const res = await f(
    `${e.apiBaseUrl}/api/communities/${encodeURIComponent(e.communityTag)}/tiers/${encodeURIComponent(tierId)}/member-pricing-source`,
    { method: "PUT", headers: e.headers(), body: JSON.stringify({ source }) },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `Failed to save where member prices come from (${res.status})`);
  return { sentForReview: !!body?.sentForReview };
}
