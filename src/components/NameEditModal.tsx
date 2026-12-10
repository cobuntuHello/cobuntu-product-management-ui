"use client";

import { useState } from "react";
import { ModalShell } from "../ui/modal-shell";

import { useProductT } from "../i18n/productCopy";
import { PenLine } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";
interface Props {
  currentName: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}

export function NameEditModal({ currentName, onSave, onClose }: Props) {
  const tp = useProductT("marketplaceUi.productUi");
  const [name, setName] = useState(currentName);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await onSave(name);
      onClose();
    } catch { /* parent owns the toast — swallow here so the modal stays open if save fails */ }
    finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose}>
      <ModalHeading onClose={onClose} icon={<PenLine />} title={tp("nameEditModal.editName")} className="mb-4" />
      <input
        value={name}
        onChange={e => setName(e.target.value)}
        className="w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-300 mb-4"
        autoFocus
      />
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tp("common.cancel")}</button>
        <button
          onClick={handleSave}
          disabled={saving || !name.trim()}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tp("common.saving") : tp("common.save")}
        </button>
      </div>
    </ModalShell>
  );
}
