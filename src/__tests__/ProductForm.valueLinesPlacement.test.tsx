import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ProductForm } from "../components/ProductForm";

/**
 * "What buyers get" asks for money per line, so while creating it belongs to
 * the pricing step and nowhere else. It used to show on the details step too,
 * so hosts met the same list twice and talked price before reaching pricing.
 */
const base = { communityTag: "acme", showTiers: true, categories: [] as any[] };
const ROW = "Add what buyers get";

describe("ProductForm: where 'what buyers get' is asked", () => {
  beforeEach(() => {
    mockFetch([{ url: /\/stripe\/connected/, body: { connected: false } }]);
  });

  it.each(["listing", "details", "settings", "access"] as const)("does not ask on page=%s", (page) => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} page={page} />);
    expect(screen.queryByText(ROW)).toBeNull();
  });

  it.each(["commerce", "tickets", "all"] as const)("asks exactly once on page=%s", (page) => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} page={page} />);
    expect(screen.getAllByText(ROW)).toHaveLength(1);
  });
});
