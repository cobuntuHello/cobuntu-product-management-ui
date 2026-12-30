import { describe, it, expect, vi, afterEach } from "vitest";
import { lightLook } from "@cobuntu/management-ui-shared";
import { screen, waitFor, fireEvent, cleanup, within } from "@testing-library/react";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { PricingView } from "../page/views/PricingView";

/**
 * The manage page's "Member prices" for the whole product (T-448): read and
 * written through /products/:productId/member-pricing, a seller's save that
 * sends the listing back for review says so, and a variant keeping its own
 * prices says "Own member prices".
 */
vi.mock("@cobuntu/management-ui-shared", async (orig) => ({ ...(await orig() as any), DiscountCodesSection: () => null }));
vi.mock("../components/PriceEditModal/DonationsSection", () => ({ DonationsSection: () => <div />, DonationsHeading: () => null }));
vi.mock("../components/PriceEditModal", () => ({
  PriceEditModal: (p: any) => <div data-testid="price-modal">{String(p.openTierLocalId ?? "")}</div>,
}));

const product = {
  id: "p-1", productType: "DIGITAL",
  tiers: [
    { id: "v-a", name: "Standard", memberPricingSource: "ITEM", products: { price: 4000, currency: "EUR" } },
    { id: "v-b", name: "Early bird", memberPricingSource: "OWN", products: { price: 3000, currency: "EUR" } },
  ],
};
const segments = [{ id: "seg-c", name: "Creators membership" }];

function routes(extra: any[] = []) {
  return [
    { method: "GET", url: /\/api\/communities\/demo\/member-pricing\/segments$/, body: segments },
    { method: "GET", url: /\/api\/communities\/demo\/products\/p-1\/member-pricing$/, body: [{ id: "r1", segmentId: "seg-c", mode: "PERCENT_OFF", value: 20 }] },
    ...extra,
  ];
}

function renderView(showToast = vi.fn()) {
  renderWithConfig(
    <ManageAccessProvider canEdit>
      <PricingView product={product} productId="p-1" communityTag="demo" onUpdate={vi.fn()} showToast={showToast} showMemberPricing memberPricingScope="seller" />
    </ManageAccessProvider>,
  );
  return showToast;
}

afterEach(cleanup);

describe("PricingView: member prices for the whole product", () => {
  it("summarises the product's prices and marks a variant with its own", async () => {
    mockFetch(routes());
    renderView();
    const row = await screen.findByTestId("manage-member-prices-row");
    await waitFor(() => expect(row.textContent).toContain("Creators membership 20% off"));
    // The variant keeping its own prices says so on its own row, beside its price.
    const own = screen.getByText(/Own member prices/).closest("button")!;
    expect(own.textContent).toContain("Early bird");
    expect(own.textContent).toContain("€30.00");
  });

  it("saves through the item route and says when the listing went back for review", async () => {
    const fetchFn = mockFetch(routes([
      { method: "POST", url: /\/api\/communities\/demo\/products\/p-1\/member-pricing$/, body: { id: "r1", sentForReview: true } },
    ]));
    const showToast = renderView();
    const row = await screen.findByTestId("manage-member-prices-row");
    await waitFor(() => expect(row.textContent).toContain("20% off"));
    fireEvent.click(row);
    const win = await screen.findByTestId("item-member-prices");
    expect(within(win).getByText("The community approves your member prices along with your listing.")).toBeInTheDocument();
    fireEvent.change(within(win).getByLabelText("Discount for Creators membership"), { target: { value: "25" } });
    fireEvent.click(within(screen.getByTestId("item-member-prices-footer")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/back with the community for review/)));
    const post = fetchFn.mock.calls.find(([u, i]: any) => /\/products\/p-1\/member-pricing$/.test(String(u)) && i?.method === "POST");
    expect(JSON.parse((post![1] as RequestInit).body as string)).toEqual({ segmentId: "seg-c", mode: "PERCENT_OFF", value: 25 });
  });

  it("Edit on a variant with its own prices opens that variant", async () => {
    mockFetch(routes());
    renderView();
    fireEvent.click(await screen.findByTestId("manage-member-prices-row"));
    const win = await screen.findByTestId("item-member-prices");
    expect(within(win).getByText("Early bird keeps its own member prices.")).toBeInTheDocument();
    fireEvent.click(within(win).getByRole("button", { name: /Edit/ }));
    expect((await screen.findByTestId("price-modal")).textContent).toBe("v-b");
  });
});

describe("PricingView: an inherited amount off as large as a variant's price", () => {
  it("flags the variant it makes free, on that variant's card only", async () => {
    mockFetch([
      { method: "GET", url: /\/api\/communities\/demo\/member-pricing\/segments$/, body: [{ id: "seg-c", name: "Creators membership", isFree: false }] },
      { method: "GET", url: /\/api\/communities\/demo\/products\/p-1\/member-pricing$/, body: [{ id: "r1", segmentId: "seg-c", mode: "FLAT_OFF", value: 4000 }] },
    ]);
    renderView();
    const warn = await screen.findByTestId("pricing-variant-free-warning");
    expect(warn.textContent).toBe("Creators membership would pay nothing for this variant");
    // A warning, so amber: only the blocking error is red.
    expect(lightLook(warn.getAttribute("style") ?? "")).toContain("color: #b45309");
    // Standard (€40, on the product's prices) is the one; Early bird keeps its own.
    expect(screen.getAllByTestId("pricing-variant-free-warning")).toHaveLength(1);
    expect(warn.closest("button")!.textContent).toContain("Standard");
  });

  it("an amount off MORE than a variant's price is an error on its card, not the 'free' warning", async () => {
    mockFetch([
      { method: "GET", url: /\/api\/communities\/demo\/member-pricing\/segments$/, body: [{ id: "seg-c", name: "Creators membership", isFree: false }] },
      { method: "GET", url: /\/api\/communities\/demo\/products\/p-1\/member-pricing$/, body: [{ id: "r1", segmentId: "seg-c", mode: "FLAT_OFF", value: 5000 }] },
    ]);
    renderView();
    const err = await screen.findByTestId("pricing-variant-over-price-error");
    expect(err.textContent).toBe("Creators membership gets €50 off, more than this variant costs");
    expect(lightLook(err.getAttribute("style") ?? "")).toContain("color: #b42318");
    expect(err.closest("button")!.textContent).toContain("Standard");
    expect(screen.queryByTestId("pricing-variant-free-warning")).toBeNull();
  });

  it("the window lists each membership with its free/paid line from the segments route", async () => {
    mockFetch([
      { method: "GET", url: /\/api\/communities\/demo\/member-pricing\/segments$/, body: [
        { id: "seg-f", name: "Friends", isFree: true },
        { id: "seg-c", name: "Creators membership", isFree: false },
      ] },
      { method: "GET", url: /\/api\/communities\/demo\/products\/p-1\/member-pricing$/, body: [] },
    ]);
    renderView();
    fireEvent.click(await screen.findByTestId("manage-member-prices-row"));
    const win = await screen.findByTestId("item-member-prices");
    await waitFor(() => expect(within(screen.getByTestId("item-price-row-seg-f")).getByTestId("membership-kind").textContent).toBe("No-fee membership"));
    expect(within(screen.getByTestId("item-price-row-seg-c")).getByTestId("membership-kind").textContent).toBe("Paid membership");
    expect(win).toBeInTheDocument();
  });
});
