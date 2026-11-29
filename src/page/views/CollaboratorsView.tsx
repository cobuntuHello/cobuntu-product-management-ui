"use client";

import * as React from "react";
import { useProductManagementConfig, useJsonHeaders } from "../../config";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import { useCan } from "../../lib/manageAccess";
import {
  EmptyState, HostsIcon, ManageSectionHeader, PersonPickerModal, userIdsOf, type Recipient,
} from "@cobuntu/management-ui-shared";
import {
  TOKENS, ROW_HOVER, PillButton, TableCard, TableHead, TableRows, ChevronRightIcon,
} from "../../ui/manage-table";
import { CollaboratorPanel } from "./CollaboratorPanel";
import { collaboratorItemRole, roleKey, roleOptions, type AssignableProductRole } from "./productRoles";

import { useProductT } from "../../i18n/productCopy";
/**
 * Collaborators: the product twin of the event page's Hosts tab, built to the
 * same pattern rather than merely doing the same job.
 *
 * ── The redesign (manage tabs, approved boards "Hosts" and "Host open v2") ───
 *
 * The standard tab header (title, count, one sentence, the action on the
 * right), then a table whose ROWS ARE BUTTONS. Opening one shows the person in
 * a side panel (a bottom sheet on a phone): Message, View profile, what being
 * a collaborator lets them do, and Remove at the bottom with its confirmation
 * in place. There is no Remove on the row any more: a destructive action one
 * stray click from a list you mostly scan was the wrong place for it.
 *
 * What removal DOES is still said before it happens: removing someone who
 * bought this product does not take their purchase away (the backend records
 * DEMOTED_TO_BUYER), so their button reads "Demote to buyer" and the
 * confirmation says they keep what they paid for.
 *
 * The backend has had this since feat/product-sellers-card:
 *   GET    /products/:id/collaborators
 *   POST   /products/:id/collaborators        { userId }
 *   DELETE /products/:id/collaborators/:userId
 *
 * THAT POST LINE USED TO READ `{ usertag }`, and it was wrong. The code was
 * written to match the comment: a bare "@usertag" box posting a field the
 * controller never reads, answering `400 userId is required` on every attempt.
 * The add flow is the shared PersonPickerModal now (the same component the
 * events Hosts tab uses), so the id comes back from the server and cannot be
 * mistyped.
 *
 * WHO MAY REMOVE WHOM follows the server: anyone who may manage the product
 * may remove any collaborator, themselves included, EXCEPT the owner, whose
 * row is how canManageProduct answers for them (removeCollaborator refuses it
 * with PRODUCT_OWNER_IMMUTABLE). A read-only viewer gets the panel without
 * the button.
 */

interface Collaborator {
  id: string;
  userId: string;
  role?: string | null;
  user?: { id: string; name?: string | null; usertag?: string | null; profileImage?: string | null } | null;
  /** Set when this person has bought the product: removal demotes, not evicts. */
  hasPurchased?: boolean;
  /** Item roles: OWNER, CO_HOST, EDITOR, PEOPLE or VIEWER. Absent on an older API. */
  itemRole?: string | null;
  /** What that role can change. Sent to the team only. */
  capabilities?: string[];
}

/** One literal so the header and the rows share the same columns. */
const COLS = "md:grid-cols-[minmax(0,1fr)_180px_20px]";

export function CollaboratorsView({
  product,
  onUpdate,
  showToast,
  canEdit = true,
  currentUserId,
  communityTag,
  onMessageCollaborator,
  collaboratorProfileHref,
  rolesHelpHref,
}: {
  /** The "What each role can do" page in the host app. Absent: no link. */
  rolesHelpHref?: string | null;
  product: any;
  onUpdate: () => void | Promise<void>;
  showToast: (msg: string) => void;
  /**
   * A MODERATOR reviewing someone else's listing should not be re-writing who
   * sells it. Sellers manage their own bench.
   */
  canEdit?: boolean;
  /** Marks "You" on the row and switches the confirm copy to the second person. */
  currentUserId?: string | null;
  /**
   * Whose members to search when adding. Null for a product no community owns,
   * which falls back to global user search: see searchPeople.
   */
  communityTag?: string | null;
  /** The host opens a conversation with this user. Absent: no Message button. */
  onMessageCollaborator?: (userId: string) => void;
  /** Where this user's profile lives in the host. Absent or null: no View profile link. */
  collaboratorProfileHref?: (user: { id: string; usertag?: string | null }) => string | null | undefined;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const { apiBaseUrl, authHeaders, UserAvatar: ConfigAvatar } = useProductManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const UserAvatar = ConfigAvatar ?? UserAvatarFallback;

  const [rows, setRows] = React.useState<Collaborator[] | null>(null);
  // Item roles turn on when the API sends each row's role.
  const supportsRoles = (rows ?? []).some((c) => c.itemRole !== undefined);
  const [addOpen, setAddOpenState] = React.useState(false);
  /** The collaborator open in the side panel. Opening is reading, so it is not gated. */
  const [openId, setOpenId] = React.useState<string | null>(null);
  /*
   * Adding or removing a co-seller changes who gets paid. A leader of a
   * community that merely CARRIES this product does not get to decide that.
   *
   * BOTH signals, and-ed. The `canEdit` PROP says whether this particular
   * viewer may manage co-sellers; the context says whether the whole page is
   * read-only. Either one saying no means no.
   */
  // The hook is called UNCONDITIONALLY. Written as `canEdit && useCanEdit()`
  // it would be skipped whenever the prop is false -- a conditional hook, and
  // React tears the tree down with error #310 the moment the prop flips.
  const pageAllowsEditing = useCan("team"); // item roles: the Owner and Co-sellers change the team
  const mayEdit = canEdit && pageAllowsEditing;
  const setAddOpen = (v: boolean) => {
    if (!mayEdit && v !== false) return;
    // Each add starts from Co-seller again.
    if (v) setAddRole("CO_HOST");
    setAddOpenState(v);
  };
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Item roles: the role a new collaborator gets (Co-seller first, what "add" meant before roles).
  const [addRole, setAddRole] = React.useState<AssignableProductRole>("CO_HOST");
  // After a role change: "Jorge is now an Editor", with Undo.
  const [roleToast, setRoleToast] = React.useState<{ text: string; undo?: () => void } | null>(null);
  React.useEffect(() => {
    if (!roleToast) return;
    const id = window.setTimeout(() => setRoleToast(null), 6000);
    return () => window.clearTimeout(id);
  }, [roleToast]);

  /*
   * THE FIX. This posted `{ usertag }`, typed by hand into a bare text box.
   * The endpoint reads `req.body?.userId` and answers `400 userId is required`
   * when it is absent, so adding a co-seller from admin has never once worked.
   *
   * Thrown, not swallowed: the picker keeps the pick and shows the message.
   */
  async function addCoSeller(recipients: Recipient[]) {
    /* Single-pick, and keyed by user id: a co-seller row is written against
       an account, which is why this picker is mounted without `emails` and
       nobody here can arrive as a bare address. */
    const [userId] = userIdsOf(recipients);
    if (!userId) throw new Error("Choose a person first.");
    const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/collaborators`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify(supportsRoles ? { userId, role: addRole } : { userId }),
    });
    if (res.ok) return;
    const body = await res.json().catch(() => null);
    if (res.status === 409) throw new Error("They're already a co-seller on this product.");
    if (res.status === 403) throw new Error("You don't have permission to manage co-sellers here.");
    throw new Error(body?.error || `Could not add that member (${res.status})`);
  }

  const load = React.useCallback(async () => {
    try {
      const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/collaborators`, { headers: authHeaders() });
      setRows(res.ok ? await res.json() : []);
    } catch {
      setRows([]);
    }
  }, [apiBaseUrl, authHeaders, product.id]);

  React.useEffect(() => { load(); }, [load]);

  async function remove(c: Collaborator) {
    // The panel only offers Remove when allowed; this is the second lock.
    // Anyone may take themselves off (item roles), the Owner excepted.
    const self = !!currentUserId && c.userId === currentUserId;
    if (busy || (!mayEdit && !self)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/collaborators/${c.userId}`, {
        method: "DELETE", headers: authHeaders(),
      });
      if (res.ok) {
        setOpenId(null);
        await load();
        await onUpdate();
        showToast(tp("collaboratorsView.coSellerRemoved"));
      } else {
        const err = await res.json().catch(() => ({}));
        setError(err.error || tp("common.couldNotRemoveCoSeller"));
      }
    } catch { setError(tp("common.couldNotRemoveCoSeller")); }
    setBusy(false);
  }

  const ownerId = product?.ownerId ?? product?.owner?.id;
  const isCourse = product?.productType === "COURSE";
  const kind = isCourse ? "course" : "product";
  const isOwnerRow = (c: Collaborator) => c.userId === ownerId || c.role === "OWNER" || c.itemRole === "OWNER";
  const open = openId ? (rows ?? []).find((c) => c.id === openId) ?? null : null;

  async function changeRole(c: Collaborator, role: AssignableProductRole, opts: { isUndo?: boolean } = {}) {
    const previous = collaboratorItemRole(c, ownerId);
    const setRole = (r: string) => setRows((curr) => (curr ?? []).map((x) => (x.id === c.id ? { ...x, itemRole: r } : x)));
    setError(null);
    setRole(role); // optimistic; put back if the server says no
    try {
      const res = await fetch(`${apiBaseUrl}/api/products/${product.id}/collaborators/${c.userId}`, {
        method: "PATCH",
        headers: jsonHeaders(),
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        setRole(previous);
        const body = await res.json().catch(() => null);
        setError(body?.code === "PRODUCT_OWNER_IMMUTABLE" ? tp("itemRoles.ownerImmutable") : tp("itemRoles.changeFailed"));
        return;
      }
      const firstName = (c.user?.name || tp("common.unknown")).split(" ")[0];
      setRoleToast({
        text: tp(roleKey("toastNow", role), { name: firstName, kind }),
        undo: opts.isUndo || previous === "OWNER" ? undefined : () => {
          setRoleToast(null);
          void changeRole({ ...c, itemRole: role }, previous as AssignableProductRole, { isUndo: true });
        },
      });
    } catch {
      setRole(previous);
      setError(tp("itemRoles.changeFailed"));
    }
  }

  return (
    <section>
      <ManageSectionHeader
        title={tp("collaboratorsView.title")}
        count={rows?.length ?? null}
        subtitle={mayEdit && supportsRoles ? tp("itemRoles.subtitleChange", { kind }) : tp("collaboratorsView.subtitle", { kind })}
        actions={mayEdit ? (
          <PillButton variant="primary" onClick={() => setAddOpen(true)}>
            {tp("collaboratorsView.addCollaborator")}
          </PillButton>
        ) : undefined}
      />

      {rows === null ? (
        <TableCard>
          <p className="px-6 py-10 text-center text-[13px]" style={{ color: TOKENS.faint }}>{tp("collaboratorsView.loadingCoSellers")}</p>
        </TableCard>
      ) : rows.length === 0 ? (
        /* The action is in the header, never inside the empty card. */
        <EmptyState
          icon={<HostsIcon />}
          title={tp("collaboratorsView.noCollaboratorsYet")}
          body={tp("collaboratorsView.emptyBody", { kind })}
        />
      ) : (
        <TableCard>
          <TableHead
            cols={COLS}
            labels={[tp("collaboratorsView.columnCollaborator"), tp("collaboratorsView.columnRole"), ""]}
          />
          <TableRows>
            {rows.map((c) => (
              <CollaboratorRow
                key={c.id}
                collaborator={c}
                isOwner={isOwnerRow(c)}
                isSelf={!!currentUserId && c.userId === currentUserId}
                UserAvatar={UserAvatar}
                roleLabel={supportsRoles ? tp(roleKey("role", collaboratorItemRole(c, ownerId)), { kind }) : undefined}
                roleSub={supportsRoles ? tp(roleKey("sub", collaboratorItemRole(c, ownerId)), { kind }) : undefined}
                onOpen={() => { setError(null); setOpenId(c.id); }}
              />
            ))}
          </TableRows>
        </TableCard>
      )}

      {/* A failure while the panel is open is shown in the panel, next to the button that caused it. */}
      {error && !open && <p className="mt-3 text-[12px]" style={{ color: TOKENS.danger }}>{error}</p>}

      {open && (
        <CollaboratorPanel
          collaborator={open}
          isOwner={isOwnerRow(open)}
          isSelf={!!currentUserId && open.userId === currentUserId}
          isCourse={isCourse}
          isCommunityOwned={!!product?.communityId}
          // The Owner and Co-sellers take anyone off; anyone may take
          // themselves off; nobody removes the Owner.
          canRemove={!isOwnerRow(open) && (mayEdit || (!!currentUserId && open.userId === currentUserId))}
          itemRole={supportsRoles ? collaboratorItemRole(open, ownerId) : undefined}
          roleOptions={roleOptions(tp, kind, "body")}
          onChangeRole={mayEdit && supportsRoles && !isOwnerRow(open)
            ? (role) => { if (role !== collaboratorItemRole(open, ownerId)) void changeRole(open, role); }
            : undefined}
          helpUrl={supportsRoles ? rolesHelpHref ?? null : null}
          removing={busy}
          error={error}
          onClose={() => { setOpenId(null); setError(null); }}
          onRemove={() => void remove(open)}
          onMessage={onMessageCollaborator ? () => {
            // Close first: the host's conversation usually opens as its own
            // overlay, and this panel would sit on top of it.
            setOpenId(null);
            onMessageCollaborator(open.userId);
          } : undefined}
          profileHref={collaboratorProfileHref?.({ id: open.user?.id ?? open.userId, usertag: open.user?.usertag ?? null }) ?? null}
          UserAvatar={UserAvatar}
        />
      )}

      {roleToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 z-[130] flex items-center justify-between gap-3 rounded-[14px] py-2 pl-4 pr-2 text-[13.5px] shadow-lg md:right-auto md:max-w-[420px]"
          style={{ background: "#0A0A0A", color: "#FFFFFF" }}
        >
          <span className="min-w-0">{roleToast.text}</span>
          <span className="flex shrink-0 items-center gap-1">
            {roleToast.undo && (
              <button type="button" onClick={roleToast.undo} className="min-h-[44px] cursor-pointer rounded-full px-3 text-[13px] font-semibold hover:bg-white/10">
                {tp("itemRoles.undo")}
              </button>
            )}
            <button type="button" onClick={() => setRoleToast(null)} aria-label={tp("itemRoles.dismiss")} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full hover:bg-white/10">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
            </button>
          </span>
        </div>
      )}

      {addOpen && (
        <PersonPickerModal
          open
          onClose={() => setAddOpen(false)}
          apiBaseUrl={apiBaseUrl}
          authHeaders={authHeaders}
          communityTag={communityTag ?? null}
          /*
           * Everyone already on the bench, the owner included. The member
           * search excludes them server-side; global search excludes them
           * here. Either way they cannot be picked, which is what turns the
           * old 409-after-the-fact into a person who simply is not offered.
           */
          excludeUserIds={(rows ?? []).map((c) => c.userId)}
          currentUserId={currentUserId ?? null}
          UserAvatar={UserAvatar}
          /* Single-pick: a co-seller is one person at a time, so the list
             behaves as radios and the footer shows no count. */
          copy={{
            title: tp("collaboratorsView.addACoSeller"),
            searchSubtitle: communityTag
              ? tp("collaboratorsView.searchMembersOfThisCommunity")
              : tp("collaboratorsView.searchPeopleOnCobuntuBy"),
            pickedSubtitle: supportsRoles ? tp("itemRoles.pickedSubtitle") : tp("collaboratorsView.theyLlAppearOnThe"),
            searchPlaceholder: tp("collaboratorsView.searchByNameOrUsertag"),
            emptyHint: communityTag
              ? tp("common.noMembersToShow")
              : tp("collaboratorsView.typeAtLeastTwoCharacters"),
            searching: tp("common.searching"),
            noMatches: tp("common.noMatches"),
            unknown: tp("common.unknown"),
            consequencesTitle: tp("common.whatHappensNext"),
            stepOne: tp("collaboratorsView.chooseAPerson"),
            stepTwo: supportsRoles ? tp("itemRoles.stepRole") : tp("common.review"),
            back: tp("common.back"),
            cancel: tp("common.cancel"),
            confirm: tp("collaboratorsView.addCoSeller"),
            confirming: tp("common.adding"),
            membersLabel: tp("common.members"),
            showingLabel: tp("common.showing"),
            allMembersLabel: tp("common.allMembers"),
            selectedLabel: (n: number) => tp("common.selectedCount", { count: n }),
            /* Single-pick, so the staged strip never renders. The words are
               still required, so a surface that later allows several cannot
               forget to translate them. */
            selectedTitle: tp("common.selected"),
            clearAll: tp("common.clear"),
            remove: (name: string) => tp("collaboratorsView.remove", { name: name }),
          }}
          stepTwo={supportsRoles
            ? {
              kind: "choice",
              label: tp("itemRoles.whatCanTheyDo"),
              options: roleOptions(tp, kind, "card"),
              value: addRole,
              onChange: (v) => setAddRole(v as AssignableProductRole),
              confirmLabel: tp(roleKey("addAs", addRole), { kind }),
            }
            : {
              kind: "consequences",
              items: [
                tp("collaboratorsView.theyCanManageThisProduct"),
                tp("collaboratorsView.payoutsStillGoToThe"),
              ],
            }}
          onConfirm={addCoSeller}
          onAdded={async () => {
            setAddOpen(false);
            await load();
            await onUpdate();
            showToast(tp("collaboratorsView.coSellerAdded"));
          }}
        />
      )}
    </section>
  );
}

type AvatarComponent = React.ComponentType<{
  user: { name?: string | null; profileImage?: string | null; usertag?: string | null; imageUrl?: string | null; id?: string | null };
  className?: string;
}>;

/**
 * One row, and the whole row is the button.
 *
 * ONE element at every width: a grid from md up (person, role, chevron) and a
 * plain flex row on a phone, where the role sits on the right before the
 * chevron. Rendering a phone copy and a desktop copy would put every name in
 * the DOM twice.
 */
function CollaboratorRow({
  collaborator,
  isOwner,
  isSelf,
  UserAvatar,
  onOpen,
  roleLabel,
  roleSub,
}: {
  collaborator: Collaborator;
  isOwner: boolean;
  isSelf: boolean;
  UserAvatar: AvatarComponent;
  onOpen: () => void;
  /** Item roles: their role ("Editor") and what it covers ("The product page"). Absent on an older API. */
  roleLabel?: string;
  roleSub?: string;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className={`flex w-full min-h-[64px] cursor-pointer items-center gap-3 px-4 py-2.5 text-left md:grid md:gap-4 md:px-5 md:py-3.5 ${COLS} ${ROW_HOVER}`}
      style={{ color: TOKENS.text }}
    >
      <span className="flex min-w-0 flex-1 items-center gap-3">
        <UserAvatar
          user={{
            name: collaborator.user?.name,
            profileImage: collaborator.user?.profileImage,
            usertag: collaborator.user?.usertag,
            id: collaborator.user?.id,
          }}
          className="h-10 w-10 shrink-0"
        />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[14px] font-semibold">
            {collaborator.user?.name || tp("common.unknown")}
            {isSelf && <span className="font-medium" style={{ color: TOKENS.faint }}> · {tp("collaboratorsView.you")}</span>}
          </span>
          {collaborator.user?.usertag && (
            <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>@{collaborator.user.usertag}</span>
          )}
        </span>
      </span>
      <span className="flex shrink-0 flex-col text-[12.5px] md:text-[13.5px]" style={{ color: isOwner ? TOKENS.text : TOKENS.muted }}>
        <span>{roleLabel ?? (isOwner ? tp("collaboratorsView.owner") : tp("collaboratorsView.roleCollaborator"))}</span>
        {roleSub && <span className="hidden text-[12.5px] md:block" style={{ color: TOKENS.muted }}>{roleSub}</span>}
      </span>
      <ChevronRightIcon className="shrink-0 opacity-50" />
    </button>
  );
}
