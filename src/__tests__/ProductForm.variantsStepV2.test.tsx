import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent, within } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ProductForm } from "../components/ProductForm";

/**
 * The Variants & sign-up step, as drawn on the approved clean-look board (T-528,
 * products and courses share it). Pinned line by line so it cannot drift from the
 * board again: no Free / Paid / No charge, with donations cards; VARIANTS as slim rows
 * with a dashed "Add variant"; DONATIONS under it; SIGN-UP holding Stock (Places
 * for a course), the sign-up form and Require approval; EXTRAS holding member
 * prices and what buyers get. Not on it: the expanded variant card with its fact
 * strip, and a separate approval card.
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
    const donations = screen.getByTestId("v2-section-donations");
    const signup = screen.getByTestId("v2-section-sign-up");
    const extras = screen.getByTestId("v2-section-extras");
    expect(follows(variants, donations)).toBe(true);
    expect(follows(donations, signup)).toBe(true);
    expect(follows(signup, extras)).toBe(true);
  });

  it("has no Free / Paid / No charge, with donations cards", async () => {
    render();
    await screen.findByText("Variants");
    expect(screen.queryByRole("button", { name: "No charge, with donations" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Paid/ })).toBeNull();
    expect(screen.queryByText("No charge, with an optional tip.")).toBeNull();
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

  it("holds Stock, the Product form and Require approval under 'Sign-up'", async () => {
    render();
    const stock = await screen.findByTestId("shared-stock-row");
    expect(within(screen.getByTestId("v2-section-sign-up")).getByTestId("shared-stock-row")).toBe(stock);
    expect(stock.textContent).toContain("Stock");
    expect(stock.textContent).not.toContain("New");
    expect(stock.textContent).toContain("100 in total");
    expect(screen.getByTestId("product-form-row").textContent).toContain("Product form");
    expect(screen.getByTestId("approval-row").textContent).toContain("Require approval");
  });

  it("a course says Places", async () => {
    render({ productType: "COURSE" });
    const stock = await screen.findByTestId("shared-stock-row");
    expect(stock.textContent).toContain("Places");
    expect(stock.textContent).toContain("100 places");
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

  it("holds what buyers get under 'Extras' and Donations in their own section", async () => {
    render();
    const buyers = await screen.findByTestId("what-buyers-get-row");
    expect(buyers.textContent).toContain("Add what buyers get");
    expect(within(screen.getByTestId("v2-section-extras")).getByTestId("what-buyers-get-row")).toBe(buyers);
    const donations = screen.getByTestId("v2-section-donations");
    expect(donations.textContent).toContain("Donations");
  });

  describe("the Stripe banner with the owner's icon", () => {
    const notConnected = { connected: false, connectUrl: "https://stripe.example/connect" };
    it("shows for a personal product whose seller has not connected Stripe, with a Connect button", async () => {
      render({ ownership: "personal", stripeStatusOverride: notConnected, userName: "Rui", userAvatar: null });
      const banner = await screen.findByTestId("stripe-owner-banner");
      expect(banner.textContent).toContain("Connect Stripe to charge for variants");
      expect(banner.textContent).toContain("Variants at zero work without it");
      expect(within(banner).getByRole("link", { name: "Connect Stripe" }).getAttribute("href")).toBe("https://stripe.example/connect");
      // A round profile fallback, never a square community icon.
      expect(screen.getByTestId("stripe-owner-icon").className).toContain("rounded-full");
    });

    it("names the community and uses its square icon for a community-owned product", async () => {
      render({ ownership: "community", communityName: "Buntu", communityIcon: "https://img.example/b.png", stripeStatusOverride: notConnected });
      const banner = await screen.findByTestId("stripe-owner-banner");
      expect(banner.textContent).toContain("Connect Buntu's Stripe to charge for variants");
      expect(within(banner).getByRole("link", { name: "Connect in the admin app" })).toBeTruthy();
      expect(screen.getByTestId("stripe-owner-icon").getAttribute("src")).toBe("https://img.example/b.png");
      expect(screen.getByTestId("stripe-owner-icon").className).not.toContain("rounded");
    });

    it("is not there once the account can take charges", async () => {
      render({ ownership: "personal", stripeStatusOverride: { connected: true } });
      await screen.findByText("Variants");
      expect(screen.queryByTestId("stripe-owner-banner")).toBeNull();
    });
  });

  it("the stock row opens the shared stock in a window, and Save closes it", async () => {
    render();
    fireEvent.click(await screen.findByTestId("shared-stock-row"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  });
});
