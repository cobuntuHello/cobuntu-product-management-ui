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
    expect(screen.queryByLabelText(/Offer member pricing for VIPs/)).toBeNull();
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
    expect(await screen.findByLabelText(/Offer member pricing for VIPs/)).toBeInTheDocument();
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
    await user.click(await screen.findByLabelText(/Offer member pricing for VIPs/)); // a dirty own row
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
    await user.click(await screen.findByLabelText(/Offer member pricing for VIPs/));
    const valueInput = screen.getAllByPlaceholderText(/20|10|—/).find((el) => (el as HTMLInputElement).type === "number") as HTMLInputElement;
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
