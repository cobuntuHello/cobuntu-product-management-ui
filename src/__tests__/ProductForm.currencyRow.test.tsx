import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import { ProductForm } from "../components/ProductForm";
import { renderWithConfig } from "./test-utils";
import { blankTier } from "../components/PriceEditModal/helpers";

/**
 * T-519: ONE currency for the whole product or course, set from the
 * "Currency" row under "For the whole product" on the Pricing step. Saving it
 * moves the item, every variant and the donation together, so a checkout never
 * mixes currencies. New items start in EUR, not USD (which had priced euro
 * communities' products in dollars without anyone choosing it).
 */

const tier = (o: Record<string, unknown> = {}) => ({
  ...blankTier({ currency: "USD" }), name: "Standard", price: "25", ...o,
});

function renderForm(initial: Record<string, unknown> | null, extra: Record<string, unknown> = {}) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({}) }) as any));
  const onChange = vi.fn();
  renderWithConfig(
    <ProductForm
      communityTag="pathseekers"
      showTiers
      ownership="community"
      page="tickets"
      onChange={onChange}
      initialData={initial === null ? undefined : ({
        name: "P", description: "", tags: [], mediaItems: [], productFiles: [],
        isPaid: true, price: "", currency: "USD", isRecurring: false,
        recurringInterval: "monthly", ctaText: "", tiers: [tier(), tier({ name: "VIP", price: "40" })], ...initial,
      } as any)}
      {...extra}
    />,
  );
  return onChange;
}

const lastEmit = (onChange: ReturnType<typeof vi.fn>) => onChange.mock.calls[onChange.mock.calls.length - 1][0];

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ProductForm: one currency for the whole item (T-519)", () => {
  it("shows a Currency row first under 'For the whole product', naming the item's currency", () => {
    renderForm({});
    const row = screen.getByTestId("currency-row");
    expect(row.textContent).toContain("Currency");
    expect(row.textContent).toMatch(/US Dollar \(\$\)/);
    // First of the whole-item rows, above Stock.
    const stock = screen.getByTestId("shared-stock-row");
    expect(row.compareDocumentPosition(stock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("saving a currency moves the item, every variant and the donation together", async () => {
    const onChange = renderForm({});
    fireEvent.click(screen.getByTestId("currency-row"));
    fireEvent.click(screen.getByTestId("currency-option-EUR"));
    fireEvent.click(screen.getByTestId("currency-save"));
    await waitFor(() => {
      const d = lastEmit(onChange);
      expect(d.currency).toBe("EUR");
      expect(d.tiers.map((t: { currency: string }) => t.currency)).toEqual(["EUR", "EUR"]);
      expect(d.donation.currency).toBe("EUR");
    });
    expect(screen.getByTestId("currency-row").textContent).toMatch(/Euro \(€\)/);
  });

  it("away from the euro the window says payouts arrive in euros", () => {
    renderForm({ currency: "EUR", tiers: [tier({ currency: "EUR" })] });
    fireEvent.click(screen.getByTestId("currency-row"));
    expect(screen.queryByTestId("payouts-in-euros-note")).toBeNull();
    fireEvent.click(screen.getByTestId("currency-option-USD"));
    expect(screen.getByTestId("payouts-in-euros-note")).toBeTruthy();
  });

  it("closing the window without Save changes nothing", async () => {
    const onChange = renderForm({});
    fireEvent.click(screen.getByTestId("currency-row"));
    fireEvent.click(screen.getByTestId("currency-option-GBP"));
    const closes = screen.getAllByRole("button", { name: /close/i });
    fireEvent.click(closes[closes.length - 1]);
    await waitFor(() => expect(screen.queryByTestId("currency-save")).toBeNull());
    expect(lastEmit(onChange).currency).toBe("USD");
  });

  it("the variant editor names the item's currency and where it is set, with no control of its own", async () => {
    renderForm({ currency: "EUR", tiers: [tier({ currency: "EUR" })] }, { productType: "COURSE" });
    fireEvent.click(screen.getByText("Standard"));
    const hint = await screen.findByTestId("variant-currency-hint");
    expect(hint.textContent).toBe("Euro, set for the whole course");
    expect(screen.queryByTestId("currency-option-EUR")).toBeNull();
    // Nor the old per-variant dropdown under More pricing.
    expect(screen.queryByLabelText("Currency")).toBeNull();
  });

  it("a new item starts in EUR, not USD", async () => {
    const onChange = renderForm(null);
    await waitFor(() => expect(lastEmit(onChange).currency).toBe("EUR"));
  });

  it("a host can start new items in another currency", async () => {
    const onChange = renderForm(null, { defaultCurrency: "GBP" });
    await waitFor(() => expect(lastEmit(onChange).currency).toBe("GBP"));
  });

  it("a saved draft keeps its own currency", async () => {
    const onChange = renderForm({ currency: "CHF", tiers: [tier({ currency: "CHF" })] }, { defaultCurrency: "GBP" });
    await waitFor(() => expect(lastEmit(onChange).currency).toBe("CHF"));
  });
});
