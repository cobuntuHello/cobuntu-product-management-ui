"use client";

import React, { createContext, useContext } from "react";

/**
 * May the viewer CHANGE this product, or only look at it?
 *
 * ── Why the manage page needed a second answer ──────────────────────────────
 *
 * Opening the manage page and editing what is on it are different permissions.
 * `canManage` on the product detail has always meant EDIT: owner, collaborator,
 * or a leader of the community that OWNS it. The page read that one flag and
 * showed "forbidden" when it was false — so a leader of a community that
 * CARRIES a member's product could not see it at all, even though the product
 * sits on their storefront under terms they agreed to.
 *
 * The backend now sends both answers, under the same names the event side uses:
 *
 *   viewerCanManage   may OPEN the manage page
 *   viewerCanEdit     may CHANGE what is on it
 *
 * ── Why a context and not a prop ────────────────────────────────────────────
 *
 * The affordances that write are spread across views, modals and drawers that
 * are several levels apart. Threading a boolean through all of them is how one
 * ends up missing it — and a missed one is not cosmetic, it is a control that
 * looks live and is not. That already happened once on the event side, where
 * two views were overlooked because they opened their editors directly rather
 * than through the shared modal state.
 *
 * DEFAULT TRUE, so every existing consumer renders exactly as before and
 * read-only is opt-in by the page that knows it is showing someone else's
 * product.
 */
/*
 * ── Item roles: WHAT they may change ────────────────────────────────────────
 *
 * Under item roles (backend docs/features/item-roles.md) everyone on a
 * product's or course's team opens every tab, and their role decides what
 * they change: an Editor the page, pricing and syllabus; Buyers and gifts the
 * buyers; a Viewer nothing. The detail payload carries `viewerCapabilities`
 * (the backend's own map), and each surface asks for the one it writes with
 * `useCan`.
 *
 * `capabilities` null = the backend did not say (older API, or a host that
 * has not passed it): every capability follows `canEdit`, exactly as before.
 */
export type ProductCapability =
  | "details" | "pricing" | "syllabus" | "people" | "gifts" | "affiliates"
  | "reviews" | "refunds" | "team" | "listings" | "owner";

const ManageAccessContext = createContext<{ canEdit: boolean; capabilities: ReadonlySet<string> | null }>({
  canEdit: true,
  capabilities: null,
});

export function ManageAccessProvider({
  canEdit,
  capabilities,
  children,
}: {
  canEdit: boolean;
  /** The viewer's capabilities on this product (`product.viewerCapabilities`); omit for "follow canEdit". */
  capabilities?: readonly string[] | null;
  children: React.ReactNode;
}) {
  const set = React.useMemo(() => (Array.isArray(capabilities) ? new Set(capabilities) : null), [capabilities]);
  return (
    <ManageAccessContext.Provider value={{ canEdit, capabilities: set }}>{children}</ManageAccessContext.Provider>
  );
}

/** True when the viewer may change this product at all (any capability, and not read-only). */
export function useCanEdit(): boolean {
  return useContext(ManageAccessContext).canEdit;
}

/** May the viewer do THIS on the product? Their role decides, and read-only still wins. */
export function useCan(capability: ProductCapability): boolean {
  const { canEdit, capabilities } = useContext(ManageAccessContext);
  if (!canEdit) return false;
  return capabilities === null || capabilities.has(capability);
}
