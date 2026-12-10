import { describe, it, expect, vi } from "vitest";
import { screen, render } from "@testing-library/react";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";
import { productManageFacts } from "../page/manageAccess";

/*
 * A course's manage page says "Course", not "Product", on its Share and Delete
 * cards. And a price of zero is an amount in the item's currency (€0.00), never
 * the word "Free".
 */
const fns = { onShare: vi.fn(), onSettings: vi.fn(), onDelete: vi.fn() };

describe("course words on the action cards", () => {
  it("a course reads Share Course and Delete Course", () => {
    render(<OverviewActionCards isSellable isCourse {...fns} />);
    expect(screen.getByText("Share Course")).toBeInTheDocument();
    expect(screen.getByText("Delete Course")).toBeInTheDocument();
    expect(screen.queryByText("Share Product")).toBeNull();
  });

  it("a product still reads Share Product and Delete Product", () => {
    render(<OverviewActionCards isSellable {...fns} />);
    expect(screen.getByText("Share Product")).toBeInTheDocument();
    expect(screen.getByText("Delete Product")).toBeInTheDocument();
  });
});

describe("zero price in the header", () => {
  const tp = (k: string) => k;
  it("shows €0.00 in the item's currency, never Free", () => {
    expect(productManageFacts({ price: 0, currency: "EUR" }, tp)[0].label).toBe("€0.00");
    expect(productManageFacts({ price: null, tiers: [{ price: 0 }] }, tp)[0].label).toBe("€0.00");
    expect(productManageFacts({ price: 0, currency: "EUR" }, tp)[0].label).not.toMatch(/free/i);
  });
});
