"use client";

import { useEffect, useRef } from "react";
import { Trash2 } from "lucide-react";
import { useProductT } from "../../i18n/productCopy";

/**
 * Deleting a variant from its editor window (T-457, boards
 * EditTicket-LastTicket, EditTicket-DeleteFocus and EditTicket-DeleteConfirm).
 *
 * Delete used to vanish on the last variant and, on one with sales, stay red
 * and only explain itself in a toast after the press. Both are now the same
 * visible state: Delete shows, disabled, with the reason beside it. Otherwise
 * Delete asks first, in the footer itself (never the browser's confirm()),
 * because a removed variant takes its buyers' choice with it on Save.
 *
 * Focus uses the wizard's own ring (white gap, then the brown accent), never
 * the browser's blue outline.
 */

/** The wizard's ghost button, spelled out so it also looks right outside a v2 window (where .cw2-gbtn has no CSS). */
const GBTN =
  "cw2-gbtn inline-flex h-11 flex-none items-center gap-2 rounded-[10px] border-0 bg-transparent px-3.5 text-[14px] font-medium cursor-pointer";

const WIZARD_FOCUS =
  "focus-visible:outline-none focus-visible:bg-[#fef2f2] focus-visible:shadow-[0_0_0_2px_#fff,0_0_0_4px_#cc8450]";

export function VariantDeleteButton({
  blockedReason,
  onDelete,
}: {
  /** Why it cannot be deleted, or null when it can. */
  blockedReason: string | null;
  onDelete: () => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  if (blockedReason) {
    return (
      <>
        <button
          type="button"
          className={GBTN}
          disabled
          aria-disabled="true"
          aria-describedby="variant-delete-why"
          style={{ color: "#c4c4c8", cursor: "not-allowed", background: "transparent" }}
          data-testid="variant-delete"
        >
          <Trash2 size={16} aria-hidden />
          {tp("common.delete")}
        </button>
        <span id="variant-delete-why" className="text-[13px] text-zinc-500" data-testid="variant-delete-why">
          {blockedReason}
        </span>
      </>
    );
  }
  return (
    <button type="button" className={`${GBTN} text-[#b91c1c] ${WIZARD_FOCUS}`} data-danger="" onClick={onDelete} data-testid="variant-delete">
      <Trash2 size={16} aria-hidden />
      {tp("common.delete")}
    </button>
  );
}

/** "Delete Blue / M?" with Cancel and the red confirm, in place of the footer. */
export function VariantDeleteConfirm({
  name,
  onCancel,
  onConfirm,
}: {
  name: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Focus lands on Cancel, the safe answer, so Enter right after Delete does
  // not delete.
  useEffect(() => { cancelRef.current?.focus(); }, []);
  const question = tp("priceEditModal.deleteVariantQuestion", { name });
  return (
    <span
      role="alertdialog"
      aria-label={question}
      className="flex min-h-[44px] flex-1 items-center gap-2.5"
      data-testid="variant-delete-confirm"
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.stopPropagation(); onCancel(); }
      }}
    >
      <span aria-hidden className="flex h-8 w-8 flex-none items-center justify-center rounded-[10px] bg-[#fee2e2] text-[#b91c1c]">
        <Trash2 size={16} />
      </span>
      <b className="min-w-0 flex-1 truncate text-[15px] font-semibold text-zinc-900">{question}</b>
      <button ref={cancelRef} type="button" className={`${GBTN} text-zinc-700 ${WIZARD_FOCUS}`} onClick={onCancel}>
        {tp("common.cancel")}
      </button>
      <button
        type="button"
        onClick={onConfirm}
        className="h-11 flex-none cursor-pointer rounded-[10px] border-0 bg-[#b91c1c] px-5 text-[15px] font-semibold text-white focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_#fff,0_0_0_4px_#cc8450]"
      >
        {tp("priceEditModal.deleteVariantConfirm")}
      </button>
    </span>
  );
}
