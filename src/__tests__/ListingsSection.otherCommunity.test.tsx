/**
 * T-506 fair trade: a leader whose community only CARRIES the product gets the
 * other communities' live listings from GET /api/listings/product/:id as name
 * and icon only (`id: null`, `otherCommunity: true`). Those rows show who sells
 * it and nothing else: no commission, no status, nothing to open.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ListingsSection } from "../page/sections/ListingsSection";

const mine = {
  id: "l-sc", productId: "p1", communityId: "c-sc", status: "ACTIVE", isHidden: false, commissionRate: 20,
  community: { id: "c-sc", name: "Surf Club Ericeira", communityTag: "sc", iconUrl: null },
};
const other = {
  id: null, otherCommunity: true, productId: "p1", communityId: "c-ih", status: "ACTIVE",
  community: { id: "c-ih", name: "Impact Hub Lisboa", iconUrl: "https://cdn.test/ih.png" },
};

beforeEach(() => {
  mockFetch([
    { method: "GET", url: /\/listings\/product\//, body: [mine, other] },
    { method: "GET", url: /.*/, body: {} },
  ]);
});

const view = (onShowDetail = vi.fn()) =>
  renderWithConfig(
    <ListingsSection productId="p1" communityTag="sc" inline isOpen
      onClose={vi.fn()} onShowDetail={onShowDetail} onListingsChange={vi.fn()} showToast={vi.fn()} />,
  );

describe("another community's listing, seen by a carrier", () => {
  it("shows its name and icon only, and opens nothing", async () => {
    const onShowDetail = vi.fn();
    view(onShowDetail);
    const row = await screen.findByTestId("listing-row-other");
    expect(within(row).getByText("Impact Hub Lisboa")).toBeInTheDocument();
    expect(row.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/ih.png");
    expect(row.tagName).not.toBe("BUTTON");
    expect(within(row).queryAllByRole("button")).toHaveLength(0);
    expect(row.textContent).not.toMatch(/%|commission|self-listed|active|live/i);
    await userEvent.setup().click(row);
    expect(onShowDetail).not.toHaveBeenCalled();
  });

  it("keeps the carrier's own row whole and openable", async () => {
    const onShowDetail = vi.fn();
    view(onShowDetail);
    const own = (await screen.findByText("Surf Club Ericeira")).closest("button") as HTMLButtonElement;
    expect(own.textContent).toContain("20% commission");
    await userEvent.setup().click(own);
    expect(onShowDetail).toHaveBeenCalledWith(expect.objectContaining({ id: "l-sc" }));
  });
});
