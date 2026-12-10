"use client";

import * as React from "react";
import { OverviewActionCards } from "./OverviewActionCards";
import { ShareModal, type RenderProductShareQr } from "../../components/ShareModal";
import { DeleteModal } from "../../components/DeleteModal";
import { ProductSettingsDrawer } from "../ProductSettingsDrawer";
import { useCan } from "../../lib/manageAccess";
import type { ProductModal } from "../views/DetailsView";

/**
 * The quick actions (Share, Settings, Delete) under the header, on EVERY tab.
 *
 * The event /manage page draws its action tiles between the header and the
 * tabs, so they are one click away wherever the host is. Products and courses
 * had the same tiles inside the Details tab only, which made them a different
 * page. The tiles moved here, and with them everything they open: the Share
 * and Delete dialogs and the Settings drawer. Each lives in exactly one place,
 * so no tab can open a second copy.
 *
 * `modal` is the page's modal state (the host's when it lifts it), shared with
 * the Details view, so a host that sets "share" or "delete" still opens them.
 */
export interface ManageQuickActionsProps {
  product: any;
  productId: string;
  communityTag: string;
  publicUrlBase?: string;
  renderShareQr?: RenderProductShareQr;
  isPublished: boolean;
  onUpdate: () => void | Promise<void>;
  onDelete: () => void | Promise<void>;
  showToast: (msg: string) => void;
  modal: ProductModal;
  setModal: (m: ProductModal) => void;
  canConfigureAfterCheckout?: boolean;
  requiresApproval?: boolean;
  onSaveApproval?: (next: boolean) => void | Promise<void>;
}

export function ManageQuickActions({
  product,
  productId,
  communityTag,
  publicUrlBase,
  renderShareQr,
  isPublished,
  onUpdate,
  onDelete,
  showToast,
  modal,
  setModal: rawSetModal,
  canConfigureAfterCheckout,
  requiresApproval,
  onSaveApproval,
}: ManageQuickActionsProps) {
  // The same gates the Details view applies at its openers: Share only shows
  // the public link, so a read-only viewer may open it; Settings edits; Delete
  // is the Owner's alone. Closing is always allowed.
  const canEdit = useCan("details");
  const canDelete = useCan("owner");
  const [settingsOpen, setSettingsOpenState] = React.useState(false);
  const setModal = (m: ProductModal) => {
    if (!canEdit && m !== null && m !== "share") return;
    if (m === "delete" && !canDelete) return;
    rawSetModal(m);
  };
  const setSettingsOpen = (v: boolean) => {
    if (!canEdit && v !== false) return;
    setSettingsOpenState(v);
  };

  return (
    <>
      <div className="mb-5">
        <OverviewActionCards
          isCourse={product?.productType === "COURSE"}
          isSellable={isPublished}
          onShare={() => setModal("share")}
          onSettings={() => setSettingsOpen(true)}
          onDelete={() => setModal("delete")}
          readOnly={!canEdit}
          canDelete={canDelete}
        />
      </div>

      {modal === "share" && (
        <ShareModal
          productId={productId}
          communityTag={communityTag}
          productName={product?.name}
          product={product}
          publicUrlBase={publicUrlBase}
          renderQr={renderShareQr}
          onClose={() => setModal(null)}
        />
      )}

      {modal === "delete" && (
        <DeleteModal
          productName={product?.name}
          isCourse={product?.productType === "COURSE"}
          onDelete={async () => { await onDelete(); }}
          onClose={() => setModal(null)}
        />
      )}

      {/* Settings (visibility, access, landing page, after checkout, approval,
          refunds): the same drawer the Details tab opened, now from any tab. */}
      <ProductSettingsDrawer
        product={product}
        communityTag={communityTag}
        productId={productId}
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={() => void onUpdate()}
        showToast={showToast}
        hideAfterCheckout={!canConfigureAfterCheckout}
        requiresApproval={requiresApproval}
        onSaveApproval={onSaveApproval}
      />
    </>
  );
}
