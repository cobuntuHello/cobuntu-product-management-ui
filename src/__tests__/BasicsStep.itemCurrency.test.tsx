import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { BasicsStep } from "../components/PriceEditModal/steps/BasicsStep";
import { ItemCurrencyContext } from "../components/PriceEditModal/itemCurrency";
import { blankTier } from "../components/PriceEditModal/helpers";
import { renderWithConfig } from "./test-utils";

/**
 * T-519 on /manage: the item's currency is set from the Variants header, so a
 * variant opened there shows it instead of a Currency control of its own. A
 * page that does not say so (no provider) keeps the control.
 */
const t = { ...blankTier({ currency: "GBP" }), price: "22" };

describe("BasicsStep on /manage", () => {
  it("shows the course's currency, with no control of its own", () => {
    renderWithConfig(
      <ItemCurrencyContext.Provider value="course"><BasicsStep t={t} onUpdate={vi.fn()} /></ItemCurrencyContext.Provider>,
    );
    expect(screen.getByTestId("variant-currency-hint").textContent).toBe("British Pound, set for the whole course");
    expect(screen.queryByText("Currency")).toBeNull();
  });

  it("says product on a product", () => {
    renderWithConfig(
      <ItemCurrencyContext.Provider value="product"><BasicsStep t={t} onUpdate={vi.fn()} /></ItemCurrencyContext.Provider>,
    );
    expect(screen.getByTestId("variant-currency-hint").textContent).toBe("British Pound, set for the whole product");
  });

  it("keeps the control where the page does not set the currency for the item", () => {
    renderWithConfig(<BasicsStep t={t} onUpdate={vi.fn()} />);
    expect(screen.queryByTestId("variant-currency-hint")).toBeNull();
    expect(screen.getByText("Currency")).toBeTruthy();
  });
});
