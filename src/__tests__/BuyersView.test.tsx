import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { BuyersView } from "../page/views/BuyersView";
import { ManageAccessProvider } from "../lib/manageAccess";

/**
 * Two ways somebody ends up with a product, and they are not the same thing.
 *
 * ── The line these tests defend ─────────────────────────────────────────────
 *
 * A GRANT hands it over free: no money, no commission, nothing in the ledger.
 * An INVITATION asks them to buy it and they still pay. Collapsing the two is
 * how you give away every paid product you meant to advertise, so the two
 * flows post to different endpoints with different payload shapes, and that is
 * what is pinned here.
 *
 * The picker chrome belongs to PersonPickerModal and is tested there. What is
 * product-specific is which endpoint gets called, with what body.
 */

const PRODUCT = { id: "p1", name: "Meditation Library", ownerId: "u-own", price: 2400, currency: "EUR" };

/* A product with real variants, each carrying its own stock. */
const WITH_VARIANTS = {
    ...PRODUCT,
    tiers: [
        { id: "t-small", name: "Small", capacity: 5, remaining: 2 },
        { id: "t-large", name: "Large", capacity: 1, remaining: 0 },
    ],
};

const ROSTER = {
    method: "GET",
    url: /\/memberships/,
    body: {
        members: [
            { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", email: "ana@example.com", profileImage: null, roleGroups: [] },
            { id: "u-bo", name: "Bo Silva", usertag: "bo-silva", email: "bo@example.com", profileImage: null, roleGroups: [] },
        ],
    },
};
/* The tab loads all three lists on mount. Empty keeps the fixtures about the
   act, not about what is already there. */
const LISTS = [
    { method: "GET", url: /\/access-grants$/, body: [] },
    { method: "GET", url: /\/invitations$/, body: [] },
    { method: "GET", url: /\/customers$/, body: [] },
];

function renderView(routes: any[] = [], product: any = PRODUCT) {
    // A test's own routes first: the first match wins, so the empty LISTS
    // defaults must not shadow a list the test fills (this hid both gifts in
    // "says when a gift was opened").
    const fetchMock = mockFetch([...routes, ...LISTS, ROSTER]);
    // The toast, reachable from a test as fetchMock.toast.
    const toast = vi.fn();
    (fetchMock as any).toast = toast;
    renderWithConfig(
        <BuyersView
            product={product}
            onUpdate={vi.fn()}
            showToast={toast}
            communityTag="c"
            currentUserId="u-own"
        />,
    );
    return fetchMock;
}

/** The body POSTed to a given endpoint. */
function posted(fetchMock: ReturnType<typeof vi.fn>, match: RegExp) {
    const call = fetchMock.mock.calls.find(
        ([url, init]: any) => match.test(String(url)) && init?.method === "POST",
    );
    return call ? JSON.parse((call[1] as RequestInit).body as string) : null;
}

beforeEach(() => vi.clearAllMocks());

/**
 * The third way somebody ends up with a product: they bought it, through
 * checkout, themselves — free or paid. Neither a grant nor an invitation.
 *
 * This is the bug fix: a FREE acquisition used to appear nowhere on this tab
 * (it is not a grant — nobody gave it away — and not an invitation — nobody
 * is still waiting to pay). It showed up only as a stray €0.00 line on the
 * separate Ledger tab. These tests pin that it now renders here, labelled
 * plainly, alongside a paid customer so the two read as the same kind of row.
 */
describe("customers", () => {
    function renderWithCustomers(customers: unknown[], product: any = PRODUCT, extraRoutes: any[] = []) {
        const fetchMock = mockFetch([
            { method: "GET", url: /\/access-grants$/, body: [] },
            { method: "GET", url: /\/invitations$/, body: [] },
            { method: "GET", url: /\/customers$/, body: customers },
            ROSTER,
            ...extraRoutes,
        ]);
        renderWithConfig(
            <BuyersView
                product={product}
                onUpdate={vi.fn()}
                showToast={vi.fn()}
                communityTag="c"
                currentUserId="u-own"
            />,
        );
        return fetchMock;
    }

    it("shows a FREE acquisition as a real currency amount, never the word Free — the reported bug", async () => {
        renderWithCustomers([
            { id: "s1", grossAmount: 0, currency: "EUR", createdAt: "2026-01-01T00:00:00Z", guestEmail: null,
              user: { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", profileImage: null } },
        ]);

        expect(await screen.findByText("Ana Neto")).toBeInTheDocument();
        expect(await screen.findByText(/0\.00/)).toBeInTheDocument();
        expect(screen.queryByText("Free")).not.toBeInTheDocument();
    });

    it("shows a PAID acquisition with the amount — this tab had neither before", async () => {
        renderWithCustomers([
            { id: "s2", grossAmount: 2400, currency: "EUR", createdAt: "2026-01-01T00:00:00Z", guestEmail: null,
              user: { id: "u-bo", name: "Bo Silva", usertag: "bo-silva", profileImage: null } },
        ]);

        expect(await screen.findByText("Bo Silva")).toBeInTheDocument();
        // 2400 cents. Loose on the currency symbol, same as the EmailPreview
        // price assertion below — only the amount is this test's business.
        expect(await screen.findByText(/24\.00/)).toBeInTheDocument();
    });

    it("shows a guest buyer by email when there is no account", async () => {
        renderWithCustomers([
            { id: "s3", grossAmount: 0, currency: "EUR", createdAt: "2026-01-01T00:00:00Z",
              guestEmail: "guest@example.com", user: null },
        ]);

        expect(await screen.findByText("guest@example.com")).toBeInTheDocument();
        expect(await screen.findByText(/0\.00/)).toBeInTheDocument();
    });

    it("says so when nobody has bought it yet", async () => {
        renderWithCustomers([]);
        expect(await screen.findByText("Nobody has bought this yet")).toBeInTheDocument();
    });

    it("counts each list on the switch, and everyone who has it in the header", async () => {
        renderWithCustomers([
            { id: "s1", grossAmount: 0, currency: "EUR", createdAt: "2026-01-01T00:00:00Z", guestEmail: null,
              user: { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", profileImage: null } },
            { id: "s2", grossAmount: 2400, currency: "EUR", createdAt: "2026-01-01T00:00:00Z", guestEmail: null,
              user: { id: "u-bo", name: "Bo Silva", usertag: "bo-silva", profileImage: null } },
        ]);

        await screen.findByText("Ana Neto");
        expect(within(screen.getByTestId("manage-section-header")).getByText("2")).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: /^Bought\s*2$/ })).toBeInTheDocument();
        // Added and gifted / Invited are both empty in this fixture.
        expect(screen.getByRole("tab", { name: /^Added and gifted\s*0$/ })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: /^Invited\s*0$/ })).toBeInTheDocument();
    });

    /**
     * Every action sits in the tab header now, empty or full. The empty card
     * used to repeat the SAME label as an inline button, which was both a
     * redundant control and ambiguous for `findByText("Send a gift")`-style
     * queries, so the card carries none.
     */
    it("shows exactly one Send a gift and one Invite to buy button, both in the header", async () => {
        renderWithCustomers([]);
        await screen.findByText("Nobody has bought this yet");
        expect(screen.getAllByText("Send a gift")).toHaveLength(1);
        expect(screen.getAllByText("Invite to buy")).toHaveLength(1);
        const header = screen.getByTestId("manage-section-header");
        expect(within(header).getByRole("button", { name: "Send a gift" })).toBeInTheDocument();
        expect(within(header).getByRole("button", { name: "Invite to buy" })).toBeInTheDocument();
        expect(within(screen.getByTestId("manage-empty-state")).queryByRole("button")).not.toBeInTheDocument();
    });

    it("does not re-offer somebody who already bought it", async () => {
        // Already a customer — give-access and invite-to-buy are both moot.
        const user = userEvent.setup();
        renderWithCustomers([
            { id: "s1", grossAmount: 0, currency: "EUR", createdAt: "2026-01-01T00:00:00Z", guestEmail: null,
              user: { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", profileImage: null } },
        ]);

        await user.click(await screen.findByText("Send a gift"));
        await screen.findByText("Bo Silva");
        // "Ana Neto" still appears once, in the Customers list behind the
        // modal — but not a SECOND time in the picker roster.
        expect(screen.getAllByText("Ana Neto")).toHaveLength(1);
    });

    /**
     * How many downloads from how many possible, and the licence if the tier
     * carries one — fetched only once a row is clicked open, and only then.
     *
     * Opens in ResponsiveDrawer now, not in place under the row. Its side
     * panel and bottom sheet both mount at once (a CSS breakpoint picks which
     * is visible, not JS — see that component's own tests), so content that
     * appears "once you open the drawer" actually appears TWICE in the DOM.
     * The row itself is the first "Ana Neto" in document order — the drawer
     * is rendered after the three sections — so `getAllByText(...)[0]` reaches
     * the row specifically wherever a query would otherwise be ambiguous.
     */
    describe("opening the download/licence detail drawer", () => {
        const ONE = [
            { id: "s1", grossAmount: 0, currency: "EUR", createdAt: "2026-01-01T00:00:00Z", guestEmail: null,
              user: { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", profileImage: null } },
        ];

        it("shows usage against the cap", async () => {
            const user = userEvent.setup();
            renderWithCustomers(ONE, PRODUCT, [
                { method: "GET", url: /\/customers\/s1$/,
                  body: { licenseTerms: null, downloads: [{ name: "Guide.pdf", used: 2, max: 5 }], linkOpens: [] } },
            ]);

            await user.click((await screen.findAllByText("Ana Neto"))[0]);

            expect((await screen.findAllByText("Guide.pdf"))[0]).toBeInTheDocument();
            expect((await screen.findAllByText("2 of 5 downloads"))[0]).toBeInTheDocument();
        });

        it("reads no cap as unlimited, not as zero", async () => {
            const user = userEvent.setup();
            renderWithCustomers(ONE, PRODUCT, [
                { method: "GET", url: /\/customers\/s1$/,
                  body: { licenseTerms: null, downloads: [{ name: "Guide.pdf", used: 4, max: null }], linkOpens: [] } },
            ]);

            await user.click((await screen.findAllByText("Ana Neto"))[0]);

            expect((await screen.findAllByText("4 downloads"))[0]).toBeInTheDocument();
            expect(screen.queryByText(/of null|of unlimited/)).not.toBeInTheDocument();
        });

        it("shows the licence text when the tier carries one", async () => {
            const user = userEvent.setup();
            renderWithCustomers(ONE, PRODUCT, [
                { method: "GET", url: /\/customers\/s1$/,
                  body: { licenseTerms: "Personal use only.", downloads: [], linkOpens: [] } },
            ]);

            await user.click((await screen.findAllByText("Ana Neto"))[0]);

            expect((await screen.findAllByText(/Personal use only\./))[0]).toBeInTheDocument();
        });

        it("says so when there is nothing downloadable on the sale", async () => {
            const user = userEvent.setup();
            renderWithCustomers(ONE, PRODUCT, [
                { method: "GET", url: /\/customers\/s1$/, body: { licenseTerms: null, downloads: [], linkOpens: [] } },
            ]);

            await user.click((await screen.findAllByText("Ana Neto"))[0]);

            expect((await screen.findAllByText("No downloadable content on this sale."))[0]).toBeInTheDocument();
        });

        it("fetches once and does not re-fetch on a second open", async () => {
            const user = userEvent.setup();
            const fetchMock = renderWithCustomers(ONE, PRODUCT, [
                { method: "GET", url: /\/customers\/s1$/,
                  body: { licenseTerms: null, downloads: [{ name: "Guide.pdf", used: 1, max: 5 }], linkOpens: [] } },
            ]);

            await user.click((await screen.findAllByText("Ana Neto"))[0]);
            await screen.findAllByText("Guide.pdf");
            // Close via the drawer's own close button, then reopen the row.
            await user.click(screen.getAllByRole("button", { name: "Close" })[0]);
            await user.click(screen.getAllByText("Ana Neto")[0]);
            await screen.findAllByText("Guide.pdf");

            const detailCalls = fetchMock.mock.calls.filter(([url]: any) => /\/customers\/s1$/.test(String(url)));
            expect(detailCalls).toHaveLength(1);
        });

        it("says so when the detail fails to load", async () => {
            const user = userEvent.setup();
            renderWithCustomers(ONE, PRODUCT, [
                { method: "GET", url: /\/customers\/s1$/, status: 500, body: { error: "nope" } },
            ]);

            await user.click((await screen.findAllByText("Ana Neto"))[0]);

            expect((await screen.findAllByText("Could not load this customer's download detail."))[0]).toBeInTheDocument();
        });

        it("shows the purchase amount and date, same weight as a ledger drawer", async () => {
            const user = userEvent.setup();
            renderWithCustomers(
                [{ id: "s1", grossAmount: 2400, currency: "EUR", createdAt: "2026-08-12T10:00:00.000Z", guestEmail: null,
                   user: { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", profileImage: null } }],
                PRODUCT,
                [{ method: "GET", url: /\/customers\/s1$/, body: { licenseTerms: null, downloads: [], linkOpens: [] } }],
            );

            await user.click((await screen.findAllByText("Ana Neto"))[0]);

            expect((await screen.findAllByText(/24\.00/))[0]).toBeInTheDocument();
            expect((await screen.findAllByText(/12 Aug 2026/))[0]).toBeInTheDocument();
        });
    });

    /*
     * A signup-style product (a form, nothing to download): the seller opens a
     * buyer to read what they answered. The answers came only in the Export
     * before, so the drawer showed an amount and "No downloadable content".
     */
    describe("their form answers in the drawer", () => {
        const FIELDS = [
            { id: "nombre", type: "SHORT_TEXT", label: "¿Cómo te llamas?", required: true },
            { id: "talento", type: "LONG_TEXT", label: "¿Qué talento te gustaría compartir?", required: true },
            { id: "a_quien", type: "LONG_TEXT", label: "¿A quién te gustaría ayudar?", required: false },
            { id: "ya_hiciste", type: "SINGLE_CHOICE", label: "¿Ya has hecho algo?", required: true,
              options: [{ id: "si_gratis", label: "Sí, gratis" }, { id: "todavia_no", label: "Todavía no" }] },
        ];
        const SIGNUP = [{
            id: "s1", grossAmount: 0, currency: "EUR", createdAt: "2026-12-07T10:00:00Z", guestEmail: "lucia@example.com", user: null,
            tier: { id: "t1", name: "Cupo gratis" },
            formAnswers: { fields: FIELDS, answer: { nombre: "Lucía", talento: "Doy clases de cerámica\ny talleres", ya_hiciste: "si_gratis" } },
        }];
        const NO_DOWNLOADS = { method: "GET", url: /\/customers\/s1$/, body: { licenseTerms: null, downloads: [], linkOpens: [] } };

        it("shows each question with what they answered, option ids as their labels", async () => {
            const user = userEvent.setup();
            renderWithCustomers(SIGNUP, PRODUCT, [NO_DOWNLOADS]);

            await user.click((await screen.findAllByText("lucia@example.com"))[0]);

            expect((await screen.findAllByText("Answers"))[0]).toBeInTheDocument();
            expect(screen.getAllByText("¿Cómo te llamas?")[0]).toBeInTheDocument();
            expect(screen.getAllByText("Lucía")[0]).toBeInTheDocument();
            expect(screen.getAllByText("Sí, gratis")[0]).toBeInTheDocument();
            expect(screen.queryByText("si_gratis")).not.toBeInTheDocument();
        });

        it("keeps the line breaks of a paragraph answer", async () => {
            const user = userEvent.setup();
            renderWithCustomers(SIGNUP, PRODUCT, [NO_DOWNLOADS]);

            await user.click((await screen.findAllByText("lucia@example.com"))[0]);

            const dd = (await screen.findAllByText(/Doy clases de cerámica/))[0];
            expect(dd.textContent).toBe("Doy clases de cerámica\ny talleres");
            expect(dd.className).toContain("whitespace-pre-wrap");
        });

        it("leaves out an optional question they skipped", async () => {
            const user = userEvent.setup();
            renderWithCustomers(SIGNUP, PRODUCT, [NO_DOWNLOADS]);

            await user.click((await screen.findAllByText("lucia@example.com"))[0]);
            await screen.findAllByText("Answers");

            expect(screen.queryByText("¿A quién te gustaría ayudar?")).not.toBeInTheDocument();
        });

        it("drops the empty downloads block when there are answers to read", async () => {
            const user = userEvent.setup();
            renderWithCustomers(SIGNUP, PRODUCT, [NO_DOWNLOADS]);

            await user.click((await screen.findAllByText("lucia@example.com"))[0]);
            await screen.findAllByText("Answers");

            expect(screen.queryByText("No downloadable content on this sale.")).not.toBeInTheDocument();
        });

        it("shows no answers section for a buyer without a form", async () => {
            const user = userEvent.setup();
            renderWithCustomers(
                [{ id: "s1", grossAmount: 0, currency: "EUR", createdAt: "2026-01-01T00:00:00Z", guestEmail: null,
                   user: { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", profileImage: null } }],
                PRODUCT,
                [NO_DOWNLOADS],
            );

            await user.click((await screen.findAllByText("Ana Neto"))[0]);
            await screen.findAllByText("No downloadable content on this sale.");

            expect(screen.queryByText("Answers")).not.toBeInTheDocument();
        });
    });
});

describe("giving access", () => {
    it("posts user ids, because a grant is written against an account", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "POST", url: /\/access-grants$/, body: { granted: ["u-ana"], failed: [] } },
        ]);

        await user.click(await screen.findByText("Send a gift"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send gift" }));

        await waitFor(() => expect(posted(fetchMock, /access-grants/)).toBeTruthy());
        expect(posted(fetchMock, /access-grants/)).toEqual({ userIds: ["u-ana"], mode: "gift" });
    });

    it("gives to an address with no account; it waits for them to join", async () => {
        // Pathseekers, 2026-11-13: an approved applicant had no account yet.
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "POST", url: /\/access-grants$/, body: { granted: [], pending: ["outsider@example.com"], failed: [] } },
        ]);

        await user.click(await screen.findByText("Send a gift"));
        await screen.findByText("Ana Neto");
        await user.type(screen.getByPlaceholderText(/Search by name/), "outsider@example.com");
        await user.click(await screen.findByText("Send to outsider@example.com"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send gift" }));

        await waitFor(() => expect(posted(fetchMock, /access-grants/)).toBeTruthy());
        expect(posted(fetchMock, /access-grants/)).toEqual({ emails: ["outsider@example.com"], mode: "gift" });
    });

    it("lists approved applicants who have not joined, and gives by their address", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "GET", url: /\/members\/awaiting-account$/, body: { people: [{ email: "malgo@example.com", name: "Malgorzata Grzasko" }] } },
            { method: "POST", url: /\/access-grants$/, body: { granted: [], pending: ["malgo@example.com"], failed: [] } },
        ]);

        await user.click(await screen.findByText("Send a gift"));
        expect(await screen.findByText("Approved, not joined yet")).toBeInTheDocument();
        await user.click(screen.getByText("Malgorzata Grzasko"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send gift" }));

        await waitFor(() => expect(posted(fetchMock, /access-grants/)).toBeTruthy());
        expect(posted(fetchMock, /access-grants/)).toEqual({
            emails: ["malgo@example.com"],
            names: [{ email: "malgo@example.com", name: "Malgorzata Grzasko" }],
            mode: "gift",
        });
    });

    it("shows a waiting gift under Gifted, and can take it back", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "GET", url: /\/access-grants\/pending$/, body: [{ id: "pg-1", email: "malgo@example.com", name: "Malgorzata", createdAt: "2026-11-13T10:00:00Z" }] },
            { method: "DELETE", url: /\/access-grants\/pending\/pg-1$/, status: 200, body: {} },
        ]);

        expect(await screen.findByText("Malgorzata")).toBeInTheDocument();
        expect(screen.getByText(/No account yet/)).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Remove" }));
        await user.click(await screen.findByRole("button", { name: "Take it back" }));
        await waitFor(() => expect(
            fetchMock.mock.calls.some(([u, init]: any) => /pending\/pg-1$/.test(String(u)) && init?.method === "DELETE"),
        ).toBe(true));
    });

    it("sends the note with the gift, and previews it with no price", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "POST", url: /\/access-grants$/, body: { granted: ["u-ana"], failed: [] } },
        ]);

        await user.click(await screen.findByText("Send a gift"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.type(screen.getByPlaceholderText(/Add a note/), "For our session on Tuesday");
        expect(screen.getByText("A gift for you")).toBeInTheDocument();
        expect(screen.getAllByText("For our session on Tuesday").length).toBeGreaterThan(0);
        // You do not leave the price tag on a present.
        expect(screen.queryByText(/24\.00/)).not.toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Send gift" }));

        await waitFor(() => expect(posted(fetchMock, /access-grants/)).toBeTruthy());
        expect(posted(fetchMock, /access-grants/)).toEqual({ userIds: ["u-ana"], note: "For our session on Tuesday", mode: "gift" });
    });

    it("says when a gift was opened, and when it was not yet", async () => {
        renderView([
            { method: "GET", url: /\/access-grants$/, body: [
                { id: "g1", userId: "u-ana", createdAt: "2026-11-13T10:00:00Z", openedAt: "2026-11-14T10:00:00Z", users: { id: "u-ana", name: "Ana Neto", usertag: "ana-neto" } },
                { id: "g2", userId: "u-bo", createdAt: "2026-11-13T10:00:00Z", openedAt: null, users: { id: "u-bo", name: "Bo Silva", usertag: "bo" } },
            ] },
        ]);
        expect(await screen.findByText("Gift · opened 14 Nov")).toBeInTheDocument();
        expect(screen.getByText("Gift · not opened yet")).toBeInTheDocument();
    });

    // Add vs Gift phase 4: a waiting guest who was ADDED reads "Added" (the
    // list now carries kind; every one read "Gift" before), and a gift a buyer
    // paid for says so, apart from the host's own gifts.
    it("labels a waiting add as Added, and a bought gift as bought", async () => {
        renderView([
            { method: "GET", url: /\/access-grants\/pending$/, body: [
                { id: "pg-a", email: "added@example.com", createdAt: "2026-11-13T10:00:00Z", kind: "ADD", saleId: null },
                { id: "pg-b", email: "bought@example.com", createdAt: "2026-11-13T10:00:00Z", kind: "GIFT", saleId: "s-1" },
            ] },
            { method: "GET", url: /\/access-grants$/, body: [
                { id: "g3", userId: "u-rita", createdAt: "2026-11-13T10:00:00Z", openedAt: null, kind: "GIFT", saleId: "s-2", users: { id: "u-rita", name: "Rita", usertag: "rita" } },
            ] },
        ]);
        expect(await screen.findByText(/^Added · No account yet/)).toBeInTheDocument();
        expect(screen.getByText(/^Bought as a gift · No account yet/)).toBeInTheDocument();
        expect(screen.getByText("Bought as a gift · not opened yet")).toBeInTheDocument();
    });

    it("sends a waiting gift's email again", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "GET", url: /\/access-grants\/pending$/, body: [{ id: "pg-1", email: "malgo@example.com", name: "Malgorzata", createdAt: "2026-11-13T10:00:00Z", lastSentAt: "2026-11-14T10:00:00Z" }] },
            { method: "POST", url: /\/access-grants\/pending\/pg-1\/resend$/, status: 200, body: { sent: true } },
        ]);

        expect(await screen.findByText(/Emailed 14 Nov/)).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Send again" }));
        await waitFor(() => expect(
            fetchMock.mock.calls.some(([u, init]: any) => /pending\/pg-1\/resend$/.test(String(u)) && init?.method === "POST"),
        ).toBe(true));
    });

    it("says when a waiting gift was already emailed today", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "GET", url: /\/access-grants\/pending$/, body: [{ id: "pg-1", email: "malgo@example.com", name: "Malgorzata", createdAt: "2026-11-13T10:00:00Z", lastSentAt: "2026-11-14T10:00:00Z" }] },
            { method: "POST", url: /\/access-grants\/pending\/pg-1\/resend$/, status: 200, body: { sent: false, alreadySentToday: true } },
        ]);
        await user.click(await screen.findByRole("button", { name: "Send again" }));
        await waitFor(() => expect((fetchMock as any).toast).toHaveBeenCalledWith("Already sent today"));
    });

    it("says so when only some of them landed", async () => {
        /*
         * The endpoint reports per-person outcomes rather than failing the
         * batch. Silently claiming five when three landed is worse than the
         * failure itself.
         */
        const user = userEvent.setup();
        renderView([
            { method: "POST", url: /\/access-grants$/, body: { granted: ["u-ana"], failed: ["u-bo"] } },
        ]);

        await user.click(await screen.findByText("Send a gift"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByText("Bo Silva"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send gift" }));

        expect(await screen.findByText("1 added, 1 could not be.")).toBeInTheDocument();
    });
});

describe("inviting to buy", () => {
    it("posts a member by handle, never also by address", async () => {
        // Both would be one person, two invitation rows and two emails.
        const user = userEvent.setup();
        const fetchMock = renderView([{ method: "POST", url: /\/invitations$/, body: { sent: 1 } }]);

        await user.click(await screen.findByText("Invite to buy"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send invitations" }));

        await waitFor(() => expect(posted(fetchMock, /invitations/)).toBeTruthy());
        const body = posted(fetchMock, /invitations/);
        expect(body.usertags).toEqual(["ana-neto"]);
        expect(body.emails).toBeUndefined();
    });

    it("reaches somebody with no account at all", async () => {
        // This is most of what inviting is for, and it is exactly what the
        // grant flow above must not do.
        const user = userEvent.setup();
        const fetchMock = renderView([{ method: "POST", url: /\/invitations$/, body: { sent: 1 } }]);

        await user.click(await screen.findByText("Invite to buy"));
        await screen.findByText("Ana Neto");
        await user.type(screen.getByPlaceholderText(/Search by name/), "outsider@example.com");
        await user.click(await screen.findByText("Invite outsider@example.com"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send invitations" }));

        await waitFor(() => expect(posted(fetchMock, /invitations/)).toBeTruthy());
        expect(posted(fetchMock, /invitations/).emails).toEqual(["outsider@example.com"]);
    });

    it("carries the shared note and one person's own note", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([{ method: "POST", url: /\/invitations$/, body: { sent: 2 } }]);

        await user.click(await screen.findByText("Invite to buy"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByText("Bo Silva"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));

        await user.type(screen.getByPlaceholderText(/Add a note/), "Thought of you");
        await user.click(screen.getAllByRole("button", { name: "Write to them" })[0]);
        await user.type(screen.getByPlaceholderText(/Write to Ana Neto/), "Yours is chapter three");
        await user.click(screen.getByRole("button", { name: "Save" }));
        await user.click(screen.getByRole("button", { name: "Send invitations" }));

        await waitFor(() => expect(posted(fetchMock, /invitations/)).toBeTruthy());
        const body = posted(fetchMock, /invitations/);
        expect(body.customMessage).toBe("Thought of you");
        // Only Ana. Bo never wrote one, and an empty override would replace
        // his shared note with nothing.
        expect(body.perRecipientMessages).toEqual([
            { usertag: "ana-neto", message: "Yours is chapter three" },
        ]);
    });

    it("shows the price in the preview, because an invitation is not a gift", async () => {
        const user = userEvent.setup();
        renderView();

        await user.click(await screen.findByText("Invite to buy"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));

        // 2400 cents. A preview that hid what the email says would defeat the
        // point of previewing it.
        expect(await screen.findByText(/24/)).toBeInTheDocument();
    });

    it("keeps the staged list and shows why when the send fails", async () => {
        const user = userEvent.setup();
        renderView([
            { method: "POST", url: /\/invitations$/, status: 403, body: { error: "Nope." } },
        ]);

        await user.click(await screen.findByText("Invite to buy"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send invitations" }));

        expect(await screen.findByText("You don't have permission to manage this product."))
            .toBeInTheDocument();
    });
});

describe("giving away a specific variant", () => {
    it("sends the chosen variant with the grant", async () => {
        /*
         * Stock lives on the variant, and a grant consumes it. Giving away a
         * Large is not giving away a Small, so the endpoint has to be told
         * which shelf the unit came off.
         */
        const user = userEvent.setup();
        const fetchMock = renderView(
            [{ method: "POST", url: /\/access-grants$/, body: { granted: ["u-ana"], failed: [] } }],
            WITH_VARIANTS,
        );

        await user.click(await screen.findByText("Send a gift"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Choose a variant" }));
        // Small is the only one with stock, so it is already selected.
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send gift" }));

        await waitFor(() => expect(posted(fetchMock, /access-grants/)).toBeTruthy());
        expect(posted(fetchMock, /access-grants/).tierAssignments).toEqual([
            { userId: "u-ana", tierId: "t-small" },
        ]);
    });

    it("shows an out-of-stock variant without letting it be chosen", async () => {
        const user = userEvent.setup();
        renderView([], WITH_VARIANTS);

        await user.click(await screen.findByText("Send a gift"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Choose a variant" }));

        expect(screen.getByText("Large").closest("button")).toBeDisabled();
        expect(screen.getByText("Out of stock")).toBeInTheDocument();
        expect(screen.getByText("2 left")).toBeInTheDocument();
    });

    it("does not ask for a variant when INVITING", async () => {
        // An invitation is to the product. The buyer picks a variant at
        // checkout, so asking the seller to choose would be asking them to
        // decide something that is not theirs to decide.
        const user = userEvent.setup();
        renderView([], WITH_VARIANTS);

        await user.click(await screen.findByText("Invite to buy"));
        await user.click(await screen.findByText("Ana Neto"));

        expect(screen.getByRole("button", { name: "Write and preview" })).toBeInTheDocument();
        expect(screen.queryByText("Choose a variant")).not.toBeInTheDocument();
    });

    it("skips the step on a product with no variants", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView(
            [{ method: "POST", url: /\/access-grants$/, body: { granted: ["u-ana"], failed: [] } }],
        );

        await user.click(await screen.findByText("Send a gift"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Write and preview" }));
        await user.click(screen.getByRole("button", { name: "Send gift" }));

        await waitFor(() => expect(posted(fetchMock, /access-grants/)).toBeTruthy());
        expect(posted(fetchMock, /access-grants/).tierAssignments).toBeUndefined();
    });
});

describe("customers: repeat checkouts by the same person", () => {
    function render(customers: unknown[]) {
        mockFetch([
            { method: "GET", url: /\/access-grants$/, body: [] },
            { method: "GET", url: /\/invitations$/, body: [] },
            { method: "GET", url: /\/customers$/, body: customers },
            ROSTER,
        ]);
        renderWithConfig(
            <BuyersView product={PRODUCT} onUpdate={vi.fn()} showToast={vi.fn()} communityTag="c" currentUserId="u-own" />,
        );
    }
    const ana = { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", profileImage: null };
    const bo = { id: "u-bo", name: "Bo Silva", usertag: "bo-silva", profileImage: null };

    it("tells identical-looking rows apart: each shows its date, and a person's later checkouts are numbered", async () => {
        render([
            { id: "s3", grossAmount: 0, currency: "EUR", createdAt: "2026-03-01T10:00:00Z", guestEmail: null, user: ana },
            { id: "s2", grossAmount: 0, currency: "EUR", createdAt: "2026-02-01T10:00:00Z", guestEmail: null, user: bo },
            { id: "s1", grossAmount: 0, currency: "EUR", createdAt: "2026-01-01T10:00:00Z", guestEmail: null, user: ana },
        ]);

        expect(await screen.findAllByText("Ana Neto")).toHaveLength(2);
        // Ana's second checkout is marked; her first and Bo's only one are not.
        expect(screen.getAllByText(/Checkout #2 by this person/)).toHaveLength(1);
        expect(screen.queryByText(/Checkout #1/)).not.toBeInTheDocument();
        expect(screen.getAllByText(/Mar 1|1 Mar/).length).toBeGreaterThan(0);
    });

    it("does not mark a person who checked out once", async () => {
        render([{ id: "s1", grossAmount: 2400, currency: "EUR", createdAt: "2026-01-01T10:00:00Z", guestEmail: null, user: ana }]);
        expect(await screen.findByText("Ana Neto")).toBeInTheDocument();
        expect(screen.queryByText(/Checkout #/)).not.toBeInTheDocument();
    });
});

describe("Add people (a plain add, not a gift; backend docs/features/add-vs-gift.md)", () => {
    it("posts mode add with the note kept private, and says Added", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "POST", url: /\/access-grants$/, body: { granted: ["u-ana"], failed: [] } },
        ]);
        await user.click(await screen.findByText("Add people"));
        await user.click(await screen.findByText("Ana Neto"));
        await user.click(screen.getByRole("button", { name: "Review" }));
        expect(screen.getByText("Private note (optional)")).toBeInTheDocument();
        await user.type(screen.getByPlaceholderText(/Only you and your team see this/), "Paid by transfer");
        await user.click(screen.getByRole("button", { name: "Add" }));
        await waitFor(() => expect(posted(fetchMock, /access-grants/)).toBeTruthy());
        expect(posted(fetchMock, /access-grants/)).toEqual({ userIds: ["u-ana"], note: "Paid by transfer", mode: "add" });
    });

    it("marks an added person as Added, and a gift as a gift", async () => {
        renderView([
            { method: "GET", url: /\/access-grants$/, body: [
                { id: "g1", userId: "u-ana", kind: "ADD", createdAt: "2026-11-13T10:00:00Z", openedAt: null, users: { id: "u-ana", name: "Ana Neto", usertag: "ana-neto" } },
                { id: "g2", userId: "u-bo", kind: "GIFT", createdAt: "2026-11-13T10:00:00Z", openedAt: null, users: { id: "u-bo", name: "Bo Silva", usertag: "bo" } },
            ] },
        ]);
        expect(await screen.findByText("Added")).toBeInTheDocument();
        expect(screen.getByText("Gift · not opened yet")).toBeInTheDocument();
    });
});

/*
 * Add vs Gift phase 5 (backend docs/features/add-vs-gift.md): fixing a
 * mistake. Name a guest still waiting for their account; an undo window and a
 * missing-name nudge before anyone is emailed (products and courses alike).
 */
describe("fixing a mistake on Buyers", () => {
    it("names a waiting guest who was added without one", async () => {
        const user = userEvent.setup();
        const fetchMock = renderView([
            { method: "GET", url: /\/access-grants\/pending$/, body: [{ id: "pg-r", email: "rui@ruibarros.com", createdAt: "2026-11-18T09:55:00Z", kind: "ADD" }] },
            { method: "PATCH", url: /\/access-grants\/pending\/pg-r$/, body: { id: "pg-r", email: "rui@ruibarros.com", name: "Rui Barros" } },
        ]);
        await user.click(await screen.findByRole("button", { name: "Add name" }));
        await user.type(screen.getByPlaceholderText("Their name"), "Rui Barros");
        await user.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(screen.getByText("Rui Barros")).toBeInTheDocument());
        const call = fetchMock.mock.calls.find(([url, init]: any) => /pending\/pg-r$/.test(String(url)) && init?.method === "PATCH");
        expect(JSON.parse((call![1] as RequestInit).body as string)).toEqual({ name: "Rui Barros" });
        expect((fetchMock as any).toast).toHaveBeenCalledWith("Name saved");
    });
});

/*
 * The manage-tabs redesign (the Buyers and Attendees boards): the standard
 * header with every action in it, a switch between the three lists, a search
 * over the one showing, and a table whose buyer rows are whole buttons. A row
 * shows the person by name and @usertag and never their email.
 */
describe("the redesigned Buyers tab", () => {
    const ana = { id: "u-ana", name: "Ana Neto", usertag: "ana-neto", email: "ana@example.com", profileImage: null };
    const bo = { id: "u-bo", name: "Bo Silva", usertag: "bo-silva", email: "bo@example.com", profileImage: null };
    const SALE_ANA = { id: "s1", grossAmount: 2400, currency: "EUR", createdAt: "2026-03-01T10:00:00Z", guestEmail: "ana@example.com", tier: { id: "t1", name: "Standard" }, user: ana };
    const SALE_BO = { id: "s2", grossAmount: 0, currency: "EUR", createdAt: "2026-03-02T10:00:00Z", guestEmail: null, tier: { id: "t1", name: "Standard" }, user: bo };

    function renderTab({ customers = [] as unknown[], grants = [] as unknown[], invites = [] as unknown[], product = PRODUCT as any, readOnly = false, extra = [] as any[] } = {}) {
        const fetchMock = mockFetch([
            ...extra,
            { method: "GET", url: /\/access-grants$/, body: grants },
            { method: "GET", url: /\/invitations$/, body: invites },
            { method: "GET", url: /\/customers$/, body: customers },
            ROSTER,
        ]);
        const view = <BuyersView product={product} onUpdate={vi.fn()} showToast={vi.fn()} communityTag="c" currentUserId="u-own" />;
        renderWithConfig(readOnly ? <ManageAccessProvider canEdit={false}>{view}</ManageAccessProvider> : view);
        return fetchMock;
    }

    it("uses the standard header: title, count, subtitle and every action", async () => {
        renderTab({ customers: [SALE_ANA] });
        await screen.findByText("Ana Neto");
        const header = screen.getByTestId("manage-section-header");
        expect(within(header).getByText("Buyers")).toBeInTheDocument();
        expect(within(header).getByText("1")).toBeInTheDocument();
        expect(within(header).getByText("Everyone who has this product. Open someone for their purchase and files.")).toBeInTheDocument();
        for (const name of ["Export", "Add people", "Send a gift", "Invite to buy"]) {
            expect(within(header).getByRole("button", { name })).toBeInTheDocument();
        }
    });

    it("says course on a course", async () => {
        renderTab({ customers: [SALE_ANA], product: { ...PRODUCT, productType: "COURSE" } });
        expect(await screen.findByText("Everyone who has this course. Open someone for their purchase.")).toBeInTheDocument();
    });

    it("hides the actions from a read-only viewer, but still lets them export", async () => {
        renderTab({ customers: [SALE_ANA], readOnly: true });
        await screen.findByText("Ana Neto");
        expect(screen.queryByRole("button", { name: "Add people" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Send a gift" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Invite to buy" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    });

    it("labels the columns Buyer, Option, Paid, Bought", async () => {
        renderTab({ customers: [SALE_ANA] });
        await screen.findByText("Ana Neto");
        expect(screen.getByText("Buyer")).toBeInTheDocument();
        expect(screen.getByText("Option")).toBeInTheDocument();
        expect(screen.getByText("Paid")).toBeInTheDocument();
        // "Bought" is the column and the switch's first list.
        expect(screen.getAllByText("Bought").length).toBeGreaterThanOrEqual(2);
    });

    it("shows name, @usertag, option, paid and date on the row, and never the email", async () => {
        renderTab({ customers: [SALE_ANA] });
        const row = await screen.findByRole("button", { name: /Ana Neto/ });
        expect(within(row).getByText("@ana-neto")).toBeInTheDocument();
        expect(within(row).getByText("Standard")).toBeInTheDocument();
        expect(within(row).getByText(/24\.00/)).toBeInTheDocument();
        expect(within(row).getByText("1 Mar 2026")).toBeInTheDocument();
        expect(screen.queryByText(/ana@example\.com/)).not.toBeInTheDocument();
    });

    it("opens the purchase from anywhere on the row", async () => {
        const fetchMock = renderTab({
            customers: [SALE_ANA],
            extra: [{ method: "GET", url: /\/customers\/s1$/, body: { licenseTerms: null, downloads: [{ name: "Guide.pdf", used: 1, max: 3 }], linkOpens: [] } }],
        });
        const row = await screen.findByRole("button", { name: /Ana Neto/ });
        await userEvent.click(within(row).getByText("Standard"));
        expect((await screen.findAllByText("1 of 3 downloads"))[0]).toBeInTheDocument();
        expect(fetchMock.mock.calls.some(([u]: any) => /\/customers\/s1$/.test(String(u)))).toBe(true);
    });

    it("searches the list by name, @usertag and email, without showing the email", async () => {
        const user = userEvent.setup();
        renderTab({ customers: [SALE_ANA, SALE_BO] });
        await screen.findByText("Ana Neto");
        const search = screen.getByRole("searchbox", { name: "Search this list" });

        await user.type(search, "bo@example");
        expect(screen.queryByText("Ana Neto")).not.toBeInTheDocument();
        expect(screen.getByText("Bo Silva")).toBeInTheDocument();
        expect(screen.queryByText(/bo@example\.com/)).not.toBeInTheDocument();

        await user.clear(search);
        await user.type(search, "@ana");
        expect(screen.getByText("Ana Neto")).toBeInTheDocument();
        expect(screen.queryByText("Bo Silva")).not.toBeInTheDocument();

        await user.clear(search);
        await user.type(search, "zzz");
        expect(screen.getByText("No one here matches “zzz”.")).toBeInTheDocument();
    });

    it("switches between Bought, Added and gifted, and Invited", async () => {
        const user = userEvent.setup();
        renderTab({
            customers: [SALE_ANA],
            grants: [{ id: "g1", userId: "u-bo", kind: "GIFT", createdAt: "2026-11-13T10:00:00Z", openedAt: null, users: bo }],
            invites: [{ id: "i1", email: "cy@example.com", status: "PENDING", sendCount: 1, invitedAt: "2026-11-13T10:00:00Z", users: null }],
        });
        await screen.findByText("Ana Neto");
        expect(screen.getByRole("tab", { name: /^Bought/ })).toHaveAttribute("aria-selected", "true");
        expect(screen.queryByText("Bo Silva")).not.toBeInTheDocument();

        await user.click(screen.getByRole("tab", { name: /^Added and gifted/ }));
        expect(screen.getByText("Bo Silva")).toBeInTheDocument();
        expect(screen.getByText("Gift · not opened yet")).toBeInTheDocument();
        expect(screen.queryByText("Ana Neto")).not.toBeInTheDocument();

        await user.click(screen.getByRole("tab", { name: /^Invited/ }));
        expect(screen.getAllByText("cy@example.com").length).toBeGreaterThan(0);
        expect(screen.getByText("Pending")).toBeInTheDocument();
    });

    it("lands on the list that has people when nobody has bought yet", async () => {
        renderTab({ grants: [{ id: "g1", userId: "u-bo", kind: "ADD", createdAt: "2026-11-13T10:00:00Z", openedAt: null, users: bo }] });
        expect(await screen.findByText("Bo Silva")).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: /^Added and gifted/ })).toHaveAttribute("aria-selected", "true");
    });

    it("shows the shared empty state, and no switch, when nobody has it", async () => {
        renderTab();
        const empty = await screen.findByTestId("manage-empty-state");
        expect(within(empty).getByText("Nobody has bought this yet")).toBeInTheDocument();
        expect(within(empty).getByText("Purchases, gifts and invitations show up here as they come in.")).toBeInTheDocument();
        expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    });

    it("uses the shared empty state for an empty list behind the switch too", async () => {
        const user = userEvent.setup();
        renderTab({ customers: [SALE_ANA] });
        await screen.findByText("Ana Neto");
        await user.click(screen.getByRole("tab", { name: /^Invited/ }));
        const empty = screen.getByTestId("manage-empty-state");
        expect(within(empty).getByText("No invitations sent")).toBeInTheDocument();
        expect(within(empty).queryByRole("button")).not.toBeInTheDocument();
    });
});
