import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { CollaboratorsView } from "../page/views/CollaboratorsView";
import { ManageAccessProvider, useCan } from "../lib/manageAccess";

/**
 * Item roles on a product or course (backend docs/features/item-roles.md):
 * the creator is the Owner; the others are a Co-seller (Co-instructor on a
 * course), an Editor, Buyers and gifts (Learners and gifts) or a Viewer.
 * Everyone on the team opens every tab; the role decides what they change.
 */

const OWNER = { id: "c-own", userId: "u-own", role: "OWNER", itemRole: "OWNER", user: { id: "u-own", name: "Bea Owner", usertag: "bea" } };
const RUI = { id: "c-rui", userId: "u-rui", role: "COLLABORATOR", itemRole: "CO_HOST", user: { id: "u-rui", name: "Rui Costa", usertag: "rui" } };
const MARTA = { id: "c-marta", userId: "u-marta", role: "VIEWER", itemRole: "VIEWER", user: { id: "u-marta", name: "Marta Sousa", usertag: "marta" } };

const CO_SELLER_CAPS = ["details", "pricing", "syllabus", "people", "gifts", "affiliates", "reviews", "team", "listings"];

function renderView(caps: string[] | null, over: { product?: any; currentUserId?: string; routes?: any[] } = {}) {
  const fn = mockFetch([{ method: "GET", url: /\/collaborators$/, body: [OWNER, RUI, MARTA] }, ...(over.routes || [])]);
  renderWithConfig(
    <ManageAccessProvider canEdit capabilities={caps}>
      <CollaboratorsView
        product={over.product ?? { id: "p1", ownerId: "u-own", communityId: null, productType: "COURSE" }}
        onUpdate={vi.fn()}
        showToast={vi.fn()}
        currentUserId={over.currentUserId}
        rolesHelpHref="/help/roles"
      />
    </ManageAccessProvider>,
  );
  return fn;
}

const row = (name: string) => screen.getByRole("button", { name: new RegExp(name) });

beforeEach(() => vi.clearAllMocks());

describe("what the viewer may change follows their role", () => {
  function Probe({ cap }: { cap: any }) {
    return <span>{useCan(cap) ? "yes" : "no"}</span>;
  }

  it("asks the role, falls back to canEdit on an older API, and read-only still wins", () => {
    const { rerender } = render(<ManageAccessProvider canEdit capabilities={["people"]}><Probe cap="people" /></ManageAccessProvider>);
    expect(screen.getByText("yes")).toBeInTheDocument();
    rerender(<ManageAccessProvider canEdit capabilities={["people"]}><Probe cap="syllabus" /></ManageAccessProvider>);
    expect(screen.getByText("no")).toBeInTheDocument();
    rerender(<ManageAccessProvider canEdit capabilities={null}><Probe cap="team" /></ManageAccessProvider>);
    expect(screen.getByText("yes")).toBeInTheDocument();
    rerender(<ManageAccessProvider canEdit={false} capabilities={["team"]}><Probe cap="team" /></ManageAccessProvider>);
    expect(screen.getByText("no")).toBeInTheDocument();
  });
});

describe("Collaborators with roles", () => {
  it("names each role in the course's words", async () => {
    renderView(CO_SELLER_CAPS);
    await waitFor(() => expect(row("Rui Costa")).toBeInTheDocument());
    expect(within(row("Bea Owner")).getByText("Owner")).toBeInTheDocument();
    expect(within(row("Rui Costa")).getByText("Co-instructor")).toBeInTheDocument();
    expect(within(row("Marta Sousa")).getByText("Viewer")).toBeInTheDocument();
  });

  it("a Co-instructor changes a role, with Undo", async () => {
    const bodies: any[] = [];
    renderView(CO_SELLER_CAPS, {
      routes: [{ method: "PATCH", url: /\/collaborators\/u-marta$/, bodyFn: (init: RequestInit | undefined) => { bodies.push(JSON.parse(String(init?.body))); return {}; } }],
    });
    const user = userEvent.setup();
    await waitFor(() => expect(row("Marta Sousa")).toBeInTheDocument());
    await user.click(row("Marta Sousa"));
    const panel = await screen.findByRole("dialog");
    await user.click(within(panel).getByRole("radio", { name: /Editor/ }));
    await waitFor(() => expect(bodies[0]).toEqual({ role: "EDITOR" }));
    expect(within(panel).getByText("Syllabus and lessons")).toBeInTheDocument();
    expect(within(panel).getByText("What each role can do")).toHaveAttribute("href", "/help/roles");

    const toastText = await screen.findByText("Marta is now an Editor");
    const status = toastText.closest('[role="status"]') as HTMLElement;
    await user.click(within(status).getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(bodies[1]).toEqual({ role: "VIEWER" }));
  });

  it("a Viewer sees the roles, cannot change them or add anyone, but may leave", async () => {
    renderView([], { currentUserId: "u-marta" });
    const user = userEvent.setup();
    await waitFor(() => expect(row("Rui Costa")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /add collaborator/i })).not.toBeInTheDocument();

    await user.click(row("Rui Costa"));
    const panel = await screen.findByRole("dialog");
    for (const r of within(panel).getAllByRole("radio")) expect(r).toBeDisabled();
    expect(within(panel).queryByRole("button", { name: /remove collaborator/i })).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: /close/i }));

    await user.click(row("Marta Sousa"));
    const own = await screen.findByRole("dialog");
    expect(within(own).getByRole("button", { name: /remove/i })).toBeInTheDocument();
  });
});
