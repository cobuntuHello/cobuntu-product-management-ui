import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ProductCard } from "../page/sections/ProductCard";

/**
 * The manage page's card carries one row for a course's "What you will learn",
 * under "What buyers get": a row like its neighbours, not an inline section, so
 * the card stays short. The host only passes the handler for a course.
 */
const handlers = () => ({
  onEditName: vi.fn(), onEditMedia: vi.fn(), onEditCta: vi.fn(),
  onEditTags: vi.fn(), onEditCategory: vi.fn(), onEditValueLines: vi.fn(),
});
const product = { id: "p1", name: "Mindful Decisions", price: 0, currency: "EUR", media: [] as any[] };

function renderCard(over: Record<string, any> = {}, extra: Record<string, any> = {}) {
  const h = { ...handlers(), ...extra };
  renderWithConfig(<ProductCard product={{ ...product, ...over }} communityTag="acme" listingId={null} {...h} />);
  return h;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch([{ method: "GET", url: /.*/, body: {} }]);
});

describe("ProductCard: What you will learn", () => {
  it("is absent unless the host passes the handler", () => {
    renderCard({ learnPoints: ["A"] });
    expect(screen.queryByText("What you will learn")).toBeNull();
  });

  it("shows the points as the summary, joined on one line", () => {
    renderCard({ learnPoints: ["Plan a first step", "Spot your habits"] }, { onEditLearnPoints: vi.fn() });
    expect(screen.getByText("What you will learn")).toBeTruthy();
    expect(screen.getByText("Plan a first step · Spot your habits")).toBeTruthy();
  });

  it("invites the seller to add them when there are none", () => {
    renderCard({ learnPoints: null }, { onEditLearnPoints: vi.fn() });
    expect(screen.getByText("Add what people will learn")).toBeTruthy();
  });

  it("opens the editor from the row", async () => {
    const onEditLearnPoints = vi.fn();
    renderCard({ learnPoints: ["A"] }, { onEditLearnPoints });
    await userEvent.click(screen.getByText("What you will learn"));
    expect(onEditLearnPoints).toHaveBeenCalledTimes(1);
  });
});
