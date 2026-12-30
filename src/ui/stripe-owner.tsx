"use client";

import * as React from "react";
import { User } from "lucide-react";
import { useProductT } from "../i18n/productCopy";

/**
 * Stripe, and whose account it is (the product wizard's clean look, 17 Dec 2026; ported from the event wizard).
 *
 * A product is paid out to one account: the seller's own on a personal product, the
 * community's on a community-owned one. The old notices said "Stripe" and left
 * the host to guess which. This draws the Stripe tile with the owner's picture
 * overlapping it, so the pair reads as "Stripe x you" or "Stripe x Finance
 * Social Club" before a word is read:
 *
 *   - personal: the host's profile picture, round, with a person glyph for a
 *     host with no photo;
 *   - community-owned: the community's icon, square, no border (a letter when
 *     it has none).
 *
 * The owner icon overlaps the tile by about 15%. More hid the Stripe "S".
 *
 * ── Who provides the context ────────────────────────────────────────────────
 *
 * ProductForm provides it on the creation wizard's pages and nowhere else, so the
 * variant window (a separate component, opened from the form) can show the same
 * pair without every prop being threaded through. Outside the wizard there is
 * no provider and the plain notice is unchanged.
 */

export interface StripeOwnerValue {
  ownership: "community" | "personal";
  userName?: string;
  userAvatar?: string | null;
  communityName?: string;
  communityIcon?: string | null;
  /** Where the host connects the account. Empty when the host app gives none: no button then. */
  connectUrl?: string | null;
  /**
   * Is the account that would be PAID connected: the host's own on a personal
   * product, the community's on a community-owned one. The variant window's own
   * lookup answers for whichever account the host app wired, which is the
   * member's; this is the form's answer for the right one.
   */
  connected: boolean;
}

const StripeOwnerContext = React.createContext<StripeOwnerValue | null>(null);

export const StripeOwnerProvider = StripeOwnerContext.Provider;

export function useStripeOwner(): StripeOwnerValue | null {
  return React.useContext(StripeOwnerContext);
}

/** The ring colour matches the notice's own ground, so the overlap reads as a cut-out. */
const RING = "var(--mg-violet-wash,#f7f6ff)";

export function StripeOwnerPair({ owner, size = 40, ring = RING }: { owner: StripeOwnerValue; size?: number; ring?: string }) {
  const overlap = Math.round(size * 0.15);
  const personal = owner.ownership === "personal";
  const initial = (owner.communityName?.trim()[0] ?? "").toUpperCase();
  return (
    <span aria-hidden className="inline-flex flex-none items-center" data-testid="stripe-owner-pair" style={{ height: size }}>
      <span
        className="grid flex-none place-items-center font-extrabold text-[#fff]"
        style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), background: "#635bff", fontSize: Math.round(size * 0.46) }}
      >
        S
      </span>
      {personal ? (
        owner.userAvatar ? (
          <img
            src={owner.userAvatar}
            alt=""
            data-testid="stripe-owner-icon"
            className="flex-none rounded-full object-cover"
            style={{ width: size, height: size, marginLeft: -overlap, boxShadow: `0 0 0 2px ${ring}` }}
          />
        ) : (
          <span
            data-testid="stripe-owner-icon"
            className="grid flex-none place-items-center rounded-full bg-zinc-200 text-zinc-500"
            style={{ width: size, height: size, marginLeft: -overlap, boxShadow: `0 0 0 2px ${ring}` }}
          >
            <User size={Math.round(size * 0.5)} strokeWidth={2} />
          </span>
        )
      ) : owner.communityIcon ? (
        // The community's own icon: square, no border.
        <img
          src={owner.communityIcon}
          alt=""
          data-testid="stripe-owner-icon"
          className="flex-none object-cover"
          style={{ width: size, height: size, marginLeft: -overlap, borderRadius: 0, boxShadow: `0 0 0 2px ${ring}` }}
        />
      ) : (
        <span
          data-testid="stripe-owner-icon"
          className="grid flex-none place-items-center bg-zinc-800 font-bold text-white"
          style={{ width: size, height: size, marginLeft: -overlap, fontSize: Math.round(size * 0.42), boxShadow: `0 0 0 2px ${ring}` }}
        >
          {initial}
        </span>
      )}
    </span>
  );
}

/** The Connect button is the page's main button. Stripe is named by its mark beside it. Purple where no community colour is set. */
function ConnectButton({ href, children, compact }: { href: string; children: React.ReactNode; compact?: boolean }) {
  return (
    <a
      href={href}
      // A new tab on purpose: what the host typed stays on this page while they connect.
      target="_blank"
      rel="noopener"
      className={`inline-flex flex-none items-center justify-center rounded-[10px] font-semibold text-[color:var(--mg-on-fill,#fff)] no-underline ${compact ? "h-9 px-3.5 text-[12.5px]" : "h-11 px-5 text-[13px]"}`}
      style={{ background: "var(--mg-fill,#635bff)", boxShadow: "0 1px 0 rgba(255,255,255,.25) inset, 0 2px 4px color-mix(in srgb, var(--mg-fill,#635bff) 28%, transparent), 0 8px 14px -8px color-mix(in srgb, var(--mg-fill,#635bff) 50%, transparent)" }}
    >
      {children}
    </a>
  );
}

const SURFACE_STYLE: React.CSSProperties = {
  background: RING,
  border: "1px solid var(--mg-line,#dcd8ff)",
  boxShadow: "0 1px 0 var(--mg-shine,rgba(255,255,255,.8)) inset, 0 1px 2px rgba(24,24,27,.06), 0 10px 22px -14px rgba(24,24,27,.22)",
};

/**
 * The banner under the pricing step's heading: shown while the account that
 * would be paid is not connected. Free variants work without it, and it says so.
 */
export function StripeOwnerBanner({ owner }: { owner: StripeOwnerValue }) {
  const t = useProductT("marketplaceUi.productUi");
  const community = owner.ownership === "community";
  const name = owner.communityName || "";
  return (
    <div
      role="note"
      data-testid="stripe-owner-banner"
      className="mt-1 flex flex-col gap-3.5 rounded-2xl p-[18px] sm:flex-row sm:items-center sm:gap-4"
      style={SURFACE_STYLE}
    >
      <StripeOwnerPair owner={owner} size={44} />
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold leading-snug text-zinc-900">
          {community ? t("productForm.stripeBannerTitleCommunity", { community: name }) : t("productForm.stripeBannerTitlePersonal")}
        </p>
        <p className="mt-1 text-[13px] leading-snug text-zinc-600">
          {community ? t("productForm.stripeBannerBodyCommunity", { community: name }) : t("productForm.stripeBannerBodyPersonal")}
        </p>
      </div>
      {owner.connectUrl ? (
        <ConnectButton href={owner.connectUrl}>
          {community ? t("productForm.stripeBannerConnectCommunity") : t("productForm.stripeBannerConnect")}
        </ConnectButton>
      ) : null}
    </div>
  );
}

/**
 * The same pair, small, under a variant's price in the variant window: the seller
 * typed an amount above zero and the account that would be paid is not
 * connected. Saving still works; the variant stays a draft until it is.
 */
export function StripeOwnerNotice({ owner }: { owner: StripeOwnerValue }) {
  const t = useProductT("marketplaceUi.productUi");
  const community = owner.ownership === "community";
  return (
    <div
      role="note"
      data-testid="stripe-owner-notice"
      className="mt-3 flex items-center gap-3 rounded-xl p-3"
      style={SURFACE_STYLE}
    >
      <StripeOwnerPair owner={owner} size={32} />
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold leading-snug text-zinc-900">
          {community ? t("productForm.stripeNoticeTitleCommunity", { community: owner.communityName || "" }) : t("productForm.stripeNoticeTitle")}
        </p>
        <p className="mt-0.5 text-[11.5px] leading-snug text-zinc-600">{t("productForm.stripeNoticeBody")}</p>
      </div>
      {owner.connectUrl ? (
        <ConnectButton href={owner.connectUrl} compact>
          {community ? t("productForm.stripeBannerConnectCommunity") : t("productForm.stripeBannerConnect")}
        </ConnectButton>
      ) : null}
    </div>
  );
}
