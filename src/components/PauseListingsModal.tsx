"use client";

import { useState } from "react";
import * as React from "react";
import { ActionDialog, DialogButton, DialogButtons, DialogNote, DialogSection } from "./ActionDialog";
import { useProductManagementConfig } from "../config";
import { useProductT } from "../i18n/productCopy";

export interface PauseListingRow {
  id: string;
  name: string;
  isOwner: boolean;
}

interface Props {
  productId: string;
  kind: "product" | "course";
  /** The listings on sale now: the ones this pauses. */
  listings: PauseListingRow[];
  onClose: () => void;
  onDone: (result: { paused: number; failed: number }) => void;
  showToast: (msg: string) => void;
}

/**
 * Pause listings (T-517): stops sales in every community that sells the
 * product or course, after this confirmation.
 *
 * A plain pause (POST /api/listings/product/:id/pause-all, each listing through
 * the seller's own pause): buyers keep what they bought and a course stays open
 * to its students. There is no "Resume all" on purpose; each listing is
 * resumed from its own page. The event manage page has the same action.
 */
export function PauseListingsModal({ productId, kind, listings, onClose, onDone, showToast }: Props) {
  const { apiBaseUrl, authHeaders } = useProductManagementConfig();
  const [saving, setSaving] = useState(false);
  const tp = useProductT("marketplaceUi.productUi");
  const t = (key: string, values?: Record<string, string | number>) => tp(`pauseListings.${key}`, values);
  const course = kind === "course";

  async function execute() {
    setSaving(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/listings/product/${encodeURIComponent(productId)}/pause-all`, {
        method: "POST",
        headers: authHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(typeof body?.error === "string" && body.error ? body.error : t("failed"));
        return;
      }
      const paused = Array.isArray(body?.paused) ? body.paused.length : 0;
      const failed = Array.isArray(body?.failed) ? body.failed.length : 0;
      showToast(failed > 0 ? t("partial", { paused, failed }) : t("done", { count: paused }));
      onDone({ paused, failed });
    } catch {
      showToast(t("failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ActionDialog
      tone="pause"
      title={t("button")}
      subtitle={course ? t("subtitleCourse") : t("subtitle")}
      onClose={onClose}
      footer={
        <DialogButtons>
          <DialogButton onClick={onClose}>{tp("common.cancel")}</DialogButton>
          <DialogButton variant="warn" onClick={execute} disabled={saving || listings.length === 0}>
            {saving ? t("pausing") : t("button")}
          </DialogButton>
        </DialogButtons>
      }
    >
      {listings.length > 0 ? (
        <DialogSection label={t("listingsLabel", { count: listings.length })}>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {listings.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 text-[14px]">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{l.name}</span>
                  {l.isOwner ? <span className="block text-[12.5px] text-zinc-600">{tp("collaboratorsView.owner")}</span> : null}
                </span>
                <span className="pmui-pause-pill">{tp("communitiesView.paused")}</span>
              </li>
            ))}
          </ul>
        </DialogSection>
      ) : null}
      <style>{`.pmui-pause-pill{flex:none;padding:2px 10px;border-radius:999px;background:var(--mg-warn-wash,#fdf0dc);color:var(--mg-warn,#7c3a06);font-size:12.5px;font-weight:500}`}</style>
      <div className={listings.length > 0 ? "mt-4" : undefined}>
        <DialogNote tone="green" icon={PEOPLE} title={course ? t("keepsPurchasesCourse") : t("keepsPurchases")}>
          {t("keepsPurchasesBody")}
        </DialogNote>
        <DialogNote tone="neutral" icon={PLAY} title={t("resumeOneByOne")} />
      </div>
    </ActionDialog>
  );
}

const svg = (children: React.ReactNode) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const PEOPLE = svg(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></>);
const PLAY = svg(<polygon points="6 4 20 12 6 20 6 4" />);
