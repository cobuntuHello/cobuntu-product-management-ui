import { describe, it, expect, vi } from "vitest";
import {
  applyMemberPrice,
  draftRowError,
  draftRowsFromItemPrices,
  draftRowsToItemPrices,
  inheritedPricesLine,
  inheritingTiers,
  itemMemberPricingSummary,
  lowestInheriting,
  planItemPriceWrites,
  resultLine,
  saveItemMemberPricing,
  saveTierMemberPricingSource,
  loadItemMemberPricing,
  tierMemberPricingSource,
  type ItemMemberPrice,
} from "../components/itemMemberPricing";
import { blankTier, draftTiersToCreatePayload } from "../components/PriceEditModal/helpers";

/**
 * Whole-item member prices (T-448): the product's (course's) member prices,
 * inherited by every paid variant that does not keep its own. These pin the
 * wording the boards use, the window's two errors, and the exact requests the
 * backend contract names (docs/features/item-member-pricing.md).
 */

const SEGMENTS = [
  { id: "seg-free", name: "Free", isFree: true },
  { id: "seg-creators", name: "Creators membership", isFree: false },
  { id: "seg-coach", name: "Pathseekers Coach", isFree: false },
];
const ROWS: ItemMemberPrice[] = [
  { id: "r2", segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
  { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
];
const tier = (o: Record<string, unknown> = {}) => ({ ...blankTier({ currency: "EUR" }), name: "Standard", price: "40", ...o });

describe("summaries", () => {
  it("reads '20% off', in the community's order", () => {
    expect(itemMemberPricingSummary(ROWS, SEGMENTS, "EUR")).toBe("Creators membership 20% off · Pathseekers Coach 30% off");
  });

  it("is null with nothing set (the row then says it is off)", () => {
    expect(itemMemberPricingSummary([], SEGMENTS, "EUR")).toBeNull();
  });

  it("names an amount off in the item's currency", () => {
    expect(itemMemberPricingSummary([{ segmentId: "seg-creators", mode: "FLAT_OFF", value: 500 }], SEGMENTS, "EUR"))
      .toBe("Creators membership €5 off");
  });

  it("the variant editor's line says what members pay on THIS variant", () => {
    expect(inheritedPricesLine(ROWS, SEGMENTS, tier())).toBe("Creators membership €32 · Pathseekers Coach €28");
    expect(inheritedPricesLine(ROWS, SEGMENTS, tier({ price: "" }))).toBeNull();
  });
});

describe("where a variant's member prices come from", () => {
  it("defaults to the product's; an explicit choice wins", () => {
    expect(tierMemberPricingSource({})).toBe("ITEM");
    expect(tierMemberPricingSource({ memberPricingSource: "OWN" })).toBe("OWN");
    expect(tierMemberPricingSource({ memberPricingSource: "ITEM", draftMemberPricing: [{ segmentId: "s", mode: "FREE" }] })).toBe("ITEM");
  });

  it("a draft from before T-448 with rows of its own keeps them (OWN)", () => {
    expect(tierMemberPricingSource({ draftMemberPricing: [{ segmentId: "s", mode: "FREE" }] })).toBe("OWN");
  });

  it("inheriting = paid and on the product's prices, in list order", () => {
    const list = inheritingTiers([
      tier({ name: "Early bird", price: "30", memberPricingSource: "OWN" }),
      tier({ name: "Standard", price: "40" }),
      tier({ name: "Free", price: "0" }),
      tier({ name: "VIP", price: "80" }),
    ] as any);
    expect(list.map((t) => t.name)).toEqual(["Standard", "VIP"]);
    expect(lowestInheriting(list)?.name).toBe("Standard");
  });
});

describe("the window's rows", () => {
  const first = { name: "Standard", priceMinor: 4000 };

  it("over 100% is an error", () => {
    const r = { segmentId: "seg-coach", on: true, kind: "percent" as const, value: "120" };
    expect(draftRowError(r, first, "EUR")).toMatch(/up to 100%/);
  });

  it("an amount off above the cheapest inheriting price is the board's message", () => {
    const r = { segmentId: "seg-coach", on: true, kind: "amount" as const, value: "45" };
    expect(draftRowError(r, first, "EUR")).toBe("Standard is €40, so the discount can go up to €40.");
    expect(draftRowError({ ...r, value: "40" }, first, "EUR")).toBeNull();
  });

  it("an empty value just switched on is not an error yet, and an off row never is", () => {
    expect(draftRowError({ segmentId: "x", on: true, kind: "percent", value: "" }, first, "EUR")).toBeNull();
    expect(draftRowError({ segmentId: "x", on: false, kind: "percent", value: "500" }, first, "EUR")).toBeNull();
  });

  it("result line: Standard €40 → €32; 100% off is free", () => {
    expect(resultLine({ segmentId: "x", on: true, kind: "percent", value: "20" }, first, "EUR"))
      .toEqual({ before: "Standard €40", after: 3200 });
    expect(resultLine({ segmentId: "x", on: true, kind: "percent", value: "100" }, first, "EUR")?.after).toBe(0);
  });

  it("round-trips saved rows (FREE reads as 100% off)", () => {
    const rows = draftRowsFromItemPrices(SEGMENTS, [...ROWS, { id: "r0", segmentId: "seg-free", mode: "FREE" }], "EUR");
    expect(rows.find((r) => r.segmentId === "seg-free")).toMatchObject({ on: true, kind: "percent", value: "100" });
    expect(draftRowsToItemPrices(rows, "EUR")).toEqual([
      { id: "r0", segmentId: "seg-free", mode: "PERCENT_OFF", value: 100 },
      { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
      { id: "r2", segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
    ]);
  });

  it("an amount off goes to the API in cents", () => {
    expect(draftRowsToItemPrices([{ segmentId: "s", on: true, kind: "amount", value: "2.5" }], "EUR"))
      .toEqual([{ segmentId: "s", mode: "FLAT_OFF", value: 250 }]);
  });

  it("applies each mode", () => {
    expect(applyMemberPrice(4000, { mode: "PERCENT_OFF", value: 20 })).toBe(3200);
    expect(applyMemberPrice(4000, { mode: "FLAT_OFF", value: 5000 })).toBe(0);
    expect(applyMemberPrice(4000, { mode: "FIXED_PRICE", value: 2500 })).toBe(2500);
    expect(applyMemberPrice(4000, { mode: "FREE" })).toBe(0);
  });
});

describe("the write plan", () => {
  it("upserts new and changed rows, deletes the ones switched off, leaves the rest alone", () => {
    const after: ItemMemberPrice[] = [
      { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }, // unchanged
      { segmentId: "seg-free", mode: "PERCENT_OFF", value: 10 }, // new
    ];
    expect(planItemPriceWrites(ROWS, after)).toEqual({
      upserts: [{ segmentId: "seg-free", mode: "PERCENT_OFF", value: 10 }],
      deletes: ["r2"],
    });
  });
});

describe("requests match the contract", () => {
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as any;
  const endpoint = (f: any) => ({
    apiBaseUrl: "http://api.test", communityTag: "pathseekers", productId: "p-1",
    headers: () => ({ "Content-Type": "application/json" }), fetchImpl: f,
  });

  it("GET /products/:productId/member-pricing", async () => {
    const f = vi.fn(async () => ok([{ id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20, segment: {} }]));
    expect(await loadItemMemberPricing(endpoint(f))).toEqual([{ id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }]);
    expect((f.mock.calls[0] as any[])[0]).toBe("http://api.test/api/communities/pathseekers/products/p-1/member-pricing");
  });

  it("POST upserts by segmentId and DELETE /:id, reporting sentForReview", async () => {
    const f = vi.fn(async (_u: string, init?: RequestInit) =>
      ok(init?.method === "DELETE" ? { success: true, sentForReview: false } : { id: "new", sentForReview: true }));
    const out = await saveItemMemberPricing(endpoint(f), ROWS, [
      { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 25 },
    ]);
    expect(out).toEqual({ sentForReview: true });
    const calls = f.mock.calls as any[];
    expect(calls[0][0]).toBe("http://api.test/api/communities/pathseekers/products/p-1/member-pricing");
    expect(calls[0][1].method).toBe("POST");
    expect(JSON.parse(calls[0][1].body)).toEqual({ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 25 });
    expect(calls[1][0]).toBe("http://api.test/api/communities/pathseekers/products/p-1/member-pricing/r2");
    expect(calls[1][1].method).toBe("DELETE");
    expect(calls).toHaveLength(2);
  });

  it("throws the API's message on a refusal", async () => {
    const f = vi.fn(async () => ({ ok: false, status: 403, json: async () => ({ error: "Not yours" }) }) as any);
    await expect(saveItemMemberPricing(endpoint(f), [], [{ segmentId: "s", mode: "PERCENT_OFF", value: 5 }])).rejects.toThrow("Not yours");
  });

  it("PUT /tiers/:tierId/member-pricing-source { source }", async () => {
    const f = vi.fn(async () => ok({ memberPricingSource: "OWN", sentForReview: false }));
    await saveTierMemberPricingSource(endpoint(f), "t-9", "OWN");
    const [url, init] = (f.mock.calls as any[])[0];
    expect(url).toBe("http://api.test/api/communities/pathseekers/tiers/t-9/member-pricing-source");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ source: "OWN" });
  });
});

describe("create payload (draftTiersToCreatePayload)", () => {
  const mp = [{ segmentId: "seg-1", mode: "PERCENT_OFF" as const, value: 20, priority: 0 }];

  it("a variant on the product's prices sends ITEM and no rows of its own", () => {
    const [body] = draftTiersToCreatePayload([tier({ memberPricingSource: "ITEM", draftMemberPricing: mp })] as any);
    expect(body.memberPricingSource).toBe("ITEM");
    expect(body.memberPricing).toBeUndefined();
  });

  it("a variant with its own sends OWN and its rows", () => {
    const [body] = draftTiersToCreatePayload([tier({ memberPricingSource: "OWN", draftMemberPricing: mp })] as any);
    expect(body.memberPricingSource).toBe("OWN");
    expect(body.memberPricing).toEqual(mp);
  });

  it("a new variant with nothing chosen inherits (ITEM)", () => {
    const [body] = draftTiersToCreatePayload([tier()] as any);
    expect(body.memberPricingSource).toBe("ITEM");
  });
});
