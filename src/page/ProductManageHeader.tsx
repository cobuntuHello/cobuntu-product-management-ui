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
  /** The chip over the title. ProductManagePage fills it. */
  state?: "live" | "draft" | null;
  /** Price and category, as fact tiles beside the owner. ProductManagePage fills them. */
  facts?: ProductManageFact[] | null;
}

const TagIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M20.59 13.41 12 22l-9-9V3h10l7.59 7.59a2 2 0 0 1 0 2.82Z" />
    <circle cx="7.5" cy="7.5" r="1.5" />
  </svg>
);
const BookIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
  </svg>
);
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
.pmui-hd-badge{width:56px;height:56px;border-radius:18px;background:#27272a;color:#fff;box-shadow:0 5px 0 #09090b;transform:rotate(-6deg);display:flex;align-items:center;justify-content:center;flex:none}
@media (min-width:768px){.pmui-hd-badge{width:76px;height:76px;border-radius:24px;box-shadow:0 6px 0 #09090b}.pmui-hd-badge svg{width:30px;height:30px}}
.pmui-hd-state{display:inline-flex;align-items:center;min-height:26px;padding:0 10px;border:1px solid #d4d4d8;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#52525b}
.pmui-hd-kind{font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#71717a}
.pmui-hd-title{margin:10px 0 0;font-family:var(--font-bebas,'Bebas Neue'),'Bebas Neue',Oswald,ui-sans-serif,sans-serif;font-weight:400;font-size:38px;line-height:1;color:#18181b;text-wrap:balance;overflow-wrap:anywhere}
@media (min-width:768px){.pmui-hd-title{font-size:56px;margin-top:12px}}
.pmui-hd-ico{color:#71717a}
.pmui-hd-card{background:#fff;border:2px solid #ececec;border-bottom-width:4px;border-radius:18px}
.pmui-hd-wash{background:#f4f4f5;color:#52525b}
.pmui-hd-lbl{font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#71717a}
.pmui-hd-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:#fff;color:#18181b;border:2px solid #ececec;border-bottom-width:4px;border-radius:12px;font-weight:600;cursor:pointer;transition:border-color .15s ease,transform .15s ease}
.pmui-hd-btn:hover{border-color:#a1a1aa}
.pmui-hd-btn:active{transform:translateY(2px)}
/* The facts under the title (B1, as on the event header): a 44px tile, then two short lines. */
.pmui-hd-fact{display:flex;align-items:center;gap:12px;min-width:0}
.pmui-hd-tile{width:44px;height:44px;flex:none;border-radius:12px;background:#f4f4f5;box-shadow:inset 0 0 0 1px #e4e4e7;color:#3f3f46;display:flex;align-items:center;justify-content:center}
.pmui-hd-tile svg{width:18px;height:18px}
.pmui-hd-f1{font-size:15px;font-weight:600;line-height:1.25;color:#18181b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pmui-hd-f2{font-size:13px;line-height:1.35;color:#71717a;margin-top:2px}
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
          <span className="pmui-hd-badge mt-1 md:mt-2" aria-hidden data-testid="header-badge" data-kind={kind}>
            {kind === "course" ? <BookIcon /> : <TagIcon />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5">
              {state ? <span className="pmui-hd-state" data-testid="header-state">{tp("productManageHeader.state", { state })}</span> : null}
              <span className="pmui-hd-kind">{tp("productManageHeader.kind", { kind })}</span>
            </div>
            <h1 className="pmui-hd-title">{title}</h1>
            {/*
              * The owner, price and category as fact tiles, each a tile and two
              * short lines, as on the event header (board B1, 10 Dec 2026): side
              * by side on a desktop, stacked on a phone. No "·" or "|" joins
              * them, so none can be stranded at the end of a wrapped line.
              */}
            {(owner || facts?.length) ? (
              <div className="mt-5 flex flex-col gap-3.5 md:flex-row md:flex-wrap md:gap-x-10">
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
