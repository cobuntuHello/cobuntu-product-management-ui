"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { StepInput } from "../_primitives";

import { useProductT } from "../../../i18n/productCopy";
import { MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../../../ui/modal-heading";
export interface EditPageBreakFlowProps {
  /** Existing label when editing; empty when creating. */
  initialLabel: string;
  /** True when editing an existing page break — exposes Remove. */
  isEdit: boolean;
  onSave: (label: string) => void;
  onDelete: () => void;
  onBack: () => void;
}

/**
 * Sub-step for adding or editing a form page break. Page breaks split
 * the form into multiple submission pages — useful for long signups.
 *
 * Replaces the PageBreakModal that lived on the standalone /form page.
 */
export function EditPageBreakFlow({
  initialLabel,
  isEdit,
  onSave,
  onDelete,
  onBack,
}: EditPageBreakFlowProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const [label, setLabel] = useState(initialLabel);

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <button
          type="button"
          onClick={onBack}
          className="p-1 -ml-1 text-zinc-500 hover:text-zinc-900 cursor-pointer rounded"
          aria-label={tp("common.backToFormFields")}
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex-1 min-w-0">
          <h5 className="text-[13px] font-semibold text-zinc-900">
            {isEdit ? tp("editPageBreakFlow.editPageBreak") : tp("common.addPageBreak")}
          </h5>
          <p className="text-[11px] text-zinc-400">
            {tp("editPageBreakFlow.splitTheFormIntoMultiple")}
          </p>
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-medium text-zinc-600 mb-1">{tp("common.pageTitleOptional")}</label>
        <StepInput
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={tp("editPageBreakFlow.eGTellUsAbout")}
          autoFocus
        />
      </div>

      {/* Both buttons on the right, like every window's footer. */}
      <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-zinc-100">
        {isEdit && (
          <button
            type="button"
            onClick={onDelete}
            className={`${MODAL_BUTTON_SECONDARY} text-red-700`} style={MODAL_BUTTON_SECONDARY_STYLE}
          >
            {tp("editPageBreakFlow.removePageBreak")}
          </button>
        )}
        <button
          type="button"
          onClick={() => onSave(label)}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {isEdit ? tp("common.done") : tp("common.addPageBreak")}
        </button>
      </div>
    </div>
  );
}
