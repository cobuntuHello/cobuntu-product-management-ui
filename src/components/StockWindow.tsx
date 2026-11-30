"use client";

import * as React from "react";
import { Users } from "lucide-react";
import { ModalShell as SharedModalShell } from "@cobuntu/management-ui-shared";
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
    <SharedModalShell
      onClose={onClose} width="w-full sm:w-[520px]" maxHeight="90vh" icon={<Users />}
      title={tp(isCourse ? "productForm.placesRowTitle" : "productForm.stockRowTitle")}
      subtitle={tp(isCourse ? "sharedStock.helpSeats" : "sharedStock.helpUnits")}
      footer={
        <div className="flex items-center gap-3">
          <span className="flex-1 text-xs text-zinc-500">{tp("productForm.stockWindowFoot")}</span>
          <button type="button" onClick={() => onSave(draft)} className="cw2-pribtn">{tp("productForm.save")}</button>
        </div>
      }
    >
      <div className="cw2-wrise">
        <SharedStockCard value={draft} onChange={setDraft} taken={taken} isCourse={isCourse} variantCapacities={variantCapacities} />
      </div>
    </SharedModalShell>
  );
}
