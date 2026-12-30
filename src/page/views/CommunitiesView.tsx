"use client";

import * as React from "react";
import {
  useLocale,
  ListHereCard,
  ListHereFlow,
  ListHereStatusRow,
  ManageListingCue,
  AlsoSoldByLabel,
  LIST_HERE_CSS,
  hereStateOf,
  conversionOf,
  formatConversion,
  memberFeeFor,
  type ListHereCommunity,
  type ListHereTransport,
} from "@cobuntu/management-ui-shared";
import { useProductManagementConfig } from "../../config";
import { useProductT } from "../../i18n/productCopy";
import { ListingsSection } from "../sections/ListingsSection";
import { PauseListingsModal } from "../../components/PauseListingsModal";
import { useCan } from "../../lib/manageAccess";

/**
 * The Communities tab: every community that sells this product or course,
 * with its own numbers and terms, one row each.
 *
 * The product twin of the event page's Communities tab (event-management-ui
 * src/page/views/CommunitiesView.tsx), built to read the same, because a host
 * moving between an event and a product should find the same page. On 8 Dec
 * 2026 the per-community table left the product Overview (which took the event
 * layout exactly) and came here, as it did for events.
 *
 * The numbers come from the product's overview read
 * (GET /api/products/:id/overview), which already scopes them by who is
 * asking: the owner, a collaborator or an admin gets every row; a leader of a
 * community that only CARRIES the product gets that community's row alone
 * (viewerRole "carrier"), because each community's commission is between it
 * and the owner.
 *
 * Only communities already associated (ACTIVE or PAUSED) are listed as rows.
 * Above them, "List it here" for the community whose app the host is on
 * (management-ui-shared ListHere), as on the event tab. Every row opens the
 * listing's own page (Manage listing) when the host names one.
 *
 * Conversion leads each row (the user, 11 Dec 2026): sales (or students) over
 * views from that community. No "Add a community" here: listing in several
 * communities is planned, not built.
 */

export interface ProductCommunityRow {
  listingId: string;
  communityId: string;
  communityName: string;
  communityTag: string;
  communityIcon: string | null;
  status: string;
  /** A percentage: 20 means 20%. */
  commissionRate: number | null;
  approvedAt: string | null;
  /** When the host asked (the listing row's creation). */
  requestedAt?: string | null;
  /** The package it was asked under, if any. */
  packageName?: string | null;
  views: number;
  sold: number;
  gross: number;
  /** What the community's commission came to on the gross, summed per sale. Sent by newer backends. */
  communityGrossShare?: number;
}

interface OverviewRead {
  viewerRole?: string;
  money?: { currency?: string };
  listings?: ProductCommunityRow[];
}

const SHOWN = new Set(["ACTIVE", "PAUSED"]);

/** What a community earned on this item before fees: the backend's sum when it sends one, else the gross at the agreed rate. */
export function productGrossShareOf(l: ProductCommunityRow): number | null {
  if (typeof l.communityGrossShare === "number") return l.communityGrossShare;
  if (l.commissionRate === null || l.commissionRate === undefined) return null;
  return (l.gross * Number(l.commissionRate)) / 100;
}

/** The rows to show, the owning community first, then by when they were listed. */
export function productCommunityRows(listings: ProductCommunityRow[] | undefined, ownerCommunityId: string | null): ProductCommunityRow[] {
  return (listings ?? [])
    .filter((l) => SHOWN.has(String(l.status)))
    .sort((a, b) => {
      const ao = a.communityId === ownerCommunityId ? 0 : 1;
      const bo = b.communityId === ownerCommunityId ? 0 : 1;
      if (ao !== bo) return ao - bo;
      return String(a.approvedAt ?? "").localeCompare(String(b.approvedAt ?? ""));
    });
}

function initials(name: string): string {
  const w = name.split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** Where a community's row goes: the listing's own page, in the host app. */
export interface ProductCommunitiesLinks {
  listingHref: (listingId: string) => string | null;
  navigate: (href: string) => void;
}

/** What the host app supplies so the tab can offer the community it is on. */
export interface ProductCommunitiesListHere {
  /** The community whose app this is. */
  community: ListHereCommunity;
  /** The viewer runs that community's listings: it lists now, no package. */
  canSelfList: boolean;
  transport: ListHereTransport;
  /** The item's public page (the live screen's link, View page, Share). */
  viewUrl: string;
  preview?: React.ReactNode;
  sellerPremium?: boolean;
  onSeePremium?: () => void;
}

function minorOf(amount: unknown, currency: string): number {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return Math.round(n * 10 ** digits);
}

/** The item's prices, for the package comparison: its tiers, else its own price. */
export function productPricedTiers(product: any): Array<{ id: string; name: string; priceMinor: number; currency: string }> {
  const currency = String(product?.currency || "EUR").toUpperCase();
  const tiers: any[] = Array.isArray(product?.tiers) ? product.tiers.filter((t: any) => !t?.archivedAt) : [];
  if (tiers.length > 0) {
    return tiers.map((t, i) => {
      const c = String(t?.products?.currency || t?.currency || currency).toUpperCase();
      return { id: String(t?.id ?? i), name: String(t?.name ?? ""), priceMinor: minorOf(t?.price ?? t?.products?.price, c), currency: c };
    });
  }
  return [{ id: "own", name: String(product?.name ?? ""), priceMinor: minorOf(product?.price, currency), currency }];
}

export interface CommunitiesViewProps {
  product: any;
  productId: string;
  communityTag: string;
  /** "course" reads "students" and "this course"; otherwise a product's "sales". */
  kind: "product" | "course";
  onUpdate: () => void | Promise<void>;
  showToast: (msg: string) => void;
  /** Kept so existing hosts still compile; the tab no longer opens drawers. */
  onShowDetail?: (listing: any) => void;
  hubs?: React.ComponentProps<typeof ListingsSection>["hubs"];
  /**
   * Kept so existing hosts still compile. The "Add a community or review
   * requests" manager it filled is no longer shown (the user, 11 Dec 2026).
   */
  manageSlot?: React.ReactNode;
  /** Each row opens its listing's page. Omitted, rows open nothing. */
  links?: ProductCommunitiesLinks;
  /** Offer the community the host is on. Omitted, the tab only lists. */
  listHere?: ProductCommunitiesListHere;
  /** May the viewer change the item. False: no card, no listing steps. */
  canEdit?: boolean;
}

export function CommunitiesView({ product, productId, kind, onUpdate, showToast, links, listHere, canEdit = true }: CommunitiesViewProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const canListings = useCan("listings");
  const [pausing, setPausing] = React.useState(false);
  const t = (key: string, values?: Record<string, string | number>) => tp(`communitiesView.${key}`, values);
  const { apiBaseUrl, authHeaders } = useProductManagementConfig();
  const locale = useLocale();
  const id: string = product?.id ?? productId;
  const [data, setData] = React.useState<OverviewRead | null>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "failed">("loading");
  const [listing, setListing] = React.useState(false);
  const [reload, setReload] = React.useState(0);

  React.useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setState((s) => (s === "ready" ? s : "loading"));
    fetch(`${apiBaseUrl}/api/products/${encodeURIComponent(id)}/overview`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: OverviewRead) => { if (!cancelled) { setData(d); setState("ready"); } })
      .catch(() => { if (!cancelled) setState("failed"); });
    return () => { cancelled = true; };
  }, [apiBaseUrl, authHeaders, id, reload]);

  const course = kind === "course";
  const ownerCommunityId: string | null = product?.communityId ?? null;
  const rows = productCommunityRows(data?.listings, ownerCommunityId);
  const isCarrier = data?.viewerRole === "carrier";
  const currency = data?.money?.currency || "EUR";
  const num = (n: number) => new Intl.NumberFormat(locale).format(n);
  const money = (n: number) => new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  const date = (iso: string | null) =>
    iso ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(new Date(iso)) : "";

  const here = listHere?.community ?? null;
  const hereListing = here
    ? [...(data?.listings ?? [])]
        .filter((l) => l.communityTag === here.tag)
        .sort((a, b) => String(b.requestedAt ?? "").localeCompare(String(a.requestedAt ?? "")))[0] ?? null
    : null;
  const hereState = hereStateOf(hereListing);
  const offerHere = !!listHere && !!here && state === "ready" && !isCarrier && canEdit;
  const showCard = offerHere && hereState === "ask";
  const showStatus = offerHere && (hereState === "waiting" || hereState === "declined") && !!hereListing;
  const aboveRows = showCard || showStatus;
  const tiers = productPricedTiers(product);

  /*
   * Pause listings (T-517): every listing on sale, paused at once. Offered to
   * whoever runs this item's listings (not a carrying community, which sees
   * its own row only), and only usable while something is on sale. There is
   * no "Resume all": each listing resumes from its own page.
   */
  const onSale = rows.filter((r) => r.status === "ACTIVE");
  const offerPause = state === "ready" && rows.length > 0 && !isCarrier && canEdit && canListings;

  return (
    <div className="pmui-cm" data-testid="product-communities">
      <style>{PRODUCT_COMMUNITIES_CSS + LIST_HERE_CSS}</style>
      <div className="pmui-cm-head">
        <h2 className="m-0 text-[20px] font-semibold text-zinc-900">{t("heading")}</h2>
        {offerPause ? (
          <button
            type="button"
            className="pmui-cm-pause"
            data-testid="pause-listings"
            disabled={onSale.length === 0}
            title={onSale.length === 0 ? tp("pauseListings.noneActive") : undefined}
            onClick={() => setPausing(true)}
          >
            {tp("pauseListings.button")}
          </button>
        ) : null}
      </div>
      <p className="mt-1.5 text-[14.5px] text-zinc-600">
        {state === "ready" && rows.length > 0
          ? course ? t("subtitleListedCourse") : t("subtitleListed")
          : course ? t("emptyCourse") : t("empty")}
      </p>

      {state === "loading" && <p className="mt-5 text-[14px] text-zinc-500">{t("loading")}</p>}
      {state === "failed" && <p role="alert" className="mt-5 text-[14px] text-red-700">{t("failed")}</p>}

      {aboveRows && here && (
        <div className="mt-6">
          {showCard && <ListHereCard community={here} canSelfList={listHere!.canSelfList} onOpen={() => setListing(true)} />}
          {showStatus && hereListing && (
            <ListHereStatusRow
              state={hereState as "waiting" | "declined"}
              community={here}
              listing={hereListing}
              href={links?.listingHref(hereListing.listingId) ?? null}
              {...(links ? { onNavigate: links.navigate } : {})}
              locale={locale}
            />
          )}
        </div>
      )}

      {state === "ready" && rows.length > 0 && (
        <div className={aboveRows ? "" : "mt-6"}>
          {aboveRows && <AlsoSoldByLabel />}
          <div className="cbt-lh-box" role="list" aria-label={t("heading")}>
            {rows.map((r) => {
              const isOwner = r.communityId === ownerCommunityId;
              const share = isOwner ? null : productGrossShareOf(r);
              const href = links?.listingHref(r.listingId) ?? null;
              const terms = isOwner
                ? t("ownerTerms")
                : r.commissionRate !== null && share !== null
                  ? t("sellsAt", { rate: num(Number(r.commissionRate)), share: money(share) })
                  : r.approvedAt ? t("listedSince", { date: date(r.approvedAt) }) : "";
              const conv = conversionOf(r.sold ?? 0, r.views);
              const body = (
                <>
                  <span className="pmui-cm-who">
                    {r.communityIcon ? (
                      <img src={r.communityIcon} alt="" className="pmui-cm-av" />
                    ) : (
                      <span className="pmui-cm-av" aria-hidden="true">{initials(r.communityName)}</span>
                    )}
                    <span className="min-w-0">
                      <b className="block truncate text-[15.5px] font-semibold">
                        {r.communityName}
                        {r.status === "PAUSED" ? <span className="pmui-cm-paused">{t("paused")}</span> : null}
                      </b>
                      {terms ? <span className="block text-[13.5px] text-zinc-600">{terms}</span> : null}
                    </span>
                  </span>
                  <span className="pmui-cm-n" data-testid="community-conversion"><b>{formatConversion(conv, locale)}</b><small>{t("conversion")}</small></span>
                  <span className="pmui-cm-n"><b>{num(r.views ?? 0)}</b><small>{t("viewsLabel")}</small></span>
                  <span className="pmui-cm-n"><b>{num(r.sold ?? 0)}</b><small>{course ? t("studentsLabel") : t("salesLabel")}</small></span>
                  <span className="pmui-cm-end">{href ? <ManageListingCue /> : null}</span>
                </>
              );
              /*
               * The list item WRAPS the link. role="listitem" on the <a> itself
               * would replace its link role: screen readers stop saying "link".
               */
              return href ? (
                <div key={r.listingId} role="listitem" className="pmui-cm-item">
                <a
                  href={href}
                  className="pmui-cm-row pmui-cm-link"
                  onClick={(e) => {
                    if (!links || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    links.navigate(href);
                  }}
                >
                  {body}
                </a>
                </div>
              ) : (
                <div key={r.listingId} role="listitem" className="pmui-cm-item"><div className="pmui-cm-row">{body}</div></div>
              );
            })}
          </div>

          {isCarrier ? (
            <p className="mt-4 text-[13.5px] text-zinc-600">{t("privacyCarrier")}</p>
          ) : rows.length > 1 ? (
            <p className="mt-4 text-[13.5px] text-zinc-600">{t("termsNote")}</p>
          ) : null}
        </div>
      )}

      {pausing && (
        <PauseListingsModal
          productId={id}
          kind={kind}
          listings={onSale.map((r) => ({ id: r.listingId, name: r.communityName, isOwner: r.communityId === ownerCommunityId }))}
          onClose={() => setPausing(false)}
          showToast={showToast}
          onDone={() => { setPausing(false); setReload((n) => n + 1); void onUpdate(); }}
        />
      )}

      {listing && listHere && here && (
        <ListHereFlow
          kind={course ? "course" : "product"}
          itemName={String(product?.name ?? "")}
          community={here}
          canSelfList={listHere.canSelfList}
          transport={listHere.transport}
          tiers={tiers}
          fee={memberFeeFor(tiers[0]?.currency, { premium: listHere.sellerPremium === true })}
          viewUrl={listHere.viewUrl}
          preview={listHere.preview}
          listingHref={(lid) => links?.listingHref(lid) ?? null}
          onNavigate={(href) => { if (links) links.navigate(href); else window.location.assign(href); }}
          {...(listHere.onSeePremium ? { onSeePremium: listHere.onSeePremium } : {})}
          onClose={() => setListing(false)}
          onListed={() => { setReload((n) => n + 1); void onUpdate(); }}
        />
      )}
    </div>
  );
}

/* The event Communities tab's styles (emui-cm), one figure fewer: a product has no sign-ups. */
export const PRODUCT_COMMUNITIES_CSS = `
.pmui-cm-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.pmui-cm-pause{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:10px;border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 16%,transparent);background:var(--mg-paper,#fff);color:var(--mg-ink,#18181b);font-size:14px;font-weight:500;cursor:pointer}
.pmui-cm-pause:hover:not(:disabled){background:color-mix(in srgb,var(--mg-ink,#151515) 3%,transparent)}
.pmui-cm-pause:focus-visible{outline:2px solid var(--brand-color,#cc8450);outline-offset:2px}
.pmui-cm-pause:disabled{cursor:not-allowed;color:color-mix(in srgb,var(--mg-ink,#151515) 40%,transparent);border-color:color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.pmui-cm-row{display:grid;grid-template-columns:minmax(0,2.2fr) repeat(3,minmax(0,1fr)) 132px;align-items:center;gap:20px;padding:18px 20px;color:var(--mg-ink,#18181b);text-decoration:none;box-sizing:border-box}
.pmui-cm-item+.pmui-cm-item{border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.pmui-cm-link{cursor:pointer;transition:background-color .15s ease}
.pmui-cm-link:hover{color:var(--mg-ink,#18181b);background:color-mix(in srgb,var(--mg-ink,#151515) 2%,transparent)}
.pmui-cm-link:focus-visible{outline:2px solid var(--brand-color,#cc8450);outline-offset:-2px}
.pmui-cm-who{display:flex;align-items:center;gap:14px;min-width:0}
.pmui-cm-av{width:40px;height:40px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:14px;flex:none;object-fit:cover;background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent);color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
.pmui-cm-paused{margin-left:8px;font-size:12.5px;font-weight:500;color:var(--mg-warn,#b45309)}
.pmui-cm-n{min-width:0}
.pmui-cm-n b{display:block;font-size:20px;font-weight:600;letter-spacing:-.01em;line-height:1.2;font-variant-numeric:tabular-nums}
.pmui-cm-n small{display:block;margin-top:3px;font-size:13px;color:var(--mg-ink2,#52525b);white-space:nowrap}
.pmui-cm-end{display:flex;justify-content:flex-end}
@media (max-width:767px){
  /* Phones: the community with a chevron on its own line (the whole card is the
     link, so the "Manage listing" words go), then the figures as one strip with
     thin dividers, so they read as a set instead of loose numbers. */
  .pmui-cm-row{position:relative;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;padding:16px}
  .pmui-cm-who{grid-column:1/-1;padding-right:28px;margin-bottom:14px}
  .pmui-cm-n{padding:12px 0 2px;border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);text-align:center}
  .pmui-cm-n+.pmui-cm-n{border-left:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
  .pmui-cm-n b{font-size:18px}
  .pmui-cm-n small{font-size:12.5px}
  .pmui-cm-end{position:absolute;top:24px;right:12px}
  .pmui-cm-end .cbt-lh-cue{font-size:0;gap:0}
}
@media (prefers-reduced-motion:reduce){.pmui-cm-link{transition:none}}
`;
