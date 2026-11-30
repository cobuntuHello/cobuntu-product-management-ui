import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent, within } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ProductForm } from "../components/ProductForm";

/**
 * The Variants & sign-up step, as drawn on the approved playful board (products
 * and courses share it). Pinned line by line so it cannot drift from the board
 * again: the entry cards; VARIANTS as slim rows with a dashed "Add variant";
 * FOR THE WHOLE PRODUCT / COURSE holding Stock (Places for a course), the
 * sign-up form and Require approval; OPTIONAL holding what buyers get and
 * Donations. Not on it: the expanded variant card with its fact strip, and a
 * separate approval card.
 */
const tiers = [
  { localId: "a", name: "E-book", description: "", price: "15", currency: "EUR", capacity: "" },
  { localId: "b", name: "E-book + cook-along call", description: "", price: "35", currency: "EUR", capacity: "20" },
] as any;
const base = { communityTag: "acme", showTiers: true, categories: [] as any[], page: "tickets" as const };
const render = (over: Record<string, unknown> = {}) =>
  renderWithConfig(<ProductForm {...base} onChange={vi.fn()} initialData={{ name: "Cookbook", tiers, stockLimit: "100" } as any} {...over} />);

const follows = (a: HTMLElement, b: HTMLElement) =>
  // eslint-disable-next-line no-bitwise
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("Variants & sign-up step", () => {
  it("has the board's sections in the board's order", async () => {
    render();
    const variants = await screen.findByText("Variants");
    const whole = screen.getByText("For the whole product");
    const optional = screen.getByText("Optional");
    expect(follows(variants, whole)).toBe(true);
    expect(follows(whole, optional)).toBe(true);
  });

  it("shows each variant as a slim row: name, limit inside the stock, price", async () => {
    render();
    const first = await screen.findByRole("button", { name: /^E-book(?! \+)/ });
    expect(first.textContent).toContain("Any of the 100");
    const second = screen.getByRole("button", { name: /E-book \+ cook-along call/ });
    expect(second.textContent).toContain("Up to 20 of the 100");
    expect(second.textContent).toContain("€35");
    expect(screen.getByRole("button", { name: /add variant/i })).toBeTruthy();
  });

  it("no longer shows the expanded card's fact strip or a separate approval card", async () => {
    render();
    await screen.findByText("Variants");
    expect(screen.queryByText("Sign-up form")).toBeNull();
    expect(screen.queryByText("Capacity")).toBeNull();
  });

  it("holds Stock, the Product form and Require approval under 'For the whole product'", async () => {
    render();
    const stock = await screen.findByTestId("shared-stock-row");
    expect(stock.textContent).toContain("Stock");
    expect(stock.textContent).not.toContain("New");
    expect(stock.textContent).toContain("100 in total");
    expect(screen.getByTestId("product-form-row").textContent).toContain("Product form");
    expect(screen.getByTestId("approval-row").textContent).toContain("Require approval");
  });

  it("a course says Places and 'For the whole course'", async () => {
    render({ productType: "COURSE" });
    const stock = await screen.findByTestId("shared-stock-row");
    expect(stock.textContent).toContain("Places");
    expect(stock.textContent).toContain("100 places");
    expect(screen.getByText("For the whole course")).toBeTruthy();
    expect(screen.getByTestId("approval-row").textContent).toContain("Anyone can enrol straight away");
    expect(screen.getByTestId("product-form-row").textContent).toContain("Course form");
  });

  it("says so when there is no shared limit", async () => {
    render({ initialData: { name: "Cookbook", tiers, stockLimit: "" } });
    const stock = await screen.findByTestId("shared-stock-row");
    expect(stock.textContent).toContain("Off. Each variant stops at its own limit.");
  });

  it("Require approval is one switch: pressing anywhere on the row flips it", async () => {
    render();
    const sw = await screen.findByRole("switch", { name: "Require approval" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(within(sw).getByText("Require approval"));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Require approval" }).getAttribute("aria-checked")).toBe("true"));
  });

  it("holds what buyers get and Donations under 'Optional'", async () => {
    render();
    const buyers = await screen.findByTestId("what-buyers-get-row");
    expect(buyers.textContent).toContain("Add what buyers get");
    expect(follows(screen.getByText("Optional"), buyers)).toBe(true);
    expect(follows(buyers, screen.getByText("Donations"))).toBe(true);
  });

  it("the stock row opens the shared stock in a window, and Save closes it", async () => {
    render();
    fireEvent.click(await screen.findByTestId("shared-stock-row"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  });
});
