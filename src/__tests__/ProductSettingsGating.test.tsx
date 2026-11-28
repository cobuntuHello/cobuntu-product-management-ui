import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { OverviewActionCards } from "../page/sections/OverviewActionCards";
import { ProductSettingsDrawer } from "../page/ProductSettingsDrawer";
import { ListingsSection } from "../page/sections/ListingsSection";

/**
 * The Settings action is on every product and course (T-444).
 *
 * It used to be hidden on a member's own product, because every setting
 * behind it was a community's and the server refused them there. Since T-444
 * step 2 the drawer has rows for both ownership kinds (who can find it, the
 * landing page, after checkout, approval, refund policy), so the action shows
 * for anyone who may manage the item. `canConfigureSettings` is deprecated and
 * ignored, so a host that still passes false cannot hide it again.
 *
 * The drawer's own rows are pinned in ProductSettingsDrawer.test.tsx.
 */

const actions = {
  onShare: vi.fn(),
  onEdit: vi.fn(),
  onSettings: vi.fn(),
  onDelete: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch([{ method: "GET", url: /.*/, body: {} }]);
});

describe("OverviewActionCards: the Settings action", () => {
  it("shows Settings", () => {
    renderWithConfig(<OverviewActionCards isSellable {...actions} />);
    expect(screen.getByText("Settings")).toBeInTheDocument();
  });

  it("still shows it when an older host passes canConfigureSettings={false}", () => {
    renderWithConfig(<OverviewActionCards isSellable canConfigureSettings={false} {...actions} />);
    const settings = screen.getByText("Settings").closest("button")!;
    expect(settings).not.toBeDisabled();
  });

  it("keeps the other actions", () => {
    renderWithConfig(<OverviewActionCards isSellable {...actions} />);
    expect(screen.getByText("Share Product")).toBeInTheDocument();
    expect(screen.getByText("Delete Product")).toBeInTheDocument();
  });

  it("opens the drawer when clicked", async () => {
    renderWithConfig(<OverviewActionCards isSellable {...actions} />);
    await userEvent.click(screen.getByText("Settings"));
    expect(actions.onSettings).toHaveBeenCalled();
  });
});

/**
 * Listings is a TAB, not a drawer.
 *
 * The section predates the tabbed page and was built as a slide-over. Mounted
 * as the tab's content it portalled itself over the page, so the panel behind
 * it was empty and the tab read as broken.
 */
describe("ListingsSection — inline mode", () => {
  // The file-level mock answers every GET with {}; this section fetches a
  // LIST, so it needs an array or it throws before it can render.
  beforeEach(() => {
    mockFetch([
      { method: "GET", url: /\/listings\/product\//, body: [] },
      { method: "GET", url: /.*/, body: {} },
    ]);
  });

  it("does NOT portal or dim the page when inline", async () => {
    const { container } = renderWithConfig(
      <ListingsSection
        productId="p1"
        communityTag="avepark"
        inline
        isOpen
        onClose={vi.fn()}
        onShowDetail={vi.fn()}
        onListingsChange={vi.fn()}
        showToast={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByText("Listings")).toBeInTheDocument());
    // Rendered in place, not into document.body.
    expect(container.textContent).toContain("Listings");
    expect(container.querySelector(".fixed.inset-0")).toBeNull();
    expect(container.querySelector(".bg-black\\/50")).toBeNull();
  });

  it("drops the close button, which has no meaning in a tab", async () => {
    renderWithConfig(
      <ListingsSection
        productId="p1" communityTag="avepark" inline isOpen
        onClose={vi.fn()} onShowDetail={vi.fn()} onListingsChange={vi.fn()} showToast={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByText("Listings")).toBeInTheDocument());
    expect(screen.queryByLabelText(/close/i)).not.toBeInTheDocument();
  });

  it("still slides over when NOT inline", async () => {
    // The drawer is still used elsewhere; inline must be additive.
    const { baseElement } = renderWithConfig(
      <ListingsSection
        productId="p1" communityTag="avepark" isOpen
        onClose={vi.fn()} onShowDetail={vi.fn()} onListingsChange={vi.fn()} showToast={vi.fn()}
      />,
    );
    await waitFor(() => expect(baseElement.querySelector(".fixed.inset-0")).toBeTruthy());
  });
});

describe("the drawer summaries are tier-aware", () => {
  /*
   * "Members only" while three of five tiers are excluded describes something
   * that is not true. The summary follows the picker: Everyone / All members /
   * the tier names.
   */
  const TIERS = [{ id: "t1", name: "Founding" }, { id: "t2", name: "Alumni" }];

  const openDrawer = (extra: Record<string, unknown> = {}) =>
    renderWithConfig(
      <ProductSettingsDrawer
        product={{ id: "p1", communityId: "c1", viewability: "MEMBERS_ONLY", accessibility: "PUBLIC" }}
        communityTag="acme"
        productId="p1"
        isOpen
        onClose={vi.fn()}
        onSaved={vi.fn()}
        showToast={vi.fn()}
        membershipTiers={TIERS}
        {...extra}
      />,
    );

  it("says All members when MEMBERS_ONLY has no tier grants", () => {
    // The no-backfill rule surfacing in the summary.
    openDrawer();
    expect(screen.getByText("All members")).toBeInTheDocument();
  });

  it("names the tier when only one is granted", () => {
    openDrawer({ viewTierIds: ["t1"] });
    expect(screen.getByText("Founding")).toBeInTheDocument();
  });

  it("says Everyone for a PUBLIC axis", () => {
    openDrawer();
    expect(screen.getByText("Everyone")).toBeInTheDocument();
  });
});
