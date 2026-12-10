"use client";

import { useState } from "react";
import { SETTINGS_DRAWER_NS, useSharedT } from "@cobuntu/management-ui-shared";
import { ModalShell } from "../ui/modal-shell";
import { useProductManagementConfig, useJsonHeaders } from "../config";

import { useProductT } from "../i18n/productCopy";
import { Globe } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";
export interface ProductDistributionModalProps {
  product: any;
  /** Unused since Featured went (it scoped the per-community pin). Kept so hosts compile. */
  communityTag?: string;
  productId: string;
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
  /**
   * Optional override for persisting `externalDetailUrl`. When provided,
   * the modal hands the (normalized, https-validated) value back to the
   * parent instead of issuing its own product PATCH — for consumers that
   * route product writes through their own update path. `null` means
   * "standard cobuntu page" (clear the override).
   */
  onSave?: (externalDetailUrl: string | null) => Promise<void>;
}

type DetailSource = "NATIVE" | "EXTERNAL";

/**
 * The slice of a marketplace product this modal reads its initial state from.
 * The package otherwise threads products as `any`, so this documents the
 * shape rather than enforcing it.
 *
 *   - `externalDetailUrl`: https URL the detail page 302-redirects to, or
 *     null/absent for the standard cobuntu page.
 */
export interface ProductDistributionFields {
  externalDetailUrl?: string | null;
}

/**
 * The Landing page modal, opened from the Settings drawer's Landing page row.
 *
 * One choice: whether cobuntu hosts the product page (NATIVE, default) or
 * 302-redirects to an https page of the seller's own (EXTERNAL). Persisted on
 * the product as `externalDetailUrl` (null = native). By default the modal
 * PATCHes the product itself; pass `onSave` to route it through the parent.
 *
 * FEATURED IS GONE (T-444 decision 6: deprecated, removed completely). This
 * modal also pinned the product to its community's hero slot. That control,
 * its per-listing write and its words are removed here; the API and the
 * column follow in their own steps.
 */
export function ProductDistributionModal({
  product,
  productId,
  onClose,
  onSaved,
  showToast,
  onSave,
}: ProductDistributionModalProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const { apiBaseUrl } = useProductManagementConfig();
  const jsonHeaders = useJsonHeaders();

  // The drawer row's own word for the title, so the row and the modal agree.
  const ts = useSharedT(SETTINGS_DRAWER_NS);

  const [detailSource, setDetailSource] = useState<DetailSource>(
    product.externalDetailUrl ? "EXTERNAL" : "NATIVE",
  );
  const [externalDetailUrl, setExternalDetailUrl] = useState<string>(product.externalDetailUrl || "");
  const [saving, setSaving] = useState(false);

  const urlValid = detailSource === "NATIVE" || /^https:\/\/[^\s]+$/.test(externalDetailUrl);

  async function save() {
    if (!urlValid) {
      showToast(tp("productDistributionModal.customLandingUrlMustBe"));
      return;
    }
    setSaving(true);
    try {
      const nextUrl = detailSource === "EXTERNAL" ? externalDetailUrl.trim() : null;

      let ok = true;
      if (nextUrl !== (product.externalDetailUrl || null)) {
        if (onSave) {
          await onSave(nextUrl);
        } else {
          const res = await fetch(`${apiBaseUrl}/api/users/me/products/${productId}`, {
            method: "PATCH",
            headers: jsonHeaders(),
            body: JSON.stringify({ externalDetailUrl: nextUrl }),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            showToast(err.error || tp("productDistributionModal.failedToUpdateDetailPage"));
            ok = false;
          }
        }
      }

      if (ok) {
        showToast(tp("productDistributionModal.landingPageUpdated"));
        onSaved();
      }
    } catch {
      showToast(tp("productDistributionModal.failedToUpdate"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose}>
      <ModalHeading onClose={onClose} icon={<Globe />} title={ts("landingPage")} subtitle={tp("productDistributionModal.whereTheyLand")} className="mb-4" />

      {/* ─── Detail source ──────────────────────────────────── */}
      <div className="py-3 border-y border-zinc-100">
        <div className="text-[13px] font-medium text-zinc-900 mb-2">{tp("productDistributionModal.productDetailPage")}</div>
        <div className="space-y-2">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="radio"
              name="detailSource"
              checked={detailSource === "NATIVE"}
              onChange={() => setDetailSource("NATIVE")}
              className="mt-0.5 w-4 h-4 cursor-pointer accent-zinc-900"
            />
            <div className="flex-1">
              <div className="text-[13px] text-zinc-900">{tp("productDistributionModal.useCobuntuSStandardProduct")}</div>
              <div className="text-[12px] text-zinc-500 mt-0.5">{tp("productDistributionModal.theDefaultCobuntuRendersThe")}</div>
            </div>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="radio"
              name="detailSource"
              checked={detailSource === "EXTERNAL"}
              onChange={() => setDetailSource("EXTERNAL")}
              className="mt-0.5 w-4 h-4 cursor-pointer accent-zinc-900"
            />
            <div className="flex-1">
              <div className="text-[13px] text-zinc-900">{tp("productDistributionModal.useACustomLandingPage")}</div>
              <div className="text-[12px] text-zinc-500 mt-0.5">{tp("productDistributionModal.customRedirect", { productId })}</div>
            </div>
          </label>
        </div>

        {detailSource === "EXTERNAL" && (
          <div className="mt-3">
            <label className="block text-[12px] font-medium text-zinc-700 mb-1.5">{tp("productDistributionModal.customLandingUrl")}</label>
            <input
              type="url"
              value={externalDetailUrl}
              onChange={(e) => setExternalDetailUrl(e.target.value)}
              placeholder="https://your-site.com/produtos/lisboa"
              className={`w-full px-3 py-2 text-[13px] font-mono border rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 placeholder:text-zinc-400 ${
                externalDetailUrl && !urlValid ? "border-red-300 focus:border-red-400" : "border-zinc-200 focus:border-zinc-400"
              }`}
            />
            {externalDetailUrl && !urlValid && (
              <p className="text-[11px] text-red-600 mt-1">{tp("productDistributionModal.mustBeAValidHttps")}</p>
            )}
            <p className="text-[11px] text-zinc-400 mt-1.5">
              {tp("productDistributionModal.yourCustomPageShouldCall")}
            </p>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>{tp("common.cancel")}</button>
        <button
          onClick={save}
          disabled={saving || !urlValid}
          className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
        >
          {saving ? tp("common.saving") : tp("common.save")}
        </button>
      </div>
    </ModalShell>
  );
}
