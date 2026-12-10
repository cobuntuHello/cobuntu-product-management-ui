import * as React from "react";
import { ModalShell } from "../page/helpers";
import { useProductManagementConfig, useJsonHeaders } from "../config";
import { RefundPolicyField, type RefundPolicyValue } from "@cobuntu/management-ui-shared";

import { useProductT } from "../i18n/productCopy";
import { RotateCcw } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";
/**
 * Seller-facing editor for a product's refund policy, on the manage page. Shares
 * the SAME control as the create wizard's "Policies & access" step
 * (RefundPolicyField) — one setting, one widget, two places. Simplified to the
 * two presets sellers actually asked for (standard vs none); the full mode/window
 * matrix the backend still supports is no longer surfaced. Saves via
 * PATCH /api/users/me/products/:id { refundPolicy }, where the backend validates
 * + server-stamps updatedAt / updatedByUserId.
 */
export function ProductRefundPolicyEditModal({
    product,
    productId,
    onClose,
    onSaved,
    showToast,
}: {
    product: any;
    productId: string;
    onClose: () => void;
    onSaved: () => void;
    showToast: (msg: string) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
    const { apiBaseUrl } = useProductManagementConfig();
    const jsonHeaders = useJsonHeaders();

    const [value, setValue] = React.useState<RefundPolicyValue>(product?.refundPolicy ?? null);
    const [saving, setSaving] = React.useState(false);

    async function save() {
        setSaving(true);
        try {
            const res = await fetch(`${apiBaseUrl}/api/users/me/products/${productId}`, {
                method: "PATCH",
                headers: jsonHeaders(),
                body: JSON.stringify({ refundPolicy: value }),
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || "Couldn't save the refund policy.");
            }
            showToast(tp("productRefundPolicyEditModal.refundPolicySaved"));
            onSaved();
        } catch (e: any) {
            showToast(e?.message || tp("productRefundPolicyEditModal.couldnTSaveTheRefund"));
        } finally {
            setSaving(false);
        }
    }

    return (
        <ModalShell onClose={onClose}>
            <ModalHeading onClose={onClose} icon={<RotateCcw />} title={tp("productRefundPolicyEditModal.refundPolicy")} subtitle={tp("productRefundPolicyEditModal.chooseWhetherBuyersCanRefund")} className="mb-4" />

            <div className="mb-4">
                <RefundPolicyField value={value} onChange={setValue} anchor="PURCHASE" />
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
