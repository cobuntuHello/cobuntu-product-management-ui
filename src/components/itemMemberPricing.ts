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
import type { CommunitySegment, MemberPricingMode, MemberPricingUpsert } from "./PriceEditModal/member-pricing";
import { getSymbol, toDisplay, toSmallestUnit, tierMemberPricingSource, type MemberPricingSource } from "./PriceEditModal/helpers";
import { getProductT, type ProductT } from "../i18n/productCopy";

export type { MemberPricingSource };
export { tierMemberPricingSource };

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

/** What a member pays on `priceMinor` under one row, never below 0. */
export function applyMemberPrice(priceMinor: number, row: Pick<MemberPricingUpsert, "mode" | "value">): number {
  const v = Number(row.value ?? 0);
  switch (row.mode) {
    case "FREE":
      return 0;
    case "PERCENT_OFF":
      return Math.max(0, Math.round(priceMinor * (1 - v / 100)));
    case "FLAT_OFF":
      return Math.max(0, priceMinor - v);
    case "FIXED_PRICE":
    default:
      return Math.max(0, v);
  }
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
      const v = Number(r.value ?? 0);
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
  const n = parseFloat(row.value);
  if (!Number.isFinite(n)) return null;
  const mode: MemberPricingMode = row.kind === "percent" ? "PERCENT_OFF" : "FLAT_OFF";
  const value = row.kind === "percent" ? Math.round(n) : toSmallestUnit(n, currency);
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
 * The row's error, or null. Over 100% (or under 1%) is never a price; an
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
): string | null {
  if (!row.on || row.value.trim() === "") return null;
  const n = parseFloat(row.value);
  if (!Number.isFinite(n) || n <= 0) return tp("itemMemberPrices.errPositive");
  if (row.kind === "percent") {
    if (n > 100) return tp("itemMemberPrices.errPercent");
    return null;
  }
  if (lowest && toSmallestUnit(n, currency) > lowest.priceMinor) {
    const price = shortMoney(lowest.priceMinor, currency);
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
