import { describe, it, expect, vi, afterEach } from "vitest";
import { lightLook } from "@cobuntu/management-ui-shared";
import { screen, waitFor, fireEvent, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PriceEditModal } from "../components/PriceEditModal";
import { blankTier } from "../components/PriceEditModal/helpers";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * T-448 final round, the variant editor:
 *
 *   1. "Its own" on a subscription variant keeps "Every renewal | First
 *      invoice only" under each membership that is on (recurringScope, saved
 *      as before); priority stays as saved and is not offered. Save judges the
 *      rows the person EDITED only.
 *   2. The product's amount off MORE than a variant's price is an error that
 *      Save refuses (the backend refuses it too); EQUAL stays a warning.
 */

const segments = [{ id: "seg-1", name: "VIPs", isFree: false }];

function savedTier(o: { source?: "ITEM" | "OWN"; recurring?: boolean; price?: number } = {}) {
  return {
    id: "tier-1", name: "Pro", capacity: null, salesCount: 0, priceMode: "fixed", pwywMinAmount: null,
    memberPricingSource: o.source ?? "OWN",
    products: { id: "tp-1", price: o.price ?? 1000, currency: "EUR", isRecurring: !!o.recurring, recurringInterval: o.recurring ? "month" : null },
  };
}

function routes(o: {
  source?: "ITEM" | "OWN";
  recurring?: boolean;
  price?: number;
  own?: unknown[];
  item?: unknown[];
} = {}) {
  const tier = savedTier(o);
  return [
    { method: "GET", url: /\/api\/communities\/orbis\/products\/p-1\/tiers$/, body: [tier] },
    { method: "GET", url: /\/api\/communities\/orbis\/tiers\/tier-1\/form$/, status: 404, body: {} },
    { method: "GET", url: /\/api\/communities\/orbis\/member-pricing\/segments\?scope=community$/, body: segments },
    { method: "GET", url: /\/api\/communities\/orbis\/tiers\/tier-1\/member-pricing$/, body: o.own ?? [] },
    { method: "GET", url: /\/api\/communities\/orbis\/products\/p-1\/member-pricing$/, body: o.item ?? [] },
    { method: "GET", url: /\/products\/p-1\/(vat-options|stock-limit|shared-form)$/, status: 404, body: {} },
    { method: "PUT", url: /\/products\/p-1\/tiers\/tier-1$/, body: tier },
    { method: "POST", url: /\/api\/communities\/orbis\/tiers\/tier-1\/member-pricing$/, body: { id: "o-new" } },
  ];
}

const product = (recurring = false) => ({
  id: "p-1", name: "Club", price: 1000, currency: "EUR", isRecurring: recurring, recurringInterval: "month", donationConfig: null,
});

const props = (o: Record<string, unknown> = {}) => ({
  product: product(), communityTag: "orbis", productId: "p-1",
  onClose: vi.fn(), onSaved: vi.fn(), showToast: vi.fn(), showMemberPricing: true, ...o,
});

const writes = (fetchFn: ReturnType<typeof mockFetch>) =>
  fetchFn.mock.calls.filter(([, init]: any) => init?.method && init.method !== "GET");

afterEach(cleanup);

describe("'Its own' on a subscription variant: Every renewal | First invoice only", () => {
  it("shows the renewal choice under a membership that is on, and saves FIRST_ONLY as recurringScope", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(routes({ recurring: true, own: [{ id: "o1", segmentId: "seg-1", mode: "PERCENT_OFF", value: 20, recurringScope: "ALWAYS", priority: 3 }] }));
    renderWithConfig(<PriceEditModal {...props({ product: product(true) })} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    const group = await within(own).findByRole("group", { name: "Which payments get the member price" });
    expect(within(group).getByRole("button", { name: "Every renewal" })).toHaveAttribute("aria-pressed", "true");
    // Not a native select, and priority is not offered (one row per membership).
    expect(within(own).queryByRole("combobox")).toBeNull();
    expect(within(own).queryByLabelText(/^Priority/)).toBeNull();
    await user.click(within(group).getByRole("button", { name: "First invoice only" }));
    expect(within(group).getByRole("button", { name: "First invoice only" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => {
      const post = fetchFn.mock.calls.find(([url, init]: any) => /\/tiers\/tier-1\/member-pricing$/.test(String(url)) && init?.method === "POST");
      expect(post).toBeTruthy();
      // The saved priority rides along untouched.
      expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({
        segmentId: "seg-1", mode: "PERCENT_OFF", value: 20, priority: 3, recurringScope: "FIRST_ONLY",
      });
    });
  });

  it("a membership that is off shows no renewal choice", async () => {
    const user = userEvent.setup();
    mockFetch(routes({ recurring: true }));
    renderWithConfig(<PriceEditModal {...props({ product: product(true) })} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    await within(own).findByRole("switch", { name: "Member price for VIPs" });
    expect(within(own).queryByRole("group", { name: "Which payments get the member price" })).toBeNull();
    await user.click(within(own).getByRole("switch", { name: "Member price for VIPs" }));
    expect(within(own).getByRole("group", { name: "Which payments get the member price" })).toBeInTheDocument();
  });

  it("a one-time variant never shows it", async () => {
    const user = userEvent.setup();
    mockFetch(routes({ own: [{ id: "o1", segmentId: "seg-1", mode: "PERCENT_OFF", value: 20 }] }));
    renderWithConfig(<PriceEditModal {...props()} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    await waitFor(() => expect(within(own).getByRole("switch", { name: "Member price for VIPs" })).toHaveAttribute("aria-checked", "true"));
    expect(within(own).queryByRole("group", { name: "Which payments get the member price" })).toBeNull();
  });

  it("while creating, the renewal choice rides the create payload", async () => {
    const user = userEvent.setup();
    mockFetch([{ method: "GET", url: /\/member-pricing\/segments\?scope=community$/, body: segments }]);
    const onDraftCommit = vi.fn();
    renderWithConfig(<PriceEditModal {...props({
      product: product(true),
      draftMode: true,
      onDraftCommit,
      initialDraftTiers: [{ ...blankTier({ currency: "EUR" }), name: "Monthly", price: "10", isRecurring: true, recurringInterval: "month", memberPricingSource: "OWN" }],
    })} />);
    await user.click(await screen.findByRole("button", { name: /Monthly/ }));
    const own = await screen.findByTestId("own-member-prices");
    await user.click(await within(own).findByRole("switch", { name: "Member price for VIPs" }));
    fireEvent.change(within(own).getByLabelText("Discount for VIPs"), { target: { value: "15" } });
    await user.click(within(own).getByRole("button", { name: "First invoice only" }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(onDraftCommit).toHaveBeenCalled());
    const t = onDraftCommit.mock.calls[0][0].tiers.find((x: any) => x.name === "Monthly");
    expect(t.draftMemberPricing).toEqual([{ segmentId: "seg-1", mode: "PERCENT_OFF", value: 15, priority: 0, recurringScope: "FIRST_ONLY" }]);
  });
});

describe("'Its own': Save judges the rows the person edited", () => {
  it("a variant re-priced below a saved amount off shows the error on that row, but Save goes through", async () => {
    const user = userEvent.setup();
    // €8 off saved; the variant now costs €5.
    const fetchFn = mockFetch(routes({ price: 500, own: [{ id: "o1", segmentId: "seg-1", mode: "FLAT_OFF", value: 800 }] }));
    const p = props();
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    await waitFor(() => expect(within(own).getByRole("alert").textContent).toBe("Pro is €5, so the discount can go up to €5."));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
    // The untouched row is not rewritten.
    expect(fetchFn.mock.calls.some(([url, init]: any) => /\/tiers\/tier-1\/member-pricing/.test(String(url)) && init?.method === "POST")).toBe(false);
  });

  it("editing that row makes it count: Save refuses and writes nothing", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(routes({ price: 500, own: [{ id: "o1", segmentId: "seg-1", mode: "FLAT_OFF", value: 800 }] }));
    const p = props();
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    const own = await screen.findByTestId("own-member-prices");
    await waitFor(() => expect((within(own).getByLabelText("Discount for VIPs") as HTMLInputElement).value).toBe("8"));
    fireEvent.change(within(own).getByLabelText("Discount for VIPs"), { target: { value: "7" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.showToast).toHaveBeenCalledWith("Pro is €5, so the discount can go up to €5."));
    expect(writes(fetchFn)).toEqual([]);
    expect(p.onSaved).not.toHaveBeenCalled();
  });
});

describe("the product's amount off against a variant that inherits it", () => {
  const OVER = "VIPs gets €15 off, more than Pro costs (€10). Lower the amount off or give this variant its own member prices.";

  it("MORE than the price: an error on the row and in the editor, and Save refuses with it (manage)", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(routes({ source: "ITEM", item: [{ id: "r1", segmentId: "seg-1", mode: "FLAT_OFF", value: 1500 }] }));
    const p = props();
    renderWithConfig(<PriceEditModal {...p} />);
    const rowErr = await screen.findByTestId("tier-row-error");
    expect(rowErr.textContent).toBe("VIPs gets €15 off, more than this variant costs");
    expect(lightLook(rowErr.getAttribute("style") ?? "")).toContain("color: #b42318");
    expect(screen.queryByTestId("tier-row-warning")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Pro/ }));
    const err = await screen.findByTestId("variant-over-price-error");
    expect(err.textContent).toBe(OVER);
    expect(err).toHaveAttribute("role", "alert");
    expect(lightLook(err.getAttribute("style") ?? "")).toContain("color: #b42318");
    expect(screen.queryByTestId("variant-free-warning")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.showToast).toHaveBeenCalledWith(OVER));
    expect(writes(fetchFn)).toEqual([]);
    expect(p.onSaved).not.toHaveBeenCalled();
  });

  it("EQUAL to the price: a warning only, and Save goes through", async () => {
    const user = userEvent.setup();
    mockFetch(routes({ source: "ITEM", item: [{ id: "r1", segmentId: "seg-1", mode: "FLAT_OFF", value: 1000 }] }));
    const p = props();
    renderWithConfig(<PriceEditModal {...p} />);
    const rowWarn = await screen.findByTestId("tier-row-warning");
    expect(rowWarn.textContent).toBe("VIPs would pay nothing for this variant");
    // Amber, not the red of the error that blocks (as the events package's MemberPriceWarning).
    expect(lightLook(rowWarn.getAttribute("style") ?? "")).toContain("color: #b45309");
    expect(screen.queryByTestId("tier-row-error")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Pro/ }));
    const warn = await screen.findByTestId("variant-free-warning");
    expect(lightLook(warn.getAttribute("style") ?? "")).toContain("color: #b45309");
    expect(warn).not.toHaveAttribute("role", "alert");
    expect(screen.queryByTestId("variant-over-price-error")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.onSaved).toHaveBeenCalled());
  });

  it("while creating: a variant priced under the product's amount off blocks Save, naming it", async () => {
    const user = userEvent.setup();
    mockFetch([{ method: "GET", url: /\/member-pricing\/segments\?scope=community$/, body: segments }]);
    const onDraftCommit = vi.fn();
    const p = props({
      draftMode: true,
      onDraftCommit,
      itemMemberPricing: [{ segmentId: "seg-1", mode: "FLAT_OFF", value: 800 }],
      initialDraftTiers: [
        { ...blankTier({ currency: "EUR" }), localId: "ga", name: "GA", price: "10" },
        { ...blankTier({ currency: "EUR" }), localId: "late", name: "Late", price: "6" },
      ],
    });
    renderWithConfig(<PriceEditModal {...p} />);
    const rowErr = await screen.findByTestId("tier-row-error");
    expect(screen.getByRole("button", { name: /Late/ }).contains(rowErr)).toBe(true);
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.showToast).toHaveBeenCalledWith(
      "VIPs gets €8 off, more than Late costs (€6). Lower the amount off or give this variant its own member prices.",
    ));
    expect(onDraftCommit).not.toHaveBeenCalled();
    // Save opened the variant it is about, where the error says it again.
    expect((await screen.findByTestId("variant-over-price-error")).textContent).toMatch(/more than Late costs/);
  });
});

describe("'Its own': a percent off is judged and saved as the whole percent it rounds to", () => {
  const own = [{ id: "o1", segmentId: "seg-1", mode: "PERCENT_OFF", value: 20 }];

  it("0.4 rounds to 0%: the row shows the positive-value error and Save refuses, writing nothing", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(routes({ own }));
    const p = props();
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    await waitFor(() => expect((screen.getByLabelText("Discount for VIPs") as HTMLInputElement).value).toBe("20"));
    const list = screen.getByTestId("own-member-prices");
    fireEvent.change(within(list).getByLabelText("Discount for VIPs"), { target: { value: "0,4" } });
    expect(within(list).getByRole("alert").textContent).toBe("Enter a discount above 0.");
    expect(within(list).queryByTestId("member-price-result-below")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.showToast).toHaveBeenCalledWith("Enter a discount above 0."));
    expect(writes(fetchFn)).toEqual([]);
    expect(p.onSaved).not.toHaveBeenCalled();
  });

  it("0.5 is 1%: the result line shows it and Save sends 1", async () => {
    const user = userEvent.setup();
    const fetchFn = mockFetch(routes({ own }));
    const p = props();
    renderWithConfig(<PriceEditModal {...p} />);
    await user.click(await screen.findByRole("button", { name: /Pro/ }));
    await waitFor(() => expect((screen.getByLabelText("Discount for VIPs") as HTMLInputElement).value).toBe("20"));
    const list = screen.getByTestId("own-member-prices");
    fireEvent.change(within(list).getByLabelText("Discount for VIPs"), { target: { value: "0.5" } });
    expect(within(list).queryByRole("alert")).toBeNull();
    expect(within(list).getByTestId("member-price-result-below").textContent).toContain("€9.90");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => {
      const post = fetchFn.mock.calls.find(([url, init]: any) => /\/tiers\/tier-1\/member-pricing$/.test(String(url)) && init?.method === "POST");
      expect(post).toBeTruthy();
      expect(JSON.parse((post![1] as RequestInit).body as string)).toMatchObject({ segmentId: "seg-1", mode: "PERCENT_OFF", value: 1 });
    });
  });
});
