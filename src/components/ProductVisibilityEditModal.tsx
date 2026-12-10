"use client";

import * as React from "react";
import { ModalShell } from "../page/helpers";
import { useProductManagementConfig, useJsonHeaders } from "../config";
import {
  MembershipTierPicker,
  toTierAccessValue,
  fromTierAccessValue,
  ceilingFor,
  type TierAccessValue,
} from "@cobuntu/management-ui-shared";

import { useProductT } from "../i18n/productCopy";
import { Eye } from "lucide-react";
import { ModalHeading, MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../ui/modal-heading";
/**
 * The two visibility axes on a product, in one component.
 *
 *   viewability   → who can SEE the product page
 *   accessibility → who can BUY it
 *
 * Events ship these as two near-identical files. One component with an `axis`
 * prop renders the same UI for both and cannot drift between them, which is
 * the failure mode two files have.
 *
 * A COMMUNITY's own product only: it picks among that community's membership
 * tiers. A member's own product has no tiers (a tier belongs to one community
 * and a member's product can be listed in several), so the Settings drawer
 * opens the shared MemberAccessModal for it instead (T-444).
 */

export type VisibilityAxis = "viewability" | "accessibility";

const COPY: Record<VisibilityAxis, {
  title: string;
  blurb: string;
  publicTitle: string;
  publicBody: string;
  membersTitle: string;
  membersBody: string;
  savedToast: string;
  failedToast: string;
}> = {
  viewability: {
    title: "Who can see this",
    blurb: "Who can open this product's page.",
    publicTitle: "Anyone",
    publicBody: "The product page is public. Anyone with the link can read it.",
    membersTitle: "Members only",
    membersBody: "Non-members get a 404. The page is hidden entirely.",
    savedToast: "Visibility updated",
    failedToast: "Could not update visibility",
  },
  accessibility: {
    title: "Who can buy this",
    blurb: "Who can complete a purchase. Separate from who can see it.",
    publicTitle: "Anyone",
    publicBody: "Anyone who can see the product can buy it.",
    membersTitle: "Members only",
    membersBody: "Non-members can read the page but cannot check out.",
    savedToast: "Access updated",
    failedToast: "Could not update access",
  },
};

export function ProductVisibilityEditModal({
  product,
  productId,
  axis,
  membershipTiers = [],
  initialTierIds,
  viewTierIds,
  onClose,
  onSaved,
  showToast,
}: {
  product: any;
  productId: string;
  axis: VisibilityAxis;
  /** The community's membership tiers, for the picker. */
  membershipTiers?: { id: string; name: string }[];
  /** Tier ids currently granted this axis. */
  initialTierIds?: string[];
  /*
   * Tier ids granted the VIEW axis, whatever axis this modal is editing.
   *
   * Buying is a subset of seeing, and this modal edits one axis at a time - so
   * the buy modal has to be told what the stored view setting already allows,
   * or it would happily offer "Anyone can buy it" on a product only one tier
   * can see. The form has both values in state; here one of them is offscreen.
   */
  viewTierIds?: string[];
  onClose: () => void;
  onSaved: () => void;
  showToast: (msg: string) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const { apiBaseUrl } = useProductManagementConfig();
  const jsonHeaders = useJsonHeaders();
  // The axis' words in the host's language; COPY above is the English fallback.
  const copyKey = (f: keyof (typeof COPY)[VisibilityAxis]) => tp(`productVisibilityEditModal.${axis}.${f}`);
  const copy = {
    title: copyKey("title"), blurb: copyKey("blurb"), publicTitle: copyKey("publicTitle"), publicBody: copyKey("publicBody"),
    membersTitle: copyKey("membersTitle"), membersBody: copyKey("membersBody"), savedToast: copyKey("savedToast"), failedToast: copyKey("failedToast"),
  };

  /*
   * MEMBERS_ONLY with no granted tiers reads as "all members", never as an
   * empty selection - so a product created before tier access opens with
   * everything ticked rather than with nothing.
   */
  const [access, setAccess] = React.useState<TierAccessValue>(
    toTierAccessValue(product?.[axis] ?? "PUBLIC", initialTierIds),
  );
  const [saving, setSaving] = React.useState(false);

  /*
   * Only the buy axis has a ceiling. Editing viewability is editing the
   * ceiling itself, so it is unconstrained - and passing one there would be a
   * self-reference that could only ever narrow the product further.
   */
  const ceiling =
    axis === "accessibility"
      ? ceilingFor(toTierAccessValue(product?.viewability ?? "PUBLIC", viewTierIds))
      : undefined;

  async function save() {
    const resolved = fromTierAccessValue(access);
    setSaving(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/users/me/products/${productId}`, {
        method: "PATCH",
        headers: jsonHeaders(),
        /*
         * Both halves of the answer. The enum is the coarse gate and the tier
         * ids refine it; sending one without the other would leave the two
         * describing different things.
         */
        body: JSON.stringify({
          [axis]: resolved.visibility,
          [axis === "viewability" ? "viewTierIds" : "buyTierIds"]: resolved.tierIds,
        }),
      });
      if (!res.ok) {
        // The server refuses this on a user-owned product and for non-leaders.
        // Surface ITS message: "Only community-owned products can set who can
        // see this" explains the refusal; a generic failure does not.
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || copy.failedToast);
      }
      showToast(copy.savedToast);
      onSaved();
    } catch (e: any) {
      showToast(e?.message || copy.failedToast);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell onClose={onClose}>
      <ModalHeading onClose={onClose} icon={<Eye />} title={copy.title} subtitle={copy.blurb} className="mb-4" />

      {/* The same picker the create form uses: Public and All members are
          shortcuts that imply every membership tier below them. */}
      <div className="mb-4">
        <MembershipTierPicker
          value={access}
          onChange={setAccess}
          tiers={membershipTiers}
          publicLabel={copy.publicBody}
          ceiling={ceiling}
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
