"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { usePortalTarget, ItemRoleCapabilityList, ItemRoleRadioList, type ItemRoleOption, useSheet } from "@cobuntu/management-ui-shared";
import { TOKENS, OUTLINE_BUTTON, PRIMARY_BUTTON } from "../../ui/manage-table";
import { useProductT } from "../../i18n/productCopy";
import { capabilityLists, roleKey, type AssignableProductRole, type ProductItemRole } from "./productRoles";

/**
 * One collaborator, opened (the approved "Host open, v2" board, adapted).
 *
 * The row used to carry its own Remove link, which put a destructive action
 * one stray click from a list you mostly scan. Now the row is a button and
 * everything about the person lives here: who they are, a way to reach them,
 * what being a collaborator actually lets them do, and, at the very bottom,
 * Remove with its confirmation in place (never the browser's confirm()).
 *
 * A side panel from md up (440px, from the right) and a bottom sheet on a
 * phone. ONE element whose classes change at the breakpoint, not two copies
 * picked by CSS: two copies put every name and button in the DOM twice, which
 * a screen reader announces twice and a test cannot tell apart.
 *
 * This file does not write. Removal is the view's call (it owns the request and
 * the read-only gate); the panel only asks.
 */

export interface PanelCollaborator {
  id: string;
  userId: string;
  role?: string | null;
  user?: { id: string; name?: string | null; usertag?: string | null; profileImage?: string | null } | null;
  hasPurchased?: boolean;
}

type AvatarComponent = React.ComponentType<{
  user: { name?: string | null; profileImage?: string | null; usertag?: string | null; imageUrl?: string | null; id?: string | null };
  className?: string;
}>;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])';

export function CollaboratorPanel({
  collaborator,
  isOwner,
  isSelf,
  isCourse,
  isCommunityOwned,
  canRemove,
  removing,
  error,
  onClose,
  onRemove,
  onMessage,
  profileHref,
  UserAvatar,
  itemRole,
  roleOptions,
  onChangeRole,
  helpUrl,
}: {
  collaborator: PanelCollaborator;
  /** The owner row: locked, and its access card says so. */
  isOwner: boolean;
  /** The viewer is this person: copy switches to "you", and no Message. */
  isSelf: boolean;
  isCourse: boolean;
  /** Community-owned items pay the community, not the owner. */
  isCommunityOwned: boolean;
  /** Whether Remove is offered at all (never for the owner, never read-only). */
  canRemove: boolean;
  removing: boolean;
  error?: string | null;
  onClose: () => void;
  onRemove: () => void;
  /** Absent = the host has no way to open a conversation, so no button. */
  onMessage?: () => void;
  /** Absent = the host has no profile page to send them to, so no link. */
  profileHref?: string | null;
  UserAvatar: AvatarComponent;
  /** Item roles: their role here. Absent on an older API, which shows the old Access card. */
  itemRole?: ProductItemRole;
  /** The four roles, worded for this product or course. */
  roleOptions?: ItemRoleOption[];
  /** Change their role. Absent: the role shows, read-only (only the Owner and Co-sellers change roles). */
  onChangeRole?: (role: AssignableProductRole) => void;
  /** The "What each role can do" help page. */
  helpUrl?: string | null;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const portalTarget = usePortalTarget();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const titleId = React.useId();
  const [confirming, setConfirming] = React.useState(false);

  const kind = isCourse ? "course" : "product";
  const payee = isCommunityOwned ? "community" : "owner";
  const name = collaborator.user?.name || collaborator.user?.usertag || tp("common.unknown");
  const bought = !!collaborator.hasPurchased;
  const who = isSelf ? "self" : "other";

  // Up from the bottom on a phone, in from the right from `md` up.
  const sheet = useSheet({ open: true, onClose, busy: removing, docked: "below-md", undocked: "side", escape: false });
  const { panelRef: sheetRef, dismiss } = sheet;
  const setPanel = React.useCallback((el: HTMLDivElement | null) => {
    panelRef.current = el;
    return sheetRef(el);
  }, [sheetRef]);

  /*
   * Focus moves in on open and back to the row on close, so a keyboard user
   * lands where they left. Escape is on the document, not the panel, so it
   * still closes when focus has wandered (a click on the band, say).
   */
  React.useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        dismiss();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The confirmation replaces the button under the thumb, so focus follows
  // it: Cancel, the safe answer, is what a stray Enter presses.
  React.useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);

  /** Tab cycles inside the panel: an open dialog behind which focus can escape is not modal. */
  function trapTab(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Tab" || !panelRef.current) return;
    const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  if (!portalTarget) return null;

  /*
   * What a collaborator can do, stated from the permissions, not hoped for:
   * the backend's canManageProduct admits a collaborator to the edit forms,
   * tiers and discount codes, access grants and invitations, review replies,
   * the collaborator list, lessons on a course, and the activity feed. Money
   * is the line it does not cross: payouts route to the owner (or the owning
   * community), and listings and commission stay with the owner and leaders.
   */
  const caps = [
    tp("collaboratorsView.capDetails"),
    ...(isCourse ? [tp("collaboratorsView.capSyllabus")] : []),
    tp("collaboratorsView.capBuyers"),
    tp("collaboratorsView.capReviews"),
    tp("collaboratorsView.capCollaborators"),
    tp("collaboratorsView.capActivity"),
  ];

  const actions = [
    onMessage && !isSelf ? (
      <button key="msg" type="button" onClick={onMessage} className={`${PRIMARY_BUTTON} w-full`}>
        <MessageIcon />
        {tp("collaboratorsView.message")}
      </button>
    ) : null,
    profileHref ? (
      <a key="profile" href={profileHref} className={`${OUTLINE_BUTTON} w-full no-underline`}>
        <PersonIcon />
        {tp("collaboratorsView.viewProfile")}
      </a>
    ) : null,
  ].filter(Boolean);

  return createPortal(
    <>
      <div data-window-dim="" ref={sheet.scrimRef} className="fixed inset-0 z-[120] bg-black/30" onClick={dismiss} aria-hidden="true" />
      <div
        data-window=""
        ref={setPanel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={trapTab}
        className="fixed z-[121] inset-x-0 bottom-0 flex max-h-[90vh] flex-col overflow-y-auto rounded-t-[20px] shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[440px] md:rounded-none"
        style={{ background: TOKENS.bg, color: TOKENS.text, boxShadow: "-16px 0 40px rgba(10,10,10,0.14)" }}
      >
        {/* The brand band: a whisper of the community's colour, the face on its edge. */}
        <div
          className="relative h-[112px] shrink-0"
          style={{ background: "color-mix(in srgb, var(--brand-color, #18181b) 10%, var(--bg-color, #fff))" }}
        >
          <span aria-hidden="true" className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full md:hidden" style={{ background: "color-mix(in srgb, var(--text-color, #18181b) 18%, transparent)" }} />
          <button
            ref={closeRef}
            type="button"
            onClick={dismiss}
            aria-label={tp("common.close")}
            className="absolute right-4 top-4 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full"
            style={{ background: TOKENS.bg, color: TOKENS.text, boxShadow: "0 1px 3px rgba(10,10,10,0.1)" }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" /><path d="m6 6 12 12" />
            </svg>
          </button>
          <span
            className="absolute -bottom-9 left-7 rounded-full"
            style={{ border: `4px solid ${TOKENS.bg}`, background: TOKENS.bg }}
          >
            <UserAvatar
              user={{
                id: collaborator.user?.id ?? collaborator.userId,
                name: collaborator.user?.name,
                usertag: collaborator.user?.usertag,
                profileImage: collaborator.user?.profileImage,
              }}
              className="h-[68px] w-[68px]"
            />
          </span>
        </div>

        <div className="flex grow flex-col gap-5 px-7 pb-6 pt-12">
          <div className="flex flex-col gap-[3px]">
            <h2 id={titleId} className="text-[21px] font-bold leading-tight tracking-[-0.01em]">{name}</h2>
            <p className="text-[13.5px]" style={{ color: TOKENS.muted }}>
              {collaborator.user?.usertag ? `@${collaborator.user.usertag} · ` : ""}
              {isOwner
                ? tp("collaboratorsView.owner")
                : itemRole
                  ? tp("itemRoles.roleOnItem", { role: tp(roleKey("role", itemRole), { kind }), kind })
                  : tp("collaboratorsView.roleOnThis", { kind })}
            </p>
          </div>

          {actions.length > 0 && (
            <div className={`grid gap-2 ${actions.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>{actions}</div>
          )}

          {itemRole ? (
            /* Item roles: the role (changeable by the Owner and Co-sellers),
               what it changes, and that everyone on the team sees every tab. */
            <div className="flex flex-col gap-4">
              {isOwner ? (
                <p className="text-[13px] leading-relaxed" style={{ color: TOKENS.muted }}>{tp("itemRoles.ownerEverything", { kind })}</p>
              ) : (
                <>
                  {roleOptions && (
                    <ItemRoleRadioList
                      label={tp("itemRoles.roleLabel")}
                      options={roleOptions}
                      value={itemRole}
                      disabled={!onChangeRole || removing}
                      onChange={(v) => onChangeRole?.(v as AssignableProductRole)}
                    />
                  )}
                  {(() => {
                    const lists = capabilityLists(tp, itemRole, kind);
                    return (
                      <ItemRoleCapabilityList
                        title={tp("itemRoles.canTitle")}
                        can={lists.can}
                        cannot={lists.cannot}
                        cannotLabel={tp("itemRoles.cannotLabel")}
                        note={tp("itemRoles.seesEverything")}
                      />
                    );
                  })()}
                </>
              )}
              {helpUrl && (
                <a href={helpUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-[13px] font-semibold underline-offset-2 hover:underline" style={{ color: TOKENS.brand }}>
                  {tp("itemRoles.whatEachRoleDoes")}
                </a>
              )}
            </div>
          ) : (
          <section
            aria-label={tp("collaboratorsView.access")}
            className="overflow-hidden rounded-2xl border"
            style={{ borderColor: TOKENS.hairline }}
          >
            <div className="flex items-center gap-3 border-b px-4 py-3.5" style={{ borderColor: TOKENS.rule }}>
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
                style={{ background: "color-mix(in srgb, var(--brand-color, #18181b) 10%, var(--bg-color, #fff))", color: TOKENS.brand }}
              >
                <ShieldCheckIcon />
              </span>
              <span className="flex min-w-0 flex-col gap-px">
                <b className="text-[14px]">
                  {isOwner ? tp("collaboratorsView.accessTitleOwner", { kind }) : tp("collaboratorsView.accessTitle", { kind })}
                </b>
                <span className="text-[12.5px]" style={{ color: TOKENS.muted }}>
                  {isOwner ? tp("collaboratorsView.accessBodyOwner", { payee }) : tp("collaboratorsView.accessBody", { payee })}
                </span>
              </span>
            </div>
            <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-2.5 px-4 py-3.5 text-[13px]">
              {caps.map((c) => (
                <li key={c} className="flex items-center gap-2">
                  <CheckIcon />
                  {c}
                </li>
              ))}
            </ul>
            {!isOwner && (
              <p className="border-t px-4 py-3 text-[12px]" style={{ borderColor: TOKENS.rule, color: TOKENS.muted }}>
                {tp("collaboratorsView.notIncluded")}
              </p>
            )}
          </section>
          )}

          {canRemove && (
            <div className="mt-auto flex flex-col gap-1.5">
              {confirming ? (
                /* The confirmation, in place. Its copy is the old modal's: what
                   they lose, and (for a buyer) that their purchase stays. */
                <div
                  role="group"
                  aria-label={tp(bought ? "collaboratorsView.demoteTitle" : "collaboratorsView.removeTitle", { who, name })}
                  className="rounded-2xl border p-4"
                  style={{ borderColor: "color-mix(in srgb, #b42318 28%, transparent)", background: "color-mix(in srgb, #b42318 4%, var(--bg-color, #fff))" }}
                >
                  <h3 className="text-[15px] font-semibold">
                    {tp(bought ? "collaboratorsView.demoteTitle" : "collaboratorsView.removeTitle", { who, name })}
                  </h3>
                  <p className="mt-1.5 text-[13px]" style={{ color: TOKENS.muted }}>
                    {tp("collaboratorsView.loseAbility", { who, name: isSelf ? tp("collaboratorsView.you") : name })}
                  </p>
                  {bought && (
                    <p className="mt-1.5 text-[13px]" style={{ color: TOKENS.muted }}>
                      {tp("collaboratorsView.keepsPurchases", { who, name })}
                    </p>
                  )}
                  <p className="mt-1.5 text-[12px]" style={{ color: TOKENS.faint }}>{tp("collaboratorsView.thisCanBeUndoneBy")}</p>
                  {error && <p role="alert" className="mt-2 text-[12.5px]" style={{ color: TOKENS.danger }}>{error}</p>}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button ref={cancelRef} type="button" onClick={() => setConfirming(false)} className={`${OUTLINE_BUTTON} w-full`}>
                      {tp("common.cancel")}
                    </button>
                    <button
                      type="button"
                      onClick={onRemove}
                      disabled={removing}
                      className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-[var(--button-radius,999px)] text-[13.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 md:h-10"
                      style={{ background: TOKENS.danger }}
                    >
                      {removing ? tp("common.removing") : bought ? tp("collaboratorsView.demote") : tp("common.remove")}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-[var(--button-radius,999px)] border text-[14px] font-semibold"
                    style={{ borderColor: "color-mix(in srgb, #b42318 30%, transparent)", color: TOKENS.danger, background: TOKENS.bg }}
                  >
                    {bought ? tp("collaboratorsView.demoteToBuyer") : tp("collaboratorsView.removeCollaborator")}
                  </button>
                  <span className="text-center text-[12px]" style={{ color: TOKENS.faint }}>
                    {tp("collaboratorsView.removeHint", { who, name, kind })}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </>,
    portalTarget,
  );
}

function MessageIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function ShieldCheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0" style={{ color: TOKENS.brand }}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
