"use client";

import * as React from "react";
import { ModalShell } from "../page/helpers";
import { type MediaItem } from "../ui/sortable-media-gallery";
import { MediaManager, coverFromProduct, type FramedPhoto } from "@cobuntu/management-ui-shared";
import { replaceWithCrop } from "../lib/replaceWithCrop";
import { useProductManagementConfig } from "../config";
import { uploadNewGalleryItems } from "../lib/productMediaUpload";
import { COVER_SIZE_HINT } from "../lib/coverFormat";

import { useProductT } from "../i18n/productCopy";
import { Images } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";
/**
 * Manage a product's images in one place: reorder, add, remove.
 *
 * WHY PRODUCTS GET THIS AND EVENTS DO NOT. An event has one banner. A product
 * has a banner AND a gallery — several images at whatever aspect ratio the
 * seller shot them in — so a single "edit banner" control cannot express it.
 * The card shows the banner large with the rest as a strip; this is where all
 * of them are actually managed.
 *
 * FIRST IS THE BANNER. Order carries the meaning: position one is what the
 * card and the storefront lead with, which is why the gallery is drag-ordered
 * rather than having a separate "make this the banner" action. One concept,
 * one gesture.
 *
 * Saves through the SAME contract the edit drawer uses (`mediaReordered`,
 * `mediaToDelete`, `mediaFocal`) because that is what `/comprehensive`
 * implements; sending only the media fields leaves every other field
 * untouched, since the update only writes what it receives.
 *
 * NEW files no longer ride along as raw multipart bytes on that same PUT —
 * `/comprehensive` sits behind Cloud Run's hard, non-configurable 32 MiB
 * request-body ceiling, which silently 413s once a seller has more than one
 * or two ordinary phone photos (or any short video clip) staged in the same
 * save. Reproduced live and fixed with the same move courses already made for
 * lesson video: the browser uploads each new file straight to Cloud Storage
 * (uploadNewGalleryItems, ../lib/productMediaUpload.ts) and only a path round-
 * trips through our API, so `/comprehensive` only ever carries ids.
 * docs/features/product-media-direct-upload.md (cobuntu-backend-monorepo)
 *
 * THE COVER (docs/features/listing-covers.md, same repo): the product always
 * has one, its first photo or a cover made from its facts. The seller can
 * choose a made cover over the photos; Save sends `coverStyle` only when that
 * choice changed ("" = back to the first photo), so the photos stay as they
 * are either way.
 */
export function ProductMediaModal({
  product,
  onClose,
  onSaved,
  showToast,
}: {
  product: any;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const { apiBaseUrl, authHeaders } = useProductManagementConfig();

  const initial = React.useMemo<MediaItem[]>(
    () =>
      [...(product?.media || [])]
        .sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0))
        .map((m: any) => ({
          id: m.id,
          preview: m.url,
          url: m.url,
          type: (m.type === "video" ? "video" : "image") as "image" | "video",
          isExisting: true,
          /* Null stays null: the card reads it as "centre", which is what it
             did before anyone could set a point. */
          focal: typeof m.focalX === "number" && typeof m.focalY === "number"
            ? { x: m.focalX, y: m.focalY }
            : null,
        })),
    [product?.media],
  );

  const [items, setItems] = React.useState<MediaItem[]>(initial);
  const storedStyle: string | null = product?.coverStyle ?? null;
  const [coverStyle, setCoverStyle] = React.useState<string | null>(storedStyle);
  const [saving, setSaving] = React.useState(false);

  async function save() {
    setSaving(true);
    try {
      /*
       * Every NEW photo/clip goes straight to Cloud Storage first (bypassing
       * the comprehensive PUT's 32 MiB body ceiling entirely — see
       * lib/resumable-upload.ts). What comes back carries real server ids in
       * place of the new items, so the save below only ever tells the backend
       * about media it already knows exists.
       */
      // Each image that lands is marked saved in state immediately, so a
      // retry after a failure further down never attaches it twice.
      const resolved = await uploadNewGalleryItems(
        apiBaseUrl, authHeaders, product.id, items,
        (localId, mediaId) => setItems((prev) => prev.map((it) =>
          it.id === localId ? { ...it, id: mediaId, isExisting: true, file: undefined } : it)),
      );

      const formData = new FormData();

      const keptIds = resolved.filter((m) => m.isExisting).map((m) => m.id);
      const originalIds = (product?.media || []).map((m: any) => m.id);
      const toDelete = originalIds.filter((id: string) => !keptIds.includes(id));

      if (toDelete.length > 0) formData.append("mediaToDelete", JSON.stringify(toDelete));
      formData.append("mediaReordered", JSON.stringify(keptIds));
      /*
       * Only the images that HAVE a point. A newly-uploaded item now carries
       * its real id too (set above), so its focal point is no longer silently
       * dropped the way it would have been when only existing items had ids.
       */
      const focal = resolved
        .filter((m) => m.id && m.focal)
        .map((m) => ({ id: m.id, x: m.focal!.x, y: m.focal!.y }));
      if (focal.length > 0) formData.append("mediaFocal", JSON.stringify(focal));
      if (coverStyle !== storedStyle) formData.append("coverStyle", coverStyle ?? "");

      const res = await fetch(`${apiBaseUrl}/api/users/me/products/${product.id}/comprehensive`, {
        method: "PUT",
        headers: authHeaders(),
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to save images");
      }

      /*
       * The comprehensive update is a JOB, not a synchronous write — uploads
       * go to storage before the rows move. Poll until it reports done, or the
       * modal closes on a product that has not changed yet and the card
       * re-renders with the old images, which reads as the save having failed.
       */
      const { jobId } = await res.json();
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const statusRes = await fetch(`${apiBaseUrl}/api/users/me/products/update/status/${jobId}`, {
          headers: authHeaders(),
        });
        if (!statusRes.ok) continue;
        const status = await statusRes.json();
        if (status.status === "completed") {
          showToast(tp("productMediaModal.imagesUpdated"));
          onSaved();
          return;
        }
        if (status.status === "failed") throw new Error(status.error || "Failed to save images");
      }
      throw new Error("Saving images timed out");
    } catch (e: any) {
      showToast(e?.message || tp("productMediaModal.failedToSaveImages"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[640px]">
      <ModalHeading onClose={onClose} icon={<Images />} title={tp("productMediaModal.images")} className="mb-4" />
      {/* The size is said here, not only in the drop section: the section
          goes away once the gallery is full, and a seller replacing a cover
          then still needs to know what to make. */}
      <p className="text-[12px] text-zinc-500 mb-4">
        {tp("productMediaModal.reorderHint", { size: COVER_SIZE_HINT })}
      </p>

      <div className="mb-4 max-h-[55vh] overflow-y-auto">
        {/* The shared MediaManager: upload modal, frame each photo at 4:3,
            reorder, re-frame, replace, remove. Videos are added as they are. */}
        <MediaManager
          items={items}
          onChange={setItems}
          aspect={4 / 3}
          maxItems={5}
          hint={tp("productMediaModal.bestAt", { size: COVER_SIZE_HINT })}
          commit={(photo: FramedPhoto, replacing?: MediaItem): MediaItem =>
            replacing
              ? replaceWithCrop(replacing, photo.dataUrl)
              : { id: crypto.randomUUID(), preview: photo.dataUrl, type: "image", file: photo.file }}
          addVideo={(file: File): MediaItem => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file), type: "video" })}
          cover={{
            listing: coverFromProduct(product, { sellerName: (product?.owner || product?.user)?.name ?? null }),
            style: coverStyle,
            onStyleChange: setCoverStyle,
          }}
        />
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
