import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { CollaboratorsView } from "../page/views/CollaboratorsView";
import { ManageAccessProvider } from "../lib/manageAccess";

/**
 * Collaborators, redesigned to the events Hosts pattern (manage-tabs boards
 * "Hosts" and "Host open v2").
 *
 * What these defend:
 *   1. the standard tab header carries the count and the one action
 *   2. a ROW IS A BUTTON that opens the person in a panel; nothing
 *      destructive sits on the row any more
 *   3. Remove lives at the bottom of the panel and asks first, in place
 *      (never the browser's confirm), with copy that says what it costs:
 *      someone who bought this product KEEPS their purchase
 *   4. Message is the host's: it calls back with the user id, or is absent
 */

const OWNER = { id: "c-own", userId: "u-own", role: "OWNER", user: { id: "u-own", name: "Bea Owner", usertag: "bea" } };
const MATE = { id: "c-2", userId: "u-2", role: "COLLABORATOR", user: { id: "u-2", name: "Ana Mate", usertag: "ana" } };
const BUYER = { id: "c-3", userId: "u-3", role: "COLLABORATOR", hasPurchased: true, user: { id: "u-3", name: "Cy Buyer", usertag: "cy" } };

const product = { id: "p1", ownerId: "u-own", communityId: null };

function renderView(rows: any[], over: Record<string, any> = {}) {
  const { routes, wrapReadOnly, ...props } = over;
  const fn = mockFetch([{ method: "GET", url: /\/collaborators$/, body: rows }, ...(routes || [])]);
  const showToast = vi.fn();
  const view = (
    <CollaboratorsView
      product={product}
      onUpdate={vi.fn()}
      showToast={showToast}
      {...props}
    />
  );
  renderWithConfig(wrapReadOnly ? <ManageAccessProvider canEdit={false}>{view}</ManageAccessProvider> : view);
  return { fn, showToast };
}

/** Open a person's panel by clicking their row. */
async function openRow(name: string) {
  await userEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));
  return screen.findByRole("dialog");
}

const deleted = (fn: ReturnType<typeof vi.fn>) =>
  fn.mock.calls.some((c) => (c[1] as any)?.method === "DELETE");

beforeEach(() => vi.clearAllMocks());

describe("the header", () => {
  it("is the standard tab header: title, count, subtitle and the primary action", async () => {
    renderView([OWNER, MATE]);
    await screen.findByText("Ana Mate");
    const header = screen.getByTestId("manage-section-header");
    expect(within(header).getByText("Collaborators")).toBeInTheDocument();
    expect(within(header).getByText("2")).toBeInTheDocument();
    expect(within(header).getByText("People who can manage this product. Open someone to see what they can do.")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Add collaborator" })).toBeInTheDocument();
    // The old bare input is gone from the page body.
    expect(screen.queryByPlaceholderText("@usertag")).not.toBeInTheDocument();
  });

  it("says course on a course", async () => {
    mockFetch([{ method: "GET", url: /\/collaborators$/, body: [OWNER] }]);
    renderWithConfig(
      <CollaboratorsView product={{ ...product, productType: "COURSE" }} onUpdate={vi.fn()} showToast={vi.fn()} />,
    );
    expect(await screen.findByText("People who can manage this course. Open someone to see what they can do.")).toBeInTheDocument();
  });

  it("hides the action from a moderator", async () => {
    // A moderator reviewing someone else's listing does not rewrite who sells it.
    renderView([OWNER], { canEdit: false });
    await screen.findByText("Bea Owner");
    expect(screen.queryByRole("button", { name: "Add collaborator" })).not.toBeInTheDocument();
  });

  it("hides the action on a read-only page", async () => {
    renderView([OWNER], { wrapReadOnly: true });
    await screen.findByText("Bea Owner");
    expect(screen.queryByRole("button", { name: "Add collaborator" })).not.toBeInTheDocument();
  });
});

describe("the rows", () => {
  it("show the role, and no Remove or Demote on the row", async () => {
    renderView([OWNER, MATE, BUYER]);
    await screen.findByText("Ana Mate");
    // Scoped to the rows: "Collaborator" is also the column header.
    expect(within(screen.getByRole("button", { name: /Bea Owner/ })).getByText("Owner")).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /Ana Mate/ })).getByText("Collaborator")).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /Cy Buyer/ })).getByText("Collaborator")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Demote to buyer")).not.toBeInTheDocument();
    // No kebab either: the row itself is the control.
    expect(screen.queryByLabelText(/more|options/i)).not.toBeInTheDocument();
  });

  it("are buttons, with the handle under the name", async () => {
    renderView([OWNER, MATE]);
    const row = await screen.findByRole("button", { name: /Ana Mate/ });
    expect(within(row).getByText("@ana")).toBeInTheDocument();
  });

  it("mark the viewer's own row", async () => {
    renderView([OWNER, MATE], { currentUserId: "u-2" });
    const row = await screen.findByRole("button", { name: /Ana Mate/ });
    expect(within(row).getByText("· You")).toBeInTheDocument();
  });

  it("show the shared empty state, with the action in the header and not in the card", async () => {
    renderView([]);
    const empty = await screen.findByTestId("manage-empty-state");
    expect(within(empty).getByText("No collaborators yet")).toBeInTheDocument();
    expect(within(empty).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add collaborator" })).toBeInTheDocument();
  });
});

describe("the panel", () => {
  it("opens from the row with who they are and what they can do", async () => {
    renderView([OWNER, MATE]);
    const panel = await openRow("Ana Mate");
    expect(within(panel).getByRole("heading", { name: "Ana Mate" })).toBeInTheDocument();
    expect(within(panel).getByText("@ana · Collaborator on this product")).toBeInTheDocument();
    expect(within(panel).getByText("Manages this product")).toBeInTheDocument();
    expect(within(panel).getByText("Details and pricing")).toBeInTheDocument();
    expect(within(panel).getByText("Buyers, gifts and invites")).toBeInTheDocument();
    // Truthful about money: payouts are not theirs.
    expect(within(panel).getByText(/Payouts go to the owner/)).toBeInTheDocument();
    expect(within(panel).getByText("Not included: payouts, listings and commission.")).toBeInTheDocument();
  });

  it("lists Syllabus only on a course", async () => {
    mockFetch([{ method: "GET", url: /\/collaborators$/, body: [OWNER, MATE] }]);
    renderWithConfig(
      <CollaboratorsView product={{ ...product, productType: "COURSE" }} onUpdate={vi.fn()} showToast={vi.fn()} />,
    );
    const panel = await openRow("Ana Mate");
    expect(within(panel).getByText("Syllabus")).toBeInTheDocument();
  });

  it("moves focus in, and Escape closes it", async () => {
    renderView([OWNER, MATE]);
    const panel = await openRow("Ana Mate");
    expect(document.activeElement).toBe(within(panel).getByRole("button", { name: "Close" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps Tab inside the panel", async () => {
    renderView([OWNER, MATE]);
    const panel = await openRow("Ana Mate");
    // Close, then Remove collaborator, then round to Close again.
    await userEvent.tab();
    await userEvent.tab();
    expect(panel.contains(document.activeElement)).toBe(true);
  });

  it("closes from its own Close button", async () => {
    renderView([OWNER, MATE]);
    const panel = await openRow("Ana Mate");
    await userEvent.click(within(panel).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("locks the owner: no Remove, and says why", async () => {
    renderView([OWNER, MATE]);
    const panel = await openRow("Bea Owner");
    expect(within(panel).getByText("Owns this product")).toBeInTheDocument();
    expect(within(panel).getByText(/The owner cannot be removed\./)).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
  });

  it("names the community as the payee on a community-owned product", async () => {
    mockFetch([{ method: "GET", url: /\/collaborators$/, body: [OWNER, MATE] }]);
    renderWithConfig(
      <CollaboratorsView product={{ ...product, communityId: "c1" }} onUpdate={vi.fn()} showToast={vi.fn()} />,
    );
    const panel = await openRow("Ana Mate");
    expect(within(panel).getByText(/Payouts go to the community\./)).toBeInTheDocument();
  });

  it("opens for a moderator too, without Remove", async () => {
    renderView([OWNER, MATE], { canEdit: false });
    const panel = await openRow("Ana Mate");
    expect(within(panel).getByText("Manages this product")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
  });

  it("opens on a read-only page too, without Remove", async () => {
    renderView([OWNER, MATE], { wrapReadOnly: true });
    const panel = await openRow("Ana Mate");
    expect(within(panel).queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
  });
});

describe("Message and View profile belong to the host", () => {
  it("Message calls back with the user id and closes the panel", async () => {
    const onMessage = vi.fn();
    renderView([OWNER, MATE], { onMessageCollaborator: onMessage });
    const panel = await openRow("Ana Mate");
    await userEvent.click(within(panel).getByRole("button", { name: "Message" }));
    expect(onMessage).toHaveBeenCalledWith("u-2");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows no Message at all when the host has no way to open one", async () => {
    renderView([OWNER, MATE]);
    const panel = await openRow("Ana Mate");
    expect(within(panel).queryByRole("button", { name: "Message" })).not.toBeInTheDocument();
  });

  it("shows no Message on your own panel", async () => {
    renderView([OWNER, MATE], { onMessageCollaborator: vi.fn(), currentUserId: "u-2" });
    const panel = await openRow("Ana Mate");
    expect(within(panel).queryByRole("button", { name: "Message" })).not.toBeInTheDocument();
  });

  it("links View profile where the host says, and hides it when it says nothing", async () => {
    renderView([OWNER, MATE], { collaboratorProfileHref: (u: { usertag?: string | null }) => `/members/${u.usertag}` });
    const panel = await openRow("Ana Mate");
    expect(within(panel).getByRole("link", { name: "View profile" })).toHaveAttribute("href", "/members/ana");
  });

  it("has no View profile without a profile route", async () => {
    renderView([OWNER, MATE]);
    const panel = await openRow("Ana Mate");
    expect(within(panel).queryByRole("link", { name: "View profile" })).not.toBeInTheDocument();
  });
});

describe("removal: only inside the panel, and confirmed in place", () => {
  it("does NOT delete on the first click, and never asks the browser", async () => {
    const confirmSpy = vi.fn(() => true);
    (window as any).confirm = confirmSpy;
    const { fn } = renderView([OWNER, MATE]);
    const panel = await openRow("Ana Mate");
    await userEvent.click(within(panel).getByRole("button", { name: "Remove collaborator" }));
    expect(deleted(fn)).toBe(false);
    expect(confirmSpy).not.toHaveBeenCalled();
    // The confirmation is IN the panel.
    expect(within(panel).getByRole("group", { name: "Remove Ana Mate?" })).toBeInTheDocument();
    expect(within(panel).getByText(/Ana Mate loses the ability to manage this product/)).toBeInTheDocument();
  });

  it("deletes only after confirming, then closes and says so", async () => {
    const { fn, showToast } = renderView([OWNER, MATE], {
      routes: [{ method: "DELETE", url: /\/collaborators\/u-2$/, body: {} }],
    });
    const panel = await openRow("Ana Mate");
    await userEvent.click(within(panel).getByRole("button", { name: "Remove collaborator" }));
    const confirm = within(panel).getByRole("group", { name: "Remove Ana Mate?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(deleted(fn)).toBe(true));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Collaborator removed"));
  });

  it("Cancel backs out without deleting", async () => {
    const { fn } = renderView([OWNER, MATE]);
    const panel = await openRow("Ana Mate");
    await userEvent.click(within(panel).getByRole("button", { name: "Remove collaborator" }));
    await userEvent.click(within(panel).getByRole("button", { name: "Cancel" }));
    expect(within(panel).queryByRole("group")).not.toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Remove collaborator" })).toBeInTheDocument();
    expect(deleted(fn)).toBe(false);
  });

  it("says DEMOTE for someone who bought it, and that they keep what they paid for", async () => {
    renderView([OWNER, BUYER]);
    const panel = await openRow("Cy Buyer");
    await userEvent.click(within(panel).getByRole("button", { name: "Demote to buyer" }));
    expect(within(panel).getByText(/keeps everything already purchased/i)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Demote" })).toBeInTheDocument();
  });

  it("switches to the second person when you remove YOURSELF", async () => {
    renderView([OWNER, MATE], { currentUserId: "u-2" });
    const panel = await openRow("Ana Mate");
    expect(within(panel).getByText("Asks once first. You stop managing this product.")).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("button", { name: "Remove collaborator" }));
    expect(within(panel).getByText(/Remove yourself\?/i)).toBeInTheDocument();
    expect(within(panel).getByText(/^You lose/)).toBeInTheDocument();
  });

  it("shows a failure inside the panel, next to the button", async () => {
    renderView([OWNER, MATE], {
      routes: [{ method: "DELETE", url: /\/collaborators\/u-2$/, status: 500, body: { error: "Could not remove right now" } }],
    });
    const panel = await openRow("Ana Mate");
    await userEvent.click(within(panel).getByRole("button", { name: "Remove collaborator" }));
    await userEvent.click(within(panel).getByRole("button", { name: "Remove" }));
    expect(await within(panel).findByText("Could not remove right now")).toBeInTheDocument();
  });
});

describe("adding a collaborator: the flow that had never worked", () => {
  /*
   * The add modal posted `{ usertag }`, typed by hand, to an endpoint that
   * reads `req.body?.userId` and 400s without it. Every attempt from admin
   * failed with "userId is required".
   *
   * Nothing caught it because this suite covered GET and DELETE and never the
   * add BODY, so that is the assertion that matters here, not the markup.
   */
  const MEMBER = { id: "u-9", name: "Nia New", usertag: "nia", profileImage: null };

  function renderForAdd(extraRoutes: any[] = []) {
    const fn = mockFetch([
      { method: "GET", url: /\/collaborators$/, body: [OWNER] },
      // The picker browses the community now; search is the fallback when the
      // roster has nothing for the query.
      { method: "GET", url: /\/memberships/, body: { members: [{ ...MEMBER, roleGroups: [] }] } },
      { method: "GET", url: /\/members\/search/, body: { members: [MEMBER] } },
      ...extraRoutes,
    ]);
    renderWithConfig(
      <CollaboratorsView
        product={product}
        onUpdate={vi.fn()}
        showToast={vi.fn()}
        communityTag="pbn"
      />,
    );
    return fn;
  }

  async function openAdd() {
    await userEvent.click(await screen.findByRole("button", { name: "Add collaborator" }));
    return screen.findByRole("dialog");
  }

  /*
   * Two steps: choose, then review. The consequences pane sits between the
   * pick and the write ON PURPOSE (granting management access to somebody
   * else's product should state what it does before it does it), so the test
   * walks the same path an operator does.
   */
  async function pickNia() {
    const picker = await openAdd();
    await userEvent.click(await within(picker).findByText("Nia New"));
    await userEvent.click(within(picker).getByRole("button", { name: "Review" }));
    return picker;
  }

  it("POSTs userId, not usertag", async () => {
    const fn = renderForAdd([{ method: "POST", url: /\/collaborators$/, body: { ok: true } }]);
    const picker = await pickNia();
    // The header's "Add collaborator" is behind the modal; this is the picker's own.
    await userEvent.click(within(picker).getByRole("button", { name: "Add collaborator" }));

    await waitFor(() => {
      const post = fn.mock.calls.find(
        ([, init]: any) => (init?.method || "").toUpperCase() === "POST",
      );
      expect(post).toBeTruthy();
      expect(JSON.parse(post![1].body)).toEqual({ userId: "u-9" });
    });
  });

  it("browses the community instead of asking for an exact tag", async () => {
    const fn = renderForAdd();
    await openAdd();

    await waitFor(() => {
      expect(fn.mock.calls.some(([u]: any) => String(u).includes("/memberships"))).toBe(true);
    });
    expect(await screen.findByText("Nia New")).toBeInTheDocument();
    expect(fn.mock.calls.some(([u]: any) => String(u).includes("/members/search"))).toBe(false);
  });

  it("excludes people already on the bench, so they cannot be picked at all", async () => {
    mockFetch([
      { method: "GET", url: /\/collaborators$/, body: [OWNER] },
      {
        method: "GET", url: /\/memberships/,
        body: { members: [
          { ...MEMBER, roleGroups: [] },
          { id: OWNER.userId, name: "Bea Owner", usertag: "bea", roleGroups: [] },
        ] },
      },
    ]);
    renderWithConfig(
      <CollaboratorsView product={product} onUpdate={vi.fn()} showToast={vi.fn()} communityTag="pbn" />,
    );
    // Scoped to the picker: "Bea Owner" is also the owner ROW behind the modal.
    const picker = await openAdd();
    expect(await within(picker).findByText("Nia New")).toBeInTheDocument();
    expect(within(picker).queryByText("Bea Owner")).not.toBeInTheDocument();
  });

  it("shows what it will do before it does it", async () => {
    renderForAdd([{ method: "POST", url: /\/collaborators$/, body: { ok: true } }]);
    await pickNia();
    expect(screen.getByText("What happens next")).toBeInTheDocument();
    expect(screen.getByText(/No money changes hands/i)).toBeInTheDocument();
  });

  it("keeps the pick and explains a 409 instead of dropping back to search", async () => {
    renderForAdd([{ method: "POST", url: /\/collaborators$/, status: 409, body: { error: "nope" } }]);
    const picker = await pickNia();
    await userEvent.click(within(picker).getByRole("button", { name: "Add collaborator" }));

    expect(await screen.findByText(/already a co-seller/i)).toBeInTheDocument();
    expect(screen.getByText("Nia New")).toBeInTheDocument();
  });

  it("falls back to global search for a product no community owns", async () => {
    const fn = mockFetch([
      { method: "GET", url: /\/collaborators$/, body: [OWNER] },
      { method: "GET", url: /\/discovery\/users/, body: { data: [MEMBER] } },
    ]);
    renderWithConfig(
      <CollaboratorsView product={product} onUpdate={vi.fn()} showToast={vi.fn()} communityTag={null} />,
    );
    await openAdd();
    await userEvent.type(await screen.findByPlaceholderText(/search by name/i), "nia");

    await waitFor(() => {
      const search = fn.mock.calls.find(([url]: any) => String(url).includes("/discovery/users"));
      expect(search).toBeTruthy();
    });
  });
});
