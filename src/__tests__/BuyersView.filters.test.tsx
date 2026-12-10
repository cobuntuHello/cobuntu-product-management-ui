import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { BuyersView } from "../page/views/BuyersView";
import { ManageAccessProvider } from "../lib/manageAccess";

/**
 * The Bought list's Filter, Sort and Group controls (option A).
 *
 *   - The panel edits a draft: "Show N people" applies it, Cancel drops it.
 *   - Active filters show as chips; each chip removes its filter, Clear all
 *     removes every one, and "N of M people" says how many are left.
 *   - Filtering by a sign-up answer adds that question as a column.
 *   - No match: "No one matches these filters" with a Clear filters button.
 *   - A read-only viewer filters the same way.
 *   - Export takes the filtered buyers.
 */

const SMALL = { id: "t-small", name: "Small" };
const LARGE = { id: "t-large", name: "Large" };
const PRODUCT = { id: "p1", name: "Meditation Library", ownerId: "u-own", price: 2400, currency: "EUR", tiers: [SMALL, LARGE] };

const form = (stage: string, goal: string) => ({
    fields: [
        { id: "f-stage", type: "SELECT", label: "Where is your business today?", options: [{ id: "o-idea", label: "An idea" }, { id: "o-run", label: "Running" }] },
        { id: "f-goal", type: "TEXT", label: "Your goal" },
    ],
    answer: { "f-stage": stage, "f-goal": goal },
});

const customer = (id: string, name: string, tier: { id: string; name: string }, grossAmount: number, createdAt: string, answers: any) => ({
    id, grossAmount, currency: "EUR", createdAt, guestEmail: null,
    user: { id: `u-${id}`, name, usertag: id, email: `${id}@example.com`, profileImage: null },
    tier, formAnswers: answers,
});

const CUSTOMERS = [
    customer("ana", "Ana Neto", SMALL, 2400, "2026-12-01T10:00:00Z", form("o-idea", "Launch a shop")),
    customer("bo", "Bo Silva", LARGE, 4800, "2026-11-20T10:00:00Z", form("o-run", "Hire someone")),
    customer("cy", "Cy Rocha", SMALL, 0, "2026-11-25T10:00:00Z", form("o-run", "Open a second shop")),
];

function renderView({ canEdit = true }: { canEdit?: boolean } = {}) {
    mockFetch([
        { method: "GET", url: /\/customers$/, body: CUSTOMERS },
        { method: "GET", url: /\/access-grants$/, body: [] },
        { method: "GET", url: /\/invitations$/, body: [] },
        { method: "GET", url: /\/memberships/, body: { members: [] } },
    ]);
    renderWithConfig(
        <ManageAccessProvider canEdit={canEdit}>
            <BuyersView product={PRODUCT} onUpdate={vi.fn()} showToast={vi.fn()} canEdit={canEdit} communityTag="c" currentUserId="u-own" />
        </ManageAccessProvider>,
    );
}

async function rowNames() {
    const list = await screen.findByTestId("buyer-list");
    return within(list).getAllByRole("button", { name: /Neto|Silva|Rocha/ })
        .map((b) => (b.textContent || "").match(/Ana|Bo|Cy/)![0]);
}

async function openPanel(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByTestId("filter-open"));
    return screen.getByRole("dialog", { name: "Filter buyers" });
}

describe("Buyers filters: the panel", () => {
    it("applies the draft on Show and drops it on Cancel", async () => {
        const user = userEvent.setup();
        renderView();
        // Newest first by default.
        expect(await rowNames()).toEqual(["Ana", "Cy", "Bo"]);

        let dialog = await openPanel(user);
        await user.click(within(dialog).getByTestId("filter-dim-options"));
        await user.click(within(dialog).getByRole("checkbox", { name: /Large/ }));
        expect(within(dialog).getByTestId("filter-apply")).toHaveTextContent("Show 1 person");
        await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
        expect(await rowNames()).toEqual(["Ana", "Cy", "Bo"]);

        dialog = await openPanel(user);
        await user.click(within(dialog).getByTestId("filter-dim-paid"));
        await user.click(within(dialog).getByRole("radio", { name: "Paid something" }));
        await user.click(within(dialog).getByTestId("filter-apply"));
        expect(await rowNames()).toEqual(["Ana", "Bo"]);
        expect(screen.getByTestId("filter-shown")).toHaveTextContent("2 of 3 people");
    });

    it("offers paid nothing as a zero amount, never as free", async () => {
        const user = userEvent.setup();
        renderView();
        const dialog = await openPanel(user);
        await user.click(within(dialog).getByTestId("filter-dim-paid"));
        expect(within(dialog).getByRole("radio", { name: "Paid €0.00" })).toBeInTheDocument();
        expect(within(dialog).queryByText(/free/i)).not.toBeInTheDocument();
    });
});

describe("Buyers filters: chips", () => {
    it("removes one filter from its chip, and Clear all removes every one", async () => {
        const user = userEvent.setup();
        renderView();
        const dialog = await openPanel(user);
        await user.click(within(dialog).getByTestId("filter-dim-options"));
        await user.click(within(dialog).getByRole("checkbox", { name: /Small/ }));
        await user.click(within(dialog).getByTestId("filter-dim-paid"));
        await user.click(within(dialog).getByRole("radio", { name: "Paid something" }));
        await user.click(within(dialog).getByTestId("filter-apply"));
        expect(await rowNames()).toEqual(["Ana"]);

        const chips = screen.getByTestId("active-filters");
        await user.click(within(chips).getByRole("button", { name: "Remove filter Paid something" }));
        expect(await rowNames()).toEqual(["Ana", "Cy"]);
        expect(screen.getByTestId("chip-options")).toHaveTextContent("Option: Small");

        await user.click(within(screen.getByTestId("active-filters")).getByRole("button", { name: "Clear all" }));
        expect(screen.queryByTestId("active-filters")).not.toBeInTheDocument();
        expect(await rowNames()).toEqual(["Ana", "Cy", "Bo"]);
    });
});

describe("Buyers filters: answers", () => {
    it("filters by a choice answer and adds the question as a column", async () => {
        const user = userEvent.setup();
        renderView();
        const dialog = await openPanel(user);
        await user.click(within(dialog).getByTestId("filter-dim-q:where is your business today?"));
        await user.click(within(dialog).getByRole("checkbox", { name: /Running/ }));
        await user.click(within(dialog).getByTestId("filter-apply"));

        expect(await rowNames()).toEqual(["Cy", "Bo"]);
        expect(screen.getByText("Where is your business today?")).toBeInTheDocument();
        expect(within(screen.getByTestId("buyer-list")).getAllByTestId("answer-cell")).toHaveLength(2);
    });

    it("filters a free-text answer by what it contains", async () => {
        const user = userEvent.setup();
        renderView();
        const dialog = await openPanel(user);
        await user.click(within(dialog).getByTestId("filter-dim-q:your goal"));
        await user.type(within(dialog).getByTestId("answer-contains"), "shop");
        await user.click(within(dialog).getByTestId("filter-apply"));
        expect(await rowNames()).toEqual(["Ana", "Cy"]);
        expect(screen.getByTestId("chip-q:your goal")).toHaveTextContent("Your goal: contains “shop”");
    });
});

describe("Buyers filters: sort and group", () => {
    it("sorts by paid and groups by option with counts and totals", async () => {
        const user = userEvent.setup();
        renderView();
        await user.click(await screen.findByTestId("sort-open"));
        await user.click(screen.getByRole("radio", { name: "Paid, highest first" }));
        expect(await rowNames()).toEqual(["Bo", "Ana", "Cy"]);

        await user.click(screen.getByTestId("group-open"));
        await user.click(screen.getByRole("radio", { name: "Option" }));
        const headers = screen.getAllByTestId("group-header");
        expect(headers).toHaveLength(2);
        expect(headers[0]).toHaveTextContent(/Small.*2 people · €24\.00/);
        expect(headers[1]).toHaveTextContent(/Large.*1 person · €48\.00/);

        // A folded group hides its rows.
        await user.click(headers[0]!);
        expect(await rowNames()).toEqual(["Bo"]);
    });
});

describe("Buyers filters: nothing matches", () => {
    it("says so and offers Clear filters", async () => {
        const user = userEvent.setup();
        renderView();
        const dialog = await openPanel(user);
        await user.click(within(dialog).getByTestId("filter-dim-options"));
        await user.click(within(dialog).getByRole("checkbox", { name: /Large/ }));
        await user.click(within(dialog).getByTestId("filter-dim-paid"));
        await user.click(within(dialog).getByRole("radio", { name: "Paid €0.00" }));
        await user.click(within(dialog).getByTestId("filter-apply"));

        const empty = screen.getByTestId("filter-no-matches");
        expect(within(empty).getByText("No one matches these filters")).toBeInTheDocument();
        await user.click(within(empty).getByRole("button", { name: "Clear filters" }));
        expect(await rowNames()).toEqual(["Ana", "Cy", "Bo"]);
    });
});

describe("Buyers filters: read-only viewers", () => {
    it("filter the same way", async () => {
        const user = userEvent.setup();
        renderView({ canEdit: false });
        const dialog = await openPanel(user);
        await user.click(within(dialog).getByTestId("filter-dim-options"));
        await user.click(within(dialog).getByRole("checkbox", { name: /Small/ }));
        await user.click(within(dialog).getByTestId("filter-apply"));
        expect(await rowNames()).toEqual(["Ana", "Cy"]);
    });
});
