/**
 * T-376 (2026-11-22), carried into the shared drawer (T-444): a collaborator
 * may edit a community-owned product, but who can see it, who can buy it, the
 * landing page and after checkout stay with a MARKETPLACE_CREATE leader of the
 * owning community. The read says so in `viewerCanConfigureAccess` (and, on an
 * older payload, `viewerCanConfigureCommunity`); an explicit false shows those
 * rows locked with one line on who can change them, instead of editors whose
 * save would 403. Absent keeps them editable.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ProductSettingsDrawer } from "../page/ProductSettingsDrawer";

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch([{ method: "GET", url: /.*/, body: {} }]);
});

const product = (over: Record<string, unknown> = {}) => ({
  id: "p1", communityId: "c1", viewability: "PUBLIC", accessibility: "PUBLIC",
  externalDetailUrl: null, price: 1000, ...over,
});
function drawer(p: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return renderWithConfig(
    <ProductSettingsDrawer product={p} communityTag="fsc" productId="p1" isOpen
      onClose={vi.fn()} onSaved={vi.fn()} showToast={vi.fn()} {...extra} />,
  );
}
const NOTE = "Only community leaders with marketplace permissions can change these.";

describe("a collaborator who is not a community leader", () => {
  it("sees the community settings locked, with who can change them", () => {
    drawer(product({ viewerCanConfigureCommunity: false }));
    expect(screen.getAllByTestId("settings-group-locked-note")[0]).toHaveTextContent(NOTE);
    for (const label of ["Visibility", "Access", "Landing page", "After checkout"]) {
      const row = screen.getByText(label).closest("[data-locked]");
      expect(row, label).not.toBeNull();
    }
  });

  it("cannot open their editors", async () => {
    drawer(product({ viewerCanConfigureCommunity: false }));
    await userEvent.click(screen.getByText("Visibility"));
    await new Promise((r) => setTimeout(r, 450));
    expect(screen.queryByText("Who can see this")).toBeNull();
  });

  it("sees After checkout locked even when the consumer hides it", () => {
    drawer(product({ viewerCanConfigureCommunity: false }), { hideAfterCheckout: true });
    expect(screen.getByText("After checkout").closest("[data-locked]")).not.toBeNull();
  });
});

describe("a leader, or a payload that never said", () => {
  it("explicit true: editable, no note", () => {
    drawer(product({ viewerCanConfigureCommunity: true }));
    expect(screen.queryByTestId("settings-group-locked-note")).toBeNull();
    expect(screen.getByText("Visibility").closest("button")).not.toBeNull();
  });
  it("absent: editable", () => {
    drawer(product());
    expect(screen.queryByTestId("settings-group-locked-note")).toBeNull();
    expect(screen.getByText("Visibility").closest("button")).not.toBeNull();
  });
});

describe("a member's own product", () => {
  it("is never locked by the community flag, and carries no leader note", () => {
    // viewerCanConfigureCommunity is false on every member product: there is
    // no owning community. It must not lock the seller out of their own rows.
    drawer(product({ communityId: null, viewerCanConfigureCommunity: false }));
    expect(screen.getByText("Visibility").closest("button")).not.toBeNull();
    expect(screen.queryByTestId("settings-group-locked-note")).toBeNull();
  });
});
