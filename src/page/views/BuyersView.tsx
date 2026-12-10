"use client";

import * as React from "react";
import { useProductManagementConfig, useJsonHeaders } from "../../config";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import { useCan } from "../../lib/manageAccess";
import {
    PersonPickerModal, ResponsiveDrawer,
    userIdsOf, emailsOf, recipientsToApi, perRecipientMessages,
    ExportMenu, downloadTable,
    ManageSectionHeader, EmptyState, PeopleIcon, InviteIcon,
    type Recipient, type PersonPickerTierStep, type ExportFormat,
} from "@cobuntu/management-ui-shared";
import { buyersExportTable, formAnswerRows } from "./buyersExport";
import { ModalShell } from "../helpers";
import {
    TOKENS, ROW_HOVER, OUTLINE_BUTTON, OUTLINE_BUTTON_SMALL, PRIMARY_BUTTON_SMALL, PillButton,
    TableCard, TableHead, TableRows, StatusWord, SearchField, Segments,
    ChevronRightIcon, DownloadIcon as ExportIcon,
} from "../../ui/manage-table";

import { useProductT } from "../../i18n/productCopy";
import { Undo2 } from "lucide-react";
import {
    ActiveFilterChips, AnswerTag, GroupHeader, NoFilterMatches, PeopleFilterToolbar, ShownCount, usePeopleFilters,
    type PeopleFilterConfig,
} from "../../components/peopleFilters/PeopleFilters";
import {
    activeCount, answerColumns, answerValues, applyFilters, groupPeople, NO_FILTERS, questionsOf, sortPeople,
    type GroupKey, type Person, type SortKey,
} from "../../components/peopleFilters/engine";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../../ui/modal-heading";
/**
 * Who has this product, and who was asked to buy it.
 *
 * ── Two actions that are NOT the same feature ───────────────────────────────
 *
 * GIVE ACCESS hands the product over for free. Not a sale: no commission, no
 * ledger row, no Stripe. Revocable.
 *
 * INVITE TO BUY sends an email. They still pay — accepting a priced product
 * returns `needs_payment` and routes to checkout, exactly as accepting an
 * invitation to a paid event does.
 *
 * They differ in the one respect that matters, whether money moves, which is
 * why they are two buttons and not one with a toggle. A single control with a
 * "free?" checkbox is how a paid product gets given away by a mis-click.
 *
 * ── Both use the same picker as Hosts and Collaborators ─────────────────────
 *
 * Step one is the community roster; only the second step differs — consequences
 * for the grant, a note and an email preview for the invitation. Four surfaces,
 * one component, which is the point: the previous co-seller modal was a
 * separate implementation and had never worked.
 *
 * ── The look (manage-tabs redesign, the Buyers and Attendees boards) ─────────
 *
 * The event Attendees system, applied here: the standard tab header with every
 * action in it, a pill switch between the three lists (Bought, Added and
 * gifted, Invited), a search over the one showing, and a table in a page-colour
 * card. A buyer row is a whole button opening their purchase; it shows the
 * person by name and @usertag, never their email (the search still finds by
 * email, and the drawer and the export carry it).
 *
 *   GET    /products/:id/access-grants
 *   POST   /products/:id/access-grants        { userIds }
 *   DELETE /products/:id/access-grants/:userId
 *   GET    /products/:id/invitations
 *   POST   /products/:id/invitations          { usertags, emails, customMessage }
 *   DELETE /products/:id/invitations/:invitationId
 */

interface Grant {
    id: string;
    userId: string;
    note?: string | null;
    createdAt: string;
    /** When they first unwrapped the gift; null = not opened yet. */
    openedAt?: string | null;
    /** GIFT (Send a gift) or ADD (Add people, not a gift). backend docs/features/add-vs-gift.md */
    kind?: "GIFT" | "ADD";
    /** Set when a buyer PAID for this gift (gift-purchases.md): not the host's. */
    saleId?: string | null;
    users?: { id: string; name?: string | null; usertag?: string | null; profileImage?: string | null; email?: string | null } | null;
}

/** A gift held for an address with no account yet (it turns real when they join). */
interface PendingGrant {
    id: string;
    email: string;
    name?: string | null;
    note?: string | null;
    createdAt: string;
    /** When the gift email last went out ("Send again" moves it). */
    lastSentAt?: string | null;
    kind?: "GIFT" | "ADD";
    /** Set when a buyer PAID for this gift (gift-purchases.md): not the host's. */
    saleId?: string | null;
}

interface Invitation {
    id: string;
    email: string;
    status: string;
    sendCount: number;
    invitedAt: string;
    users?: { id: string; name?: string | null; usertag?: string | null; profileImage?: string | null } | null;
}

/**
 * Someone who actually ACQUIRED this product themselves — free or paid.
 *
 * Neither a grant (the seller gave it away) nor an invitation (asked to pay,
 * still pending): this is a real checkout, which is why it needs its own
 * section. A free one is the bug this closes — it used to appear nowhere but
 * a €0.00 line on the Ledger tab.
 */
interface Customer {
    id: string;
    grossAmount: number;
    currency: string;
    createdAt: string;
    guestEmail: string | null;
    user: { id: string; name?: string | null; usertag?: string | null; profileImage?: string | null; email?: string | null } | null;
    /** The tier bought and its form's answers (T-397, for the export). */
    tier?: { id: string; name: string } | null;
    formAnswers?: { fields: Array<{ id: string; type?: string; label?: string; options?: Array<{ id: string; label: string }> }>; answer: Record<string, unknown> } | null;
}

/**
 * One customer's download usage vs. cap, and the licence if the tier carries
 * one — fetched lazily, per row, when a seller expands it. "How many
 * downloads from how many possible" was the exact ask; a cap of `null` means
 * unlimited (a stray 0/negative value on the tier reads the same way).
 */
interface CustomerDetail {
    licenseTerms: string | null;
    downloads: { name: string; used: number; max: number | null }[];
    linkOpens: { name: string; opens: number }[];
}

/** The three lists behind the switch: who bought it, who was given it, who was asked. */
type Segment = "bought" | "gifted" | "invited";

/*
 * Column templates as literals, shared by each table's header and its rows so
 * the two cannot misalign, and spelled out whole so the host's Tailwind build
 * finds them. Desktop only: on a phone every row is a single column.
 */
const BUYER_COLS = "md:grid-cols-[minmax(0,1fr)_150px_110px_140px_20px]";
/* The same table with the answer being filtered on as one more column (so the
   seller sees why each person matched). On a phone it is a line under the name. */
const BUYER_COLS_ANSWER = "md:grid-cols-[minmax(0,1fr)_150px_110px_170px_140px_20px]";
const GIFT_COLS = "md:grid-cols-[minmax(0,1fr)_minmax(0,260px)_auto]";
/* A gift or invitation row: stacked on a phone (person, status, actions, each
   under the name), the three columns from md up. Not a button: these rows
   carry their own actions, and a row-sized button around buttons is invalid. */
const GIFT_ROW = `flex flex-col gap-2 px-4 py-3 md:grid md:items-center md:gap-4 md:px-5 ${GIFT_COLS}`;

export function BuyersView({
    product,
    onUpdate,
    showToast,
    canEdit = true,
    communityTag,
    currentUserId,
}: {
    product: any;
    onUpdate: () => void | Promise<void>;
    showToast: (msg: string) => void;
    canEdit?: boolean;
    communityTag?: string | null;
    currentUserId?: string | null;
}) {
  const tp = useProductT("marketplaceUi.productUi");
    const { apiBaseUrl, authHeaders, UserAvatar: ConfigAvatar, undoSeconds: configUndo } = useProductManagementConfig();
    /* Seconds to change their mind before anyone is emailed (add-vs-gift.md phase 5). */
    const undoSeconds = configUndo ?? 8;
    const jsonHeaders = useJsonHeaders();
    const UserAvatar = ConfigAvatar ?? UserAvatarFallback;

    const [grants, setGrants] = React.useState<Grant[] | null>(null);
    const [pendingGrants, setPendingGrants] = React.useState<PendingGrant[]>([]);
    /* Approved applicants with no account yet. Only a leader who reviews
       applications may list them; anyone else gets nothing here. */
    const [awaiting, setAwaiting] = React.useState<Array<{ email: string; name: string | null }>>([]);
    const [confirmRevokePending, setConfirmRevokePending] = React.useState<PendingGrant | null>(null);
    /** The waiting gift whose email is being sent again, if any. */
    const [resendingId, setResendingId] = React.useState<string | null>(null);
    /* Naming a waiting guest (add-vs-gift.md phase 5). */
    const [renamingId, setRenamingId] = React.useState<string | null>(null);
    const [nameDraft, setNameDraft] = React.useState("");
    const isCourse = product?.productType === "COURSE";
    const [invites, setInvites] = React.useState<Invitation[] | null>(null);
    const [customers, setCustomers] = React.useState<Customer[] | null>(null);
    /** The customer whose download/licence detail is open in the drawer, if any. */
    const [detailCustomer, setDetailCustomer] = React.useState<Customer | null>(null);
    /* Keyed by sale id. "loading"/"error" are states, not data — kept in the
       same map rather than a parallel one so there is one source of truth per
       row and no risk of the two falling out of sync. */
    const [customerDetails, setCustomerDetails] = React.useState<Record<string, CustomerDetail | "loading" | "error">>({});
    /* "grant" = Send a gift, "add" = Add people (a plain add, not a gift). */
    const [mode, setMode] = React.useState<null | "grant" | "add" | "invite">(null);
    const [confirmRevoke, setConfirmRevoke] = React.useState<Grant | null>(null);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    /** The list showing. Null until someone picks: see `active` below. */
    const [segment, setSegment] = React.useState<Segment | null>(null);
    const [query, setQuery] = React.useState("");
    /* Filter, sort and group for the Bought list (the other two lists are short and have no options to filter by). */
    const pf = usePeopleFilters();
    const tf = React.useCallback((key: string, values?: Record<string, string | number>) => tp(`peopleFilters.${key}`, values), [tp]);

    /*
     * Both signals, and-ed — the same gate Collaborators uses. Giving a product
     * away changes who has it without anyone paying, so a leader of a community
     * that merely CARRIES this product does not get to decide it.
     */
    const pageAllowsEditing = useCan("people"); // item roles: the buyers side
    const mayEdit = canEdit && pageAllowsEditing;

    const load = React.useCallback(async () => {
        const headers = authHeaders();
        const [g, i, c, p] = await Promise.all([
            fetch(`${apiBaseUrl}/api/products/${product.id}/access-grants`, { headers })
                .then((r) => (r.ok ? r.json() : [])).catch(() => []),
            fetch(`${apiBaseUrl}/api/products/${product.id}/invitations`, { headers })
                .then((r) => (r.ok ? r.json() : [])).catch(() => []),
            fetch(`${apiBaseUrl}/api/products/${product.id}/customers`, { headers })
                .then((r) => (r.ok ? r.json() : [])).catch(() => []),
            fetch(`${apiBaseUrl}/api/products/${product.id}/access-grants/pending`, { headers })
                .then((r) => (r.ok ? r.json() : [])).catch(() => []),
        ]);
        setGrants(Array.isArray(g) ? g : []);
        setPendingGrants(Array.isArray(p) ? p : []);
        setInvites(Array.isArray(i) ? i : []);
        setCustomers(Array.isArray(c) ? c : []);
    }, [apiBaseUrl, authHeaders, product.id]);

    React.useEffect(() => { load(); }, [load]);

    React.useEffect(() => {
        if (!communityTag || !mayEdit) { setAwaiting([]); return; }
        let cancelled = false;
        fetch(`${apiBaseUrl}/api/communities/${encodeURIComponent(communityTag)}/members/awaiting-account`, { headers: authHeaders() })
            .then((r) => (r.ok ? r.json() : { people: [] }))
            .then((data) => { if (!cancelled) setAwaiting(Array.isArray(data?.people) ? data.people : []); })
            .catch(() => { if (!cancelled) setAwaiting([]); });
        return () => { cancelled = true; };
    }, [apiBaseUrl, authHeaders, communityTag, mayEdit]);

    /**
     * Open a customer's download/licence detail in the drawer, fetched once
     * and cached in `customerDetails` — reopening the same customer does not
     * re-fetch. This used to expand the row in place; every row below it
     * shoved down the page, and a data panel (several download-usage lines
     * plus a licence paragraph) crammed into an indented strip under a list
     * row read cramped no matter how it was styled.
     */
    const openCustomer = React.useCallback(async (customer: Customer) => {
        setDetailCustomer(customer);
        if (customerDetails[customer.id] !== undefined) return;
        setCustomerDetails((d) => ({ ...d, [customer.id]: "loading" }));
        try {
            const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/customers/${customer.id}`, { headers: authHeaders() });
            if (!res.ok) throw new Error(String(res.status));
            const body = await res.json();
            setCustomerDetails((d) => ({ ...d, [customer.id]: body }));
        } catch {
            setCustomerDetails((d) => ({ ...d, [customer.id]: "error" }));
        }
    }, [apiBaseUrl, authHeaders, product.id, customerDetails]);

    /* Approved applicants to offer, minus anyone already holding a waiting gift. */
    const awaitingToOffer = React.useMemo(() => {
        const held = new Set(pendingGrants.map((p) => p.email.toLowerCase()));
        return awaiting.filter((a) => !held.has(a.email.toLowerCase()));
    }, [awaiting, pendingGrants]);

    /** Everyone who already has it or has been asked — never offered again. */
    const excludeUserIds = React.useMemo(() => [
        ...(grants ?? []).map((g) => g.userId),
        ...(invites ?? []).map((i) => i.users?.id).filter((x): x is string => !!x),
        ...(customers ?? []).map((c) => c.user?.id).filter((x): x is string => !!x),
        ...(product?.ownerId ? [product.ownerId] : []),
    ], [grants, invites, customers, product?.ownerId]);

    /*
     * Which variant is being given away.
     *
     * Stock lives on the variant — giving away a Large is not giving away a
     * Small — and since a grant now consumes that variant's stock, the seller
     * has to say which one. Invitations below deliberately have no tier step:
     * an invitation is to the product, and the buyer picks a variant at
     * checkout.
     *
     * Feature-detected on the payload for the same reason the events modal is:
     * `remaining` only arrives once the tier-bound-capacity backend is
     * deployed, and presenting an unknown as "no limit" is the mistake that
     * had the public API reporting every tier available forever.
     */
    const variants: any[] = product?.tiers || [];
    const hasStockInfo = variants.length > 0
        && variants.every((t) => typeof t?.remaining === "number" || t?.remaining === null);

    const tierStep: PersonPickerTierStep | undefined = hasStockInfo ? {
        tiers: variants.map((t) => ({
            id: t.id,
            name: t.name,
            remaining: typeof t.remaining === "number" ? t.remaining : null,
            soldOut: typeof t.remaining === "number" && t.remaining <= 0,
        })),
        copy: {
            stepLabel: tp("buyersView.chooseAVariant"),
            subtitle: tp("buyersView.whichOneAreYouGiving"),
            remaining: (n) => `${n} left`,
            unlimited: tp("buyersView.noLimit"),
            soldOut: tp("buyersView.outOfStock"),
            allFull: tp("buyersView.everyVariantIsOutOf"),
            summary: (n, name) => `${n} going to ${name}`,
            overBy: (n, name) => `${n} more than ${name} has left.`,
            importPreviewTitle: tp("buyersView.checkThisImport"),
            importReady: (n) => `${n} ${n === 1 ? "row" : "rows"} will be added.`,
            importProblems: (n) => `${n} ${n === 1 ? "row" : "rows"} cannot be added.`,
            problemUnknownTier: (name) => tp("buyersView.noVariantCalled", { name: name }),
            problemNoTier: tp("buyersView.noVariantChosen"),
            problemTierFull: tp("buyersView.thatVariantIsOutOf"),
            importConfirm: tp("buyersView.giveThese"),
            importCancel: tp("buyersView.discardImport"),
        },
    } : undefined;

    /*
     * A GIFT (backend docs/features/gifts.md). The note goes in the gift email
     * and stays with the gift, so the person reads it when they unwrap it and
     * every time they open it from their library.
     */
    async function giveAccess(recipients: Recipient[], message?: string | null, how: "gift" | "add" = "gift") {
        /* Accounts by id; addresses with no account become gifts that wait for
           them to join (an approved applicant, a speaker). */
        const userIds = userIdsOf(recipients);
        const emails = emailsOf(recipients);
        if (userIds.length === 0 && emails.length === 0) throw new Error("Choose at least one person.");
        const names = recipients
            .filter((r) => !r.id && r.email && r.name)
            .map((r) => ({ email: r.email!, name: String(r.name) }));
        /* An address has no id to key a per-person variant on, so it takes the
           variant chosen for the batch. */
        const emailTierId = recipients.find((r) => !r.id && r.tierId)?.tierId;
        /* Per person, because an imported list can mix variants. The server
           checks every id belongs to this product and refuses otherwise. */
        const tierAssignments = recipients
            .filter((r) => r.id && r.tierId)
            .map((r) => ({ userId: r.id!, tierId: r.tierId! }));
        const payload = JSON.stringify({
            userIds: userIds.length > 0 ? userIds : undefined,
            emails: emails.length > 0 ? emails : undefined,
            names: names.length > 0 ? names : undefined,
            tierId: emailTierId || undefined,
            tierAssignments: tierAssignments.length > 0 ? tierAssignments : undefined,
            note: message?.trim() || undefined,
            // A plain add keeps the note private to managers (add-vs-gift.md).
            mode: how,
        });
        const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/access-grants`, {
            method: "POST",
            headers: jsonHeaders(),
            body: payload,
            /* The undo window can end because the tab closed; keepalive still
               delivers it. Browsers cap that body near 64 KB. */
            keepalive: payload.length < 60_000,
        });
        if (!res.ok) {
            const body = await res.json().catch(() => null);
            if (res.status === 403) throw new Error("You don't have permission to manage this product.");
            throw new Error(body?.error || `Could not send the gift (${res.status})`);
        }
        /*
         * The endpoint reports per-person outcomes rather than failing the
         * batch, so a partial result has to be SAID. Silently claiming five
         * when three landed is worse than the failure.
         */
        const body = await res.json().catch(() => ({ granted: userIds, pending: emails, failed: [] }));
        if (Array.isArray(body.failed) && body.failed.length > 0) {
            const done = (body.granted?.length ?? 0) + (body.pending?.length ?? 0);
            const reasons = body.failed
                .filter((f: any) => f && typeof f === "object" && f.reason)
                .map((f: any) => `${f.email || "someone"}: ${f.reason}`);
            throw new Error(`${done} added, ${body.failed.length} could not be.${reasons.length > 0 ? ` ${reasons.join("; ")}` : ""}`);
        }
    }

    async function sendInvites(recipients: Recipient[], message: string | null) {
        const { usertags, emails } = recipientsToApi(recipients);
        if (usertags.length === 0 && emails.length === 0) {
            throw new Error("Choose at least one person.");
        }
        const overrides = perRecipientMessages(recipients);
        const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/invitations`, {
            method: "POST",
            headers: jsonHeaders(),
            body: JSON.stringify({
                usertags: usertags.length > 0 ? usertags : undefined,
                emails: emails.length > 0 ? emails : undefined,
                customMessage: message || undefined,
                perRecipientMessages: overrides.length > 0 ? overrides : undefined,
            }),
        });
        if (!res.ok) {
            const body = await res.json().catch(() => null);
            if (res.status === 403) throw new Error("You don't have permission to manage this product.");
            throw new Error(body?.error || `Could not send invitations (${res.status})`);
        }
    }

    /** Name (or rename) a guest still waiting for their account (add-vs-gift.md phase 5). */
    async function renamePending(p: PendingGrant) {
        const name = nameDraft.trim();
        if (!name) return;
        try {
            const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/access-grants/pending/${p.id}`, {
                method: "PATCH",
                headers: jsonHeaders(),
                body: JSON.stringify({ name }),
            });
            if (!res.ok) { showToast(tp("common.couldNotSaveName")); return; }
            setPendingGrants((prev) => prev.map((x) => (x.id === p.id ? { ...x, name } : x)));
            setRenamingId(null);
            showToast(tp("buyersView.nameSaved"));
        } catch {
            showToast(tp("common.couldNotSaveName"));
        }
    }

    /** "Send again": the gift email once more, for someone who has not joined yet. */
    async function resendPending(p: PendingGrant) {
        if (resendingId) return;
        setResendingId(p.id);
        setError(null);
        try {
            const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/access-grants/pending/${p.id}/resend`, {
                method: "POST", headers: authHeaders(),
            });
            if (res.ok) {
                // At most once a day: a second press the same day sends nothing.
                const body = await res.json().catch(() => ({}));
                await load();
                showToast(body?.alreadySentToday ? tp("buyersView.alreadySentToday") : tp("buyersView.giftEmailSentAgain"));
            } else {
                setError(tp("buyersView.couldNotSendTheGift"));
            }
        } finally {
            setResendingId(null);
        }
    }

    async function revokePending(p: PendingGrant) {
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
            const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/access-grants/pending/${p.id}`, {
                method: "DELETE", headers: authHeaders(),
            });
            if (res.ok || res.status === 404) {
                await load();
                showToast(tp("common.giftTakenBack"));
                setConfirmRevokePending(null);
            } else {
                setError(tp("common.couldNotRemoveAccess"));
            }
        } finally {
            setBusy(false);
        }
    }

    async function revoke(g: Grant) {
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
            const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/access-grants/${g.userId}`, {
                method: "DELETE", headers: authHeaders(),
            });
            if (res.ok) {
                await load();
                await onUpdate();
                showToast(tp("common.giftTakenBack"));
                setConfirmRevoke(null);
            } else {
                setError(tp("common.couldNotRemoveAccess"));
            }
        } finally {
            setBusy(false);
        }
    }

    /** Everyone with this item, as Excel or CSV (T-397, buyersExport.ts). */
    function exportBuyers(format: ExportFormat) {
        const table = buyersExportTable({
            productName: product?.name || "",
            // With filters on, the export is the buyers on screen.
            customers: filtersOn ? filtered.map((p) => p.item) : customers ?? [],
            grants: grants ?? [],
            pending: pendingGrants,
        });
        downloadTable(table, format, `${product?.slug || product?.id || "item"}-buyers`);
    }
    const giftedCount = (grants?.length ?? 0) + pendingGrants.length;
    const hasPeople = (customers?.length ?? 0) + giftedCount > 0;
    const loaded = customers !== null && grants !== null && invites !== null;
    const nothingAtAll = loaded && !hasPeople && (invites?.length ?? 0) === 0;

    /*
     * Which list is showing. Until someone picks, it is the first one with
     * anybody in it, so a product that has only ever been gifted does not open
     * onto an empty "Bought" with the people one tap away and unannounced.
     */
    const active: Segment = segment
        ?? (!loaded ? "bought"
            : (customers?.length ?? 0) > 0 ? "bought"
            : giftedCount > 0 ? "gifted"
            : (invites?.length ?? 0) > 0 ? "invited"
            : "bought");

    /* Client-side: every list is already loaded whole, and a customer list
       runs long. "@ana" finds a usertag the same way "ana" does. */
    const q = query.trim().toLowerCase().replace(/^@/, "");
    const hit = (...fields: Array<string | null | undefined>) =>
        !q || fields.some((f) => !!f && f.toLowerCase().includes(q));
    const shownCustomers = (customers ?? []).filter((c) => hit(c.user?.name, c.user?.usertag, c.user?.email, c.guestEmail));
    const shownPending = pendingGrants.filter((p) => hit(p.name, p.email));
    const shownGrants = (grants ?? []).filter((g) => hit(g.users?.name, g.users?.usertag, g.users?.email));
    const shownInvites = (invites ?? []).filter((i) => hit(i.users?.name, i.users?.usertag, i.email));
    const activeTotal = active === "bought" ? (customers?.length ?? 0) : active === "gifted" ? giftedCount : (invites?.length ?? 0);
    const activeShown = active === "bought" ? shownCustomers.length : active === "gifted" ? shownPending.length + shownGrants.length : shownInvites.length;

    /*
     * FILTER, SORT, GROUP over the Bought list, after search. Each checkout
     * becomes a Person once. "How they got it" is not offered here: every row
     * in this list is a checkout, and the switch above already splits bought,
     * added or gifted, and invited.
     */
    const words = { yes: tf("yes"), no: tf("no") };
    const toPerson = (c: Customer): Person<Customer> => ({
        key: c.id,
        name: String(c.user?.name || c.guestEmail || ""),
        option: c.tier ? { id: c.tier.id, name: c.tier.name } : null,
        how: null,
        paid: { minor: c.grossAmount ?? 0, currency: c.currency },
        at: c.createdAt ?? null,
        answers: c.formAnswers && Array.isArray(c.formAnswers.fields) ? c.formAnswers : null,
        item: c,
    });
    const filterable = active === "bought";
    const people = filterable ? shownCustomers.map(toPerson) : [];
    const optionOrder: Array<{ id: string; name: string }> = (Array.isArray(product?.tiers) ? product.tiers : [])
        .filter((t: any) => t?.id)
        .map((t: any) => ({ id: String(t.id), name: String(t.name ?? "") }));
    // An option a buyer holds that the product no longer lists still gets a row.
    for (const c of customers ?? []) if (c.tier && !optionOrder.some((o) => o.id === c.tier!.id)) optionOrder.push({ id: c.tier.id, name: c.tier.name });
    const anyPaid = (customers ?? []).some((c) => c.grossAmount > 0);
    const currency = String((customers ?? [])[0]?.currency || product?.currency || "EUR");
    const filterCfg: PeopleFilterConfig = {
        t: tf,
        noun: isCourse ? "students" : "buyers",
        optionWord: "option",
        options: optionOrder.length > 1 ? optionOrder : [],
        dateWord: "bought",
        showPaid: anyPaid,
        zeroAmount: formatCustomerAmount(0, currency), // zero is an amount, never "free"
        sorts: (["newest", "oldest", "name", ...(anyPaid ? ["paid"] : [])] as SortKey[]),
        groups: (["none", ...(optionOrder.length > 1 ? ["option"] : [])] as GroupKey[]),
    };
    const groupBy: GroupKey = filterCfg.groups.includes(pf.group) ? pf.group : "none";
    const questions = filterable ? questionsOf(people, words) : [];
    const filtersOn = filterable && activeCount(pf.filters) > 0;
    const filtered = filterable ? sortPeople(applyFilters(people, pf.filters, Date.now(), words), pf.sort) : [];
    const groups = filterable && groupBy !== "none" ? groupPeople(filtered, groupBy, optionOrder.map((o) => o.id)) : null;
    // The answer column: the first question being filtered on (one column fits).
    const answerCol = filterable ? answerColumns(pf.filters)[0] ?? null : null;
    const cols = answerCol ? BUYER_COLS_ANSWER : BUYER_COLS;
    /* The Bought rows in order; grouped, each group's heading comes first and
       its rows follow (TableRows draws the hairline between items). */
    const listEntries: Array<React.ReactElement | Person<Customer>> = groups
        ? groups.flatMap((g) => {
            const name = optionOrder.find((o) => o.id === g.key)?.name || tf("noOption");
            const open = !pf.folded.has(g.key);
            return [
                <GroupHeader key={`g-${g.key}`} cfg={filterCfg} by={groupBy} name={name} count={g.people.length}
                    total={g.total ? formatCustomerAmount(g.total.minor, g.total.currency) : null}
                    open={open} onToggle={() => pf.toggleFold(g.key)} first />,
                ...(open ? g.people : []),
            ];
        })
        : filtered;

    return (
        <div>
            {/*
              * EVERY action lives in the header, whether the tab is empty or
              * full, so none of them moves. They used to sit beside the
              * section each acted on; with the three lists behind one switch,
              * a button that vanished with its list would be a button that
              * moves. Invite to buy is the primary, as on events.
              */}
            <ManageSectionHeader
                title={tp("buyersView.title")}
                count={loaded ? (customers?.length ?? 0) + giftedCount : null}
                subtitle={tp("buyersView.subtitle", { kind: isCourse ? "course" : "product" })}
                actions={hasPeople || mayEdit ? (
                    <>
                        {hasPeople && (
                            <ExportMenu
                                label={<><ExportIcon />{tp("buyersView.export")}</>}
                                onExport={exportBuyers}
                                data-testid="buyers-export"
                                className={OUTLINE_BUTTON}
                            />
                        )}
                        {mayEdit && (
                            <PillButton onClick={() => setMode("add")}>{tp("common.addPeople")}</PillButton>
                        )}
                        {mayEdit && (
                            <PillButton onClick={() => setMode("grant")}>
                                <GiftIcon />
                                {tp("common.sendAGift")}
                            </PillButton>
                        )}
                        {mayEdit && (
                            <PillButton variant="primary" onClick={() => setMode("invite")}>{tp("common.inviteToBuy")}</PillButton>
                        )}
                    </>
                ) : undefined}
            />

            {!loaded ? (
                <TableCard>
                    <p className="px-6 py-10 text-center text-[13px]" style={{ color: TOKENS.faint }}>{tp("common.loading")}</p>
                </TableCard>
            ) : nothingAtAll ? (
                /* Nothing in any list: one calm card, no switch over three empties. */
                <EmptyState
                    icon={<PeopleIcon />}
                    title={tp("buyersView.nobodyHasBoughtThisYet")}
                    body={tp("buyersView.emptyBody")}
                />
            ) : (
                <>
                    <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <Segments<Segment>
                            label={tp("buyersView.lists")}
                            active={active}
                            onChange={setSegment}
                            items={[
                                { key: "bought", label: tp("buyersView.bought"), count: customers?.length ?? 0 },
                                { key: "gifted", label: tp("buyersView.addedAndGifted"), count: giftedCount },
                                { key: "invited", label: tp("buyersView.invited"), count: invites?.length ?? 0 },
                            ]}
                        />
                        {activeTotal > 0 && (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center md:justify-end">
                                <SearchField
                                    value={query}
                                    onChange={setQuery}
                                    placeholder={tp("buyersView.findSomeone")}
                                    label={tp("buyersView.searchThisList")}
                                />
                                {filterable && (
                                    <PeopleFilterToolbar
                                        cfg={filterCfg}
                                        people={people}
                                        questions={questions}
                                        filters={pf.filters}
                                        onFilters={pf.setFilters}
                                        sort={pf.sort}
                                        onSort={pf.setSort}
                                        group={groupBy}
                                        onGroup={pf.setGroup}
                                        words={words}
                                    />
                                )}
                            </div>
                        )}
                    </div>

                    {filtersOn && activeTotal > 0 && (
                        <>
                            <ActiveFilterChips cfg={filterCfg} filters={pf.filters} onFilters={pf.setFilters} shown={filtered.length} total={activeTotal} />
                            <ShownCount cfg={filterCfg} filters={pf.filters} shown={filtered.length} total={activeTotal} />
                        </>
                    )}

                    {activeTotal === 0 ? (
                        active === "bought" ? (
                            <EmptyState icon={<PeopleIcon />} title={tp("buyersView.nobodyHasBoughtThisYet")} body={tp("buyersView.freeOrPaidCheckoutsShow")} />
                        ) : active === "gifted" ? (
                            <EmptyState
                                icon={<PeopleIcon />}
                                title={tp("buyersView.nobodyAddedYet")}
                                body={isCourse ? tp("buyersView.addSomebodyToThisCourse") : tp("buyersView.addSomebodyToThisProduct")}
                            />
                        ) : (
                            <EmptyState icon={<InviteIcon />} title={tp("buyersView.noInvitationsSent")} body={tp("buyersView.theyGetAnEmailWith")} />
                        )
                    ) : activeShown === 0 ? (
                        <TableCard>
                            <p className="px-6 py-8 text-center text-[13px]" style={{ color: TOKENS.muted }}>
                                {tp("buyersView.noOneMatches", { query: query.trim() })}
                            </p>
                        </TableCard>
                    ) : filtersOn && filtered.length === 0 ? (
                        <TableCard>
                            <NoFilterMatches cfg={filterCfg} onClear={() => pf.setFilters(NO_FILTERS)} />
                        </TableCard>
                    ) : active === "bought" ? (
                        <TableCard>
                            <TableHead
                                cols={cols}
                                labels={[
                                    tp("buyersView.columnBuyer"), tp("buyersView.columnOption"), tp("buyersView.columnPaid"),
                                    ...(answerCol ? [<span key="answer" className="block truncate">{answerCol.label}</span>] : []),
                                    tp("buyersView.columnBought"), "",
                                ]}
                            />
                            <div data-testid="buyer-list">
                            <TableRows>
                                {listEntries.map((entry) => {
                                    if (React.isValidElement(entry)) return entry;
                                    const c = entry.item;
                                    const nth = checkoutNumber(customers ?? [], c);
                                    const answer = answerCol ? answerValues(entry, answerCol.question, words).join(", ") : "";
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => void openCustomer(c)}
                                            aria-haspopup="dialog"
                                            className={`flex w-full min-h-[60px] cursor-pointer items-center gap-3 px-4 py-2.5 text-left md:grid md:gap-4 md:px-5 md:py-3 ${cols} ${ROW_HOVER}`}
                                            style={{ color: TOKENS.text }}
                                        >
                                            <span className="flex min-w-0 flex-1 items-center gap-3">
                                                <UserAvatar user={c.user ?? { id: c.guestEmail ?? c.id }} className="h-9 w-9 shrink-0" />
                                                <span className="flex min-w-0 flex-col">
                                                    {/* A guest has no name or handle: their address is the only thing that tells two of them apart. */}
                                                    <span className="truncate text-[14px] font-semibold">
                                                        {c.user ? (c.user.name || tp("common.unknown")) : (c.guestEmail || tp("common.unknown"))}
                                                    </span>
                                                    {c.user?.usertag ? (
                                                        <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>@{c.user.usertag}</span>
                                                    ) : !c.user ? (
                                                        <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>{tp("buyersView.guestCheckout")}</span>
                                                    ) : null}
                                                    {/* Phone: the answer as a line under the name. The desktop
                                                        column carries it for screen readers. */}
                                                    {answer && <span className="mt-1 md:hidden" aria-hidden="true"><AnswerTag text={answer} /></span>}
                                                </span>
                                            </span>
                                            {/* Option and date are desktop columns; on a phone the drawer carries them. */}
                                            <span className="hidden truncate text-[13.5px] md:block">{c.tier?.name ?? ""}</span>
                                            <span className="shrink-0 text-[13px] tabular-nums md:text-[13.5px]" style={{ color: TOKENS.muted }}>
                                                {formatCustomerAmount(c.grossAmount, c.currency)}
                                            </span>
                                            {answerCol && (
                                                <span className="hidden min-w-0 md:block" data-testid="answer-cell"><AnswerTag text={answer} /></span>
                                            )}
                                            <span className="hidden min-w-0 text-[13.5px] md:block" style={{ color: TOKENS.muted }}>
                                                {longDate(c.createdAt)}
                                                {nth > 1 && (
                                                    <span className="block truncate text-[12px]" style={{ color: TOKENS.faint }}>
                                                        {tp("buyersView.checkoutNumber", { n: nth })}
                                                    </span>
                                                )}
                                            </span>
                                            <ChevronRightIcon className="shrink-0 opacity-50" />
                                        </button>
                                    );
                                })}
                            </TableRows>
                            </div>
                        </TableCard>
                    ) : active === "gifted" ? (
                        <TableCard>
                            <TableHead cols={GIFT_COLS} labels={[tp("buyersView.columnPerson"), tp("buyersView.columnStatus"), ""]} />
                            <TableRows>
                                {/* Given to an address that has no account yet. It is
                                    theirs the moment they join with that address. */}
                                {shownPending.map((p) => (
                                    <div key={`pending-${p.id}`} className={GIFT_ROW}>
                                        <span className="flex min-w-0 flex-1 items-center gap-3">
                                            <UserAvatar user={{ id: p.email, name: p.name ?? p.email }} className="h-9 w-9 shrink-0" />
                                            <span className="flex min-w-0 flex-1 flex-col">
                                                {renamingId === p.id ? (
                                                    <form
                                                        className="flex flex-wrap items-center gap-1.5"
                                                        onSubmit={(e) => { e.preventDefault(); void renamePending(p); }}
                                                    >
                                                        <input
                                                            autoFocus
                                                            value={nameDraft}
                                                            onChange={(e) => setNameDraft(e.target.value)}
                                                            maxLength={120}
                                                            aria-label={tp("common.theirName")}
                                                            placeholder={tp("common.theirName")}
                                                            className="h-11 min-w-0 flex-1 rounded-[var(--input-radius,10px)] border px-2.5 text-[16px] outline-none md:h-8 md:text-[13px]"
                                                            style={{ borderColor: TOKENS.hairline, background: TOKENS.bg, color: TOKENS.text }}
                                                        />
                                                        <button type="submit" disabled={!nameDraft.trim()} className={PRIMARY_BUTTON_SMALL}>{tp("common.save")}</button>
                                                        <button type="button" onClick={() => setRenamingId(null)} className={OUTLINE_BUTTON_SMALL}>{tp("common.cancel")}</button>
                                                    </form>
                                                ) : (
                                                    <span className="truncate text-[14px] font-semibold">{p.name || p.email}</span>
                                                )}
                                                {/* The address the gift is waiting on: it is who this row IS until they join. */}
                                                {p.name && renamingId !== p.id && (
                                                    <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>{p.email}</span>
                                                )}
                                            </span>
                                        </span>
                                        <span className="min-w-0 pl-12 text-[13px] md:pl-0" style={{ color: TOKENS.muted }}>
                                            <StatusWord tone="neutral">
                                                {p.saleId ? tp("common.boughtAsGift") : p.kind === "ADD" ? tp("common.added") : tp("common.gift")}
                                                {" · "}
                                                {tp("buyersView.noAccountYet")}
                                                {" · "}
                                                {tp("buyersView.emailedOn", { date: shortDate(p.lastSentAt || p.createdAt) })}
                                            </StatusWord>
                                        </span>
                                        {mayEdit && renamingId !== p.id ? (
                                            <span className="flex flex-wrap items-center gap-1.5 pl-12 md:justify-end md:pl-0">
                                                <button
                                                    type="button"
                                                    onClick={() => { setNameDraft(p.name ?? ""); setRenamingId(p.id); }}
                                                    className={OUTLINE_BUTTON_SMALL}
                                                >
                                                    {p.name ? tp("buyersView.editName") : tp("buyersView.addName")}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => resendPending(p)}
                                                    disabled={resendingId === p.id}
                                                    className={OUTLINE_BUTTON_SMALL}
                                                >
                                                    {resendingId === p.id ? tp("common.sending") : tp("buyersView.sendAgain")}
                                                </button>
                                                <button type="button" onClick={() => setConfirmRevokePending(p)} className={OUTLINE_BUTTON_SMALL}>
                                                    {tp("common.remove")}
                                                </button>
                                            </span>
                                        ) : <span className="hidden md:block" />}
                                    </div>
                                ))}
                                {shownGrants.map((g) => (
                                    <div key={g.id} className={GIFT_ROW}>
                                        <span className="flex min-w-0 flex-1 items-center gap-3">
                                            <UserAvatar user={g.users ?? { id: g.userId }} className="h-9 w-9 shrink-0" />
                                            <span className="flex min-w-0 flex-col">
                                                <span className="truncate text-[14px] font-semibold">{g.users?.name || tp("common.unknown")}</span>
                                                {g.users?.usertag && (
                                                    <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>@{g.users.usertag}</span>
                                                )}
                                            </span>
                                        </span>
                                        {/* Did the gift land? A dot and a plain word. A gift
                                            someone PAID for is a sale, not the host's gift. */}
                                        <span className="min-w-0 pl-12 text-[13px] md:pl-0" style={{ color: TOKENS.muted }}>
                                            <StatusWord tone={g.kind !== "ADD" && g.openedAt ? "on" : "neutral"}>
                                                {g.kind === "ADD"
                                                    ? tp("common.added")
                                                    : `${g.saleId ? tp("common.boughtAsGift") : tp("common.gift")} · ${g.openedAt ? tp("buyersView.openedOn", { date: shortDate(g.openedAt) }) : tp("buyersView.notOpenedYet")}`}
                                            </StatusWord>
                                        </span>
                                        {mayEdit ? (
                                            <span className="flex items-center gap-1.5 pl-12 md:justify-end md:pl-0">
                                                <button type="button" onClick={() => setConfirmRevoke(g)} className={OUTLINE_BUTTON_SMALL}>
                                                    {tp("common.remove")}
                                                </button>
                                            </span>
                                        ) : <span className="hidden md:block" />}
                                    </div>
                                ))}
                            </TableRows>
                        </TableCard>
                    ) : (
                        <TableCard>
                            <TableHead cols={GIFT_COLS} labels={[tp("buyersView.columnPerson"), tp("buyersView.columnStatus"), ""]} />
                            <TableRows>
                                {shownInvites.map((i) => (
                                    <div key={i.id} className={GIFT_ROW}>
                                        <span className="flex min-w-0 flex-1 items-center gap-3">
                                            <UserAvatar user={i.users ?? { id: i.email }} className="h-9 w-9 shrink-0" />
                                            <span className="flex min-w-0 flex-col">
                                                <span className="truncate text-[14px] font-semibold">{i.users?.name || i.email}</span>
                                                {/* The address it went to: an invitation is to an address. */}
                                                <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>
                                                    {i.email}
                                                    {i.sendCount > 1 && ` · ${tp("buyersView.sentTimes", { count: i.sendCount })}`}
                                                </span>
                                            </span>
                                        </span>
                                        <span className="pl-12 text-[13px] md:pl-0" style={{ color: TOKENS.text }}>
                                            <StatusWord tone={i.status === "ACCEPTED" ? "on" : i.status === "CANCELLED" ? "off" : "neutral"}>
                                                {i.status === "ACCEPTED" ? tp("buyersView.accepted") : i.status === "CANCELLED" ? tp("buyersView.cancelled") : tp("buyersView.pending")}
                                            </StatusWord>
                                        </span>
                                        <span className="hidden md:block" />
                                    </div>
                                ))}
                            </TableRows>
                        </TableCard>
                    )}

                    {/* What this list is, in one line: the part that keeps a gift from reading as a sale. */}
                    <p className="mt-2 text-[12.5px]" style={{ color: TOKENS.faint }}>
                        {active === "bought"
                            ? tp("buyersView.oneRowPerCheckoutFree")
                            : active === "gifted"
                                ? tp("buyersView.givenFreeByYouOr")
                                : tp("buyersView.askedToBuyItThey")}
                    </p>
                </>
            )}

            {error && <p className="mt-3 text-[12px]" style={{ color: TOKENS.danger }}>{error}</p>}

            {/*
              * The identity (avatar, name, @usertag) is composed entirely
              * inside `title` rather than split across title/subtitle/
              * headerExtra. ResponsiveDrawer's generic slots give a plain
              * text line each; a buyer deserves the same avatar+name
              * treatment every other row in this tab already gets, which
              * needs them laid out together, not stacked in three separate
              * blocks.
              */}
            <ResponsiveDrawer
                open={!!detailCustomer}
                onClose={() => setDetailCustomer(null)}
                title={
                    detailCustomer ? (
                        <div className="flex items-center gap-3">
                            <UserAvatar
                                user={detailCustomer.user ?? { id: detailCustomer.guestEmail ?? detailCustomer.id }}
                                className="w-10 h-10 shrink-0"
                            />
                            <div className="min-w-0">
                                <p className="truncate text-[15px] font-semibold text-zinc-900">
                                    {detailCustomer.user?.name || detailCustomer.guestEmail || tp("common.customer")}
                                </p>
                                {detailCustomer.user?.usertag && (
                                    <p className="truncate text-[11px] font-normal text-zinc-400">@{detailCustomer.user.usertag}</p>
                                )}
                            </div>
                        </div>
                    ) : undefined
                }
            >
                {(() => {
                    if (!detailCustomer) return null;
                    const detail = customerDetails[detailCustomer.id];
                    return (
                        <CustomerDownloadDetailPanel
                            customer={detailCustomer}
                            detail={detail === "loading" || detail === undefined || detail === "error" ? undefined : detail}
                            loading={detail === "loading" || detail === undefined}
                            failed={detail === "error"}
                        />
                    );
                })()}
            </ResponsiveDrawer>

            {(mode === "grant" || mode === "add") && (
                <PersonPickerModal
                    open
                    onClose={() => setMode(null)}
                    apiBaseUrl={apiBaseUrl}
                    authHeaders={authHeaders}
                    communityTag={communityTag ?? null}
                    excludeUserIds={excludeUserIds}
                    currentUserId={currentUserId ?? null}
                    UserAvatar={UserAvatar}
                    multiple
                    tierStep={tierStep}
                    /*
                     * Addresses too: somebody without an account (an approved
                     * applicant who has not joined, a guest) is given the
                     * product now and has it the moment they join with that
                     * address.
                     */
                    emails={{
                        addRow: (a) => tp("buyersView.sendTo", { a: a }),
                        importCsv: tp("common.importCsv"),
                        imported: (n) => tp("common.importedAddresses", { count: n }),
                        importedNothing: tp("common.noEmailsInFile"),
                        importFailed: tp("common.fileCouldNotBeRead"),
                        noMatchesHint: isCourse
                            ? tp("buyersView.notAMemberYetType")
                            : tp("buyersView.notAMemberYetType2"),
                        /* A name per address, and a nudge when one is empty: a
                           guest otherwise appears as their address
                           (add-vs-gift.md phase 5). */
                        guestName: {
                            label: tp("buyersView.theirNamesOnlyYouAnd"),
                            placeholder: tp("common.theirName"),
                            missing: (n) => `${n} ${n === 1 ? "person has" : "people have"} no name yet. Add it, or send anyway.`,
                        },
                    }}
                    // Gmail-style: nothing is sent until the countdown runs out.
                    undo={undoSeconds > 0 ? {
                        seconds: undoSeconds,
                        counting: (n, sec) => mode === "add"
                            ? tp("buyersView.addingCountdown", { count: n, sec })
                            : tp("buyersView.sendingCountdown", { count: n, sec }),
                        undo: tp("common.undo"),
                        undone: tp("buyersView.nothingWasSentChangeAnything"),
                    } : undefined}
                    outsiders={awaitingToOffer.length > 0 ? {
                        label: tp("buyersView.approvedNotJoinedYet"),
                        note: tp("buyersView.hasnTJoinedYet"),
                        people: awaitingToOffer,
                    } : undefined}
                    copy={mode === "add" ? {
                        ...baseCopy(tp),
                        title: tp("common.addPeople"),
                        pickedSubtitle: tp("buyersView.theyGetItFreeWith"),
                        stepTwo: tp("common.review"),
                        confirm: tp("common.add"),
                        confirming: tp("common.adding"),
                        messageLabel: tp("buyersView.privateNoteOptional"),
                        messagePlaceholder: tp("buyersView.onlyYouAndYourTeam"),
                    } : {
                        ...baseCopy(tp),
                        title: tp("common.sendAGift"),
                        pickedSubtitle: tp("buyersView.theyGetItFreeWith2"),
                        stepTwo: tp("common.writeAndPreview"),
                        confirm: tp("buyersView.sendGift"),
                        confirming: tp("common.sending"),
                        messageLabel: tp("buyersView.yourNote"),
                        messagePlaceholder: tp("buyersView.addANoteItS"),
                    }}
                    stepTwo={{
                        kind: "compose",
                        maxLength: 1000,
                        preview: (message) => mode === "add" ? (
                            <div className="rounded-xl bg-zinc-50 border border-zinc-100 p-3 text-[12px] text-zinc-600 leading-relaxed">
                                {tp("buyersView.addPreview", { name: product?.name ?? tp(isCourse ? "buyersView.theCourse" : "buyersView.theProduct") })}
                            </div>
                        ) : (
                            <GiftPreview
                                productName={product?.name ?? (isCourse ? "this course" : "this product")}
                                isCourse={isCourse}
                                message={message}
                            />
                        ),
                    }}
                    onConfirm={(recipients, message) => giveAccess(recipients, message, mode === "add" ? "add" : "gift")}
                    onAdded={async () => {
                        const wasAdd = mode === "add";
                        setMode(null);
                        // Show the list that just changed, not whichever was open.
                        setSegment("gifted");
                        await load();
                        await onUpdate();
                        showToast(wasAdd ? tp("common.added") : tp("buyersView.giftSent"));
                    }}
                />
            )}

            {mode === "invite" && (
                <PersonPickerModal
                    open
                    onClose={() => setMode(null)}
                    apiBaseUrl={apiBaseUrl}
                    authHeaders={authHeaders}
                    communityTag={communityTag ?? null}
                    excludeUserIds={excludeUserIds}
                    currentUserId={currentUserId ?? null}
                    UserAvatar={UserAvatar}
                    multiple
                    /*
                     * Invitations reach people with no account, which is most
                     * of what inviting is for. The grant picker above has no
                     * equivalent: a grant writes a row against an account.
                     */
                    emails={{
                        addRow: (a) => tp("buyersView.invite", { a: a }),
                        importCsv: tp("common.importCsv"),
                        imported: (n) => tp("common.importedAddresses", { count: n }),
                        importedNothing: tp("common.noEmailsInFile"),
                        importFailed: tp("common.fileCouldNotBeRead"),
                    }}
                    copy={{
                        ...baseCopy(tp),
                        title: tp("common.inviteToBuy"),
                        pickedSubtitle: tp("buyersView.writeYourNoteThenSee"),
                        stepTwo: tp("common.writeAndPreview"),
                        confirm: tp("buyersView.sendInvitations"),
                        confirming: tp("common.sending"),
                        messageLabel: tp("buyersView.messageToEveryone"),
                        messagePlaceholder: tp("buyersView.addANoteAnyoneYou"),
                    }}
                    stepTwo={{
                        kind: "compose",
                        maxLength: 500,
                        perRecipient: {
                            personalize: tp("buyersView.writeToThem"),
                            personalized: tp("buyersView.hasTheirOwnMessage"),
                            save: tp("common.save"),
                            cancel: tp("common.discard"),
                            placeholder: (name) => tp("buyersView.writeToInsteadOfThe", { name: name }),
                        },
                        preview: (message) => (
                            <EmailPreview
                                productName={product?.name ?? "this product"}
                                price={product?.price ?? 0}
                                currency={product?.currency ?? "EUR"}
                                message={message}
                            />
                        ),
                    }}
                    onConfirm={sendInvites}
                    onAdded={async () => {
                        setMode(null);
                        setSegment("invited");
                        await load();
                        await onUpdate();
                        showToast(tp("buyersView.invitationsSent"));
                    }}
                />
            )}

            {confirmRevoke && (
                <ModalShell onClose={() => setConfirmRevoke(null)}>
                    <ModalHeading onClose={() => setConfirmRevoke(null)} icon={<Undo2 />} title={tp("common.takeGiftBack")} className="mb-4" />
                    <p className="text-[12px] text-zinc-500 mb-4">
                        {tp("buyersView.revokeBody", { who: confirmRevoke.users?.name || tp("buyersView.thisPerson"), name: product?.name ?? tp("buyersView.thisProduct") })}
                        {" "}
                        {/* The thing an operator cannot know from the button alone. */}
                        {tp("buyersView.ifTheyAlsoBoughtIt")}
                    </p>
                    <div className="flex justify-end gap-2">
                        <button
                            onClick={() => setConfirmRevoke(null)}
                            className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
                        >
                            {tp("common.cancel")}
                        </button>
                        <button
                            onClick={() => revoke(confirmRevoke)}
                            disabled={busy}
                            className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
                        >
                            {busy ? tp("common.removing") : tp("common.takeItBack")}
                        </button>
                    </div>
                </ModalShell>
            )}

            {confirmRevokePending && (
                <ModalShell onClose={() => setConfirmRevokePending(null)}>
                    <ModalHeading onClose={() => setConfirmRevokePending(null)} icon={<Undo2 />} title={tp("common.takeGiftBack")} className="mb-4" />
                    <p className="text-[12px] text-zinc-500 mb-4">
                        {tp("buyersView.revokePendingBody", { who: confirmRevokePending.name || confirmRevokePending.email, name: product?.name ?? tp("buyersView.thisProduct") })}
                    </p>
                    <div className="flex justify-end gap-2">
                        <button
                            onClick={() => setConfirmRevokePending(null)}
                            className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}
                        >
                            {tp("common.cancel")}
                        </button>
                        <button
                            onClick={() => revokePending(confirmRevokePending)}
                            disabled={busy}
                            className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
                        >
                            {busy ? tp("common.removing") : tp("common.takeItBack")}
                        </button>
                    </div>
                </ModalShell>
            )}
        </div>
    );
}

/** Shared between both pickers so the two flows cannot drift in wording; in the host's language. */
function baseCopy(tp: (key: string, values?: Record<string, string | number | Date>) => string) {
    return {
        searchSubtitle: tp("buyersView.searchSubtitle"),
        searchPlaceholder: tp("buyersView.searchPlaceholder"),
        emptyHint: tp("common.noMembersToShow"),
        searching: tp("common.searching"),
        noMatches: tp("common.noMatches"),
        unknown: tp("common.unknown"),
        consequencesTitle: tp("common.whatHappensNext"),
        stepOne: tp("buyersView.choosePeople"),
        cancel: tp("common.cancel"),
        back: tp("common.back"),
        membersLabel: tp("common.members"),
        showingLabel: tp("common.showing"),
        allMembersLabel: tp("common.allMembers"),
        selectedLabel: (n: number) => tp("common.selectedCount", { count: n }),
        selectedTitle: tp("common.selected"),
        clearAll: tp("common.clearAll"),
        remove: (name: string) => tp("common.removeName", { name }),
    };
}


/**
 * The customer row's amount — the real price, zero included. A genuine $0
 * acquisition (the bug this section exists to fix) still prints as a real
 * currency amount ("€0.00"), never the word "Free" — a figure in the
 * buyer's own currency is the one thing every other row here already shows,
 * and swapping to a word only on the zero case is the inconsistency.
 * Cents, like everywhere else on the platform.
 */

/**
 * Which checkout by the same person this is (1 = their first). People can claim
 * a free option or buy again, so the list holds several rows for one person and
 * they all looked identical. Identity is the account, else the guest email.
 */
function checkoutNumber(all: Customer[], c: Customer): number {
    const key = (x: Customer) => x.user?.id ?? (x.guestEmail ? x.guestEmail.toLowerCase() : x.id);
    const k = key(c);
    const at = new Date(c.createdAt).getTime();
    return all.filter((x) => key(x) === k && (new Date(x.createdAt).getTime() < at || (new Date(x.createdAt).getTime() === at && x.id <= c.id))).length;
}

function formatCustomerAmount(grossAmount: number, currency: string): string {
    try {
        return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 })
            .format(grossAmount / 100);
    } catch {
        return `${(grossAmount / 100).toFixed(2)} ${currency}`;
    }
}

/**
 * What the invitee will receive.
 *
 * The PRICE is here deliberately — an invitation is not a gift, and a preview
 * that hid what the email says would defeat the point of previewing it.
 */
function EmailPreview({
    productName, price, currency, message,
}: { productName: string; price: number; currency: string; message: string }) {
  const tp = useProductT("marketplaceUi.productUi");
    // Cents, like everywhere else on the platform. Always a real currency
    // amount — zero included — never the word "Free".
    let priceLabel: string;
    try {
        priceLabel = new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 })
            .format(Number(price) / 100);
    } catch {
        priceLabel = `${(Number(price) / 100).toFixed(2)} ${currency}`;
    }
    return (
        <div className="rounded-xl border border-zinc-200 overflow-hidden">
            <div className="px-3 py-1.5 border-b border-zinc-100 bg-zinc-50 text-[11px] text-zinc-400">
                {tp("common.emailPreview")}
            </div>
            <div className="p-3.5">
                <div className="h-10 rounded-md bg-gradient-to-r from-zinc-700 to-zinc-500 mb-2.5" />
                <p className="text-[13px] font-semibold text-zinc-900 m-0">{productName}</p>
                <p className="text-[12px] text-zinc-500 m-0 mt-0.5">{priceLabel}</p>
                {message.trim() && (
                    <p className="text-[12px] text-zinc-600 italic border-l-2 border-zinc-200 pl-2.5 mt-2.5 mb-0">
                        {message}
                    </p>
                )}
                <span className="inline-block mt-3 px-3 py-1.5 rounded-md bg-zinc-900 text-white text-[11.5px] font-medium">
                    {tp("buyersView.viewProduct")}
                </span>
            </div>
        </div>
    );
}

/** "14 Nov": a short day and month. */
function shortDate(iso: string): string {
    try {
        return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    } catch {
        return "";
    }
}

/** "14 Nov 2026": the Bought column, where a purchase from last year must not read as this one. */
function longDate(iso: string): string {
    try {
        return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    } catch {
        return "";
    }
}

/**
 * What the person receives: the gift email in miniature (badge, "A gift for
 * you", the item, the note as a gift tag, the button). No price: you do not
 * leave the price tag on a present. Then what happens, in plain words.
 */
function GiftPreview({ productName, isCourse, message }: { productName: string; isCourse: boolean; message: string }) {
  const tp = useProductT("marketplaceUi.productUi");
    return (
        <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-zinc-200 overflow-hidden">
                <div className="px-3 py-1.5 border-b border-zinc-100 bg-zinc-50 text-[11px] text-zinc-400">
                    {tp("common.emailPreview")}
                </div>
                <div className="p-3.5 flex flex-col items-center text-center">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-white">
                        <GiftIcon size={16} />
                    </span>
                    <p className="m-0 mt-2 text-[12.5px] font-medium text-zinc-500">{tp("buyersView.aGiftForYou")}</p>
                    <p className="m-0 mt-0.5 text-[13px] font-semibold text-zinc-900">{productName}</p>
                    {message.trim() && (
                        <p className="m-0 mt-2.5 w-full rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-2.5 py-2 text-left text-[12px] italic text-zinc-700 whitespace-pre-line">
                            {message}
                        </p>
                    )}
                    <span className="mt-3 inline-block rounded-md bg-zinc-900 px-3 py-1.5 text-[11.5px] font-medium text-white">
                        {isCourse ? tp("buyersView.startTheCourse") : tp("buyersView.openYourGift")}
                    </span>
                </div>
            </div>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12px] text-zinc-600">
                <li>{tp("buyersView.theyGetItRightAway")}</li>
                <li>{isCourse
                    ? tp("buyersView.someoneWithoutAnAccountGets")
                    : tp("buyersView.someoneWithoutAnAccountCan")}</li>
                <li>{tp("buyersView.notASaleNoCommission")}</li>
                <li>{tp("buyersView.youCanTakeTheGift")}</li>
            </ul>
        </div>
    );
}

function GiftIcon({ size = 14 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="8" width="18" height="4" rx="1" />
            <path d="M12 8v13" />
            <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
            <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
        </svg>
    );
}


/**
 * A customer's purchase amount/date, their download usage vs. cap, and the
 * tier's licence text if it carries one. "How many downloads from how many
 * possible, and the licence if applicable" was the exact ask; the amount and
 * date are added here so the drawer carries the same purchase-identity
 * weight the ledger's own sale drawer does, rather than opening straight
 * into a bare download list with no record of what was bought or when.
 */
function CustomerDownloadDetailPanel({
    customer, detail, loading, failed,
}: { customer: Customer; detail?: CustomerDetail; loading: boolean; failed: boolean }) {
  const tp = useProductT("marketplaceUi.productUi");
    const purchasedAt = new Date(customer.createdAt).toLocaleDateString("en-GB", {
        day: "numeric", month: "short", year: "numeric",
    });
    const nothing = !!detail && detail.downloads.length === 0 && detail.linkOpens.length === 0 && !detail.licenseTerms;
    // Their answers come with the list itself, so they show at once, while the
    // download detail below is still loading.
    const answers = formAnswerRows(customer.formAnswers);
    // A signup-style item (a form, nothing to download) would otherwise end on
    // "No downloadable content": noise under the thing the seller came to read.
    const hideDownloads = nothing && answers.length > 0;

    return (
        <div className="space-y-6">
            {/* Amount + date — the same purchase-identity weight the ledger's
                own sale drawer gives a movement, so this doesn't read as a
                bare download list with no record of what was bought. */}
            <div>
                <p className="text-3xl font-semibold tabular-nums text-zinc-900">
                    {formatCustomerAmount(customer.grossAmount, customer.currency)}
                </p>
                {/* The option too: on a phone the row has no Option column, so this is where it is read. */}
                <p className="mt-1 text-[13px] text-zinc-400">
                    {customer.tier?.name ? `${customer.tier.name} · ` : ""}{purchasedAt}
                </p>
            </div>

            {answers.length > 0 && (
                <div>
                    <div className="mb-3 flex items-baseline gap-1.5">
                        <h4 className="text-[12.5px] font-medium text-zinc-400">{tp("buyersView.answers")}</h4>
                        <span className="text-[11px] font-medium tabular-nums text-zinc-300">· {answers.length}</span>
                    </div>
                    <dl className="flex flex-col divide-y divide-zinc-100 rounded-lg border border-zinc-100">
                        {answers.map((a) => (
                            <div key={a.id} className="px-3 py-2.5">
                                <dt className="text-[12px] leading-snug text-zinc-500">{a.label}</dt>
                                {/* pre-wrap: a paragraph answer keeps the lines they wrote it in. */}
                                <dd className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-zinc-900">{a.value}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            )}

            {!hideDownloads && (
            <div>
                <div className="mb-3 flex items-baseline gap-1.5">
                    <h4 className="text-[12.5px] font-medium text-zinc-400">{tp("buyersView.downloads")}</h4>
                    {detail && (detail.downloads.length + detail.linkOpens.length) > 0 && (
                        <span className="text-[11px] font-medium tabular-nums text-zinc-300">
                            · {detail.downloads.length + detail.linkOpens.length}
                        </span>
                    )}
                </div>

                {loading ? (
                    <div className="h-20 animate-pulse rounded-lg bg-zinc-50" />
                ) : failed ? (
                    <p className="text-[12.5px] text-red-600">{tp("buyersView.couldNotLoadThisCustomer")}</p>
                ) : nothing ? (
                    <p className="text-[12.5px] text-zinc-400">{tp("buyersView.noDownloadableContentOnThis")}</p>
                ) : (
                    <div className="flex flex-col gap-2">
                        {detail!.downloads.map((d, i) => (
                            <AssetRow
                                key={`dl-${i}`}
                                icon={<DownloadIcon />}
                                name={d.name}
                                used={d.used}
                                max={d.max}
                                countLabel={
                                    /*
                                     * The NOUN stays on both shapes. The drawer
                                     * redesign dropped it from the capped one,
                                     * leaving a bare "2 of 5" beside an icon --
                                     * which reads as 2 of 5 of something, and
                                     * the row sits next to link-open counts that
                                     * are also bare numbers. "2 of 5 downloads"
                                     * is the figure the owner was asking for.
                                     */
                                    d.max != null
                                        ? `${d.used} of ${d.max} ${d.max === 1 ? "download" : "downloads"}`
                                        : `${d.used} ${d.used === 1 ? "download" : "downloads"}`
                                }
                            />
                        ))}
                        {detail!.linkOpens.map((l, i) => (
                            <AssetRow
                                key={`lo-${i}`}
                                icon={<LinkIcon />}
                                name={l.name}
                                used={l.opens}
                                max={null}
                                countLabel={`opened ${l.opens} ${l.opens === 1 ? "time" : "times"}`}
                            />
                        ))}
                    </div>
                )}
            </div>
            )}

            {detail?.licenseTerms && (
                <p className="rounded-lg bg-zinc-50 px-3 py-2 text-[11.5px] leading-relaxed text-zinc-500">
                    <span className="font-medium text-zinc-600">{tp("buyersView.licence")} </span>{detail.licenseTerms}
                </p>
            )}
        </div>
    );
}

/**
 * One downloadable file or shared link.
 *
 * A card per asset rather than rows inside one grey block: each asset is a
 * separate thing with its own usage, and the divided-block version made two
 * files read as one record split in half.
 *
 * The icon sits in a tinted tile because "file" vs "link" is the first thing
 * being scanned for, and a 14px grey glyph against grey text is not a
 * distinction anybody makes at a glance.
 *
 * ── The bar, and why it only sometimes appears ──────────────────────────
 *
 * A CAP is the only case where the count has a denominator, and then the
 * useful question is not "how many" but "how close to the end" -- which a
 * number answers slowly and a bar answers instantly. Without a cap there is
 * nothing to be proportional to, so no bar is drawn rather than an
 * arbitrary one.
 *
 * EXHAUSTED is called out because it is the one state with a consequence:
 * the buyer is locked out of a file they paid for and has to ask the seller,
 * which is exactly what download.limit_reached notifies about. Before this
 * the drawer said "6 of 6" and left the reader to notice.
 */
function AssetRow({
    icon, name, used, max, countLabel,
}: { icon: React.ReactNode; name: string; used: number; max: number | null; countLabel: string }) {
  const tp = useProductT("marketplaceUi.productUi");
    const exhausted = max != null && used >= max;
    const pct = max != null && max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;

    return (
        <div className="rounded-xl border border-zinc-100 bg-white px-3.5 py-3">
            <div className="flex items-center gap-3">
                <span
                    aria-hidden
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        exhausted ? "bg-amber-50 text-amber-600" : "bg-zinc-100 text-zinc-500"
                    }`}
                >
                    {icon}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-zinc-700">{name}</span>
                <span className={`shrink-0 text-[12.5px] font-medium tabular-nums ${exhausted ? "text-amber-700" : "text-zinc-900"}`}>
                    {countLabel}
                </span>
            </div>

            {max != null && (
                <div className="mt-2.5 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-100">
                        <div
                            className={`h-full rounded-full ${exhausted ? "bg-amber-500" : "bg-zinc-800"}`}
                            style={{ width: `${pct}%` }}
                        />
                    </div>
                    {exhausted && (
                        <span className="shrink-0 text-[12.5px] font-medium text-amber-700">
                            {tp("buyersView.limitReached")}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}

function DownloadIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
    );
}

function LinkIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
    );
}
