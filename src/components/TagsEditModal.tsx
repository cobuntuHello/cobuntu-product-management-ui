"use client";

import { useState } from "react";
import { ModalShell } from "../ui/modal-shell";
import { EventTags } from "../ui/event-tags";
import { useProductManagementConfig, useJsonHeaders } from "../config";

import { useProductT } from "../i18n/productCopy";
import { Tag } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";
type Tag = { id: string; name: string };

/**
 * Edit a product's tags on their own, from a row on the card.
 *
 * Tags were reachable ONLY through the Edit Product drawer — the whole create
 * form reopened to change one chip. Every other property on this card has a
 * one-field editor; tags were the exception because nobody had given them a
 * row, not because they needed the form.
 *
 * Uses the same EventTags control the form does, so search-and-create
 * behaves identically wherever you edit them.
 *
 * Saves through the PERSONAL products route, like the other single-field
 * edits: a member editing their own product is not editing a community
 * resource, and the community route gates on a leader permission they do not
 * hold.
 */
export function TagsEditModal({
  productId, currentTags, onClose, onSaved, showToast,
}: {
  productId: string;
  currentTags: Tag[];
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const { apiBaseUrl } = useProductManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const [tags, setTags] = useState<Tag[]>(currentTags ?? []);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/users/me/products/${productId}`, {
        method: "PATCH",
        headers: jsonHeaders(),
        // Names, not ids — the backend resolves or creates each one, which is
        // what lets a seller invent a tag from here.
        body: JSON.stringify({ tags: tags.map((t) => t.name) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update tags");
      }
      showToast(tp("tagsEditModal.tagsUpdated"));
      onSaved();
    } catch (e: any) {
      showToast(e?.message || tp("tagsEditModal.failedToUpdateTags"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[520px]">
      <ModalHeading onClose={onClose} icon={<Tag />} title={tp("common.tags")} subtitle={tp("tagsEditModal.howBuyersFindThisWhen")} className="mb-4" />
      <div className="mb-4">
        <EventTags selectedTags={tags} onTagsChange={setTags} placeholder={tp("common.searchTags")} />
      </div>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>
          {tp("common.cancel")}
        </button>
        <button
          onClick={save}
          disabled={saving}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tp("common.saving") : tp("common.save")}
        </button>
      </div>
    </ModalShell>
  );
}
