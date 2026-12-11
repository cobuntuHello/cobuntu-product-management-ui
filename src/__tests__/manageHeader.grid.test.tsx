/**
 * The product and course /manage header, Dec 2026, in step with the event page:
 * no community's colour, the state and kind over a large title, price and
 * category on the owner line, and the access grid (You / You can / Listed on)
 * under it. productManageAccess decides the viewer's case; the shared
 * ManageAccessGrid words it.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { productManageAccess, productManageFacts, productManageState } from "../page/manageAccess";
import { ProductManageHeader } from "../page/ProductManageHeader";

const MS = { id: "c-ms", name: "Método Semillas", communityTag: "ms" };
const LB = { id: "c-lb", name: "Lisbon Builders", communityTag: "lb" };
const listing = (c: typeof MS, status = "ACTIVE") => ({ communityId: c.id, status, community: c });

const owned = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  communityId: MS.id,
  creator: { ...MS, isCommunity: true },
  collaborators: [{ userId: "u-col", role: "COLLABORATOR" }],
  listings: [listing(MS), listing(LB, "PENDING")],
  ...over,
});
const members = (over: Record<string, unknown> = {}) => ({
  id: "p2",
  communityId: null,
  ownerId: "u-maria",
  owner: { id: "u-maria", name: "Maria Silva" },
  collaborators: [{ userId: "u-maria", role: "OWNER" }, { userId: "u-col", role: "COLLABORATOR" }],
  listings: [listing(LB), listing(MS, "REJECTED")],
  ...over,
});
const viewer = (uid: string, led: string[] = [], communityTag = "ms") => ({ viewerUserId: uid, leads: (t: string) => led.includes(t), communityTag });
const access = (p: any, v: any, canEdit = true, more: Record<string, unknown> = {}) =>
  productManageAccess(p, { kind: "product", viewer: v, canEdit, ...more });

describe("productManageAccess", () => {
  it("the seller of a member's product owns it", () => {
    const a = access(members(), viewer("u-maria", [], "lb"));
    expect(a.role).toBe("owner");
    expect(a.owner).toEqual({ kind: "person", name: "Maria Silva" });
  });

  it("another seller is a collaborator", () => {
    expect(access(members(), viewer("u-col", [], "lb")).role).toBe("collaborator");
  });

  it("a leader of the owning community runs it as a leader; a seller row is the second role", () => {
    const a = access(owned({ collaborators: [{ userId: "u-lead", role: "COLLABORATOR" }] }), viewer("u-lead", ["ms"]));
    expect([a.role, a.alsoHost]).toEqual(["leaderHosting", true]);
    expect(a.owner).toEqual({ kind: "community", name: "Método Semillas" });
  });

  it("a leader of the owning community who may not edit it is a leader without permission", () => {
    expect(access(owned({ viewerCanEdit: false }), viewer("u-lead", ["ms"]), false).role).toBe("leaderNoPermission");
  });

  it("a leader of a carrying community reviews it for that community", () => {
    const a = access(members(), viewer("u-lb", ["lb"], "lb"), false);
    expect([a.role, a.listsIn]).toEqual(["leaderReviewing", "Lisbon Builders"]);
  });

  it("a collaborator who also leads a carrying community lists it there too", () => {
    expect(access(owned(), viewer("u-col", ["lb"], "lb")).listsIn).toBe("Lisbon Builders");
  });

  it("forceModerator alone (the admin sets it for every leader) never makes someone Support", () => {
    expect(access(members(), viewer("u-admin", [], "zz"), false, { forceModerator: true }).role).toBeNull();
  });

  it("staff with no role are Support", () => {
    expect(access(members(), { ...viewer("u-staff", [], "zz"), isSupport: true }, false, { forceModerator: true }).role).toBe("support");
  });

  it("without a viewer, the backend's viewerRole still names the seller", () => {
    expect(productManageAccess(members({ viewerRole: "OWNER" }), { kind: "course", canEdit: true }).role).toBe("owner");
    expect(productManageAccess(members({ viewerRole: "COLLABORATOR" }), { kind: "course", canEdit: true }).role).toBe("collaborator");
  });

  it("lists live and waiting listings, never rejected ones, and keeps the kind", () => {
    const a = productManageAccess(owned(), { kind: "course", viewer: viewer("x"), canEdit: false });
    expect(a.kind).toBe("course");
    expect(a.listings).toEqual([{ name: "Método Semillas", waiting: false }, { name: "Lisbon Builders", waiting: true }]);
    expect(productManageAccess(members(), { kind: "product", viewer: viewer("x"), canEdit: false }).listings).toEqual([{ name: "Lisbon Builders", waiting: false }]);
  });
});

describe("productManageFacts", () => {
  const tp = (k: string, v?: Record<string, string | number>) => (k.endsWith("free") ? "Free" : `From ${v?.price}`);
  it("its own price, else the lowest paid tier, else €0.00 (never Free); and the category when there is one", () => {
    expect(productManageFacts({ price: 2000, currency: "EUR", category: { name: "Courses and programmes" } }, tp)).toEqual([
      { icon: "price", label: "€20.00" },
      { icon: "category", label: "Courses and programmes" },
    ]);
    expect(productManageFacts({ price: 0, tiers: [{ price: 1500 }, { price: 900 }, { price: 0 }] }, tp)[0].label).toBe("From €9.00");
    expect(productManageFacts({ price: null }, tp)).toEqual([{ icon: "price", label: "€0.00" }]);
    expect(productManageFacts({ price: 0, currency: "USD" }, tp)[0].label).toBe("US$0.00");
    // The subcategory is the category tile's second line, never joined by a dot.
    expect(productManageFacts({ price: null, category: { name: "Learning" }, subCategory: { name: "Finance" } }, tp)[1])
      .toEqual({ icon: "category", label: "Learning", sub: "Finance" });
    expect(productManageFacts({ price: null, subCategory: { name: "Finance" } }, tp)[1]).toEqual({ icon: "category", label: "Finance" });
  });
});

describe("ProductManageHeader with the grid", () => {
  const props = {
    breadcrumbs: [{ label: "Marketplace", onClick: vi.fn() }, { label: "De Talento a Negocio" }],
    title: "De Talento a Negocio",
    onBack: vi.fn(),
    backLabel: "Back",
    onPreview: vi.fn(),
    previewLabel: "Preview",
  };

  it("draws state, kind, title, facts and the grid, and no Your access card", () => {
    render(
      <ProductManageHeader
        {...props}
        kind="course"
        state="live"
        facts={[{ icon: "price", label: "€0.00" }, { icon: "category", label: "Courses and programmes" }]}
        relationship="You manage this as a community leader"
        accessGrid={{ kind: "course", role: "leaderHosting", owner: { kind: "community", name: "Método Semillas" }, canEdit: true, listings: [{ name: "Método Semillas" }] }}
      />,
    );
    expect(screen.getByTestId("header-state").textContent).toBe("Active");
    expect(screen.getByRole("img", { name: "Course" })).toBe(screen.getByTestId("header-badge"));
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("pmui-hd-title");
    expect(screen.getByTestId("header-fact-price").textContent).toContain("€0.00");
    expect(screen.getByTestId("header-fact-category").textContent).toContain("Courses and programmes");
    expect(screen.getByTestId("manage-access-can").textContent).toContain("Edit everything");
    expect(screen.getByTestId("manage-access-can").textContent).toContain("Payouts go to Método Semillas");
    expect(screen.queryByTestId("header-access")).toBeNull();
  });

  it("shows owner, price and category as tiles, with no separators to strand on a phone", () => {
    const { container } = render(
      <ProductManageHeader
        {...props}
        kind="product"
        owner={{ kind: "community", id: "c1", name: "Finance Social Club", communityTag: "fsc", iconUrl: "https://cdn.example/fsc.png" }}
        facts={[{ icon: "price", label: "€20.00" }, { icon: "category", label: "Learning", sub: "Finance" }]}
      />,
    );
    const owner = screen.getByTestId("manage-owner-line");
    expect(owner.textContent).toBe("Finance Social ClubCommunity-owned");
    const mark = owner.querySelector("img[data-owner-mark='community']") as HTMLElement;
    expect(mark.style.width).toBe("44px");
    expect(mark.className).not.toContain("ring-");
    expect(screen.getByTestId("header-fact-price").textContent).toBe("€20.00");
    expect(screen.getByTestId("header-fact-category").textContent).toBe("LearningFinance");
    expect(container.querySelector("h1")!.parentElement!.textContent).not.toMatch(/[·|]/);
  });

  it("leaves the grid out when the page draws it on the Overview, and draws no Your access card either", () => {
    render(
      <ProductManageHeader
        {...props}
        kind="course"
        state="live"
        relationship="You manage this as a community leader"
        accessGridOnOverview
        accessGrid={{ kind: "course", role: "leaderHosting", owner: { kind: "community", name: "Método Semillas" }, canEdit: true, listings: [{ name: "Método Semillas" }] }}
      />,
    );
    expect(screen.queryByTestId("manage-access")).toBeNull();
    expect(screen.queryByTestId("header-access")).toBeNull();
  });

  it("draws the kind badge two rows tall from 768px, tinted in the community's colour (Dec 2026)", () => {
    const src = readFileSync(resolve(__dirname, "../page/ProductManageHeader.tsx"), "utf8");
    expect(src).toMatch(/\.pmui-hd-badge\{--pmui-kind:var\(--brand-color,#52525b\)/);
    expect(src).toMatch(/@media \(min-width:768px\)\{\.pmui-hd-badge\{width:120px;height:120px/);
  });

  it("words and colours every state: Active green, Draft amber, Unpublished grey", () => {
    const cases: Array<["live" | "draft" | "unpublished", string, string]> = [
      ["live", "Active", "#16a34a"],
      ["draft", "Draft", "#d97706"],
      ["unpublished", "Unpublished", "#a1a1aa"],
    ];
    for (const [state, word, color] of cases) {
      const { unmount } = render(<ProductManageHeader {...props} state={state} />);
      const fact = screen.getByTestId("header-state");
      expect(fact.textContent).toBe(word);
      // A dot in the state's colour, no tile and no icon: a fact, not a button.
      expect((fact.querySelector(".pmui-hd-dot") as HTMLElement).style.getPropertyValue("--pmui-state")).toBe(color);
      expect(fact.querySelector("svg")).toBeNull();
      expect(fact.querySelector(".pmui-hd-tile")).toBeNull();
      unmount();
    }
  });
});

describe("productManageState", () => {
  it("tells an unfinished draft from a finished product nobody lists", () => {
    expect(productManageState({ status: "DRAFT" }, true)).toBe("draft");
    expect(productManageState({ status: "CREATED" }, true)).toBe("live");
    expect(productManageState({ status: "CREATED" }, false)).toBe("unpublished");
    // An older payload with no status keeps the old answer.
    expect(productManageState({}, false)).toBe("draft");
    expect(productManageState({}, true)).toBe("live");
  });
});

describe("the page wiring", () => {
  const page = readFileSync(resolve(__dirname, "../page/ProductManagePage.tsx"), "utf8");
  it("passes no price or category to the header, and the state from productManageState", () => {
    expect(page).toContain("facts={headerProps.facts ?? null}");
    expect(page).toContain("state={headerProps.state ?? productManageState(product, isPublished)}");
  });
  it("fills the grid from canEdit, the same truth the views enforce", () => {
    expect(page).toMatch(/productManageAccess\(product, \{[\s\S]*?canEdit,\s*\}\)/);
  });
  it("the Listed on count opens the Communities tab when the viewer has it", () => {
    expect(page).toContain('allowed.includes("communities") ? () => onViewChange("communities") : undefined');
  });
  it("draws the grid at the top of the Overview tab, not in the header", () => {
    expect(page).toContain("accessGridOnOverview\n");
    expect(page).toMatch(/active === "overview" && accessGrid \? \([\s\S]*?<ManageAccessGrid \{\.\.\.accessGrid\} onOpenListings=\{openListings\} \/>\s*\{content\}/);
  });
});
