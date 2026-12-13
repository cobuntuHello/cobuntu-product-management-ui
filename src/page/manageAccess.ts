import type { ManageAccessInput, ManageAccessRole } from "@cobuntu/management-ui-shared";
import { formatMoney } from "@cobuntu/management-ui-shared";
import { productManageOwner, productManageRelationship, type ManageViewer } from "./manageOwner";

/**
 * The /manage header's three answers for a PRODUCT or COURSE, from its payload.
 * The twin of the event package's eventManageAccess: the shared
 * ManageAccessGrid words and draws them, this decides the viewer's case on top
 * of productManageRelationship. What it adds:
 *
 *   - a leader of the OWNING community who may not edit it: the relationship
 *     calls them a reviewer, but their own community owns it. They get
 *     "Leader" and how to get access.
 *   - Cobuntu staff with no role of their own: "Support".
 *   - the second role: a leader who is also a collaborator, or anyone who also
 *     leads a community that lists it.
 *   - an app that does not pass the viewer yet: the backend's `viewerRole`
 *     (OWNER / COLLABORATOR) still names the seller's own role.
 */

export interface ProductManageAccessOptions {
  kind: "product" | "course";
  viewer?: ManageViewer | null;
  forceModerator?: boolean;
  /** What the page enforces. */
  canEdit: boolean;
}

type Row = { name: string; tag: string | null; id: string | null; waiting: boolean };

/** Every community that lists it or was asked to, owner included. */
function listingRows(product: any): Row[] {
  const rows: any[] = Array.isArray(product?.listings) ? product.listings : [];
  const out: Row[] = [];
  for (const l of rows) {
    const c = l?.community ?? l?.communities ?? {};
    const name = typeof c.name === "string" && c.name.trim() ? c.name.trim() : null;
    if (!name) continue;
    const status = l?.status ?? (l?.otherCommunity ? "ACTIVE" : null);
    if (status !== "ACTIVE" && status !== "PENDING") continue;
    out.push({ name, tag: c.communityTag ?? c.tagLower ?? null, id: c.id ?? l?.communityId ?? null, waiting: status === "PENDING" });
  }
  return out;
}

export function productManageAccess(product: any, opts: ProductManageAccessOptions): ManageAccessInput {
  const owner = productManageOwner(product);
  const viewer = opts.viewer ?? null;
  const uid = viewer?.viewerUserId ?? null;
  const leads = (tag: string | null | undefined) => !!tag && !!viewer?.leads?.(tag);
  const sellers: any[] = [
    ...(Array.isArray(product?.sellers) ? product.sellers : []),
    ...(Array.isArray(product?.collaborators) ? product.collaborators : []),
  ];
  const isSeller = !!uid && sellers.some((s) => s?.userId === uid);
  const rows = listingRows(product);

  let rel: ManageAccessRole = viewer ? productManageRelationship(product, viewer) : null;
  if (!viewer) {
    if (product?.viewerRole === "OWNER" || product?.viewerIsOwner === true) rel = owner?.kind === "community" ? "collaborator" : "owner";
    else if (product?.viewerRole === "COLLABORATOR") rel = "collaborator";
  }
  const owningTag = owner?.kind === "community" ? owner.communityTag : null;
  if (rel === "leaderReviewing" && owner?.kind === "community" && leads(owningTag ?? viewer?.communityTag)) rel = "leaderNoPermission";
  // Staff only on the app's word (viewer.isSupport): the admin app sets
  // forceModerator for every leader, so it is no sign of staff. Without a
  // viewer at all, forceModerator is the only hint there is.
  if (!rel && (viewer ? viewer.isSupport === true : !!opts.forceModerator)) rel = "support";

  const carried = rows.filter((r) => !(owner?.kind === "community" && (r.id === owner.id || (r.tag && r.tag === owningTag))));
  const here = viewer?.communityTag?.toLowerCase();
  const led = carried.filter((r) => leads(r.tag));
  const listsIn = (led.find((r) => r.tag?.toLowerCase() === here) ?? led[0])?.name ?? null;

  return {
    kind: opts.kind,
    role: rel,
    alsoHost: rel === "leaderHosting" && isSeller,
    listsIn,
    owner: owner ? { kind: owner.kind, name: owner.name } : null,
    canEdit: opts.canEdit,
    ended: false,
    listings: rows.map((r) => ({ name: r.name, waiting: r.waiting })),
  };
}

/**
 * Price and category, the header's fact tiles beside the owner. The price is
 * the item's own, or the lowest paid tier's ("From ..."), else Free. The
 * category tile reads the category, with the subcategory as its second line.
 * Nothing is invented: no category, no category fact.
 */
/** One fact tile under the title: an icon, a line, and an optional second line. */
export interface ProductManageFact {
  icon: "price" | "category";
  label: string;
  sub?: string;
}

export function productManageFacts(
  product: any,
  tp: (key: string, values?: Record<string, string | number>) => string,
): ProductManageFact[] {
  const currency = typeof product?.currency === "string" && product.currency ? product.currency : "EUR";
  const tiers: any[] = Array.isArray(product?.tiers) ? product.tiers : [];
  const tierPrices = tiers.map((t) => Number(t?.price)).filter((n) => Number.isFinite(n) && n > 0);
  const own = Number(product?.price);
  const price =
    Number.isFinite(own) && own > 0 ? formatMoney(own, currency)
    : tierPrices.length ? tp("productManageHeader.from", { price: formatMoney(Math.min(...tierPrices), currency) })
    // Zero is an amount like any other (€0.00 in the item's currency), never "Free".
    : formatMoney(0, currency);
  const out: ProductManageFact[] = [{ icon: "price", label: price }];
  const name = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const category = name(product?.category?.name);
  const sub = name(product?.subCategory?.name);
  if (category ?? sub) out.push({ icon: "category", label: (category ?? sub)!, ...(category && sub ? { sub } : {}) });
  return out;
}

/**
 * The header's state. `status` on a product is its own (DRAFT while
 * unfinished, CREATED once finished); `isPublished` is the app's answer for
 * this community's listing (ACTIVE and not hidden). A product with no status
 * (an older payload) that is not published stays "draft", as before.
 */
export function productManageState(product: any, isPublished: boolean): "live" | "draft" | "paused" {
  if (product?.status === "DRAFT") return "draft";
  if (isPublished) return "live";
  // Finished, but no listing is on sale: its listings are paused. It read
  // "Unpublished" before T-517 (there is no publishing any more).
  return product?.status ? "paused" : "draft";
}
