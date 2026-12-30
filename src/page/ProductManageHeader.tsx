"use client";

import * as React from "react";
import { ManageOwnerMark } from "./ManageOwnerLine";
import type { ManageOwner } from "./manageOwner";
import type { ProductManageFact } from "./manageAccess";
import { useProductT } from "../i18n/productCopy";
import { ManageAccessGrid, type ManageAccessInput } from "@cobuntu/management-ui-shared";
import type { ManageViewer } from "./manageOwner";

/**
 * The product manage page's header — breadcrumbs, identity, Back and Preview.
 *
 * A deliberate clone of EventManageHeader down to the sizes and colours,
 * because the two pages sit one nav item apart and reading as different
 * products is the failure mode. Only the leading icon differs: a tag rather
 * than a calendar.
 *
 * It used to be a SLOT, so each app supplied its own, and they diverged
 * exactly as the event ones did: chevrons and icon buttons on one side, a "/"
 * separator and plain text on the other. The slot still exists for something
 * genuinely app-specific, but this is the default, so "consistent unless
 * someone opts out" replaces "consistent until someone forgets".
 *
 * The ROUTES stay injected. Back goes to /:tag/marketplace in the admin app
 * and /marketplace in the community app, and Preview opens an absolute URL
 * from one and a relative one from the other — a hardcoded
 * <tag>.cobuntu.com is what broke preview on custom domains.
 *
 * THE EVENT PAGE'S DESIGN (Dec 2026). The event manage page was redesigned
 * (event-management-ui 0.161, EventManageHeader): a tilted badge in the
 * community's colour, a larger title, the owner with what kind of owner it is
 * ("Community-owned"), and a "Your access" card on the right saying why this
 * viewer sees the page. This follows it, class for class, so products, courses
 * and events read as one product again.
 *
 * Under the title: the owner and what kind of owner it is (see manageOwner.ts).
 * The viewer's relationship ("You manage this as a collaborator") and the
 * read-only explanation sit in the "Your access" card. *
 * THE /MANAGE REDESIGN (Dec 2026), again in step with the event page: /manage
 * is the item, listed in any number of communities, so it wears none of them.
 * A neutral tile, the state and kind over a large title, price and category on
 * the owner line, and the access grid (You / You can / Listed on, the shared
 * ManageAccessGrid) in place of the Your access card.
 */

export interface ProductManageHeaderProps {
  breadcrumbs: Array<{ label: string; onClick?: () => void }>;
  title: string;
  /**
   * WHOSE item this is, drawn under the title as a mark and a name: the
   * community's icon (a rounded square) for a community-owned item, else the
   * seller's avatar (a circle). `productManageOwner(product)` builds it.
   */
  owner?: ManageOwner | null;
  /**
   * What the viewer is to it, already worded by the app, e.g. "You manage this
   * as a collaborator". `productManageRelationship(...)` says which case
   * applies; the words are the app's, like every other label on this header.
   */
  relationship?: string | null;
  /**
   * Free text under the title. The manage pages no longer pass one: it carried
   * the state, the kind and the price, which the page's own bar and Overview
   * already say, in place of the owner and relationship above. Kept so a
   * caller on an older pattern still renders.
   */
  subtitle?: string;
  onBack: () => void;
  backLabel: string;
  /**
   * Opens the public page. Absent: no Preview button (the admin app leaves it
   * out while a product has no storefront page to open).
   */
  onPreview?: () => void;
  previewLabel: string;
  /**
   * The app's own extra buttons, drawn before Preview on the breadcrumb row
   * (or beside Back and Preview without breadcrumbs). Give them the
   * `pmui-hd-btn h-11 px-4 text-[14px]` classes to match.
   */
  actions?: React.ReactNode;
  /**
   * The listing's status AS A CONTROL, under the title (2026-11-10): "On sale
   * in PBN", tappable to take it off the shelf, put it back, open the listing
   * or withdraw. The host app renders it, because the listing calls, copy and
   * confirmations are its own. Taking a product off the shelf used to be three
   * steps deep (Overview, Manage listing, a bottom bar) and PBN could not find
   * it. When set, the host leaves the state out of `subtitle`.
   *
   * The manage pages stopped passing it with T-410 (no status in the header);
   * Pause and Resume stay one click into the Listings tab's listing page.
   * Kept so a caller on an older pattern still renders.
   */
  statusControl?: React.ReactNode;
  /**
   * The "Your access" card on the right, as on the event manage page. Absent:
   * the card shows `relationship` when there is one. ProductManagePage passes
   * the read-only explanation here (it used to be a note under the header).
   */
  access?: { title?: string | null; body: string } | null;
  /** The badge's mark: a tag for a product, a book for a course. ProductManagePage sets it. */
  kind?: "product" | "course";
  /**
   * The access grid (You / You can / Listed on), Dec 2026. ProductManagePage
   * fills it from the product, the viewer and what the page enforces; when
   * present it replaces the Your access card.
   */
  accessGrid?: ManageAccessInput | null;
  /**
   * The page draws the grid at the top of its Overview tab (ProductManagePage
   * does, since 10 Dec 2026): the header then draws neither the grid nor the
   * card it replaces, and stays who owns it, its price and category.
   */
  accessGridOnOverview?: boolean;
  /** Opens the Communities tab from the grid's "Listed on" count. */
  onOpenListings?: () => void;
  /** Who is looking, for ProductManagePage to tell their role. The header never reads it. */
  viewer?: ManageViewer | null;
  /**
   * The state, drawn as a fact beside the owner (Dec 2026). ProductManagePage
   * fills it (productManageState):
   *   draft        unfinished (the item is still a DRAFT)
   *   paused       finished, and no community lists it as active
   *   live         a community lists it as active (worded "Active")
   */
  state?: ProductManageState | null;
  /**
   * Extra fact tiles beside the owner. ProductManagePage no longer passes
   * price and category (Dec 2026: the header is who owns it and its state;
   * the price lives on the Tickets tab). Kept for a host that passes its own.
   */
  facts?: ProductManageFact[] | null;
}

export type ProductManageState = "live" | "draft" | "paused";

/*
 * The kind, drawn two-tone in the community's colour (Dec 2026, the picked
 * header, as on the event page): a tinted body with a solid detail. A plain
 * grey outline read as a placeholder at this size.
 */
const TagArt = () => (
  <svg className="pmui-hd-art" viewBox="0 0 48 48" fill="none" aria-hidden>
    <path d="M24.6 5.2A4 4 0 0 0 21.8 4H8a4 4 0 0 0-4 4v13.8a4 4 0 0 0 1.2 2.8l17.4 17.4a4.8 4.8 0 0 0 6.8 0l13.2-13.2a4.8 4.8 0 0 0 0-6.8z" fill="var(--pmui-kind-tint)" stroke="var(--pmui-kind)" strokeWidth="2.5" strokeLinejoin="round" />
    <circle cx="14" cy="14" r="4" fill="var(--pmui-kind)" />
    <path d="M21 27l7-7M25 31l7-7" stroke="var(--pmui-kind)" strokeWidth="2.5" strokeLinecap="round" opacity=".45" />
  </svg>
);
const BookArt = () => (
  <svg className="pmui-hd-art" viewBox="0 0 48 48" fill="none" aria-hidden>
    <path d="M9 39V9a5 5 0 0 1 5-5h24a2 2 0 0 1 2 2v34a2 2 0 0 1-2 2H13a4 4 0 0 1-4-4z" fill="var(--pmui-kind-tint)" stroke="var(--pmui-kind)" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M9 39a4 4 0 0 1 4-4h27" stroke="var(--pmui-kind)" strokeWidth="2.5" />
    <path d="M27 4v15l-4-3-4 3V4z" fill="var(--pmui-kind)" />
  </svg>
);

/*
 * One colour per state, drawn as a dot before its word (Dec 2026). The state
 * used to sit in a 44px tinted tile with an icon, which looked like a button
 * beside the quick actions; it is a fact, so it reads as one.
 */
const STATE_LOOK: Record<ProductManageState, { color: string }> = {
  live: { color: "#16a34a" },
  draft: { color: "#d97706" },
  paused: { color: "#a1a1aa" },
};
const ExternalIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" />
  </svg>
);
const ShieldIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

/*
 * The event header's own sheet (EventManageHeader HEADER_CSS), prefixed for
 * this package. It is an unlayered <style>, so it beats Tailwind v4's layered
 * utilities whatever their weight: never switch a .pmui-hd-btn on or off with
 * width classes (md:hidden, hidden md:inline-flex). That is how the event page
 * ended up with two Preview buttons side by side.
 */
const CoinIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" /><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.7 0-2.5 1-2.5 2s1 1.6 2.5 2 2.5 1 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5" />
  </svg>
);
const GridIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
  </svg>
);

const HEADER_CSS = `
.pmui-hd-badge{--pmui-kind:var(--brand-color,#52525b);--pmui-kind-tint:color-mix(in srgb,var(--pmui-kind) 18%,var(--mg-paper,#fff));width:56px;height:56px;border-radius:15px;background:linear-gradient(180deg,color-mix(in srgb,var(--pmui-kind) 9%,var(--mg-paper,#fff)),color-mix(in srgb,var(--pmui-kind) 5%,var(--mg-paper,#fff)));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pmui-kind) 14%,transparent);display:flex;align-items:center;justify-content:center;flex:none}
.pmui-hd-art{width:30px;height:30px}
/* Two rows tall from 768px: level with the title (56px) and the facts under
   it (20px gap + 44px tiles), so it fills the space left of the facts. */
/* Phones drop the kind badge: beside the title it pushed the title, owner and state into an indented column. */
@media (max-width:767px){.pmui-hd-badge{display:none}}
@media (min-width:768px){.pmui-hd-badge{width:120px;height:120px;border-radius:24px}.pmui-hd-art{width:56px;height:56px}}
.pmui-hd-title{margin:0;font-family:var(--font-bebas,'Bebas Neue'),'Bebas Neue',Oswald,ui-sans-serif,sans-serif;font-weight:400;font-size:38px;line-height:1;color:var(--mg-ink,#18181b);text-wrap:balance;overflow-wrap:anywhere}
@media (min-width:768px){.pmui-hd-title{font-size:56px}}
.pmui-hd-ico{color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent)}
.pmui-hd-card{background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);border-radius:14px;box-shadow:0 1px 2px rgba(0,0,0,.04),0 1px 4px rgba(0,0,0,.03)}
.pmui-hd-wash{background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent);color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent);border-radius:999px!important}
.pmui-hd-lbl{font-size:12.5px;font-weight:500;color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent)}
.pmui-hd-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent);color:var(--mg-ink,#151515);border:0;border-radius:10px;font-weight:500;cursor:pointer;transition:background-color .15s ease}
.pmui-hd-btn:hover{background:color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
/* The facts under the title (B1, as on the event header): a 44px tile, then two short lines. */
.pmui-hd-fact{display:flex;align-items:center;gap:12px;min-width:0}
.pmui-hd-tile{width:44px;height:44px;flex:none;border-radius:12px;background:color-mix(in srgb,var(--mg-ink,#151515) 5%,transparent);color:var(--mg-ink,#27272a);display:flex;align-items:center;justify-content:center}
.pmui-hd-tile svg{width:20px;height:20px}
/* The state: a dot in the state's colour and its word, no tile (green Active,
   amber Draft, grey Paused). From 768px a hairline sets it off the owner. */
.pmui-hd-state{display:inline-flex;align-items:center;gap:9px;align-self:flex-start;font-size:14.5px;font-weight:500;line-height:1.25;color:var(--mg-ink2,#3f3f46);white-space:nowrap}
.pmui-hd-dot{width:8px;height:8px;flex:none;border-radius:999px;background:var(--pmui-state)}
.pmui-hd-state[data-state="live"] .pmui-hd-dot{box-shadow:0 0 0 4px color-mix(in srgb,var(--pmui-state) 18%,transparent)}
/* The state reads as part of the owner's line: beside it, after a thin divider, on a phone too. */
.pmui-hd-state{align-self:center;margin-left:-6px;padding-left:18px;border-left:1px solid color-mix(in srgb,var(--mg-ink,#151515) 10%,transparent);min-height:28px}
@media (min-width:768px){.pmui-hd-state{align-self:center;margin-left:-16px;padding-left:24px;border-left:1px solid color-mix(in srgb,var(--mg-ink,#151515) 10%,transparent);min-height:28px}}
.pmui-hd-f1{font-size:15px;font-weight:600;line-height:1.25;color:var(--mg-ink,#18181b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pmui-hd-f2{font-size:13px;line-height:1.35;color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent);margin-top:2px}
`;

export function ProductManageHeader({
  breadcrumbs,
  title,
  owner,
  relationship,
  subtitle,
  onBack,
  backLabel,
  onPreview,
  previewLabel,
  statusControl,
  access,
  kind = "product",
  actions,
  accessGrid,
  accessGridOnOverview,
  onOpenListings,
  state,
  facts,
}: ProductManageHeaderProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const look = state ? STATE_LOOK[state] : null;
  const hasCrumbs = breadcrumbs.length > 0;
  // The card says why this viewer is here; the owner line says what the item is.
  const card = access ?? (relationship ? { title: null, body: relationship } : null);
  const ownership = owner
    ? (owner.kind === "community" ? tp("productManageHeader.communityOwned") : tp("productManageHeader.memberOwned"))
    : null;

  return (
    <div className="mb-7">
      <style>{HEADER_CSS}</style>
      {/*
        * The breadcrumb row carries Preview at every width; the first crumb IS
        * Back, so Back does not come with it. One labelled Preview: no
        * icon-only twin for phones (see HEADER_CSS).
        */}
      {hasCrumbs && (
        <div className="mb-5 flex items-center gap-3 md:mb-7">
          {/* Scrolls rather than wraps on a phone. */}
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto whitespace-nowrap text-[14px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {breadcrumbs.map((crumb, i) => (
              <span key={i} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden className="text-zinc-300">/</span>}
                {crumb.onClick ? (
                  <button onClick={crumb.onClick} className="cursor-pointer text-zinc-500 transition-colors hover:text-zinc-800">
                    {i === 0 && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mr-1.5 inline -mt-0.5">
                        <polyline points="15 18 9 12 15 6" />
                      </svg>
                    )}
                    {crumb.label}
                  </button>
                ) : (
                  <span className="truncate font-medium text-zinc-800">{crumb.label}</span>
                )}
              </span>
            ))}
          </div>
          {actions ? <div className="-my-1.5 flex shrink-0 items-center gap-2">{actions}</div> : null}
          {onPreview ? (
            <button onClick={onPreview} className="pmui-hd-btn -my-1.5 h-11 shrink-0 px-4 text-[14px]">
              <ExternalIcon />
              {previewLabel}
            </button>
          ) : null}
        </div>
      )}

      <div className="flex flex-col gap-5 md:flex-row md:items-start md:gap-6">
        <div className="flex min-w-0 flex-1 items-start gap-4 md:gap-5">
          {/* The kind, as a picture: the word is its accessible name. */}
          <span className="pmui-hd-badge" role="img" aria-label={tp("productManageHeader.kind", { kind })} data-testid="header-badge" data-kind={kind}>
            {kind === "course" ? <BookArt /> : <TagArt />}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="pmui-hd-title">{title}</h1>
            {/*
              * The owner, price and category as fact tiles, each a tile and two
              * short lines, as on the event header (board B1, 10 Dec 2026): side
              * by side on a desktop, stacked on a phone. No "·" or "|" joins
              * them, so none can be stranded at the end of a wrapped line.
              */}
            {(owner || facts?.length || look) ? (
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3.5 md:gap-x-10">
                {owner && (
                  <div className="pmui-hd-fact" data-testid="manage-owner-line">
                    <ManageOwnerMark owner={owner} size={44} />
                    <div className="min-w-0">
                      <div className="pmui-hd-f1">{owner.name}</div>
                      {ownership && <div className="pmui-hd-f2">{ownership}</div>}
                    </div>
                  </div>
                )}
                {(facts ?? []).map((f, i) => (
                  <div key={i} className="pmui-hd-fact" data-testid={`header-fact-${f.icon}`}>
                    <span className="pmui-hd-tile" aria-hidden>{f.icon === "price" ? <CoinIcon /> : <GridIcon />}</span>
                    <div className="min-w-0">
                      <div className="pmui-hd-f1">{f.label}</div>
                      {f.sub && <div className="pmui-hd-f2">{f.sub}</div>}
                    </div>
                  </div>
                ))}
                {/*
                  * The state, a dot and a word (Dec 2026). It was a tile at the
                  * owner's size, which read as one more button.
                  */}
                {state && look && (
                  <div className="pmui-hd-state" data-testid="header-state" data-state={state}>
                    <span className="pmui-hd-dot" style={{ "--pmui-state": look.color } as React.CSSProperties} aria-hidden />
                    <span>{tp("productManageHeader.state", { state })}</span>
                  </div>
                )}
              </div>
            ) : null}
            {statusControl ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                {statusControl}
                {subtitle && <span className="text-sm text-zinc-500">{subtitle}</span>}
              </div>
            ) : (
              subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>
            )}
          </div>
        </div>

        {!accessGrid && card && (
          <aside className="pmui-hd-card flex items-start gap-3 px-4 py-3.5 md:w-[340px] md:shrink-0" data-testid="header-access">
            <span className="pmui-hd-wash flex h-9 w-9 flex-none items-center justify-center rounded-[11px]" aria-hidden><ShieldIcon /></span>
            <div className="min-w-0">
              <h2 className="pmui-hd-lbl m-0">{tp("productManageHeader.yourAccess")}</h2>
              {card.title ? <p className="mt-1 text-[14px] font-semibold text-zinc-900">{card.title}</p> : null}
              <p className={`${card.title ? "mt-0.5 text-[13px] text-zinc-600" : "mt-1 text-[14px] text-zinc-800"} leading-relaxed`}>{card.body}</p>
            </div>
          </aside>
        )}

        {/* No breadcrumb row to carry Preview: Back and Preview stay here at every width. */}
        {!hasCrumbs && (
          <div className="flex items-center gap-2 md:shrink-0 [&>*]:flex-1 md:[&>*]:flex-none">
            <button onClick={onBack} className="pmui-hd-btn h-11 px-4 text-[14px]" title={backLabel}>
              {backLabel}
            </button>
            {actions}
            {onPreview ? (
              <button onClick={onPreview} className="pmui-hd-btn h-11 px-4 text-[14px]">
                <ExternalIcon />
                {previewLabel}
              </button>
            ) : null}
          </div>
        )}
      </div>

      {accessGrid && !accessGridOnOverview ? <ManageAccessGrid {...accessGrid} onOpenListings={onOpenListings} className="mt-5 md:mt-6" /> : null}
    </div>
  );
}
