import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ProductForm } from "../components/ProductForm";

/**
 * "What you will learn" is a course-only, optional row on the Details step,
 * between Tags and the call to action. It keeps its points in the form, so
 * they travel with the rest of the draft; nothing is sent until the wizard
 * submits.
 */
const base = { communityTag: "acme", showTiers: true, categories: [] as any[], page: "details" as const };
const EMPTY = "Add what people will learn";

beforeEach(() => {
  mockFetch([{ method: "GET", url: /.*/, body: { connected: false } }]);
});

describe("ProductForm: the What you will learn row", () => {
  it("is on a course's Details step", () => {
    renderWithConfig(<ProductForm {...base} productType="COURSE" onChange={vi.fn()} />);
    expect(screen.getAllByText(EMPTY)).toHaveLength(1);
  });

  it.each(["DIGITAL", "PHYSICAL"] as const)("is not on a %s product", (productType) => {
    renderWithConfig(<ProductForm {...base} productType={productType} onChange={vi.fn()} />);
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it("sits after Tags and before the call to action", () => {
    renderWithConfig(<ProductForm {...base} productType="COURSE" onChange={vi.fn()} />);
    const order = Array.from(document.querySelectorAll("button"))
      .map((b) => b.textContent ?? "")
      .map((t) => (/Add tags/.test(t) ? "tags" : t.includes(EMPTY) ? "learn" : /Call to action/i.test(t) ? "cta" : null))
      .filter(Boolean);
    expect(order).toEqual(["tags", "learn", "cta"]);
  });

  it("shows the saved points as the row's summary", () => {
    renderWithConfig(
      <ProductForm {...base} productType="COURSE" onChange={vi.fn()}
        initialData={{ learnPoints: ["Plan a first step", "Spot your habits"] } as any} />,
    );
    expect(screen.getByText("What you will learn")).toBeTruthy();
    expect(screen.getByText("Plan a first step · Spot your habits")).toBeTruthy();
    expect(screen.queryByText(EMPTY)).toBeNull();
  });

  it("emits the points the seller adds, and only for a course", async () => {
    const onChange = vi.fn();
    renderWithConfig(<ProductForm {...base} productType="COURSE" onChange={onChange} />);
    await userEvent.click(screen.getByText(EMPTY));
    fireEvent.change(screen.getByLabelText("Point 1"), { target: { value: "  Name your goal  " } });
    await userEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onChange.mock.calls.at(-1)?.[0].learnPoints).toEqual(["Name your goal"]));
  });

  it("never emits points for a product, even from stale initial data", async () => {
    const onChange = vi.fn();
    renderWithConfig(
      <ProductForm {...base} productType="DIGITAL" onChange={onChange}
        initialData={{ learnPoints: ["Leftover"] } as any} />,
    );
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls.at(-1)?.[0].learnPoints).toEqual([]);
  });
});
