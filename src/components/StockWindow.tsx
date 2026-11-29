"use client";

import * as React from "react";
import { Users } from "lucide-react";
import { ModalShell } from "../ui/modal-shell";
import { useProductT } from "../i18n/productCopy";
import { SharedStockCard } from "./PriceEditModal/SharedStockCard";

/**
 * The units (a course's places) all variants share, in a window of their own,
 * opened from the "Stock" / "Places" row on the Variants & sign-up step (T-442,
 * creation wizard v2). The control, its hints and the "which fills first"
 * sentence are the card's own; this gives them a window, with Save holding the
 * change until it is pressed, so closing leaves the product as it was.
 */
export function StockWindow({
  value, taken, isCourse, variantCapacities, onSave, onClose,
}: {
  value: string;
  taken: number;
  isCourse: boolean;
  variantCapacities: Array<number | null>;
  onSave: (next: string) => void;
  onClose: () => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const [draft, setDraft] = React.useState(value);
  return (
    <ModalShell onClose={onClose} width="w-full sm:w-[520px]">
      <div className="px-5 pb-1 pt-6">
        <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-zinc-100 text-zinc-700" aria-hidden>
          <Users size={22} strokeWidth={1.75} />
        </span>
        <h3 className="mt-4 text-[22px] font-bold tracking-tight text-zinc-900">
          {tp(isCourse ? "productForm.placesRowTitle" : "productForm.stockRowTitle")}
        </h3>
        <p className="mt-1.5 text-[14px] leading-relaxed text-zinc-600">
          {tp(isCourse ? "sharedStock.helpSeats" : "sharedStock.helpUnits")}
        </p>
        <div className="mt-5">
          <SharedStockCard value={draft} onChange={setDraft} taken={taken} isCourse={isCourse} variantCapacities={variantCapacities} />
        </div>
      </div>
      <div className="mt-6 flex items-center justify-between gap-3 border-t border-zinc-200/70 px-5 py-4">
        <span className="text-[12px] text-zinc-500">{tp("productForm.stockWindowFoot")}</span>
        <button
          type="button"
          onClick={() => onSave(draft)}
          className="rounded-[10px] px-6 py-2.5 text-[15px] font-semibold"
          style={{ background: "var(--primary-btn-bg, var(--brand-color, #cc8450))", color: "var(--brand-contrast, #fff)" }}
        >
          {tp("productForm.save")}
        </button>
      </div>
    </ModalShell>
  );
}
