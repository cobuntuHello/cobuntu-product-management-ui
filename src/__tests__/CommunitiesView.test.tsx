import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CommunitiesView, productCommunityRows, productGrossShareOf } from "../page/views/CommunitiesView";
import { visibleProductViews } from "../page/ProductManagePage";
import { mockFetch, renderWithConfig } from "./test-utils";

/**
 * The product Communities tab (8 Dec 2026): the per-community numbers that
 * left the Overview, in the event page's table, one row per community.
 */

const row = (over: Record<string, unknown> = {}) => ({
  listingId: "l-pbn", communityId: "c-pbn", communityName: "PBN", communityTag: "pbn", communityIcon: null,
  status: "ACTIVE", commissionRate: 8, approvedAt: "2026-11-02T10:00:00Z",
  views: 120, sold: 4, gross: 400, ...over,
});

const OWN = row({ listingId: "l-own", communityId: "c-own", communityName: "Surf Club", communityTag: "surf", commissionRate: 0, approvedAt: "2026-12-01T10:00:00Z", views: 30, sold: 1, gross: 100 });

function renderView(body: unknown, props: Partial<React.ComponentProps<typeof CommunitiesView>> = {}, status = 200) {
  const fetchMock = mockFetch([{ url: /\/api\/products\/p1\/overview$/, status, body }]);
  renderWithConfig(
    <CommunitiesView
      product={{ id: "p1", communityId: "c-own" }}
      productId="p1"
      communityTag="surf"
      kind="product"
      onUpdate={() => {}}
      showToast={() => {}}
      onShowDetail={() => {}}
      {...props}
    />,
  );
  return fetchMock;
}

afterEach(() => cleanup());

describe("the Communities tab", () => {
  it("reads the product's overview and lists the owning community first", async () => {
    const fetchMock = renderView({ viewerRole: "owner", money: { currency: "EUR" }, listings: [row(), OWN] });
    await screen.findByText("PBN");
    expect(fetchMock).toHaveBeenCalledWith("http://api.test/api/products/p1/overview", expect.anything());
    const names = screen.getAllByRole("row").slice(1).map((r) => r.querySelector("b")?.textContent);
    expect(names.slice(0, 2)).toEqual(["Surf Club", "PBN"]);
    expect(screen.getByText("Owner")).toBeInTheDocument();
  });

  it("titles the table for a product, with Sales", async () => {
    renderView({ listings: [row()] });
    await screen.findByText("PBN");
    expect(screen.getByRole("heading", { name: "Communities selling this product" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Sales" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Sign-ups" })).not.toBeInTheDocument();
  });

  it("titles it for a course, with Students", async () => {
    renderView({ listings: [row()] }, { kind: "course" });
    await screen.findByText("PBN");
    expect(screen.getByRole("heading", { name: "Communities selling this course" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Students" })).toBeInTheDocument();
  });

  it("shows each community's rate and gross share, none for the owner", async () => {
    renderView({ listings: [row(), OWN] });
    await screen.findByText("PBN");
    expect(screen.getByText("8%")).toBeInTheDocument();
    // 8% of 400.
    expect(screen.getAllByText("€32").length).toBeGreaterThan(0);
    expect(screen.getAllByText("None").length).toBeGreaterThanOrEqual(2);
  });

  it("totals two or more communities", async () => {
    renderView({ listings: [row(), OWN] });
    await screen.findByText("All communities");
  });

  it("leaves out requests and declined listings", async () => {
    renderView({ listings: [row(), row({ listingId: "l2", communityName: "Waiting Co", status: "PENDING" }), row({ listingId: "l3", communityName: "Gone Co", status: "REJECTED" })] });
    await screen.findByText("PBN");
    expect(screen.queryByText("Waiting Co")).not.toBeInTheDocument();
    expect(screen.queryByText("Gone Co")).not.toBeInTheDocument();
  });

  it("says no community sells it yet", async () => {
    renderView({ listings: [] });
    await screen.findByText("No community sells this product yet.");
  });

  it("says the numbers could not be loaded on a failed read", async () => {
    renderView({}, {}, 500);
    await screen.findByRole("alert");
  });

  it("tells a carrier it sees only its own row, and offers no listing manager", async () => {
    renderView({ viewerRole: "carrier", listings: [row()] });
    await screen.findByText("You see only your community's row. Each community's terms are private.");
    expect(screen.queryByRole("button", { name: "Add a community or review requests" })).not.toBeInTheDocument();
  });

  it("folds the listing manager under the table for the owner", async () => {
    renderView({ viewerRole: "owner", listings: [row()] });
    const more = await screen.findByRole("button", { name: "Add a community or review requests" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    // Opening it mounts the manager, which reads its own endpoints: stub them.
    mockFetch([{ url: /.*/, body: [] }]);
    fireEvent.click(more);
    await waitFor(() => expect(screen.getByRole("button", { name: "Hide" })).toHaveAttribute("aria-expanded", "true"));
  });
});

describe("the host's own listing manager", () => {
  it("replaces the package's when the host passes one", async () => {
    renderView({ viewerRole: "owner", listings: [row()] }, { manageSlot: <p>Host listing manager</p> });
    fireEvent.click(await screen.findByRole("button", { name: "Add a community or review requests" }));
    expect(screen.getByText("Host listing manager")).toBeInTheDocument();
  });

  it("is threaded from the page's communitiesSlot", () => {
    const src = readFileSync(resolve(__dirname, "../page/ProductManagePage.tsx"), "utf8");
    expect(src).toContain("manageSlot={communitiesSlot}");
  });
});

describe("the helpers", () => {
  it("prefer the backend's share, else the gross at the rate", () => {
    expect(productGrossShareOf(row({ communityGrossShare: 12 }) as any)).toBe(12);
    expect(productGrossShareOf(row() as any)).toBe(32);
    expect(productGrossShareOf(row({ commissionRate: null }) as any)).toBeNull();
  });

  it("sort the owner first, then by when each was listed", () => {
    const a = row({ listingId: "a", communityId: "x", approvedAt: "2026-10-01T00:00:00Z" });
    const b = row({ listingId: "b", communityId: "y", approvedAt: "2026-09-01T00:00:00Z" });
    expect(productCommunityRows([a, OWN, b] as any, "c-own").map((r) => r.listingId)).toEqual(["l-own", "b", "a"]);
  });
});

describe("the page", () => {
  it("offers Communities second, to everyone who may open the page", () => {
    const views = visibleProductViews({ product: { ownerId: "u1" }, viewerUserId: "u2" });
    expect(views.slice(0, 3)).toEqual(["overview", "communities", "details"]);
  });

  it("opens an old ?view=listings link on Communities", () => {
    const src = readFileSync(resolve(__dirname, "../page/ProductManagePage.tsx"), "utf8");
    expect(src).toContain('const wanted: ProductViewKey = view === "listings" ? "communities" : view;');
    expect(src).toContain("<CommunitiesView");
  });
});
