import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { PricingView } from "../page/views/PricingView";
import { useItemCurrency } from "../components/PriceEditModal/itemCurrency";

/**
 * T-519: one currency for the whole product or course, set on the manage page
 * from the Variants header (beside "Add variant"), saved for every variant at
 * once through PUT /products/:id/currency, and locked once a variant has sold.
 */
vi.mock("../components/PriceEditModal/DonationsSection", () => ({ DonationsSection: () => <div />, DonationsHeading: () => null }));
// The variant editor only reports what it was told the currency belongs to.
vi.mock("../components/PriceEditModal", () => ({
  PriceEditModal: () => <div data-testid="variant-editor" data-item-currency={String(useItemCurrency())} />,
}));

const itemWith = (salesCount: number, productType = "DIGITAL") => ({
  id: "p-1", name: "Workbook", productType,
  tiers: [{ id: "v-a", name: "Standard", salesCount, products: { price: 2200, currency: "USD" } }],
});

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => String(url).endsWith("/currency")
    ? new Response(JSON.stringify({ currency: "EUR", changed: true, tiers: 1 }), { status: 200 })
    : new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

function renderView(product: any, canEdit = true) {
  const onUpdate = vi.fn();
  const showToast = vi.fn();
  renderWithConfig(
    <ManageAccessProvider canEdit={canEdit}>
      <PricingView product={product} productId="p-1" communityTag="demo" onUpdate={onUpdate} showToast={showToast} />
    </ManageAccessProvider>,
  );
  return { onUpdate, showToast };
}

describe("PricingView currency", () => {
  it("names the item's currency beside Add variant and in the intro", () => {
    renderView(itemWith(0));
    expect(screen.getByTestId("pricing-currency-button").textContent).toContain("US Dollar");
    expect(screen.getByText(/Every variant is priced in US Dollar\./)).toBeTruthy();
  });

  it("saves a new currency for every variant in one request", async () => {
    const { onUpdate, showToast } = renderView(itemWith(0));
    fireEvent.click(screen.getByTestId("pricing-currency-button"));
    fireEvent.click(screen.getByTestId("currency-option-EUR"));
    fireEvent.click(screen.getByTestId("currency-save"));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/currency"))!;
    expect(String(call[0])).toContain("/api/communities/demo/products/p-1/currency");
    expect((call[1] as RequestInit).method).toBe("PUT");
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ currency: "EUR" });
    expect(showToast).toHaveBeenCalledWith("Currency updated");
  });

  it("keeps the window open and passes on the server's reason when it refuses", async () => {
    fetchMock.mockImplementation(async (url: string) => String(url).endsWith("/currency")
      ? new Response(JSON.stringify({ error: "This item has 1 sale, so its currency can no longer change.", code: "CURRENCY_LOCKED" }), { status: 409 })
      : new Response("{}", { status: 404 }));
    const { onUpdate, showToast } = renderView(itemWith(0));
    fireEvent.click(screen.getByTestId("pricing-currency-button"));
    fireEvent.click(screen.getByTestId("currency-option-EUR"));
    fireEvent.click(screen.getByTestId("currency-save"));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("This item has 1 sale, so its currency can no longer change."));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByTestId("currency-save")).toBeTruthy();
  });

  it("is locked once a variant has sold, and says so", () => {
    renderView(itemWith(2));
    const button = screen.getByTestId("pricing-currency-button") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/Every variant is priced in US Dollar, locked after the first sale\./)).toBeTruthy();
  });

  it("is not offered to a read-only viewer", () => {
    renderView(itemWith(0), false);
    expect(screen.queryByTestId("pricing-currency-button")).toBeNull();
  });

  it("reads the item read's tier shape (product, soldCount): real price, the variant's currency, locked", () => {
    // What /products/:id and /courses/:id return on the manage pages (live,
    // Pathseekers, Dec 2026): read as `products` only, a €12 variant showed
    // €0.00, the button named the parent row's US Dollar, and nothing locked.
    renderView({
      id: "p-1", name: "Workbook", productType: "DIGITAL", currency: "USD",
      tiers: [{ id: "v-a", name: "Standard", soldCount: 5, product: { price: 1200, currency: "EUR" } }],
    });
    expect(screen.getByText("€12.00")).toBeTruthy();
    const button = screen.getByTestId("pricing-currency-button") as HTMLButtonElement;
    expect(button.textContent).toContain("Euro");
    expect(button.disabled).toBe(true);
  });

  it("tells the variant editor the currency is the course's, on a course", () => {
    renderView(itemWith(0, "COURSE"));
    fireEvent.click(screen.getAllByText("Standard")[0]!);
    expect(screen.getByTestId("variant-editor").getAttribute("data-item-currency")).toBe("course");
  });
});
