import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PriceEditModal } from "../components/PriceEditModal";
import { stockOutcome } from "../components/PriceEditModal/SharedStockCard";
import { blankTier } from "../components/PriceEditModal/helpers";
import { buildProductCreateFormData } from "../lib/productCreatePayload";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * T-442: the units / seats every variant shares (the events package's capacity
 * card, for products and courses). Same rule: the screen stops contradictions.
 */
const props = (over: any = {}) => ({
  product: { price: 0, currency: "EUR", isRecurring: false, recurringInterval: "monthly" },
  productId: "", communityTag: "orbis", onClose: vi.fn(), onSaved: vi.fn(), showToast: vi.fn(),
  draftMode: true, onDraftCommit: vi.fn(), ...over,
});
const variants = () => [
  { ...blankTier({ currency: "EUR" }), localId: "v1", name: "Standard", price: "10", capacity: "10" },
  { ...blankTier({ currency: "EUR" }), localId: "v2", name: "Coached", price: "20", capacity: "10" },
];

describe("what the limits add up to", () => {
  it("says which fills first", () => {
    expect(stockOutcome(6, [10, 10])).toEqual({ kind: "over", total: 20, limit: 6 });
    expect(stockOutcome(30, [10, 10])).toEqual({ kind: "under", total: 20, limit: 30 });
    expect(stockOutcome(6, [10, null])).toEqual({ kind: "uncapped", limit: 6 });
    expect(stockOutcome(20, [10, 10])).toEqual({ kind: "exact", limit: 20 });
  });
});

describe("while creating", () => {
  it("shows the card with the outcome line and no card in v1", async () => {
    mockFetch([]);
    const { unmount } = renderWithConfig(<PriceEditModal {...props({ initialDraftTiers: variants(), initialDraftStockLimit: "6" })} />);
    expect(await screen.findByTestId("shared-stock-card")).toBeTruthy();
    expect(screen.getByText("Your variants add up to 20. Sales stop when 6 are sold, whichever variant they are.")).toBeTruthy();
    unmount();
    renderWithConfig(<PriceEditModal {...props({ initialDraftTiers: variants() })} />);
    await screen.findByText(/Standard/);
    expect(screen.queryByTestId("shared-stock-card")).toBeNull();
  });

  it("lowering the shared limit lowers variants above it, and Save returns it", async () => {
    mockFetch([]);
    const user = userEvent.setup();
    const p = props({ initialDraftTiers: variants(), initialDraftStockLimit: "20" });
    renderWithConfig(<PriceEditModal {...p} />);
    const input = (await screen.findByLabelText("Shared stock (optional)")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "6" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(p.onDraftCommit).toHaveBeenCalled());
    const c = p.onDraftCommit.mock.calls[0][0];
    expect(c.stockLimit).toBe("6");
    expect(c.tiers.map((t: any) => t.capacity)).toEqual(["6", "6"]);
  });

  it("a course says seats", async () => {
    mockFetch([]);
    renderWithConfig(<PriceEditModal {...props({ initialDraftTiers: variants(), initialDraftStockLimit: "", productType: "COURSE" })} />);
    expect(await screen.findByLabelText("Shared seats (optional)")).toBeTruthy();
  });
});

describe("on a saved product", () => {
  const row = (id: string, name: string) => ({ id, name, description: null, capacity: 10, priceMode: "fixed", publishedAt: "2026-11-01T00:00:00Z", products: { price: 1000, currency: "EUR" } });
  it("reads the limit and what is taken; an older core hides the card", async () => {
    mockFetch([
      { method: "GET", url: /\/products\/p1\/tiers$/, body: [row("a", "Std")] },
      { method: "GET", url: /\/products\/p1\/stock-limit$/, body: { stockLimit: 6, taken: 2, variantsTotal: 10 } },
      { method: "GET", url: /\/products\/p1\/shared-form$/, status: 404, body: {} },
      { method: "GET", url: /\/tiers\/a\/form$/, body: {} },
    ]);
    renderWithConfig(<PriceEditModal product={{ price: 0, currency: "EUR", isRecurring: false, recurringInterval: "monthly" } as any} productId="p1" communityTag="orbis" onClose={vi.fn()} onSaved={vi.fn()} showToast={vi.fn()} />);
    expect(await screen.findByTestId("shared-stock-status")).toHaveTextContent("2 of 6 taken, 4 left");
  });
});

describe("the create payload", () => {
  it("sends the shared limit with the variants", () => {
    const data: any = { name: "W", description: "", ctaText: "", tags: [], categoryId: null, subCategoryId: null, mediaItems: [], isPaid: true, price: "", currency: "EUR", viewability: "PUBLIC", accessibility: "PUBLIC", viewTierIds: [], buyTierIds: [], tiers: variants(), stockLimit: "6" };
    const fd = buildProductCreateFormData({ data, productType: "DIGITAL", communityTag: "orbis", ownership: "personal", packageId: null, access: { view: { visibility: "PUBLIC", tierIds: [] }, buy: { visibility: "PUBLIC", tierIds: [] } }, draft: { draftId: null, savedDraftId: null, asDraft: false, step: "access" }, action: {} } as any);
    expect(fd.get("stockLimit")).toBe("6");
  });
});
