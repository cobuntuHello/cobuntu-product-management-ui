import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, waitFor, fireEvent, cleanup, within } from "@testing-library/react";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ManageAccessProvider } from "../lib/manageAccess";
import { PricingView } from "../page/views/PricingView";

/**
 * The Pricing tab, layout A (approved 10 Dec 2026): what applies to the WHOLE
 * product or course first (stock or places, the sign-up form, member prices,
 * donations), then the variants as rows, each saying where it has its own.
 *
 * Pins the four things a redesign can quietly lose:
 *  1. The whole-product stock and form are READ from their own endpoints and
 *     shown, and a variant overriding either is marked "own".
 *  2. Each tile opens the editor that already owned that setting: the form
 *     tile lands on the product form, the stock tile writes the same PUT the
 *     variant editor makes (and lowers a variant above the new limit, as the
 *     editor does: no contradictions).
 *  3. A row opens THAT variant's editor.
 *  4. A read-only viewer gets no openers at all: no Add, no chevrons, tiles
 *     that are not buttons.
 */
vi.mock("@cobuntu/management-ui-shared", async (orig) => ({ ...(await orig() as any), DiscountCodesSection: () => null }));
vi.mock("../components/PriceEditModal/DonationsSection", () => ({ DonationsSection: () => <div />, DonationsHeading: () => null }));
vi.mock("../components/PriceEditModal", () => ({
  PriceEditModal: (p: any) => (
    <div data-testid="price-modal">
      <span data-testid="open-tier">{String(p.openTierLocalId ?? "")}</span>
      <span data-testid="open-form">{String(!!p.openProductForm)}</span>
    </div>
  ),
}));

const product = {
  id: "p-1",
  productType: "DIGITAL",
  tiers: [
    { id: "v-a", name: "Workbook", capacity: null, publishedAt: "2026-10-01T00:00:00.000Z", products: { price: 2900, currency: "EUR" } },
    { id: "v-b", name: "Coaching", capacity: 40, publishedAt: null, products: { price: 4900, currency: "EUR" } },
  ],
};
const form = { fields: [{ type: "TEXT", label: "Name" }, { type: "SEPARATOR", label: "" }, { type: "TEXT", label: "Company" }, { type: "EMAIL", label: "Email" }] };

function routes(extra: any[] = [], { stockLimit = 30 as number | null, own = ["v-b"] } = {}) {
  return [
    { method: "GET", url: /\/products\/p-1\/stock-limit$/, body: { stockLimit, taken: 4 } },
    { method: "GET", url: /\/products\/p-1\/shared-form$/, body: { formData: form, ownFormTierIds: own } },
    ...extra,
  ];
}

function renderView({ canEdit = true, p = product as any, showToast = vi.fn() } = {}) {
  renderWithConfig(
    <ManageAccessProvider canEdit={canEdit}>
      <PricingView product={p} productId="p-1" communityTag="demo" onUpdate={vi.fn()} showToast={showToast} />
    </ManageAccessProvider>,
  );
  return { showToast };
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Pricing tab, layout A: the whole product", () => {
  it("names what the tiles are for", async () => {
    mockFetch(routes());
    renderView();
    expect(screen.getByTestId("pricing-whole-eyebrow").textContent).toBe("For the whole product");
  });

  it("shows the shared stock and the product's form with their values", async () => {
    mockFetch(routes());
    renderView();
    const stock = await screen.findByTestId("pricing-tile-stock");
    expect(stock.textContent).toContain("Stock");
    expect(stock.textContent).toContain("30 units");
    expect(stock.textContent).toContain("Shared by every variant");
    const formTile = await screen.findByTestId("pricing-tile-form");
    // Three questions: the separator is not one.
    expect(formTile.textContent).toContain("3 questions");
    expect(formTile.textContent).toContain("Coaching has its own");
  });

  it("says Places and the student for a course", async () => {
    mockFetch(routes([], { own: [] }));
    renderView({ p: { ...product, productType: "COURSE" } });
    expect(screen.getByTestId("pricing-whole-eyebrow").textContent).toBe("For the whole course");
    const stock = await screen.findByTestId("pricing-tile-stock");
    expect(stock.textContent).toContain("Places");
    expect(stock.textContent).toContain("30 places");
    expect((await screen.findByTestId("pricing-tile-form")).textContent).toContain("Asked of every student");
    expect(screen.getByText(/^Students pick one at checkout\. Open one to edit it\./)).toBeTruthy();
  });

  it("an unset shared limit reads as unlimited, each variant on its own", async () => {
    mockFetch(routes([], { stockLimit: null }));
    renderView();
    const stock = await screen.findByTestId("pricing-tile-stock");
    expect(stock.textContent).toContain("Unlimited");
    expect(stock.textContent).toContain("Each variant sells up to its own");
  });

  it("hides a tile whose read fails, rather than guessing", async () => {
    mockFetch([]);
    renderView();
    await screen.findByTestId("pricing-tile-donations");
    expect(screen.queryByTestId("pricing-tile-stock")).toBeNull();
    expect(screen.queryByTestId("pricing-tile-form")).toBeNull();
  });

  it("the form tile opens the editor on the product's own form", async () => {
    mockFetch(routes());
    renderView();
    fireEvent.click(await screen.findByTestId("pricing-tile-form"));
    expect(screen.getByTestId("open-form").textContent).toBe("true");
    expect(screen.getByTestId("open-tier").textContent).toBe("");
  });

  it("the stock tile saves through the same PUT and lowers a variant above the new limit", async () => {
    const fetchFn = mockFetch(routes([
      { method: "PUT", url: /\/products\/p-1\/stock-limit$/, body: { stockLimit: 25, taken: 4 } },
      { method: "PUT", url: /\/products\/p-1\/tiers\/v-b$/, body: {} },
    ]));
    const { showToast } = renderView();
    fireEvent.click(await screen.findByTestId("pricing-tile-stock"));
    const win = await screen.findByTestId("stock-window");
    const input = within(win).getByRole("textbox") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "25" } });
    fireEvent.click(within(screen.getByTestId("stock-window-footer")).getByText("Save"));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Stock updated"));
    const put = fetchFn.mock.calls.find(([u, i]: any) => /stock-limit$/.test(String(u)) && i?.method === "PUT");
    expect(JSON.parse((put![1] as RequestInit).body as string)).toEqual({ stockLimit: 25 });
    // Coaching's own 40 is above the new 25, so it comes down to 25.
    const tierPut = fetchFn.mock.calls.find(([u, i]: any) => /tiers\/v-b$/.test(String(u)) && i?.method === "PUT");
    expect(JSON.parse((tierPut![1] as RequestInit).body as string)).toEqual({ capacity: 25 });
    expect(fetchFn.mock.calls.some(([u, i]: any) => /tiers\/v-a$/.test(String(u)) && i?.method === "PUT")).toBe(false);
  });
});

describe("Pricing tab, layout A: the variant rows", () => {
  it("marks a variant's own limit and own form, and says what the others share", async () => {
    mockFetch(routes());
    renderView();
    await screen.findByTestId("pricing-tile-form");
    await screen.findByTestId("pricing-tile-stock");
    const [workbook, coaching] = screen.getAllByTestId("pricing-variant-row");
    expect(workbook.textContent).toContain("€29.00");
    expect(workbook.textContent).toContain("Shares the 30");
    expect(workbook.textContent).toContain("Product's form");
    expect(within(workbook).queryByTestId("variant-own-tag")).toBeNull();
    await waitFor(() => expect(within(coaching).getAllByTestId("variant-own-tag")).toHaveLength(2));
    expect(coaching.textContent).toContain("40");
    expect(coaching.textContent).toContain("Its own");
  });

  it("a row opens that variant's editor", async () => {
    mockFetch(routes());
    renderView();
    fireEvent.click(screen.getAllByTestId("pricing-variant-row")[1]);
    expect(screen.getByTestId("open-tier").textContent).toBe("v-b");
    expect(screen.getByTestId("open-form").textContent).toBe("false");
  });

  it("a zero price is an amount, never Free", () => {
    mockFetch(routes());
    renderView({ p: { ...product, tiers: [{ id: "v-z", name: "Sample", products: { price: 0, currency: "EUR" } }] } });
    expect(screen.getByTestId("pricing-variant-row").textContent).toContain("€0.00");
    expect(screen.queryByText("Free")).toBeNull();
  });
});

describe("Pricing tab, layout A: a read-only viewer", () => {
  it("gets no Add, no row buttons and no tile buttons", () => {
    const fetchFn = mockFetch(routes());
    renderView({ canEdit: false });
    expect(screen.queryByText("Add variant")).toBeNull();
    const list = screen.getByTestId("pricing-variant-list");
    expect(within(list).queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByTestId("pricing-tile-donations").tagName).not.toBe("BUTTON");
    expect(screen.getByText(/^Buyers pick one at checkout\./)).toBeTruthy();
    // The whole-product reads need the seller's rights, so a viewer never asks.
    expect(fetchFn.mock.calls.some(([u]: any) => /stock-limit|shared-form/.test(String(u)))).toBe(false);
  });
});
