"use client";

import * as React from "react";
import { useLocale } from "@cobuntu/management-ui-shared";
import { useProductManagementConfig } from "../../config";
import { useProductT } from "../../i18n/productCopy";
import { ListingsSection } from "../sections/ListingsSection";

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
 * Only communities already associated (ACTIVE or PAUSED) are listed. Adding a
 * community, and the requests waiting for an answer, stay in the listing
 * manager the old Listings tab showed, folded under the table.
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

export interface CommunitiesViewProps {
  product: any;
  productId: string;
  communityTag: string;
  /** "course" reads "Students" and "this course"; otherwise a product's "Sales". */
  kind: "product" | "course";
  onUpdate: () => void | Promise<void>;
  showToast: (msg: string) => void;
  /** Opens one listing's detail drawer (the page owns it, it overlays the page). */
  onShowDetail: (listing: any) => void;
  hubs?: React.ComponentProps<typeof ListingsSection>["hubs"];
  /** The host's own listing manager, in place of ListingsSection (see ProductManagePage `communitiesSlot`). */
  manageSlot?: React.ReactNode;
}

export function CommunitiesView({ product, productId, communityTag, kind, onUpdate, showToast, onShowDetail, hubs, manageSlot }: CommunitiesViewProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const t = (key: string, values?: Record<string, string | number>) => tp(`communitiesView.${key}`, values);
  const { apiBaseUrl, authHeaders } = useProductManagementConfig();
  const locale = useLocale();
  const id: string = product?.id ?? productId;
  const [data, setData] = React.useState<OverviewRead | null>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "failed">("loading");
  const [managing, setManaging] = React.useState(false);

  React.useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setState("loading");
    fetch(`${apiBaseUrl}/api/products/${encodeURIComponent(id)}/overview`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: OverviewRead) => { if (!cancelled) { setData(d); setState("ready"); } })
      .catch(() => { if (!cancelled) setState("failed"); });
    return () => { cancelled = true; };
  }, [apiBaseUrl, authHeaders, id]);

  const course = kind === "course";
  const ownerCommunityId: string | null = product?.communityId ?? null;
  const rows = productCommunityRows(data?.listings, ownerCommunityId);
  const isCarrier = data?.viewerRole === "carrier";
  const currency = data?.money?.currency || "EUR";
  const num = (n: number) => new Intl.NumberFormat(locale).format(n);
  const money = (n: number) => new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  const date = (iso: string | null) =>
    iso ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(new Date(iso)) : "";
  const ownerName = rows.find((r) => r.communityId === ownerCommunityId)?.communityName ?? product?.community?.name ?? "";
  const colSold = course ? t("colStudents") : t("colSales");

  const total = rows.reduce(
    (acc, r) => ({
      views: acc.views + (r.views ?? 0),
      sold: acc.sold + (r.sold ?? 0),
      share: acc.share + (r.communityId === ownerCommunityId ? 0 : productGrossShareOf(r) ?? 0),
    }),
    { views: 0, sold: 0, share: 0 },
  );

  return (
    <div className="pmui-cm" data-testid="product-communities">
      <style>{PRODUCT_COMMUNITIES_CSS}</style>
      <h2 className="m-0 text-[20px] font-semibold text-zinc-900 md:text-[22px]">{course ? t("titleCourse") : t("title")}</h2>
      <p className="mt-1.5 text-[14px] text-zinc-600">
        {state === "ready" && rows.length > 0
          ? t("subtitle", { count: rows.length })
          : course ? t("subtitleEmptyCourse") : t("subtitleEmpty")}
      </p>

      {state === "loading" && <p className="mt-5 text-[14px] text-zinc-500">{t("loading")}</p>}
      {state === "failed" && <p role="alert" className="mt-5 text-[14px] text-red-700">{t("failed")}</p>}
      {state === "ready" && rows.length === 0 && (
        <p className="mt-5 text-[14px] text-zinc-600">{course ? t("emptyCourse") : t("empty")}</p>
      )}

      {state === "ready" && rows.length > 0 && (
        <div className="mt-5" role="table" aria-label={course ? t("titleCourse") : t("title")}>
          <div className="pmui-cm-row pmui-cm-head" role="row">
            <span role="columnheader">{t("colCommunity")}</span>
            <span role="columnheader">{t("colViews")}</span>
            <span role="columnheader">{colSold}</span>
            <span role="columnheader">{t("colCommission")}</span>
            <span role="columnheader">{t("colShare")}</span>
          </div>
          <div className="pmui-cm-list" role="rowgroup">
            {rows.map((r) => {
              const isOwner = r.communityId === ownerCommunityId;
              const share = isOwner ? null : productGrossShareOf(r);
              return (
                <div key={r.listingId} role="row" className="pmui-cm-row pmui-cm-card">
                  <span className="pmui-cm-who" role="cell">
                    {r.communityIcon ? (
                      <img src={r.communityIcon} alt="" className="pmui-cm-av" />
                    ) : (
                      <span className="pmui-cm-av" aria-hidden="true">{initials(r.communityName)}</span>
                    )}
                    <span className="min-w-0">
                      <b className="block truncate text-[15px] font-semibold">{r.communityName}</b>
                      <span className="text-[13px] text-zinc-600">
                        {isOwner ? t("owner") : r.approvedAt ? t("listedSince", { date: date(r.approvedAt) }) : null}
                      </span>
                      {r.status === "PAUSED" ? <span className="pmui-cm-pill">{t("paused")}</span> : null}
                    </span>
                  </span>
                  <span className="pmui-cm-n" role="cell"><span className="pmui-cm-k">{t("colViews")}</span><b>{num(r.views ?? 0)}</b></span>
                  <span className="pmui-cm-n" role="cell"><span className="pmui-cm-k">{colSold}</span><b>{num(r.sold ?? 0)}</b></span>
                  <span className="pmui-cm-n" role="cell">
                    <span className="pmui-cm-k">{t("colCommission")}</span>
                    <b className={isOwner || r.commissionRate === null ? "text-zinc-500" : undefined}>
                      {isOwner || r.commissionRate === null ? t("none") : `${num(Number(r.commissionRate))}%`}
                    </b>
                  </span>
                  <span className="pmui-cm-n" role="cell">
                    <span className="pmui-cm-k">{t("colShare")}</span>
                    <b className={share === null ? "text-zinc-500" : undefined}>{share === null ? t("none") : money(share)}</b>
                  </span>
                </div>
              );
            })}
            {rows.length > 1 && (
              <div className="pmui-cm-row pmui-cm-total" role="row">
                <span role="cell" className="text-[14px] font-bold">{t("total")}</span>
                <span className="pmui-cm-n" role="cell"><span className="pmui-cm-k">{t("colViews")}</span><b>{num(total.views)}</b></span>
                <span className="pmui-cm-n" role="cell"><span className="pmui-cm-k">{colSold}</span><b>{num(total.sold)}</b></span>
                <span role="cell" />
                <span className="pmui-cm-n" role="cell"><span className="pmui-cm-k">{t("colShare")}</span><b>{money(total.share)}</b></span>
              </div>
            )}
          </div>

          <div className="pmui-cm-privacy">
            <span className="pmui-cm-lock" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            </span>
            <p className="m-0">{isCarrier ? t("privacyCarrier") : ownerName ? t("privacyOwner", { owner: ownerName }) : t("privacyGeneric")}</p>
          </div>
        </div>
      )}

      {/*
        * Adding a community, and the requests still waiting, are the listing
        * manager the old Listings tab showed (each listing opens its drawer).
        * One tap away here, folded, as on the event page.
        */}
      {!isCarrier && (
        <div className="mt-6">
          <button type="button" className="pmui-cm-more" aria-expanded={managing} onClick={() => setManaging((m) => !m)}>
            {managing ? t("hideManageListings") : t("manageListings")}
          </button>
          {managing && (
            <div className="mt-4">
              {manageSlot ?? <ListingsSection
                productId={id}
                communityTag={communityTag}
                inline
                isOpen
                onClose={() => setManaging(false)}
                onShowDetail={onShowDetail}
                onListingsChange={() => void onUpdate()}
                showToast={showToast}
                hubs={hubs}
              />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* The event Communities tab's styles (emui-cm), one column fewer: a product has no sign-ups. */
export const PRODUCT_COMMUNITIES_CSS = `
.pmui-cm-list{display:flex;flex-direction:column;gap:10px}
.pmui-cm-row{display:grid;grid-template-columns:minmax(220px,2.4fr) repeat(4,minmax(88px,1fr));align-items:center;gap:12px;padding:16px 20px;color:#18181b;text-decoration:none;box-sizing:border-box}
.pmui-cm-head{padding-top:0;padding-bottom:6px;font-size:12px;font-weight:600;color:#71717a}
.pmui-cm-card{background:#fff;border:2px solid #efe6dd;border-bottom-width:4px;border-radius:18px}
.pmui-cm-total{border-top:2px solid #efe6dd;margin-top:4px;padding-top:18px}
.pmui-cm-who{display:flex;align-items:center;gap:12px;min-width:0}
.pmui-cm-av{width:44px;height:44px;border-radius:13px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;flex:none;object-fit:cover;background:color-mix(in srgb,var(--brand-color,#cc8450) 12%,#fff);color:color-mix(in srgb,var(--brand-color,#cc8450) 78%,#000)}
.pmui-cm-n b{display:block;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
.pmui-cm-k{display:none}
.pmui-cm-pill{display:inline-flex;margin-left:8px;min-height:22px;align-items:center;padding:0 8px;border-radius:999px;background:#fdf0dc;color:#7c3a06;font-size:12px;font-weight:600}
.pmui-cm-privacy{display:flex;align-items:center;gap:14px;margin-top:20px;padding:14px 18px;border-radius:16px;background:color-mix(in srgb,var(--brand-color,#cc8450) 7%,#fff);border:2px solid color-mix(in srgb,var(--brand-color,#cc8450) 14%,#fff);font-size:13.5px;line-height:1.5;color:#3f3f46}
.pmui-cm-lock{width:36px;height:36px;border-radius:11px;background:#fff;color:color-mix(in srgb,var(--brand-color,#cc8450) 78%,#000);display:flex;align-items:center;justify-content:center;flex:none}
.pmui-cm-more{font:inherit;font-size:14px;font-weight:600;min-height:44px;padding:0 16px;border-radius:12px;background:#fff;border:2px solid #efe6dd;border-bottom-width:4px;color:#18181b;cursor:pointer}
.pmui-cm-more:hover{border-color:var(--brand-color,#cc8450)}
@media (max-width:767px){
  .pmui-cm-head{display:none}
  .pmui-cm-row{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 10px;padding:16px}
  .pmui-cm-who{grid-column:1/-1;padding-bottom:12px;border-bottom:2px solid #f4ede6}
  .pmui-cm-k{display:block;font-size:12px;color:#52525b}
  .pmui-cm-n b{margin-top:3px;font-size:16px}
  .pmui-cm-total{background:color-mix(in srgb,var(--brand-color,#cc8450) 7%,#fff);border:2px solid color-mix(in srgb,var(--brand-color,#cc8450) 14%,#fff);border-radius:18px;margin-top:2px}
  .pmui-cm-total>span:first-child{grid-column:1/-1}
  .pmui-cm-total>span:empty{display:none}
}
`;
