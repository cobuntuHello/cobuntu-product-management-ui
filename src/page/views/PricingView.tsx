"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BadgePercent, Banknote, ChevronDown, ChevronRight, ClipboardList, Heart, Layers, Lock, Package, Plus, Users } from "lucide-react";
import { DiscountCodesSection, ModalShell as SharedModalShell } from "@cobuntu/management-ui-shared";
import { PriceEditModal } from "../../components/PriceEditModal";
import {
  getSymbol,
  toDisplay,
  loadDonationFromProduct,
  buildDonationBody,
  type SignupForm,
} from "../../components/PriceEditModal/helpers";
import { DonationsSection } from "../../components/PriceEditModal/DonationsSection";
import { SharedStockCard } from "../../components/PriceEditModal/SharedStockCard";
import { CurrencyWindow, currencyDisplayName } from "../../components/CurrencyWindow";
import { ItemCurrencyContext } from "../../components/PriceEditModal/itemCurrency";
import type { DonationDraft } from "../../components/PriceEditModal/types";
import { useProductManagementConfig, useJsonHeaders } from "../../config";
import { useCan } from "../../lib/manageAccess";
import type { MemberPricingScope } from "../../components/MemberPricingSection";
import type { CommunitySegment } from "../../components/PriceEditModal/member-pricing";
import { ItemMemberPricesModal, type ItemPricesTier } from "../../components/ItemMemberPricesModal";
import {
  inheritedAmountOffCheck,
  itemMemberPricingSummary,
  loadItemMemberPricing,
  saveItemMemberPricing,
  type InheritedAmountOffCheck,
  type ItemMemberPrice,
} from "../../components/itemMemberPricing";
import { MODAL_BUTTON_PRIMARY, MODAL_BUTTON_PRIMARY_STYLE, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE } from "../../ui/modal-heading";

import { useProductT, getProductT } from "../../i18n/productCopy";
import { MemberPriceError, MemberPriceWarning } from "../../components/MemberPriceList";
/**
 * PRICING TAB — the variant list, as the create wizard shows it.
 *
 * Variants were reachable from Details through one small "price" control on the
 * product card, which opened PriceEditModal on its Level 1 list: a column of
 * compact rows. The create wizard had already moved past that to a full-width
 * card per variant — name, price, and a fact strip showing what lives inside —
 * with the whole card as the tap target into that variant's editor.
 *
 * So a seller met two different models for the same object depending on whether
 * the product existed yet, and the worse one was the one they returned to for
 * the rest of its life. This is the wizard's pattern, on the manage page.
 *
 * The event package got the same tab first (cobuntu-event-management-ui#187).
 * This is deliberately its sibling rather than a shared component: the two
 * fact strips differ because the objects differ (tickets have capacity and a
 * sign-up form; variants have files, a licence and a physical shape), and the
 * two packages are versioned independently, so sharing it would couple their
 * release cycles for the sake of ~40 lines of markup.
 *
 * COURSES COME THROUGH HERE TOO. A course is a product with
 * productType: COURSE — @cobuntu/course-management-ui owns only the curriculum
 * builder, while the form and this manage page come from this package. So this
 * one view serves products and courses, and `productType` is forwarded to the
 * modal so it keeps whatever type-specific behaviour it already has.
 *
 * WHAT DIFFERS FROM THE WIZARD, AND HAS TO
 *
 * The wizard runs PriceEditModal in `draftMode`: no fetches, no writes, the
 * parent owns the drafts until the create payload posts. Here the product
 * exists, so the modal runs in its normal mode and each Save is a real write.
 * The pixels match; the data flow is inverted.
 *
 * `openTierLocalId` is what lands the card on that variant's editor instead of
 * the list. It already existed for the wizard and works unchanged outside
 * draftMode, because saved tiers reuse their backend id as `localId`
 * (PriceEditModal:305).
 *
 * The variant rows read `product.tiers`, which the page already holds. File
 * counts and attribute counts live on the modal's own richer fetch, not in
 * this payload, so they are not claimed here rather than being rendered as a
 * confident "None". The whole-product stock and form are the two exceptions:
 * each has its own small read (see "THE WHOLE PRODUCT'S STOCK" below), and
 * its tile simply does not render until that read answers.
 *
 * Layout A (approved 10 Dec 2026): the whole-product tiles, then the variants
 * as one list of rows, then discount codes. See PRICING_CSS and HUE below.
 */

export interface PricingViewProps {
  product: any;
  communityTag: string;
  productId: string;
  /** Where the PUBLIC page lives ("/learning/" for a course), for a code's share link. Defaults to the marketplace. */
  publicUrlBase?: string;
  /** Refetch after a write so the cards reflect what was saved. */
  onUpdate: () => void;
  showToast: (msg: string) => void;
  /** Community-owned products, or a seller's product listed in this community. */
  showMemberPricing?: boolean;
  /** See PriceEditModal's memberPricingScope. */
  memberPricingScope?: MemberPricingScope;
}

/**
 * The price line, mirroring the wizard's variantPriceLabel but reading the
 * SAVED shape: pay-what-you-want, then a recurring suffix, then free.
 *
 * Prices arrive in the SMALLEST UNIT. toDisplay is the same conversion the
 * modal applies when it loads these rows, so the card and the editor cannot
 * disagree — reading the raw column renders 2500 as "2500.00" instead of
 * "25.00", which is a hundredfold error on the one number a seller checks and
 * looks perfectly fine on screen.
 */
/**
 * One tier shape for this view. The manage pages hand it the item read
 * (GET /products/:id, /courses/:id), whose tiers carry their price as
 * `product` and their sales as `soldCount`; the editor's /tiers read says
 * `products` and `salesCount`. Read as `products` only, every variant showed
 * €0.00 and the currency fell back to the parent row's (Pathseekers, Dec 2026).
 */
export function pricingTier(t: any): any {
  if (!t || typeof t !== "object") return t;
  return {
    ...t,
    products: t.products ?? t.product ?? undefined,
    salesCount: Number(t.salesCount ?? t.soldCount ?? 0),
  };
}

function priceLabel(t: any): string {
  const cur = t?.products?.currency || "EUR";
  if (t?.priceMode === "pwyw") return getProductT("marketplaceUi.productUi")("common.payWhatYouWant");
  const minor = Number(t?.products?.price ?? 0);
  // Zero shows as an amount in the item's currency (€0.00), never "Free".
  const amount = Number.isFinite(minor) && minor > 0 ? minor : 0;
  const base = `${getSymbol(cur)}${toDisplay(amount, cur).toFixed(2)}`;
  return t?.products?.isRecurring
    ? `${base}/${t.products.recurringInterval === "yearly" ? "yr" : "mo"}`
    : base;
}

/*
 * LAYOUT A (approved 10 Dec 2026): what applies to the WHOLE product or
 * course first, as a row of tiles, then the variants as one list, then
 * discount codes. The same order the create wizard thinks in: the item's
 * stock or places, its sign-up form, its member prices and donations are
 * set once, and each variant may override the stock and the form ("own").
 *
 * Each setting keeps ONE colour wherever it appears, only in its icon well:
 * stock and places green (people, as on Overview), the form blue, member
 * prices violet, donations rose, variants blue. Text, cards and buttons stay
 * neutral.
 */
const HUE = {
  stock: "#16a34a",
  form: "#2563eb",
  memberPrices: "#7c3aed",
  donations: "#e11d48",
  variant: "#2563eb",
} as const;

/*
 * Responsive rules live in one scoped stylesheet: the tile count varies
 * (1 to 4) and the variant row reflows under 640px, neither of which a
 * class name built at runtime can express once the host app's Tailwind has
 * scanned this package.
 */
const PRICING_CSS = `
.pmui-pr-tiles{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
@media(min-width:640px){.pmui-pr-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(min-width:1024px){.pmui-pr-tiles{grid-template-columns:repeat(var(--pmui-n,4),minmax(0,1fr))}}
.pmui-pr-tile{display:flex;align-items:center;gap:14px;min-width:0;width:100%;padding:18px 20px;border-radius:14px;background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);text-align:left;font:inherit;color:inherit;box-sizing:border-box}
button.pmui-pr-tile{cursor:pointer;transition:border-color .15s ease}
button.pmui-pr-tile:hover:not(:disabled){border-color:color-mix(in srgb,var(--mg-ink,#151515) 20%,transparent)}
button.pmui-pr-tile:disabled{cursor:default;opacity:.6}
.pmui-pr-list{border-radius:14px;background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);overflow:hidden}
.pmui-pr-row{display:flex;align-items:center;gap:18px;width:100%;padding:16px 20px;background:transparent;border:0;text-align:left;font:inherit;color:inherit;box-sizing:border-box}
.pmui-pr-row+.pmui-pr-row{border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 7%,transparent)}
button.pmui-pr-row{cursor:pointer;transition:background-color .15s ease}
button.pmui-pr-row:hover{background:color-mix(in srgb,var(--mg-ink,#151515) 2%,transparent)}
.pmui-pr-main{display:flex;align-items:center;gap:14px;flex:1 1 0;min-width:0}
.pmui-pr-cols{display:flex;align-items:center;gap:18px;flex:none}
.pmui-pr-col{width:150px;min-width:0}
.pmui-pr-status{width:110px}
.pmui-pr-chev{display:flex;flex:none;color:var(--mg-track,#d4d4d8)}
.pmui-pr-well{display:flex;flex:none}
@media(max-width:639px){
.pmui-pr-row{flex-wrap:wrap;gap:10px 12px;padding:14px 16px}
.pmui-pr-main{flex:1 1 calc(100% - 30px)}
.pmui-pr-chev{order:2}
.pmui-pr-cols{order:3;width:100%;flex-wrap:wrap;gap:10px 18px;padding-left:54px}
.pmui-pr-col{width:auto;min-width:88px}
.pmui-pr-status{width:auto}
/* Phones: the whole-product settings are ONE grouped list, a row each, name
   on the left and value on the right (like a phone's Settings), instead of
   four tall cards. The explaining line waits in the editor each row opens. */
.pmui-pr-tiles{gap:0;border-radius:14px;background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);overflow:hidden}
/* !important: the host app's managed-surface style gives every button a
   border, radius and shadow, which turned each row back into its own card. */
.pmui-pr-tiles>.pmui-pr-tile{border:0!important;border-radius:0!important;box-shadow:none!important;padding:12px 14px;gap:12px;min-height:56px;background:transparent!important}
.pmui-pr-tiles>.pmui-pr-tile+.pmui-pr-tile{border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 7%,transparent)!important}
.pmui-pr-well>span{width:32px!important;height:32px!important;border-radius:9px!important}
.pmui-pr-well svg{width:17px;height:17px}
.pmui-pr-txt{display:flex;align-items:center;justify-content:space-between;gap:12px}
.pmui-pr-lbl{font-size:15px;color:var(--mg-ink,#27272a);white-space:nowrap}
.pmui-pr-val{margin-top:0;font-size:14.5px;font-weight:500;color:#71717a;text-align:right;min-width:0}
.pmui-pr-sub{display:none}
}`;

/** The coloured square an icon sits in: the setting's colour, tinted. */
function IconWell({ hue, size = 44, radius = 12, children }: { hue: string; size?: number; radius?: number; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="flex items-center justify-center shrink-0"
      style={{ width: size, height: size, borderRadius: radius, background: `color-mix(in srgb, ${hue} 11%, transparent)`, color: hue }}
    >
      {children}
    </span>
  );
}

/** One "whole product" setting. A button only when it can be opened. */
function SettingTile({ icon, hue, label, value, sub, onOpen, disabled, testId }: {
  icon: ReactNode; hue: string; label: string; value: string; sub: string;
  onOpen?: () => void; disabled?: boolean; testId: string;
}) {
  const inner = (
    <>
      <span className="pmui-pr-well"><IconWell hue={hue}>{icon}</IconWell></span>
      <span className="pmui-pr-txt flex-1 min-w-0 block">
        <span className="pmui-pr-lbl block text-[13px] text-zinc-500">{label}</span>
        <span className="pmui-pr-val block text-[16px] font-semibold text-zinc-900 mt-0.5 truncate">{value}</span>
        <span className="pmui-pr-sub block text-[12.5px] text-zinc-400 mt-0.5 truncate">{sub}</span>
      </span>
      {onOpen && !disabled && <span className="pmui-pr-chev"><ChevronRight className="h-[18px] w-[18px]" /></span>}
    </>
  );
  return onOpen ? (
    <button type="button" className="pmui-pr-tile" onClick={onOpen} disabled={disabled} data-testid={testId}>{inner}</button>
  ) : (
    <div className="pmui-pr-tile" data-testid={testId}>{inner}</div>
  );
}

/** A column in a variant row: small label over the value, with an "own" tag for an override. */
function RowFact({ label, value, own, ownLabel }: { label: string; value: string; own?: boolean; ownLabel: string }) {
  return (
    <span className="pmui-pr-col block">
      <span className="block text-[12px] text-zinc-400">{label}</span>
      <span className="flex items-center text-[14px] text-zinc-800 mt-0.5 whitespace-nowrap tabular-nums">
        <span className="truncate">{value}</span>
        {own && (
          <span className="ml-1.5 shrink-0 rounded-[6px] px-1.5 py-0.5 text-[11.5px] font-medium text-zinc-600" style={{ background: "color-mix(in srgb,var(--mg-ink,#151515) 5%,transparent)" }} data-testid="variant-own-tag">
            {ownLabel}
          </span>
        )}
      </span>
    </span>
  );
}

/** Published / Draft as a coloured dot and plain text, never a pill. */
function StatusDot({ published, label }: { published: boolean; label: string }) {
  return (
    <span className="pmui-pr-status flex items-center gap-2 text-[14px] text-zinc-700">
      <span aria-hidden className="h-[7px] w-[7px] rounded-full shrink-0" style={{ background: published ? "#16a34a" : "#d97706" }} />
      {label}
    </span>
  );
}

/** A form's questions, separators aside: what the Sign-up form tile counts. */
function questionCount(form: SignupForm | null): number {
  return (form?.fields ?? []).filter((f: any) => f && f.type !== "SEPARATOR").length;
}

/** The editor opened on the product's own sign-up form (T-421). */
const PRODUCT_FORM = "__product_form__";

export function PricingView({
  product,
  communityTag,
  productId,
  publicUrlBase = "/marketplace/",
  onUpdate,
  showToast,
  showMemberPricing,
  memberPricingScope,
}: PricingViewProps) {
  const tp = useProductT("marketplaceUi.productUi");
  /** A tier id, "__new__", or null. */
  const [editingTier, setEditingTier] = useState<string | null>(null);

  /*
   * READ-ONLY GATE.
   *
   * A community leader whose community merely CARRIES someone else's product
   * is not its seller and must not reprice it. The cards stay visible — what a
   * product costs is not a secret from the leader listing it — but every
   * opener is blocked and the Add affordance is withheld, rather than opening
   * an editor whose Save the API would refuse.
   */
  const canEdit = useCan("pricing");
  const openTier = (key: string) => {
    if (!canEdit) return;
    setEditingTier(key);
  };

  /*
   * DONATIONS — the "whole listing" sidecar, as the wizard shows it.
   *
   * The wizard's pricing step is variants AND donations: DonationsField sits
   * directly under the variant list. This tab shipped with the variant half
   * only, which made it a near-copy of that step rather than the same one.
   *
   * On the manage page the editor already existed, but inside
   * PriceEditModal's Level 1 list -- the surface these cards deliberately
   * skip. So it stayed reachable (Details -> the small price control) and was
   * missing from the tab that is now its natural home.
   *
   * Independent of variants, and saved independently through its own
   * PUT /donations, which is what the modal does. `donationDirty` keeps an
   * untouched visit from issuing a write -- and from sending a cleared config
   * for a seller who only came to look.
   */
  const { apiBaseUrl } = useProductManagementConfig();
  const jsonHeaders = useJsonHeaders();
  const [donation, setDonation] = useState<DonationDraft>(() => loadDonationFromProduct(product));
  const [donationDirty, setDonationDirty] = useState(false);
  const [savingDonation, setSavingDonation] = useState(false);
  /*
   * Donations open in a window of their own from the Donations tile. What was
   * last saved is kept so Cancel puts the draft back: closing the window
   * leaves the product as it was.
   */
  const [donationOpen, setDonationOpen] = useState(false);
  const donationSaved = useRef<DonationDraft>(donation);

  const updateDonation = (patch: Partial<DonationDraft>) => {
    if (!canEdit) return;
    setDonationDirty(true);
    setDonation((d) => ({ ...d, ...patch }));
  };

  const cancelDonation = () => {
    setDonation(donationSaved.current);
    setDonationDirty(false);
    setDonationOpen(false);
  };

  const saveDonation = async () => {
    if (!canEdit || !donationDirty || savingDonation) return;
    setSavingDonation(true);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/donations`,
        {
          method: "PUT",
          headers: jsonHeaders(),
          body: JSON.stringify(buildDonationBody(donation, tiers[0]?.products?.currency || "EUR")),
        },
      );
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || "Failed to save donation settings");
      }
      donationSaved.current = donation;
      setDonationDirty(false);
      setDonationOpen(false);
      showToast(tp("pricingView.donationsUpdated"));
      onUpdate();
    } catch (e: any) {
      showToast(e?.message || tp("pricingView.failedToSaveDonationSettings"));
    } finally {
      setSavingDonation(false);
    }
  };

  const tiers: any[] = Array.isArray(product?.tiers) ? product.tiers.map(pricingTier) : [];
  const productType: string = product?.productType || "DIGITAL";
  const isPhysical = productType === "PHYSICAL";
  const currency: string = tiers[0]?.products?.currency || product?.currency || "EUR";
  /** "course" or "product": picks the words (Places / Stock, students / buyers). */
  const kind = productType === "COURSE" ? "course" : "product";

  /*
   * THE WHOLE PRODUCT'S STOCK OR PLACES (T-442) AND SIGN-UP FORM (T-421).
   *
   * Both existed only inside the variant editor's own list, which this tab
   * skips, so a seller could not see them here. Read from their own endpoints
   * (the editor reads the same two), again whenever the variant editor closes,
   * since that is where a variant's own form or limit changes. Both need the
   * seller's rights, so only an editor asks; a failure hides that tile, as the
   * editor hides its card.
   */
  const { authHeaders } = useProductManagementConfig();
  const [stock, setStock] = useState<{ limit: number | null; taken: number } | null>(null);
  const [shared, setShared] = useState<{ formData: SignupForm | null; ownFormTierIds: string[] } | null>(null);
  const [wholeReads, setWholeReads] = useState(0);
  useEffect(() => {
    if (!canEdit || editingTier !== null || !productId) return;
    let cancelled = false;
    const base = `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}`;
    const get = (path: string) =>
      fetch(`${base}/${path}`, { headers: authHeaders() })
        .then(async (r) => (r && r.ok ? r.json().catch(() => null) : null))
        .catch(() => null);
    void get("stock-limit").then((d: any) => {
      if (cancelled || !d || typeof d !== "object" || !("stockLimit" in d)) return;
      setStock({ limit: d.stockLimit == null ? null : Number(d.stockLimit), taken: Number(d.taken ?? 0) || 0 });
    });
    void get("shared-form").then((d: any) => {
      if (cancelled || !d || typeof d !== "object" || !("formData" in d)) return;
      setShared({ formData: d.formData ?? null, ownFormTierIds: Array.isArray(d.ownFormTierIds) ? d.ownFormTierIds : [] });
    });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, editingTier, productId, communityTag, apiBaseUrl, wholeReads]);

  /*
   * The stock / places window. The control and its sentences are the variant
   * editor's own card (SharedStockCard); this only gives it a window with its
   * own Save, the same PUT the editor makes.
   *
   * No contradictions (approved 28 Nov, as in the editor): lowering the shared
   * limit below a variant's own lowers that variant to match.
   */
  const [stockOpen, setStockOpen] = useState(false);
  const [stockDraft, setStockDraft] = useState("");
  const [savingStock, setSavingStock] = useState(false);
  const openStock = () => {
    if (!canEdit || !stock) return;
    setStockDraft(stock.limit == null ? "" : String(stock.limit));
    setStockOpen(true);
  };
  const saveStock = async () => {
    if (!canEdit || !stock || savingStock) return;
    setSavingStock(true);
    try {
      const n = stockDraft.trim() === "" ? null : Number(stockDraft);
      const base = `${apiBaseUrl}/api/communities/${communityTag}/products/${productId}`;
      const res = await fetch(`${base}/stock-limit`, {
        method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ stockLimit: n }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || tp("sharedStock.saveFailed"));
      }
      if (n != null && Number.isFinite(n) && n > 0) {
        for (const t of tiers) {
          const own = t?.capacity != null ? Number(t.capacity) : null;
          if (own == null || !Number.isFinite(own) || own <= n) continue;
          const r = await fetch(`${base}/tiers/${t.id}`, {
            method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ capacity: n }),
          });
          if (!r.ok) {
            const e = await r.json().catch(() => ({}));
            throw new Error(e.error || tp("sharedStock.saveFailed"));
          }
        }
      }
      setStock((c) => (c ? { ...c, limit: n } : c));
      setStockOpen(false);
      setWholeReads((x) => x + 1);
      showToast(tp("pricingTab.stockUpdated", { kind }));
      onUpdate();
    } catch (e: any) {
      showToast(e?.message || tp("sharedStock.saveFailed"));
    } finally {
      setSavingStock(false);
    }
  };

  /*
   * MEMBER PRICES FOR THE WHOLE PRODUCT (T-448).
   *
   * One set, inherited by every paid variant that has not chosen its own, now
   * and later. Read and written through the item route
   * (/products/:productId/member-pricing; a course is a product). The window
   * saves on its own Save, like donations above, because it belongs to the
   * product rather than to any variant.
   */
  const scope: MemberPricingScope = memberPricingScope ?? "community";
  const memberPricesOn = !!showMemberPricing && canEdit;
  const [segments, setSegments] = useState<CommunitySegment[]>([]);
  const [itemPrices, setItemPrices] = useState<ItemMemberPrice[]>([]);
  const [itemPricesLoading, setItemPricesLoading] = useState(false);
  const [itemPricesError, setItemPricesError] = useState<string | null>(null);
  const [itemPricesOpen, setItemPricesOpen] = useState(false);
  const endpoint = { apiBaseUrl, communityTag, productId, headers: () => jsonHeaders() };
  const reloadItemPrices = useCallback(async () => {
    setItemPricesLoading(true);
    setItemPricesError(null);
    try {
      setItemPrices(await loadItemMemberPricing({ apiBaseUrl, communityTag, productId, headers: () => jsonHeaders() }));
    } catch (e: any) {
      setItemPricesError(e?.message || tp("itemMemberPrices.loadFailed"));
    } finally {
      setItemPricesLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBaseUrl, communityTag, productId]);
  useEffect(() => {
    if (!memberPricesOn) return;
    let cancelled = false;
    // The same tier lists the variant editor reads (see PriceEditModal).
    const path = scope === "seller" ? "member-pricing/segments" : "member-pricing/segments?scope=community";
    fetch(`${apiBaseUrl}/api/communities/${communityTag}/${path}`, { headers: jsonHeaders() })
      .then(async (r) => (r.ok ? r.json() : []))
      .then((d) => { if (!cancelled) setSegments(Array.isArray(d) ? d : []); })
      .catch(() => { if (!cancelled) setSegments([]); });
    void reloadItemPrices();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberPricesOn, scope, apiBaseUrl, communityTag, productId]);

  // The variants as the window reads them: price in display units, as the editor holds it.
  const pricedTiers: ItemPricesTier[] = tiers.map((t: any): ItemPricesTier => {
    const cur = t?.products?.currency || currency;
    const minor = Number(t?.products?.price ?? 0);
    return {
      key: t.id,
      name: t?.name ?? "",
      price: minor > 0 ? String(toDisplay(minor, cur)) : "0",
      currency: cur,
      memberPricingSource: t?.memberPricingSource === "OWN" ? "OWN" : "ITEM",
    };
  });
  const anyPaid = pricedTiers.some((t) => parseFloat(t.price) > 0);
  // The product's amount off against this variant's price (added or re-priced
  // after it was set): exactly the price makes it free for those members (a
  // warning); more than the price is an error the backend refuses, and the
  // variant editor's Save refuses it until it is fixed.
  const amountOff = (tierId: string): InheritedAmountOffCheck => {
    const pt = pricedTiers.find((x) => x.key === tierId);
    return memberPricesOn && segments.length > 0 && pt
      ? inheritedAmountOffCheck(itemPrices, segments, pt, tp)
      : { free: [], errors: [], rowErrors: [] };
  };
  const itemSummary = itemMemberPricingSummary(itemPrices, segments, currency, tp);
  const saveItemPrices = async (next: ItemMemberPrice[]) => {
    const { sentForReview } = await saveItemMemberPricing(endpoint, itemPrices, next);
    showToast(sentForReview ? tp("itemMemberPrices.savedForReview") : tp("itemMemberPrices.saved"));
    setItemPricesOpen(false);
    await reloadItemPrices();
    onUpdate();
  };

  /*
   * ONE CURRENCY FOR THE ITEM (T-519). Set from the Variants header, beside
   * "Add variant"; every variant, the member prices and the donation prompt
   * move with it, in one request (PUT /products/:id/currency; a course is a
   * product). Locked once a variant has sold: the server refuses then too
   * (409 CURRENCY_LOCKED), which also covers a sale the list does not count.
   */
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [savingCurrency, setSavingCurrency] = useState(false);
  const currencySold = tiers.some((t: any) => Number(t?.salesCount ?? 0) > 0);
  const saveCurrency = async (next: string) => {
    if (!canEdit || savingCurrency || !productId) return;
    if (next === currency) { setCurrencyOpen(false); return; }
    setSavingCurrency(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/communities/${communityTag}/products/${productId}/currency`, {
        method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ currency: next }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e?.error || tp("pricingTab.currencyFailed"));
      }
      setCurrencyOpen(false);
      showToast(tp("pricingTab.currencyUpdated"));
      onUpdate();
      // The member prices moved with it (re-encoded server-side): read them again.
      if (memberPricesOn) void reloadItemPrices();
    } catch (e: any) {
      showToast(e?.message || tp("pricingTab.currencyFailed"));
    } finally {
      setSavingCurrency(false);
    }
  };

  const close = () => setEditingTier(null);
  const saved = () => {
    setEditingTier(null);
    onUpdate();
  };

  /* ── What the tiles say ─────────────────────────────────────────────── */
  const sym = getSymbol(currency);
  const ownFormNames = shared
    ? tiers.filter((t: any) => shared.ownFormTierIds.includes(t.id)).map((t: any) => String(t?.name ?? "").trim()).filter(Boolean)
    : [];
  const donationSub = !donation.enabled
    ? tp("pricingTab.donationsNotAsked")
    : donation.mode === "pwyw"
      ? tp("pricingTab.donationsAnyAmount")
      : donation.amounts.filter((x) => String(x).trim()).map((x) => `${sym}${x}`).join(", ") || tp("pricingTab.donationsAnyAmount");
  const showMemberTile = memberPricesOn && segments.length > 0;
  const tileCount = (stock ? 1 : 0) + (shared ? 1 : 0) + (showMemberTile ? 1 : 0) + 1;
  const stockWord = (n: number) => tp(kind === "course" ? "pricingTab.placesValue" : "pricingTab.stockValue", { count: n });

  return (
    <div className="space-y-9">
      <style>{PRICING_CSS}</style>

      {/* For the whole product or course: set once, every variant uses it unless it has its own. */}
      <section>
        <p className="m-0 mb-3 text-[13px] font-semibold uppercase tracking-[.06em] text-zinc-400" data-testid="pricing-whole-eyebrow">
          {tp("pricingTab.forWhole", { kind })}
        </p>
        <div className="pmui-pr-tiles" style={{ "--pmui-n": String(tileCount) } as CSSProperties}>
          {stock && (
            <SettingTile
              testId="pricing-tile-stock"
              icon={kind === "course" ? <Users className="h-5 w-5" /> : <Package className="h-5 w-5" />}
              hue={HUE.stock}
              label={tp(kind === "course" ? "pricingTab.places" : "pricingTab.stock")}
              value={stock.limit != null ? stockWord(stock.limit) : tp("common.unlimited")}
              sub={stock.limit != null ? tp("pricingTab.sharedByEvery") : tp("pricingTab.eachOwnLimit")}
              onOpen={canEdit ? openStock : undefined}
            />
          )}
          {shared && (
            <SettingTile
              testId="pricing-tile-form"
              icon={<ClipboardList className="h-5 w-5" />}
              hue={HUE.form}
              label={tp("pricingTab.signUpForm")}
              value={tp("pricingTab.questions", { count: questionCount(shared.formData) })}
              sub={ownFormNames.length > 0
                ? tp("pricingTab.haveTheirOwn", { names: ownFormNames.join(", "), count: ownFormNames.length })
                : tp("pricingTab.askedOfEvery", { kind })}
              onOpen={canEdit ? () => openTier(PRODUCT_FORM) : undefined}
            />
          )}
          {showMemberTile && (
            <SettingTile
              testId="manage-member-prices-row"
              icon={<BadgePercent className="h-5 w-5" />}
              hue={HUE.memberPrices}
              label={tp("itemMemberPrices.rowTitle")}
              value={!anyPaid ? tp("pricingTab.donationsOff") : itemSummary ?? tp("pricingTab.donationsOff")}
              sub={!anyPaid ? tp("itemMemberPrices.rowNeedsPaid") : itemSummary ? tp("pricingTab.memberPricesSub") : tp("itemMemberPrices.rowOff")}
              onOpen={() => anyPaid && setItemPricesOpen(true)}
              disabled={!anyPaid}
            />
          )}
          <SettingTile
            testId="pricing-tile-donations"
            icon={<Heart className="h-5 w-5" />}
            hue={HUE.donations}
            label={tp("pricingTab.donations")}
            value={donation.enabled ? tp("pricingTab.donationsOn") : tp("pricingTab.donationsOff")}
            sub={donationSub}
            onOpen={canEdit ? () => setDonationOpen(true) : undefined}
          />
        </div>
      </section>

      {/* The variants: one list, one row each, the whole row opens its editor. */}
      <section>
        {/* Phones stack the title over the buttons: side by side, the buttons
            squeezed the description into a column a few words wide. */}
        <div className="flex flex-col gap-3 mb-3.5 md:flex-row md:items-end md:justify-between md:gap-4">
          <div className="min-w-0">
            <h3 className="m-0 text-[18px] font-semibold text-zinc-900">{tp("pricingView.variants")}</h3>
            <p className="m-0 mt-1 text-[13.5px] text-zinc-500">
              {tp(canEdit ? "pricingTab.variantsSub" : "pricingTab.variantsSubReadOnly", { kind })}
              {tiers.length > 0 && (
                <> {tp(currencySold ? "pricingTab.currencyLineLocked" : "pricingTab.currencyLine", { currency: currencyDisplayName(currency) })}</>
              )}
            </p>
          </div>
          {canEdit && (
            <div className="flex shrink-0 items-center gap-2">
              {/* The item's currency (T-519). After the first sale it only says which. */}
              {tiers.length > 0 && (
                <button
                  type="button"
                  data-testid="pricing-currency-button"
                  onClick={currencySold ? undefined : () => setCurrencyOpen(true)}
                  disabled={currencySold}
                  aria-label={tp("pricingTab.currencyButtonAria", { currency: currencyDisplayName(currency) })}
                  title={currencySold ? tp("pricingTab.currencyLockedTitle") : undefined}
                  className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-[10px] text-[14px] font-medium border-0 transition-[filter] ${currencySold ? "text-zinc-400 cursor-default" : "text-zinc-900 cursor-pointer hover:brightness-95"}`}
                  style={{ background: "color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent)" }}
                >
                  {currencySold ? <Lock className="h-4 w-4" aria-hidden /> : <Banknote className="h-4 w-4" aria-hidden />}
                  {currencyDisplayName(currency)}
                  {!currencySold && <ChevronDown className="h-4 w-4 text-zinc-500" aria-hidden />}
                </button>
              )}
              <button
                type="button"
                onClick={() => openTier("__new__")}
                className="inline-flex shrink-0 items-center gap-1.5 h-10 px-3.5 rounded-[10px] text-[14px] font-medium text-zinc-900 cursor-pointer border-0 transition-[filter] hover:brightness-95"
                style={{ background: "color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent)" }}
              >
                <Plus className="h-4 w-4" />
                {tp("common.addVariant")}
              </button>
            </div>
          )}
        </div>

        {tiers.length > 0 && (
          <div className="pmui-pr-list" data-testid="pricing-variant-list">
            {tiers.map((t: any) => {
              const cap = t?.capacity != null ? Number(t.capacity) : null;
              const hasCap = cap != null && Number.isFinite(cap);
              // `tier_forms` is the relation, `formId` the denormalised column.
              // Either means a form is linked.
              const hasForm = (t?.tier_forms && t.tier_forms.length > 0) || !!t?.formId;
              const ownForm = !!shared && shared.ownFormTierIds.includes(t.id);
              const published = !!t?.publishedAt;
              const ownPrices = memberPricesOn && segments.length > 0 && Number(t?.products?.price ?? 0) > 0
                && t?.memberPricingSource === "OWN";
              // The quiet line under the name: what is not a column. Licence is
              // digital-only; "Licence: Not set" on a boxed item would mislead.
              const subParts = [
                ownPrices ? tp("itemMemberPrices.ownRowSub") : null,
                !isPhysical ? tp("pricingTab.licence", {
                  state: t?.licenseTerms && String(t.licenseTerms).trim() ? tp("common.set") : tp("common.notSet"),
                }) : null,
              ].filter(Boolean);
              // 0 is a real cap (sold out), only null is unlimited (T-449).
              const placesValue = hasCap
                ? String(cap)
                : stock?.limit != null ? tp("pricingTab.sharesThe", { count: stock.limit }) : tp("common.unlimited");
              const formValue = ownForm ? tp("pricingTab.itsOwn")
                : shared?.formData ? tp("pricingTab.itemsForm", { kind })
                  : hasForm ? tp("common.linked") : tp("common.none");

              const body = (
                <>
                  <span className="pmui-pr-main">
                    <IconWell hue={HUE.variant} size={40} radius={11}><Layers className="h-[18px] w-[18px]" /></IconWell>
                    <span className="flex-1 min-w-0 block">
                      <span className="block text-[15px] font-semibold text-zinc-900 truncate">
                        {t?.name?.trim() || tp("common.unnamedVariant")}
                      </span>
                      {subParts.length > 0 && (
                        <span className="block text-[13px] text-zinc-500 mt-0.5 truncate">{subParts.join(" · ")}</span>
                      )}
                      {amountOff(t.id).rowErrors.map((line) => (
                        <MemberPriceError key={line} row testId="pricing-variant-over-price-error">{line}</MemberPriceError>
                      ))}
                      {amountOff(t.id).free.map((name) => (
                        // Blocks nothing, so amber (MemberPriceWarning), never the red error (T-448).
                        <MemberPriceWarning key={name} row testId="pricing-variant-free-warning">
                          {tp("itemMemberPrices.wouldBeFreeRow", { name })}
                        </MemberPriceWarning>
                      ))}
                    </span>
                  </span>
                  <span className="pmui-pr-cols">
                    <RowFact label={tp("common.price")} value={priceLabel(t)} ownLabel={tp("pricingTab.own")} />
                    <RowFact
                      label={tp(kind === "course" ? "pricingTab.places" : "pricingTab.stock")}
                      value={placesValue}
                      own={hasCap && stock?.limit != null}
                      ownLabel={tp("pricingTab.own")}
                    />
                    <RowFact label={tp("pricingTab.signUpForm")} value={formValue} own={ownForm} ownLabel={tp("pricingTab.own")} />
                    <StatusDot published={published} label={published ? tp("common.published") : tp("common.draft")} />
                  </span>
                  {canEdit && <span className="pmui-pr-chev"><ChevronRight className="h-[18px] w-[18px]" /></span>}
                </>
              );

              return canEdit ? (
                <button key={t.id} type="button" className="pmui-pr-row" onClick={() => openTier(t.id)} data-testid="pricing-variant-row">
                  {body}
                </button>
              ) : (
                <div key={t.id} className="pmui-pr-row" data-testid="pricing-variant-row">{body}</div>
              );
            })}
          </div>
        )}
      </section>

      {/*
        * Discount codes (backend docs/features/discount-codes.md, Phase 3).
        * The card loads its own codes and renders nothing where codes are off
        * for this community, so it needs only the endpoint. For editors only:
        * codes are the seller's, not something a viewer reads.
        */}
      {canEdit && (
        <DiscountCodesSection
          endpoint={{ apiBaseUrl, communityTag, item: { kind: "product", id: productId }, headers: () => jsonHeaders() }}
          itemName={product?.name ?? ""}
          // Each tier's currency: an amount off is in the currency of the tiers it covers.
          tiers={tiers.map((t: any) => ({ id: t.id, name: t.name, currency: t.products?.currency || product?.currency || undefined }))}
          currency={tiers[0]?.products?.currency || product?.currency || "EUR"}
          tierNoun="variant"
          // A saved code's share link (?code=, T-368): the same public page
          // the Details tab's copy-link points at.
          itemUrl={`https://${communityTag}.cobuntu.com${publicUrlBase}${encodeURIComponent(product?.id ?? productId)}`}
        />
      )}

      {donationOpen && canEdit && (
        <SharedModalShell
          onClose={cancelDonation}
          width="w-full sm:w-[560px]"
          maxHeight="90vh"
          icon={<Heart />}
          title={tp("pricingTab.donations")}
          footer={
            <div className="flex items-center justify-end gap-2" data-testid="donations-window-footer">
              <button type="button" onClick={cancelDonation} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>
                {tp("common.cancel")}
              </button>
              <button
                type="button"
                onClick={() => void saveDonation()}
                disabled={!donationDirty || savingDonation}
                className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
              >
                {savingDonation ? tp("common.saving") : tp("pricingView.saveDonations")}
              </button>
            </div>
          }
        >
          <div data-testid="donations-window">
            <DonationsSection
              donation={donation}
              onUpdate={updateDonation}
              defaultCurrency={tiers[0]?.products?.currency || "EUR"}
            />
          </div>
        </SharedModalShell>
      )}

      {stockOpen && stock && canEdit && (
        <SharedModalShell
          onClose={() => setStockOpen(false)}
          width="w-full sm:w-[560px]"
          maxHeight="90vh"
          icon={kind === "course" ? <Users /> : <Package />}
          title={tp(kind === "course" ? "pricingTab.places" : "pricingTab.stock")}
          subtitle={tp(kind === "course" ? "sharedStock.helpSeats" : "sharedStock.helpUnits")}
          footer={
            <div className="flex items-center justify-end gap-2" data-testid="stock-window-footer">
              <button type="button" onClick={() => setStockOpen(false)} className={MODAL_BUTTON_SECONDARY} style={MODAL_BUTTON_SECONDARY_STYLE}>
                {tp("common.cancel")}
              </button>
              <button
                type="button"
                onClick={() => void saveStock()}
                disabled={savingStock}
                className={MODAL_BUTTON_PRIMARY} style={MODAL_BUTTON_PRIMARY_STYLE}
              >
                {savingStock ? tp("common.saving") : tp("common.save")}
              </button>
            </div>
          }
        >
          <div data-testid="stock-window">
            <SharedStockCard
              value={stockDraft}
              taken={stock.taken}
              isCourse={kind === "course"}
              variantCapacities={tiers.map((t: any) => (t?.capacity != null && Number.isFinite(Number(t.capacity)) ? Number(t.capacity) : null))}
              onChange={setStockDraft}
            />
          </div>
        </SharedModalShell>
      )}

      {itemPricesOpen && (
        <ItemMemberPricesModal
          segments={segments}
          value={itemPrices}
          currency={currency}
          tiers={pricedTiers}
          scope={scope}
          loading={itemPricesLoading}
          loadError={itemPricesError}
          onSave={saveItemPrices}
          onClose={() => setItemPricesOpen(false)}
          onEditTier={(id) => { setItemPricesOpen(false); openTier(id); }}
        />
      )}

      {currencyOpen && (
        <CurrencyWindow
          value={currency}
          isCourse={kind === "course"}
          saving={savingCurrency}
          onSave={(next) => { void saveCurrency(next); }}
          onClose={() => setCurrencyOpen(false)}
        />
      )}

      {/* T-519: the variant shows the item's currency instead of a control of its own. */}
      {editingTier && (
        <ItemCurrencyContext.Provider value={kind}>
        <PriceEditModal
          product={product}
          productId={productId}
          communityTag={communityTag}
          onClose={close}
          onSaved={saved}
          showToast={showToast}
          productType={productType as any}
          /* Straight to the variant's editor, skipping the modal's own list --
             the list is this page now. "__new__" appends a blank variant and
             opens it, which is what the wizard's Add does. */
          openTierLocalId={editingTier === "__new__" || editingTier === PRODUCT_FORM ? undefined : editingTier}
          openNewTier={editingTier === "__new__"}
          openProductForm={editingTier === PRODUCT_FORM}
          showMemberPricing={showMemberPricing}
          memberPricingScope={memberPricingScope}
        />
        </ItemCurrencyContext.Provider>
      )}
    </div>
  );
}
