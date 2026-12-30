import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ProductForm } from "../components/ProductForm";
import { WHOLE_ROW_TONES, lightLook } from "@cobuntu/management-ui-shared";

/**
 * T-458 (board T448-TicketsSet / T448-ProductStep): every "For the whole
 * product / course" row wears its own tile tone, and Require approval has a
 * tile. T-449: a variant capped at 0 says it is sold out, never "Unlimited".
 */
const tiers = [
  { localId: "a", name: "Open", description: "", price: "15", currency: "EUR", capacity: "" },
  { localId: "b", name: "Held back", description: "", price: "35", currency: "EUR", capacity: "0" },
  { localId: "c", name: "Few", description: "", price: "20", currency: "EUR", capacity: "5" },
] as any;
const render = (over: Record<string, unknown> = {}) =>
  renderWithConfig(
    <ProductForm communityTag="acme" showTiers categories={[]} page="tickets" onChange={vi.fn()} initialData={{ name: "Kit", tiers, stockLimit: "" } as any} {...over} />,
  );

const bubble = (row: HTMLElement) => row.querySelector<HTMLElement>(".cw2-bub")!;
/**
 * The test browser drops a colour written as a name (ENG-006), so the row says
 * which tone it wears, and the tone itself is read from the shared table.
 */
const expectTone = (el: HTMLElement, tone: keyof typeof WHOLE_ROW_TONES) => {
  expect(el.dataset.tint).toBe(tone);
  expect(lightLook(WHOLE_ROW_TONES[tone].bg)).toBe("rgba(21,21,21,.06)");
  expect(lightLook(WHOLE_ROW_TONES[tone].fg)).toBe("rgba(21,21,21,.64)");
};

describe("whole-item row tones (T-458)", () => {
  it("stock is sky, the form violet, approval teal, what buyers get green", async () => {
    render();
    expectTone(bubble(await screen.findByTestId("shared-stock-row")), "capacity");
    expectTone(bubble(screen.getByTestId("product-form-row")), "form");
    expectTone(bubble(screen.getByTestId("approval-row")), "approval");
    expectTone(bubble(screen.getByTestId("what-buyers-get-row")), "included");
  });
});

describe("variant rows and a zero cap (T-449)", () => {
  it("blank reads Unlimited, 0 reads sold out, a number reads its limit", async () => {
    render();
    expect((await screen.findByRole("button", { name: /^Open/ })).textContent).toContain("Unlimited");
    const held = screen.getByRole("button", { name: /^Held back/ });
    expect(held.textContent).toContain("0 left · Sold out");
    expect(held.textContent).not.toContain("Unlimited");
    expect(screen.getByRole("button", { name: /^Few/ }).textContent).toContain("Up to 5");
  });
});
