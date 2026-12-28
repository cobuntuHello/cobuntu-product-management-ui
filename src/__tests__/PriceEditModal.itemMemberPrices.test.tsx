import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, waitFor, fireEvent, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PriceEditModal } from "../components/PriceEditModal";
import { blankTier, draftTiersToCreatePayload } from "../components/PriceEditModal/helpers";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * The variant editor's "Member prices" section (T-448, boards
 * T448-EditTicketEvent / T448-EditTicketOwn, product wording): "This variant
 * uses" the product's member prices (the default, a read-only line of what
 * members pay) or its own (the per-variant editor).
 */

const product = { id: "p-1", name: "Guide", price: 1000, currency: "EUR", isRecurring: false, recurringInterval: "monthly", donationConfig: null };
const segments = [{ id: "seg-1", name: "VIPs" }];
const savedTier = (source: "ITEM" | "OWN") => ({
  id: "tier-1", name: "Pro", capacity: null, salesCount: 0, priceMode: "fixed", pwywMinAmount: null,
  memberPricingSource: source,
  products: { id: "tp-1", price: 1000, currency: "EUR", isRecurring: false, recurringInterval: null },
});

function manageRoutes(source: "ITEM" | "OWN") {
  return [
    { method: "GET", url: /\/api\/communities\/orbis\/products\/p-1\/tiers$/, body: [savedTier(source)] },
    { method: "GET", url: /\/api\/communities\/orbis\/tiers\/tier-1\/form$/, status: 404, body: {} },
    { method: "GET", url: /\/api\/communities\/orbis\/member-pricing\/segments\?scope=community$/, body: segments },
    { method: "GET", url: /\/api\/communities\/orbis\/tiers\/tier-1\/member-pricing$/, body: [] },
    { method: "GET", url: /\/api\/communities\/orbis\/products\/p-1\/member-pricing$/, body: [{ id: "r1", segmentId: "seg-1", mode: "PERCENT_OFF", value: 20 }] },
    { method: "GET", url: /\/products\/p-1\/(vat-options|stock-limit|shared-form)$/, status: 404, body: {} },
    { method: "PUT", url: /\/products\/p-1\/tiers\/tier-1$/, body: savedTier(source) },
  ];
}

const props = (o: Record<string, unknown> = {}) => ({
  product, communityTag: "orbis", productId: "p-1",
  onClose: vi.fn(), onSaved: vi.fn(), showToast: vi.fn(), showMemberPricing: true, ...o,
});

async function chooseSource(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(await screen.findByRole("combobox", { name: "This variant uses" }));
  await user.click(await screen.findByRole("option", { name: label }));
}

afterEach(cleanup);

describe("variant editor: the product's member prices or its own (manage)", () => {
  it("ITEM shows what members pay under the product's prices", async () => {
    const user = userEvent.setup();
    mockFetch(manageRoutes("ITEM"));
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const section = await screen.findByTestId("variant-member-prices");
    expect(within(section).getByRole("combobox", { name: "This variant uses" }).textContent).toContain("The product's member prices");
    await waitFor(() => expect(within(section).getByTestId("variant-inherited-prices").textContent).toContain("VIPs €8"));
    // The per-variant editor is not shown on the product's prices.
    expect(screen.queryByRole("switch", { name: "Member price for VIPs" })).toBeNull();
  });

  it("switching to 'Its own' shows the variant's editor and Save writes the source", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch([
      ...manageRoutes("ITEM"),
      { method: "PUT", url: /\/api\/communities\/orbis\/tiers\/tier-1\/member-pricing-source$/, body: { memberPricingSource: "OWN", sentForReview: false } },
    ]);
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    await chooseSource(user, "Its own");
    expect(await screen.findByRole("switch", { name: "Member price for VIPs" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pricing tiers" }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => {
      const put = fetchFn.mock.calls.find(([url, init]: any) => /\/tiers\/tier-1\/member-pricing-source$/.test(String(url)) && init?.method === "PUT");
      expect(put).toBeTruthy();
      expect(JSON.parse((put![1] as RequestInit).body as string)).toEqual({ source: "OWN" });
    });
  });

  it("switching back to the product's prices writes ITEM and does not write the variant's rows", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch([
      ...manageRoutes("OWN"),
      { method: "PUT", url: /\/api\/communities\/orbis\/tiers\/tier-1\/member-pricing-source$/, body: { memberPricingSource: "ITEM", sentForReview: true } },
    ]);
    const p = props();
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    await user.click(await screen.findByRole("switch", { name: "Member price for VIPs" })); // a dirty own row
    await chooseSource(user, "The product's member prices");
    await user.click(screen.getByRole("button", { name: "Pricing tiers" }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.showToast).toHaveBeenCalledWith(expect.stringMatching(/back with the community for review/i)));
    const put = fetchFn.mock.calls.find(([url]: any) => /member-pricing-source$/.test(String(url)));
    expect(JSON.parse((put![1] as RequestInit).body as string)).toEqual({ source: "ITEM" });
    expect(fetchFn.mock.calls.some(([url, init]: any) => /\/tiers\/tier-1\/member-pricing$/.test(String(url)) && init?.method === "POST")).toBe(false);
  });

  it("the Prices line opens the product's window, which saves through the item route", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch([
      ...manageRoutes("ITEM"),
      { method: "POST", url: /\/api\/communities\/orbis\/products\/p-1\/member-pricing$/, body: { id: "r1", sentForReview: false } },
    ]);
    const p = props();
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const line = await screen.findByTestId("variant-inherited-prices");
    await waitFor(() => expect(line.textContent).toContain("VIPs €8"));
    await user.click(line);
    const win = await screen.findByTestId("item-member-prices");
    fireEvent.change(within(win).getByLabelText("Discount for VIPs"), { target: { value: "25" } });
    await user.click(within(screen.getByTestId("item-member-prices-footer")).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      const post = fetchFn.mock.calls.find(([url, init]: any) => /\/products\/p-1\/member-pricing$/.test(String(url)) && init?.method === "POST");
      expect(post).toBeTruthy();
      expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({ segmentId: "seg-1", mode: "PERCENT_OFF", value: 25 });
    });
    await waitFor(() => expect(p.showToast).toHaveBeenCalledWith("Member prices saved"));
  });
});

describe("variant editor while creating (draftMode)", () => {
  const draftProps = (tiers: unknown[], o: Record<string, unknown> = {}) => ({
    ...props({ draftMode: true, initialDraftTiers: tiers, ...o }),
    onDraftCommit: vi.fn(),
  });

  it("a new variant takes the product's prices; choosing 'Its own' commits OWN with its rows", async () => {
    const user = userEvent.setup();
    mockFetch([{ method: "GET", url: /\/member-pricing\/segments\?scope=community$/, body: segments }]);
    const p = draftProps([{ ...blankTier({ currency: "EUR" }), name: "GA", price: "10" }], {
      itemMemberPricing: [{ segmentId: "seg-1", mode: "PERCENT_OFF", value: 20 }],
    });
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /GA/ }));
    expect((await screen.findByTestId("variant-inherited-prices")).textContent).toContain("VIPs €8");
    await chooseSource(user, "Its own");
    await user.click(await screen.findByRole("switch", { name: "Member price for VIPs" }));
    const valueInput = screen.getByLabelText(/^Discount for /) as HTMLInputElement;
    fireEvent.change(valueInput, { target: { value: "15" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.onDraftCommit).toHaveBeenCalled());
    const ga = (p.onDraftCommit as any).mock.calls[0][0].tiers.find((t: any) => t.name === "GA");
    expect(ga.memberPricingSource).toBe("OWN");
    expect(ga.draftMemberPricing).toEqual([{ segmentId: "seg-1", mode: "PERCENT_OFF", value: 15, priority: 0 }]);
  });

  it("switching a variant back to the product's prices drops its rows from the create payload", async () => {
    const user = userEvent.setup();
    mockFetch([{ method: "GET", url: /\/member-pricing\/segments\?scope=community$/, body: segments }]);
    const p = draftProps([{
      ...blankTier({ currency: "EUR" }), name: "GA", price: "10",
      draftMemberPricing: [{ segmentId: "seg-1", mode: "PERCENT_OFF", value: 15, priority: 0 }],
    }]);
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /GA/ }));
    await chooseSource(user, "The product's member prices");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.onDraftCommit).toHaveBeenCalled());
    const tiers = (p.onDraftCommit as any).mock.calls[0][0].tiers;
    const [body] = draftTiersToCreatePayload(tiers);
    expect(body.memberPricingSource).toBe("ITEM");
    expect(body.memberPricing).toBeUndefined();
  });

  it("editing the product's prices from a variant hands them to the form", async () => {
    const user = userEvent.setup();
    mockFetch([{ method: "GET", url: /\/member-pricing\/segments\?scope=community$/, body: segments }]);
    const onItemMemberPricingChange = vi.fn();
    const p = draftProps([{ ...blankTier({ currency: "EUR" }), name: "GA", price: "10" }], { itemMemberPricing: [], onItemMemberPricingChange });
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /GA/ }));
    const line = await screen.findByTestId("variant-inherited-prices");
    expect(line.textContent).toContain("Off. Members pay the full price.");
    await user.click(line);
    const win = await screen.findByTestId("item-member-prices");
    await user.click(within(win).getByRole("switch", { name: "Member price for VIPs" }));
    fireEvent.change(within(win).getByLabelText("Discount for VIPs"), { target: { value: "10" } });
    await user.click(within(screen.getByTestId("item-member-prices-footer")).getByRole("button", { name: "Save" }));
    expect(onItemMemberPricingChange).toHaveBeenCalledWith([{ segmentId: "seg-1", mode: "PERCENT_OFF", value: 10 }]);
  });

  it("a free variant has no member prices section", async () => {
    const user = userEvent.setup();
    mockFetch([{ method: "GET", url: /\/member-pricing\/segments\?scope=community$/, body: segments }]);
    renderWithConfig(<PriceEditModal {...draftProps([{ ...blankTier({ currency: "EUR" }), name: "GA", price: "0" }])} />);
    await user.click(await screen.findByRole("button", { name: /GA/ }));
    await screen.findByRole("button", { name: /^save$/i });
    expect(screen.queryByTestId("variant-member-prices")).toBeNull();
  });
});

/*
 * Review fixes (T-448 round 2): "Its own" is the board's flat list
 * (T448-EditTicketOwn), not the old checkbox / mode / priority editor; an
 * inherited amount off that makes a variant free is flagged where it can be
 * fixed; the free/paid line comes from the segments route's isFree.
 */
describe("'Its own' is the same flat list as the product's window (board T448-EditTicketOwn)", () => {
  const paidSegments = [{ id: "seg-1", name: "VIPs", isFree: false }];
  const ownRoutes = (overrides: unknown[]) => [
    { method: "GET", url: /\/member-pricing\/segments\?scope=community$/, body: paidSegments },
    { method: "GET", url: /\/api\/communities\/orbis\/tiers\/tier-1\/member-pricing$/, body: overrides },
    ...manageRoutes("OWN"),
  ];

  it("a row per membership with its switch, % off | € off, one value, and the result line under the list", async () => {
    const user = userEvent.setup();
    mockFetch(ownRoutes([{ id: "o1", segmentId: "seg-1", mode: "PERCENT_OFF", value: 20 }]));
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    await waitFor(() => expect(within(own).getByRole("switch", { name: "Member price for VIPs" })).toHaveAttribute("aria-checked", "true"));
    expect(within(own).getByRole("group", { name: "Discount type" })).toBeInTheDocument();
    expect(within(own).getByRole("button", { name: "% off" })).toHaveAttribute("aria-pressed", "true");
    expect(within(own).getByRole("button", { name: "€ off" })).toHaveAttribute("aria-pressed", "false");
    expect((within(own).getByLabelText("Discount for VIPs") as HTMLInputElement).value).toBe("20");
    expect(within(own).getByTestId("member-price-result-below").textContent).toBe("Pro €10 → €8 for VIPs");
    // The free/paid line, from GET /member-pricing/segments' isFree.
    expect(within(own).getByText("Paid membership")).toBeInTheDocument();
    // The old editor is gone from this path: no checkbox, no mode select, no priority.
    expect(within(own).queryByRole("checkbox")).toBeNull();
    expect(within(own).queryByRole("combobox")).toBeNull();
    expect(within(own).queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByText("—")).toBeNull();
  });

  it("saves as the variant's own rows: € off goes to the tier route in cents", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch([
      { method: "POST", url: /\/api\/communities\/orbis\/tiers\/tier-1\/member-pricing$/, body: { id: "o-new" } },
      ...ownRoutes([]),
    ]);
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    await user.click(await within(own).findByRole("switch", { name: "Member price for VIPs" }));
    await user.click(within(own).getByRole("button", { name: "€ off" }));
    fireEvent.change(within(own).getByLabelText("Discount for VIPs"), { target: { value: "2.5" } });
    expect(within(own).getByTestId("member-price-result-below").textContent).toBe("Pro €10 → €7.50 for VIPs");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => {
      const post = fetchFn.mock.calls.find(([url, init]: any) => /\/tiers\/tier-1\/member-pricing$/.test(String(url)) && init?.method === "POST");
      expect(post).toBeTruthy();
      expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({ segmentId: "seg-1", mode: "FLAT_OFF", value: 250, priority: 0 });
    });
  });

  it("an amount off above the variant's price shows the window's error and Save writes nothing", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(ownRoutes([]));
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    await user.click(await within(own).findByRole("switch", { name: "Member price for VIPs" }));
    await user.click(within(own).getByRole("button", { name: "€ off" }));
    fireEvent.change(within(own).getByLabelText("Discount for VIPs"), { target: { value: "15" } });
    expect(within(own).getByRole("alert").textContent).toBe("Pro is €10, so the discount can go up to €10.");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(screen.getAllByText("Pro is €10, so the discount can go up to €10.").length).toBeGreaterThan(1));
    const writes = fetchFn.mock.calls.filter(([, init]: any) => init?.method && init.method !== "GET");
    expect(writes).toEqual([]);
  });

  it("a saved fixed price nobody touches reads as the amount off and is not rewritten", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(ownRoutes([{ id: "o1", segmentId: "seg-1", mode: "FIXED_PRICE", value: 600 }]));
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    await waitFor(() => expect((within(own).getByLabelText("Discount for VIPs") as HTMLInputElement).value).toBe("4"));
    expect(within(own).getByTestId("member-price-result-below").textContent).toBe("Pro €10 → €6 for VIPs");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(fetchFn.mock.calls.some(([url, init]: any) => /\/tiers\/tier-1$/.test(String(url)) && init?.method === "PUT")).toBe(true));
    expect(fetchFn.mock.calls.some(([url, init]: any) => /\/tiers\/tier-1\/member-pricing/.test(String(url)) && init?.method && init.method !== "GET")).toBe(false);
  });
});

describe("an inherited amount off as large as a variant's price", () => {
  const flatRoutes = (value: number) => [
    { method: "GET", url: /\/api\/communities\/orbis\/products\/p-1\/member-pricing$/, body: [{ id: "r1", segmentId: "seg-1", mode: "FLAT_OFF", value }] },
    ...manageRoutes("ITEM"),
  ];
  const WARN = "VIPs would pay nothing for this variant. Lower the amount off or give this variant its own member prices.";

  it("warns on the variant's member section and on its row (manage)", async () => {
    const user = userEvent.setup();
    mockFetch(flatRoutes(1000)); // €10 off a €10 variant
    renderWithConfig(<PriceEditModal {...props()} />);
    expect((await screen.findByTestId("tier-row-warning")).textContent).toBe("VIPs would pay nothing for this variant");
    await user.click(screen.getByRole("button", { name: /Pro/ }));
    expect((await screen.findByTestId("variant-free-warning")).textContent).toBe(WARN);
  });

  it("says nothing while the amount off is below the price", async () => {
    const user = userEvent.setup();
    mockFetch(flatRoutes(500));
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    await waitFor(() => expect(screen.getByTestId("variant-inherited-prices").textContent).toContain("VIPs €5"));
    expect(screen.queryByTestId("variant-free-warning")).toBeNull();
    expect(screen.queryByTestId("tier-row-warning")).toBeNull();
  });

  it("a variant added later under the product's amount off is flagged; the dearer one is not (create)", async () => {
    const user = userEvent.setup();
    mockFetch([{ method: "GET", url: /\/member-pricing\/segments\?scope=community$/, body: segments }]);
    renderWithConfig(<PriceEditModal {...props({
      draftMode: true,
      onDraftCommit: vi.fn(),
      itemMemberPricing: [{ segmentId: "seg-1", mode: "FLAT_OFF", value: 800 }],
      initialDraftTiers: [
        { ...blankTier({ currency: "EUR" }), localId: "ga", name: "GA", price: "10" },
        { ...blankTier({ currency: "EUR" }), localId: "late", name: "Late", price: "8" },
      ],
    })} />);
    const warnings = await screen.findAllByTestId("tier-row-warning");
    expect(warnings).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Late/ }).textContent).toContain("VIPs would pay nothing for this variant");
    expect(screen.getByRole("button", { name: /GA/ }).textContent).not.toContain("would pay nothing for this variant");
    await user.click(screen.getByRole("button", { name: /Late/ }));
    expect((await screen.findByTestId("variant-free-warning")).textContent).toBe(WARN);
  });

  it("a variant with its own prices is not warned about the product's", async () => {
    const user = userEvent.setup();
    mockFetch([
      { method: "GET", url: /\/api\/communities\/orbis\/products\/p-1\/member-pricing$/, body: [{ id: "r1", segmentId: "seg-1", mode: "FLAT_OFF", value: 1000 }] },
      ...manageRoutes("OWN"),
    ]);
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    await screen.findByTestId("own-member-prices");
    expect(screen.queryByTestId("variant-free-warning")).toBeNull();
  });
});
