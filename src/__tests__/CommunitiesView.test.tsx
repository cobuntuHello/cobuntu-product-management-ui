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
    const names = screen.getAllByRole("listitem").map((r) => r.querySelector("b")?.textContent);
    expect(names.slice(0, 2)).toEqual(["Surf Club", "PBN"]);
    expect(screen.getByText("Owns it, no commission")).toBeInTheDocument();
  });

  it("heads it Communities, where a product is sold, with sales", async () => {
    renderView({ listings: [row()] });
    await screen.findByText("PBN");
    expect(screen.getByRole("heading", { name: "Communities" })).toBeInTheDocument();
    expect(screen.getByText("Where this product is sold.")).toBeInTheDocument();
    expect(screen.getByText("sales")).toBeInTheDocument();
    expect(screen.queryByText("sign-ups")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader")).not.toBeInTheDocument();
  });

  it("reads students for a course", async () => {
    renderView({ listings: [row()] }, { kind: "course" });
    await screen.findByText("PBN");
    expect(screen.getByText("Where this course is sold.")).toBeInTheDocument();
    expect(screen.getByText("students")).toBeInTheDocument();
  });

  it("leads each row with conversion: sales over views from that community", async () => {
    renderView({ listings: [row(), row({ listingId: "l-x", communityId: "c-x", communityName: "Nobody Looked", views: 0, sold: 0 })] });
    const pbn = (await screen.findByText("PBN")).closest("[role=listitem]") as HTMLElement;
    // 4 sales of 120 views.
    expect(pbn.querySelector("[data-testid=community-conversion]")).toHaveTextContent("3.3%conversion");
    const none = screen.getByText("Nobody Looked").closest("[role=listitem]") as HTMLElement;
    expect(none.querySelector("[data-testid=community-conversion]")).toHaveTextContent("—conversion");
  });

  it("says each community's rate and what it earned so far, nothing for the owner", async () => {
    renderView({ listings: [row(), OWN] });
    // 8% of 400.
    expect(await screen.findByText("Sells it at 8% · €32 so far")).toBeInTheDocument();
    expect(screen.queryByText("None")).not.toBeInTheDocument();
    expect(screen.queryByText("All communities")).not.toBeInTheDocument();
    expect(screen.getByText("Each community sees only its own row and terms.")).toBeInTheDocument();
  });

  it("leaves out requests and declined listings from the rows", async () => {
    renderView({ listings: [row(), row({ listingId: "l2", communityName: "Waiting Co", status: "PENDING" }), row({ listingId: "l3", communityName: "Gone Co", status: "REVOKED" })] });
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

  it("tells a carrier it sees only its own row", async () => {
    renderView({ viewerRole: "carrier", listings: [row()] });
    await screen.findByText("You see only your community's row. Each community's terms are private.");
  });

  it("has no Add a community button, whatever the host passes", async () => {
    renderView({ viewerRole: "owner", listings: [row()] }, { manageSlot: <p>Host listing manager</p> });
    await screen.findByText("PBN");
    expect(screen.queryByRole("button", { name: /add a community/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Host listing manager")).not.toBeInTheDocument();
  });

  it("opens each row's listing page when the host names one", async () => {
    const navigate = vi.fn();
    renderView({ listings: [row()] }, { links: { listingHref: (id) => `/marketplace/sku/manage/listing/${id}`, navigate } });
    const link = (await screen.findByText("PBN")).closest("a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/marketplace/sku/manage/listing/l-pbn");
    expect(link).toHaveTextContent("Manage listing");
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith("/marketplace/sku/manage/listing/l-pbn");
  });

  it("is announced as a link, inside its list item (not a list item instead of a link)", async () => {
    renderView({ listings: [row()] }, { links: { listingHref: (id) => `/marketplace/sku/manage/listing/${id}`, navigate: vi.fn() } });
    const link = await screen.findByRole("link", { name: /PBN/ });
    expect(link.closest("[role=listitem]")).not.toBeNull();
    expect(link.getAttribute("role")).toBeNull();
  });
});

describe("list it here", () => {
  const fsc = { tag: "fsc", name: "Finance Social Club", iconUrl: null };
  const transport = () => ({
    packages: vi.fn().mockResolvedValue([]),
    categories: vi.fn().mockResolvedValue([]),
    request: vi.fn().mockResolvedValue({ ok: true, listingId: "l-new" }),
    selfList: vi.fn().mockResolvedValue({ ok: true, listingId: "l-new" }),
  });
  const listHere = (over: Record<string, unknown> = {}) => ({ community: fsc, canSelfList: false, transport: transport(), viewUrl: "https://app.test/marketplace/p1", ...over });
  const links = { listingHref: (id: string) => `/marketplace/p1/manage/listing/${id}`, navigate: vi.fn() };

  it("offers the card for the community you are on, the others under Also sold by", async () => {
    renderView({ viewerRole: "owner", listings: [row()] }, { listHere: listHere() });
    expect(await screen.findByText("Not sold in Finance Social Club yet")).toBeInTheDocument();
    expect(screen.getByText("Also sold by")).toBeInTheDocument();
  });

  it("opens the listing steps and asks for the course", async () => {
    const tr = transport();
    renderView({ viewerRole: "owner", listings: [] }, { kind: "course", listHere: listHere({ transport: tr }) });
    fireEvent.click(await screen.findByRole("button", { name: /Ask to list it here/ }));
    expect(await screen.findByTestId("list-here-flow")).toBeInTheDocument();
    const ask = await screen.findByRole("button", { name: "Request listing" });
    await waitFor(() => expect(ask).not.toBeDisabled());
    fireEvent.click(ask);
    await waitFor(() => expect(tr.request).toHaveBeenCalledWith({ packageId: null, categoryId: null }));
  });

  it("after asking, the whole row opens Manage listing", async () => {
    renderView(
      { viewerRole: "owner", listings: [row({ listingId: "l-fsc", communityId: "c-fsc", communityName: "Finance Social Club", communityTag: "fsc", status: "PENDING", approvedAt: null, requestedAt: "2026-12-11T10:00:00Z" })] },
      { listHere: listHere(), links },
    );
    const status = await screen.findByTestId("list-here-status");
    expect(status.querySelector("a")?.getAttribute("href")).toBe("/marketplace/p1/manage/listing/l-fsc");
    expect(status).toHaveTextContent("Manage listing");
    expect(screen.queryByRole("button", { name: /Ask to list it here/ })).not.toBeInTheDocument();
  });

  it("offers nothing to a read-only viewer or a carrier", async () => {
    renderView({ viewerRole: "owner", listings: [] }, { listHere: listHere(), canEdit: false });
    await screen.findByText("No community sells this product yet.");
    expect(screen.queryByTestId("list-here-card")).not.toBeInTheDocument();
    cleanup();
    renderView({ viewerRole: "carrier", listings: [row()] }, { listHere: listHere() });
    await screen.findByText("PBN");
    expect(screen.queryByTestId("list-here-card")).not.toBeInTheDocument();
  });
});

describe("the page threads it", () => {
  it("passes the links, the list-it-here config and canEdit to the tab", () => {
    const src = readFileSync(resolve(__dirname, "../page/ProductManagePage.tsx"), "utf8");
    expect(src).toContain("links: communitiesLinks");
    expect(src).toContain("listHere: communitiesListHere");
    expect(src).toContain("canEdit={canEdit}");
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

describe("Pause listings (T-517)", () => {
  it("is offered and opens a confirmation naming the listings on sale", async () => {
    renderView({ viewerRole: "owner", listings: [OWN, row(), row({ listingId: "l-x", communityId: "c-x", communityName: "Paused Place", status: "PAUSED" })] });
    const button = (await screen.findByTestId("pause-listings")) as HTMLButtonElement;
    expect(button.textContent).toBe("Pause listings");
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Pauses all 2 listings");
    expect(dialog.textContent).toContain("Buyers keep what they bought");
    expect(dialog.textContent).not.toContain("Paused Place");
  });

  it("says students keep their access on a course", async () => {
    renderView({ viewerRole: "owner", listings: [OWN] }, { kind: "course" });
    fireEvent.click(await screen.findByTestId("pause-listings"));
    expect((await screen.findByRole("dialog")).textContent).toContain("Students keep their access");
  });

  it("is disabled when nothing is on sale", async () => {
    renderView({ viewerRole: "owner", listings: [{ ...OWN, status: "PAUSED" }] });
    const button = (await screen.findByTestId("pause-listings")) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("No listing is on sale");
  });

  it("is not offered to a community that only carries it", async () => {
    renderView({ viewerRole: "carrier", listings: [row()] });
    await screen.findByText("PBN");
    expect(screen.queryByTestId("pause-listings")).toBeNull();
  });

  it("posts pause-all and reloads", async () => {
    const showToast = vi.fn();
    const onUpdate = vi.fn();
    const fetchMock = mockFetch([
      { method: "POST", url: /\/api\/listings\/product\/p1\/pause-all$/, body: { paused: ["l-own", "l-pbn"], failed: [] } },
      { url: /\/api\/products\/p1\/overview$/, body: { viewerRole: "owner", listings: [OWN, row()] } },
    ]);
    renderWithConfig(
      <CommunitiesView product={{ id: "p1", communityId: "c-own" }} productId="p1" communityTag="surf" kind="product" onUpdate={onUpdate} showToast={showToast} />,
    );
    fireEvent.click(await screen.findByTestId("pause-listings"));
    const dialog = await screen.findByRole("dialog");
    const confirm = Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Pause listings")!;
    fireEvent.click(confirm);
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("2 listings paused"));
    expect(fetchMock.mock.calls.some(([u, init]: any[]) => /pause-all$/.test(String(u)) && init?.method === "POST")).toBe(true);
    expect(onUpdate).toHaveBeenCalled();
  });
});
