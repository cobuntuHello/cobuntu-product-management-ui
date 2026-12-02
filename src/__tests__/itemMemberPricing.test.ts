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
  inheritedFreeMemberships,
  inheritedAmountOffCheck,
  inheritedOverPriceErrors,
  firstInheritedOverPriceError,
  itemMemberPricesNotListedCopy,
  ownDraftRows,
  ownRowErrors,
  ownRowPatch,
  ownRowsFirstError,
  trySaveItemMemberPricing,
  itemMemberPricesNotSavedMessage,
  percentOffValue,
  draftRowToItemPrice,
  type ItemMemberPrice,
} from "../components/itemMemberPricing";
import { buildRowsFromOverrides, buildUpsertBody, findFirstValidationError } from "../components/PriceEditModal/member-pricing";
import { memberPricingSummary } from "../components/memberPricesRow";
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

  /*
   * The UI shows exactly what checkout charges. Checkout (finances'
   * MemberPricingResolver, core's memberPriceForPublicApi) computes
   * floor(price * (100 - v) / 100); rounding here said €8.79 where the buyer
   * was charged €8.78.
   */
  it("floors a percent off exactly as checkout does: 1255 cents at 30% off is 878, not 879", () => {
    expect(applyMemberPrice(1255, { mode: "PERCENT_OFF", value: 30 })).toBe(878);
    expect(applyMemberPrice(999, { mode: "PERCENT_OFF", value: 15 })).toBe(849); // 849.15
    expect(applyMemberPrice(1, { mode: "PERCENT_OFF", value: 50 })).toBe(0); // 0.5
    expect(applyMemberPrice(2999, { mode: "PERCENT_OFF", value: 33 })).toBe(2009); // 2009.33
    expect(applyMemberPrice(1255, { mode: "PERCENT_OFF", value: 0 })).toBe(1255);
    expect(applyMemberPrice(1255, { mode: "PERCENT_OFF", value: 100 })).toBe(0);
  });

  it("mirrors checkout for the other modes too (amount off floors at 0, a fixed price is the price)", () => {
    expect(applyMemberPrice(1255, { mode: "FLAT_OFF", value: 1255 })).toBe(0);
    expect(applyMemberPrice(1255, { mode: "FLAT_OFF", value: 255 })).toBe(1000);
    expect(applyMemberPrice(1255, { mode: "FIXED_PRICE", value: 1500 })).toBe(1500); // above list is allowed
    expect(applyMemberPrice(1255, { mode: "FREE", value: 999 })).toBe(0);
  });

  it("the result line and the variant's prices line show the floored amount", () => {
    expect(resultLine({ segmentId: "s", on: true, kind: "percent", value: "30" }, { name: "VIP", priceMinor: 1255 }, "EUR"))
      .toEqual({ before: "VIP €12.55", after: 878 });
    expect(inheritedPricesLine([{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 30 }], SEGMENTS, tier({ price: "12.55" })))
      .toBe("Creators membership €8.78");
  });
});

describe("an inherited amount off that makes a variant free", () => {
  const FLAT: ItemMemberPrice[] = [
    { segmentId: "seg-coach", mode: "FLAT_OFF", value: 3000 },
    { segmentId: "seg-creators", mode: "FLAT_OFF", value: 1000 },
  ];

  it("EQUAL to the price is a warning: names each membership it makes the variant free for, in the community's order", () => {
    expect(inheritedFreeMemberships(FLAT, SEGMENTS, tier({ price: "30" }))).toEqual(["Pathseekers Coach"]);
    expect(inheritedFreeMemberships(FLAT, SEGMENTS, tier({ price: "40" }))).toEqual([]);
    expect(inheritedOverPriceErrors(FLAT, SEGMENTS, tier({ price: "30" }))).toEqual([]);
  });

  it("MORE than the price is an error naming the membership, the amount, the variant and its price (the backend refuses it)", () => {
    const t = tier({ name: "Standard", price: "10" });
    // €10 off a €10 variant: free (warning). €30 off it: more than it costs (error).
    expect(inheritedAmountOffCheck(FLAT, SEGMENTS, t)).toEqual({
      free: ["Creators membership"],
      errors: ["Pathseekers Coach gets €30 off, more than Standard costs (€10). Lower the amount off or give this variant its own member prices."],
      rowErrors: ["Pathseekers Coach gets €30 off, more than this variant costs"],
    });
    expect(inheritedFreeMemberships(FLAT, SEGMENTS, t)).toEqual(["Creators membership"]);
  });

  it("a variant added or re-priced later is checked against the same prices", () => {
    expect(inheritedOverPriceErrors(FLAT, SEGMENTS, tier({ name: "Early bird", price: "25" }))).toEqual([
      "Pathseekers Coach gets €30 off, more than Early bird costs (€25). Lower the amount off or give this variant its own member prices.",
    ]);
  });

  it("firstInheritedOverPriceError finds the first live, named variant it applies to", () => {
    const tiers = [
      tier({ name: "Dear", price: "50" }),
      tier({ name: "Gone", price: "5", deleted: true }),
      tier({ name: "Own", price: "5", memberPricingSource: "OWN" }),
      tier({ name: "Cheap", price: "20", localId: "cheap" }),
    ];
    const hit = firstInheritedOverPriceError(tiers, FLAT, SEGMENTS);
    expect(hit?.tier.name).toBe("Cheap");
    expect(hit?.message).toMatch(/^Pathseekers Coach gets €30 off, more than Cheap costs \(€20\)\./);
    expect(firstInheritedOverPriceError([tier({ price: "30" })], FLAT, SEGMENTS)).toBeNull();
  });

  it("only an inherited amount off counts: OWN prices, FREE, 100% off and free or unpriced variants do not", () => {
    expect(inheritedFreeMemberships(FLAT, SEGMENTS, tier({ price: "10", memberPricingSource: "OWN" }))).toEqual([]);
    expect(inheritedFreeMemberships([{ segmentId: "seg-coach", mode: "FREE" }], SEGMENTS, tier())).toEqual([]);
    expect(inheritedFreeMemberships([{ segmentId: "seg-coach", mode: "PERCENT_OFF", value: 100 }], SEGMENTS, tier())).toEqual([]);
    expect(inheritedFreeMemberships(FLAT, SEGMENTS, tier({ price: "0" }))).toEqual([]);
    expect(inheritedFreeMemberships(FLAT, SEGMENTS, tier({ price: "" }))).toEqual([]);
  });
});

describe("a variant's own prices in the shared list", () => {
  const SEGS = [{ id: "seg-creators", name: "Creators membership" }, { id: "seg-coach", name: "Pathseekers Coach" }];
  const vip = { name: "VIP", price: "80", currency: "EUR" };

  it("reads saved rows the list's way, a fixed price as the amount off it is", () => {
    const rows = buildRowsFromOverrides(SEGS, [
      { id: "o1", segmentId: "seg-creators", mode: "FIXED_PRICE", value: 6000 },
      { id: "o2", segmentId: "seg-coach", mode: "PERCENT_OFF", value: 50 },
    ], "EUR");
    expect(ownDraftRows(rows, 8000, "EUR")).toEqual([
      { segmentId: "seg-creators", on: true, kind: "amount", value: "20", id: "o1" },
      { segmentId: "seg-coach", on: true, kind: "percent", value: "50", id: "o2" },
    ]);
    const free = buildRowsFromOverrides(SEGS, [{ id: "o3", segmentId: "seg-coach", mode: "FREE", value: 0 }], "EUR");
    expect(ownDraftRows(free, 8000, "EUR")[1]).toMatchObject({ on: true, kind: "percent", value: "100" });
  });

  it("an edit turns the row into % off or amount off; switching it on and off only flips enabled", () => {
    const view = { segmentId: "s", on: true, kind: "amount" as const, value: "20" };
    expect(ownRowPatch(view, { value: "25" })).toEqual({ mode: "FLAT_OFF", value: "25" });
    expect(ownRowPatch(view, { kind: "percent", value: "" })).toEqual({ mode: "PERCENT_OFF", value: "" });
    expect(ownRowPatch(view, { on: false })).toEqual({ enabled: false });
  });

  it("an untouched FIXED_PRICE row is not dirty, so Save never rewrites it", () => {
    const rows = buildRowsFromOverrides(SEGS, [{ id: "o1", segmentId: "seg-creators", mode: "FIXED_PRICE", value: 6000 }], "EUR");
    expect(ownRowErrors(rows, vip)).toEqual([null, null]);
    expect(rows[0].mode).toBe("FIXED_PRICE");
  });

  it("an amount off above the variant's own price is the window's error, and Save refuses", () => {
    const rows = buildRowsFromOverrides(SEGS, [], "EUR").map((r, i) => (i === 0 ? { ...r, enabled: true, mode: "FLAT_OFF" as const, value: "90" } : r));
    expect(ownRowsFirstError(rows, vip)).toBe("VIP is €80, so the discount can go up to €80.");
    const ok = rows.map((r, i) => (i === 0 ? { ...r, value: "20" } : r));
    expect(ownRowsFirstError(ok, vip)).toBeNull();
  });

  it("Save judges EDITED rows only: a variant re-priced below a saved amount off shows the error on that row, but does not block", () => {
    const rows = buildRowsFromOverrides(SEGS, [{ id: "o1", segmentId: "seg-creators", mode: "FLAT_OFF", value: 5000 }], "EUR");
    const cheaper = { ...vip, price: "40" }; // €50 off, the variant now €40
    expect(ownRowErrors(rows, cheaper)[0]).toBe("VIP is €40, so the discount can go up to €40.");
    expect(ownRowsFirstError(rows, cheaper)).toBeNull();
    // Editing that row makes it count.
    const edited = rows.map((r, i) => (i === 0 ? { ...r, value: "45" } : r));
    expect(ownRowsFirstError(edited, cheaper)).toBe("VIP is €40, so the discount can go up to €40.");
    // A row switched on with nothing typed is not a price yet.
    const blank = rows.map((r, i) => (i === 1 ? { ...r, enabled: true, mode: "PERCENT_OFF" as const, value: "" } : r));
    expect(ownRowsFirstError(blank, cheaper)).toBe("Enter a discount above 0.");
  });

  it("a percent saves rounded, as the result line showed it", () => {
    const [row] = buildRowsFromOverrides(SEGS, [], "EUR");
    expect(buildUpsertBody({ ...row, enabled: true, mode: "PERCENT_OFF", value: "12.5" }, "EUR", false).value).toBe(13);
  });
});

describe("the 'member prices not saved' notice for a host that just created the item", () => {
  const e = (fetchImpl: any) => ({ apiBaseUrl: "", communityTag: "c", productId: "p", headers: () => ({}), fetchImpl });

  it("says saved, with sentForReview, when every write succeeds", async () => {
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ sentForReview: true }) }));
    expect(await trySaveItemMemberPricing(e(f), [], [{ segmentId: "s", mode: "PERCENT_OFF", value: 10 }]))
      .toEqual({ saved: true, sentForReview: true });
  });

  it("never throws: a refusal comes back as saved false, and the notice is the admin wizard's", async () => {
    const f = vi.fn(async () => ({ ok: false, status: 403, json: async () => ({ error: "Nope" }) }));
    expect(await trySaveItemMemberPricing(e(f), [], [{ segmentId: "s", mode: "PERCENT_OFF", value: 10 }]))
      .toEqual({ saved: false, error: "Nope" });
    expect(itemMemberPricesNotSavedMessage()).toBe("It was created, but its member prices did not save. Set them again on its Pricing tab.");
  });
});

describe("the 'not listed yet' notice for a member's own product or course", () => {
  it("says the prices only apply once it is listed, with the product's or the course's word", () => {
    expect(itemMemberPricesNotListedCopy("product")).toEqual({
      title: "Member prices not saved yet",
      body: "Member prices only apply once your product is listed in a community. Send the listing request and set them again on its Pricing tab.",
    });
    expect(itemMemberPricesNotListedCopy("course").body).toBe(
      "Member prices only apply once your course is listed in a community. Send the listing request and set them again on its Pricing tab.",
    );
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

/*
 * A percent off is stored as a whole percent (1-100). 0.4 rounded to 0, passed
 * every check, showed "0% off" and the save got a 400 from core; 0.5 was saved
 * as 1% by the whole-item window but refused by the variant's own rows. One
 * helper (percentOffValue, as in the events package) now feeds display,
 * validation and save.
 */
describe("a percent off is judged, shown and saved as the whole percent it rounds to", () => {
  const first = { name: "Standard", priceMinor: 4000 };
  const pct = (value: string) => ({ segmentId: "s", on: true, kind: "percent" as const, value });

  it("percentOffValue rounds half up, reads a comma as the decimal point, and is null for non-numbers", () => {
    expect(percentOffValue("0.4")).toBe(0);
    expect(percentOffValue("0,4")).toBe(0);
    expect(percentOffValue("0.5")).toBe(1);
    expect(percentOffValue("0.99")).toBe(1);
    expect(percentOffValue(" 12,5 ")).toBe(13);
    expect(percentOffValue(99.6)).toBe(100);
    expect(percentOffValue("")).toBeNull();
    expect(percentOffValue("abc")).toBeNull();
    expect(percentOffValue(null)).toBeNull();
  });

  it("a percent that rounds to 0 gets the positive-value error (whole-item window and own rows)", () => {
    expect(draftRowError(pct("0.4"), first, "EUR")).toBe("Enter a discount above 0.");
    expect(draftRowError(pct("0,4"), first, "EUR")).toBe("Enter a discount above 0.");
    expect(draftRowError(pct("0.49"), first, "EUR", undefined, "VIPs")).toBe("Enter a discount above 0.");
    expect(draftRowError(pct("0"), first, "EUR")).toBe("Enter a discount above 0.");
  });

  it("0.5 to 0.99 is 1% everywhere: no error, the result line, the saved value", () => {
    for (const v of ["0.5", "0.75", "0.99", "0,5"]) {
      expect(draftRowError(pct(v), first, "EUR")).toBeNull();
      expect(draftRowToItemPrice(pct(v), "EUR")).toEqual({ segmentId: "s", mode: "PERCENT_OFF", value: 1 });
      expect(resultLine(pct(v), first, "EUR")).toEqual({ before: "Standard €40", after: 3960 });
    }
  });

  it("over 100 is judged after rounding: 100.4 is 100% (Free), 100.6 is an error", () => {
    expect(draftRowError(pct("100.4"), first, "EUR")).toBeNull();
    expect(resultLine(pct("100.4"), first, "EUR")?.after).toBe(0);
    expect(draftRowError(pct("100.6"), first, "EUR")).toMatch(/up to 100%/);
  });

  it("a variant's own rows: 0.4 blocks Save with the same error, 0.6 saves as 1%", () => {
    const SEGS = [{ id: "seg-vip", name: "VIPs" }];
    const vip = { name: "VIP", price: "80", currency: "EUR" };
    const [base] = buildRowsFromOverrides(SEGS, [], "EUR");
    const typed = (value: string) => ({ ...base, enabled: true, mode: "PERCENT_OFF" as const, value });
    expect(ownRowErrors([typed("0.4")], vip)).toEqual(["Enter a discount above 0."]);
    expect(ownRowsFirstError([typed("0.4")], vip)).toBe("Enter a discount above 0.");
    expect(findFirstValidationError([typed("0.4")])).toMatch(/between 1 and 100/);
    expect(ownRowsFirstError([typed("0.6")], vip)).toBeNull();
    // Before, the basic check refused 0.6 (raw value under 1) while the list showed 1%.
    expect(findFirstValidationError([typed("0.6")])).toBeNull();
    expect(buildUpsertBody(typed("0.6"), "EUR", false).value).toBe(1);
    expect(buildUpsertBody(typed("0,6"), "EUR", false).value).toBe(1);
  });

  it("summaries show the whole percent that is saved", () => {
    expect(itemMemberPricingSummary([{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 12.5 }], SEGMENTS, "EUR"))
      .toBe("Creators membership 13% off");
    expect(memberPricingSummary({ currency: "EUR", draftMemberPricing: [{ segmentId: "seg-coach", mode: "PERCENT_OFF", value: 12.5 }] } as any, SEGMENTS))
      .toBe("Pathseekers Coach 13% off");
  });
});
