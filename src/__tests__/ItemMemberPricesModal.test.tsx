import * as React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ItemMemberPricesModal, type ItemPricesTier } from "../components/ItemMemberPricesModal";
import type { ItemMemberPrice } from "../components/itemMemberPricing";

/**
 * The whole-item "Member prices" window (T-448, boards T448-WholeModal and
 * T448-WholeModalPersonal).
 */

const SEGMENTS = [
  { id: "seg-free", name: "Free", isFree: true },
  { id: "seg-creators", name: "Creators membership", isFree: false },
  { id: "seg-coach", name: "Pathseekers Coach", isFree: false },
];
const TIERS: ItemPricesTier[] = [
  { key: "t-std", name: "Standard", price: "40", currency: "EUR" },
  { key: "t-early", name: "Early bird", price: "30", currency: "EUR", memberPricingSource: "OWN" },
];
const SAVED: ItemMemberPrice[] = [
  { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
  { id: "r2", segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
];

function renderModal(over: Partial<React.ComponentProps<typeof ItemMemberPricesModal>> = {}) {
  const props = {
    segments: SEGMENTS,
    value: SAVED,
    currency: "EUR",
    tiers: TIERS,
    scope: "community" as const,
    onSave: vi.fn(),
    onClose: vi.fn(),
    onEditTier: vi.fn(),
    ...over,
  };
  renderWithConfig(<ItemMemberPricesModal {...props} />);
  return props;
}

const row = (id: string) => screen.getByTestId(`item-price-row-${id}`);
const save = () => within(screen.getByTestId("item-member-prices-footer")).getByRole("button", { name: "Save" });

afterEach(cleanup);

describe("ItemMemberPricesModal", () => {
  it("one flat list with the free/paid line; off rows are one line, on rows show the result", () => {
    renderModal();
    expect(screen.getByText("Every paid variant, now and later. Variants with their own prices keep them.")).toBeInTheDocument();
    expect(within(row("seg-free")).getByText("Free membership")).toBeInTheDocument();
    expect(within(row("seg-creators")).getByText("Paid membership")).toBeInTheDocument();
    expect(within(row("seg-free")).queryByRole("group")).toBeNull();
    expect(within(row("seg-creators")).getByTestId("item-price-result").textContent).toBe("Standard €40 → €32");
    expect(within(row("seg-coach")).getByTestId("item-price-result").textContent).toBe("Standard €40 → €28");
  });

  it("the free/paid line follows the segments route's isFree, and is hidden when a segment does not say", () => {
    renderModal({ segments: [{ id: "seg-creators", name: "Creators membership" }, { id: "seg-coach", name: "Pathseekers Coach", isFree: false }] });
    expect(within(row("seg-creators")).queryByTestId("membership-kind")).toBeNull();
    expect(within(row("seg-coach")).getByTestId("membership-kind").textContent).toBe("Paid membership");
  });

  it("the result line is what checkout charges (a percent off floors)", () => {
    renderModal({ tiers: [{ key: "t-vip", name: "VIP", price: "12.55", currency: "EUR" }], value: [{ id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 30 }] });
    expect(within(row("seg-creators")).getByTestId("item-price-result").textContent).toBe("VIP €12.55 → €8.78");
  });

  it("100% off reads Free for members", () => {
    renderModal();
    fireEvent.change(within(row("seg-creators")).getByLabelText("Discount for Creators membership"), { target: { value: "100" } });
    expect(within(row("seg-creators")).getByTestId("item-price-result").textContent).toBe("Standard €40 → Free for members");
  });

  it("Save is off until something changes", () => {
    const p = renderModal();
    expect(save()).toBeDisabled();
    fireEvent.change(within(row("seg-coach")).getByLabelText("Discount for Pathseekers Coach"), { target: { value: "35" } });
    expect(save()).not.toBeDisabled();
    fireEvent.click(save());
    expect(p.onSave).toHaveBeenCalledWith([
      { id: "r1", segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
      { id: "r2", segmentId: "seg-coach", mode: "PERCENT_OFF", value: 35 },
    ]);
  });

  it("over 100% shows an error and keeps Save off", () => {
    renderModal();
    fireEvent.change(within(row("seg-coach")).getByLabelText("Discount for Pathseekers Coach"), { target: { value: "120" } });
    expect(within(row("seg-coach")).getByRole("alert").textContent).toMatch(/up to 100%/);
    expect(save()).toBeDisabled();
  });

  it("a percent that rounds to 0% (0.4) shows the positive-value error, no result line, and keeps Save off", () => {
    const p = renderModal();
    fireEvent.change(within(row("seg-coach")).getByLabelText("Discount for Pathseekers Coach"), { target: { value: "0,4" } });
    expect(within(row("seg-coach")).getByRole("alert").textContent).toBe("Enter a discount above 0.");
    expect(within(row("seg-coach")).queryByTestId("item-price-result")).toBeNull();
    expect(save()).toBeDisabled();
    fireEvent.click(save());
    expect(p.onSave).not.toHaveBeenCalled();
  });

  it("0.5 is 1% off: the result line shows it and Save sends 1", () => {
    const p = renderModal();
    fireEvent.change(within(row("seg-coach")).getByLabelText("Discount for Pathseekers Coach"), { target: { value: "0.5" } });
    expect(within(row("seg-coach")).queryByRole("alert")).toBeNull();
    expect(within(row("seg-coach")).getByTestId("item-price-result").textContent).toBe("Standard €40 → €39.60");
    fireEvent.click(save());
    expect(p.onSave).toHaveBeenCalledWith(expect.arrayContaining([{ id: "r2", segmentId: "seg-coach", mode: "PERCENT_OFF", value: 1 }]));
  });

  it("an amount off above the cheapest inheriting variant is an error naming the membership and the variant; Save stays off", () => {
    renderModal();
    fireEvent.click(within(row("seg-coach")).getByRole("button", { name: "€ off" }));
    fireEvent.change(within(row("seg-coach")).getByLabelText("Discount for Pathseekers Coach"), { target: { value: "45" } });
    expect(within(row("seg-coach")).getByRole("alert").textContent).toBe(
      "Pathseekers Coach gets €45 off, more than Standard costs (€40). Lower the amount off or give this variant its own member prices.",
    );
    expect(save()).toBeDisabled();
  });

  it("an amount off EQUAL to the cheapest inheriting variant is allowed (the backend allows it too)", () => {
    const p = renderModal();
    fireEvent.click(within(row("seg-coach")).getByRole("button", { name: "€ off" }));
    fireEvent.change(within(row("seg-coach")).getByLabelText("Discount for Pathseekers Coach"), { target: { value: "40" } });
    expect(within(row("seg-coach")).queryByRole("alert")).toBeNull();
    expect(within(row("seg-coach")).getByTestId("item-price-result").textContent).toBe("Standard €40 → Free for members");
    expect(save()).not.toBeDisabled();
    fireEvent.click(save());
    expect(p.onSave).toHaveBeenCalledWith(expect.arrayContaining([{ id: "r2", segmentId: "seg-coach", mode: "FLAT_OFF", value: 4000 }]));
  });

  it("switching a membership on and saving adds it; a free membership can get a price too", () => {
    const p = renderModal();
    fireEvent.click(screen.getByRole("switch", { name: "Member price for Free" }));
    expect(save()).toBeDisabled(); // on, nothing typed yet
    fireEvent.change(within(row("seg-free")).getByLabelText("Discount for Free"), { target: { value: "10" } });
    fireEvent.click(save());
    expect(p.onSave).toHaveBeenCalledWith(expect.arrayContaining([{ segmentId: "seg-free", mode: "PERCENT_OFF", value: 10 }]));
  });

  it("Turn off clears every membership", () => {
    const p = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(p.onSave).toHaveBeenCalledWith([]);
  });

  it("no Turn off when nothing is set", () => {
    renderModal({ value: [] });
    expect(screen.queryByRole("button", { name: "Turn off" })).toBeNull();
  });

  it("names a variant that keeps its own prices, with Edit to open it", () => {
    const p = renderModal();
    expect(screen.getByText("Early bird keeps its own member prices.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    expect(p.onEditTier).toHaveBeenCalledWith("t-early");
  });

  it("a seller is told the community approves the prices", () => {
    renderModal({ scope: "seller" });
    expect(screen.getByText("The community approves your member prices along with your listing.")).toBeInTheDocument();
  });

  it("keeps the window open with the message when the save fails", async () => {
    renderModal({ onSave: vi.fn().mockRejectedValue(new Error("Not allowed")) });
    fireEvent.change(within(row("seg-coach")).getByLabelText("Discount for Pathseekers Coach"), { target: { value: "35" } });
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByText("Not allowed")).toBeInTheDocument());
  });
});
