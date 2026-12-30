/**
 * Products and courses /manage in the event /manage page's design (Dec 2026):
 * the quick actions as event-style tiles, the tab strip's pill, and the
 * read-only explanation as the header's "Your access" card.
 */
import type { ComponentProps } from "react";
import { lightLook } from "@cobuntu/management-ui-shared";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OverviewActionCards, QUICK_ACTIONS_CSS } from "../page/sections/OverviewActionCards";
import { ProductSectionsNav } from "../page/ProductSectionsNav";
import { readOnlyAccessCopy } from "../page/ProductManagePage";
import { getProductT } from "../i18n/productCopy";
import { ProductManageHeader } from "../page/ProductManageHeader";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function cards(over: Partial<ComponentProps<typeof OverviewActionCards>> = {}) {
  const props = { isSellable: true, onShare: vi.fn(), onSettings: vi.fn(), onDelete: vi.fn(), ...over };
  render(<OverviewActionCards {...props} />);
  return props;
}

describe("quick actions, as the event page draws them", () => {
  // T-502: three tiles that grew to fill the row read as a fixed column grid.
  it("sizes every tile to its label and never grows it", () => {
    expect(QUICK_ACTIONS_CSS).toMatch(/\.pmui-qa-tile\{flex:0 0 auto;/);
    expect(QUICK_ACTIONS_CSS).toMatch(/\.pmui-qa-tile\{[^}]*white-space:nowrap/);
    expect(QUICK_ACTIONS_CSS).not.toMatch(/\.pmui-qa-tile\{flex:1/);
  });

  it("are the product's own three actions, as tiles in Share, Settings and Delete's tones", () => {
    const { container } = render(<OverviewActionCards isSellable onShare={vi.fn()} onSettings={vi.fn()} onDelete={vi.fn()} />);
    const tiles = Array.from(container.querySelectorAll<HTMLButtonElement>("button.pmui-qa-tile"));
    expect(tiles.map((t) => t.dataset.action)).toEqual(["share", "settings", "delete"]);
    // Tone variables stay on the tile (the dialog badge reads them).
    expect(lightLook(tiles[0].style.getPropertyValue("--act-fg"))).toBe("#2563c9");
    expect(tiles[2].className).toContain("pmui-qa-del");
    expect(container.querySelector("nav.pmui-qa")?.getAttribute("aria-label")).toBe("Actions");
  });

  it("keep their behaviour: each opens its own flow", () => {
    const p = cards();
    fireEvent.click(screen.getByRole("button", { name: /Share Product/ }));
    fireEvent.click(screen.getByRole("button", { name: /Settings/ }));
    fireEvent.click(screen.getByRole("button", { name: /Delete Product/ }));
    expect(p.onShare).toHaveBeenCalledTimes(1);
    expect(p.onSettings).toHaveBeenCalledTimes(1);
    expect(p.onDelete).toHaveBeenCalledTimes(1);
  });

  it("keep their gates: nothing to share while unsellable; read-only disables Settings and Delete", () => {
    cards({ isSellable: false, readOnly: true });
    expect((screen.getByRole("button", { name: /Share Product/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Settings/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Delete Product/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Delete stays the Owner's alone", () => {
    cards({ canDelete: false });
    expect((screen.getByRole("button", { name: /Delete Product/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Settings/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("the tab strip, as the event page draws it", () => {
  it("marks the active tab as the current page, an ink underline", () => {
    render(<ProductSectionsNav activeView="pricing" onViewChange={() => {}} />);
    const active = screen.getByRole("button", { name: "Pricing" });
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(lightLook(active.className)).toContain("shadow-[inset_0_-2px_0_#151515]");
    expect(screen.getByRole("button", { name: "Overview" }).className).not.toContain("shadow-[inset");
    expect(screen.getByRole("button", { name: "Overview" }).getAttribute("aria-current")).toBeNull();
  });
});

describe("the read-only explanation as the Your access card", () => {
  const tp = getProductT("marketplaceUi.productUi");

  it("a carried product names its seller and where it is changed", () => {
    const copy = readOnlyAccessCopy({ owner: { name: "Thiago Vieira" } }, "pbn", tp);
    expect(copy.title).toBe("Thiago Vieira sells this");
    expect(copy.body).toContain("ask Thiago in the listing conversation");
  });

  it("a product this community owns says so, without a person to ask", () => {
    const copy = readOnlyAccessCopy(
      { creator: { isCommunity: true, communityTag: "metodosemillas", name: "Método Semillas" } },
      "metodosemillas",
      tp,
    );
    expect(copy.title).toBe("Método Semillas owns this product");
    expect(copy.body).toContain("Only the people on its team can change it");
  });

  it("reads without a seller name", () => {
    const copy = readOnlyAccessCopy({}, undefined, tp);
    expect(copy.title).toBe("This product belongs to its seller");
    expect(copy.body).toContain("ask the seller in the listing conversation");
  });
});

describe("the header's app slots", () => {
  const base = {
    breadcrumbs: [{ label: "Marketplace", onClick: () => {} }, { label: "Kiln" }],
    title: "Kiln",
    onBack: () => {},
    backLabel: "Back",
    previewLabel: "Preview",
  };

  it("draws no Preview without onPreview (a product with no page to open)", () => {
    render(<ProductManageHeader {...base} />);
    expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
  });

  it("draws the app's own buttons on the breadcrumb row, before Preview", () => {
    render(<ProductManageHeader {...base} onPreview={() => {}} actions={<button className="pmui-hd-btn">Manage listing</button>} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names.indexOf("Manage listing")).toBeLessThan(names.indexOf("Preview"));
  });
});

describe("the quick actions sit under the header on every tab, as on the event page", () => {
  const page = readFileSync(resolve(__dirname, "../page/ProductManagePage.tsx"), "utf8");
  const details = readFileSync(resolve(__dirname, "../page/views/DetailsView.tsx"), "utf8");
  const body = page.slice(page.indexOf("<ManageAccessProvider canEdit"));

  it("renders them between the header and the tabs, outside the per-tab switch", () => {
    const actions = body.indexOf("<ManageQuickActions");
    expect(actions).toBeGreaterThan(body.indexOf("<ProductManageHeader"));
    expect(actions).toBeLessThan(body.indexOf("<ProductSectionsNav"));
    expect(page.indexOf("<ManageQuickActions")).toBeGreaterThan(page.indexOf("switch (active)"));
    expect(body).toContain("<ManageQuickActions");
  });

  it("the Details tab no longer draws a second set", () => {
    expect(details).not.toContain("<OverviewActionCards");
    expect(details).not.toContain('modal === "share"');
    expect(details).not.toContain("<ProductSettingsDrawer");
  });
});
