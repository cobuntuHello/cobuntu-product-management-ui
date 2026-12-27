"use client";

import { useState } from "react";
import { ListChecks } from "lucide-react";
import { ModalShell } from "../ui/modal-shell";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";
import { useProductT } from "../i18n/productCopy";
import { LearnPointsEditor } from "./LearnPointsEditor";
import { MAX_LEARN_POINTS, MAX_LEARN_POINT_LENGTH, cleanLearnPoints, toRows, type LearnRow } from "../lib/learnPoints";

/**
 * Edit a course's "What you will learn" in a window (a bottom drawer on a
 * phone, like every other window here). Used by the create wizard's Details
 * row and by the manage page's card row, so both edit it the same way.
 *
 * Save hands back the CLEANED list (trimmed, blanks dropped). The owner decides
 * what saving means: the wizard keeps it in the draft, the manage page PATCHes.
 * `onSave` may be async; if it throws the window stays open so nothing typed is
 * lost, and the owner shows the error.
 */
export function LearnPointsModal({
  initial, onSave, onClose,
}: {
  initial: readonly string[] | null | undefined;
  onSave: (points: string[]) => void | Promise<void>;
  onClose: () => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const [rows, setRows] = useState<LearnRow[]>(() => toRows(initial));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await onSave(cleanLearnPoints(rows.map((r) => r.text)));
    } catch {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[520px]">
      <ModalHeading
        onClose={onClose}
        icon={<ListChecks />}
        title={tp("learnPoints.title")}
        subtitle={tp("learnPoints.modalSubtitle", { max: MAX_LEARN_POINTS, length: MAX_LEARN_POINT_LENGTH })}
        className="mb-4"
      />
      <div className="mb-4">
        <LearnPointsEditor rows={rows} onChange={setRows} />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>
          {tp("common.cancel")}
        </button>
        <button
          type="button"
          onClick={() => { void save(); }}
          disabled={saving}
          className={MODAL_BUTTON_PRIMARY}
          style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tp("common.saving") : tp("common.save")}
        </button>
      </div>
    </ModalShell>
  );
}
