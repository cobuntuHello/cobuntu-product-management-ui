"use client";

import type { ReactNode } from "react";
import { useWizardT } from "./i18n";

import { useProductT } from "../i18n/productCopy";
/**
 * Who sells what a leader is about to create: the community, or themselves.
 * Lifted from the community app (components/marketplace/OwnershipToggle.tsx)
 * with the brand and session read from props instead of app contexts —
 * identical pattern to @cobuntu/event-management-ui's create-wizard/
 * OwnershipToggle.tsx. Same cards, same copy (marketplaceUi.ownership).
 *
 * Only leaders (MARKETPLACE_MANAGE) see this: the backend refuses community
 * ownership for anyone else, so offering it would be offering a lie.
 */
export type ProductOwnership = "community" | "personal";

export function OwnershipToggle({
  value,
  onChange,
  communityName,
  communityIconUrl,
  viewer,
  disabled,
  platformFeeRate,
  tierPackages,
  copyNamespace = "marketplaceUi.ownership",
}: {
  value: ProductOwnership;
  onChange: (next: ProductOwnership) => void;
  communityName: string;
  communityIconUrl?: string | null;
  viewer?: { name?: string | null; profileImage?: string | null };
  disabled?: boolean;
  /** What Cobuntu charges this community for this category (0..1); undefined names the fee without a number. */
  platformFeeRate?: number;
  /**
   * The commission packages this community offers the VIEWER'S membership
   * tier (what `myPackages` returns; `rate` is a percentage), every one of them: a tier can hold
   * several (Basic 10%, Premium 18%) and the seller should see the whole
   * menu before choosing who sells. Empty or undefined = no row: the
   * generic "commission applies" line already covers a tier with no terms.
   */
  tierPackages?: { id: string; name: string; rate: number }[];
  copyNamespace?: string;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const t = useWizardT(copyNamespace);
  const rich = (key: string, values?: Record<string, string>) =>
    t.rich(key, { ...values, b: (c: ReactNode) => <b className="font-semibold">{c}</b> });

  // "8%", not "8.0000%": the rate is a Decimal(5,4); keep up to two decimals
  // because a negotiated 7.5% must not read as 8%.
  const formattedFee = platformFeeRate == null ? null : `${Number((platformFeeRate * 100).toFixed(2))}%`;
  // A package's `rate` is already a percentage (10 = 10%, as PackagePicker
  // prints it), unlike `platformFeeRate` above which is a 0..1 fraction.
  const formatPackageRate = (rate: number) => `${Number(rate.toFixed(2))}%`;

  const options: { key: ProductOwnership; name: string; sub: string; facts: ReactNode[]; avatar: ReactNode }[] = [
    {
      key: "community",
      name: t("communityLabel", { community: communityName }),
      sub: t("communitySub"),
      facts: [
        rich("communityPayout"),
        rich("communityCommission"),
        formattedFee ? rich("communityCobuntuFee", { rate: formattedFee }) : rich("communityCobuntuFeeUnknown"),
        rich("communityStripe"),
        rich("communityOptions"),
      ],
      avatar: <OwnerAvatar shape="square" src={communityIconUrl ?? null} name={communityName} />,
    },
    {
      key: "personal",
      name: t("personalLabel"),
      sub: t("personalSub"),
      facts: [
        rich("personalPayout"),
        rich("personalCommission"),
        ...(tierPackages && tierPackages.length > 0
          ? [
              <span key="tier-packages" className="block">
                <span className="block">{t("personalPackagesLabel", { community: communityName })}</span>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {tierPackages.map((p) => (
                    <li key={p.id} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate opacity-80">{p.name}</span>
                      <b className="shrink-0 font-semibold">{formatPackageRate(p.rate)}</b>
                    </li>
                  ))}
                </ul>
              </span>,
            ]
          : []),
        rich("personalCobuntuFee"),
        rich("personalStripe"),
        rich("personalOptions"),
      ],
      avatar: <OwnerAvatar shape="round" src={viewer?.profileImage ?? null} name={viewer?.name || tp("ownershipToggle.you")} />,
    },
  ];

  return (
    <div className="grid gap-3 md:grid-cols-2" role="radiogroup">
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(opt.key)}
            className="flex flex-col rounded-[var(--button-radius,0.75rem)] border p-5 text-left transition-colors duration-150 disabled:opacity-50 cursor-pointer"
            style={{
              color: active ? "var(--brand-contrast, #fff)" : "var(--text-color)",
              background: active ? "var(--brand-color, #18181b)" : "transparent",
              borderColor: active ? "var(--brand-color, #18181b)" : "color-mix(in srgb, currentColor 16%, transparent)",
            }}
          >
            <span className="flex items-center gap-3">
              {opt.avatar}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px] leading-tight" style={{ fontWeight: active ? 650 : 550 }}>
                  {opt.name}
                </span>
                <span className="mt-0.5 block truncate text-[13px] opacity-60">{opt.sub}</span>
              </span>
            </span>

            <span
              className="mt-4 flex flex-1 flex-col border-t text-[13px] leading-snug opacity-80"
              style={{
                borderColor: active
                  ? "color-mix(in srgb, var(--brand-contrast, #fff) 24%, transparent)"
                  : "color-mix(in srgb, currentColor 12%, transparent)",
              }}
            >
              {opt.facts.map((fact, i) => (
                <span
                  key={i}
                  className="block py-2.5"
                  style={i < opt.facts.length - 1 ? {
                    borderBottom: active
                      ? "1px solid color-mix(in srgb, var(--brand-contrast, #fff) 18%, transparent)"
                      : "1px solid color-mix(in srgb, currentColor 9%, transparent)",
                  } : undefined}
                >
                  {fact}
                </span>
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OwnerAvatar({ shape, src, name }: { shape: "square" | "round"; src: string | null; name: string }) {
  const radius = shape === "square" ? "rounded-[9px]" : "rounded-full";
  const initial = (name || "?").trim().slice(0, 1).toUpperCase();
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        className={`size-9 shrink-0 object-cover ${radius}`}
        style={{ background: "color-mix(in srgb, currentColor 8%, transparent)" }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`grid size-9 shrink-0 place-items-center text-[13px] font-semibold ${radius}`}
      style={{ background: "color-mix(in srgb, currentColor 14%, transparent)" }}
    >
      {initial}
    </span>
  );
}
