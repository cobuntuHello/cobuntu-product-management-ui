"use client";
import * as React from "react";
import { useProductT } from "../../i18n/productCopy";
import { ActionIcon, toneStyle, type ActionTone } from "./actionTones";

/*
 * THE EVENT PAGE'S QUICK ACTIONS (Dec 2026). The event manage page draws its
 * actions as tiles in one row that slides sideways (event-management-ui
 * OverviewActionCards, QUICK_ACTIONS_CSS): an icon on a tinted square above a
 * short label, a 2px border with a heavier bottom edge. This is the same row,
 * class for class (prefixed pmui-), with the product's own actions: Share,
 * Settings, Delete. No action was added to match the event page.
 */
interface Card {
  key: string;
  label: string;
  tone: ActionTone;
  disabled?: boolean;
  destructive?: boolean;
  onClick: () => void;
}

interface Props {
  /** Is there any ACTIVE listing, i.e. can anyone actually buy this. */
  isSellable: boolean;
  onShare: () => void;
  /** A course says "Course" on its Share and Delete cards, not "Product". */
  isCourse?: boolean;
  /** Unused since the Edit Product tile went. Optional so a host that still
   *  passes it does not break; drop it once both apps have. */
  onEdit?: () => void;
  onSettings: () => void;
  onDelete: () => void;
  /**
   * @deprecated Ignored. Settings is offered on every product and course now.
   *
   * It hid the card on a member's own product, because every setting behind
   * it used to be a community's and the server refused them there. Since
   * T-444 the drawer has rows for every ownership kind (who can find it, the
   * landing page, after checkout, approval, refund policy), so the card shows
   * for anyone who may manage the item, and disabled for a read-only viewer.
   * Kept so hosts that still pass it compile.
   */
  canConfigureSettings?: boolean;
  /**
   * The viewer may look but not change (a carrying community's leader, the
   * superadmin). Settings and Delete render DISABLED rather than live: the
   * page's guard would stop them opening anyway, and a button that silently
   * does nothing reads as broken. Share stays live, because sharing a link is
   * not editing the product.
   */
  readOnly?: boolean;
  /** Item roles: deleting is the Owner's alone. Absent = allowed. */
  canDelete?: boolean;
}

export function OverviewActionCards({
  isCourse = false,
  isSellable,
  onShare, onEdit, onSettings, onDelete,
  readOnly = false,
  canDelete = true,
}: Props) {
  const tp = useProductT("marketplaceUi.productUi");
  const cards: Card[] = [
    {
      key: "share",
      label: tp(isCourse ? "overviewActionCards.shareCourse" : "overviewActionCards.shareProduct"),
      tone: "share",
      /*
       * Sharing a link nobody can buy through is the one thing this card
       * should not offer. It read `!isPublished`, which never existed on a
       * product -- it was the host's derived "some listing is ACTIVE", under a
       * name that implied a product-level state. Same value, honest name.
       */
      disabled: !isSellable,
      onClick: onShare,
    },
    /*
     * "EDIT PRODUCT" IS GONE.
     *
     * It opened the whole create form to change one field, and every property
     * it held now has its own row on the card: name, price, description,
     * button text, media, tags and category. A second, competing route to the
     * same edits is how the two pages drifted apart in the first place — the
     * rows say what the value IS, the drawer only ever said "edit".
     *
     * The `onEdit` prop is kept and ignored so a host that still passes it
     * does not break; it can go once both apps have dropped it.
     */
    // "Distribution" opened one modal. It is now "Settings", opening the
    // shared Settings drawer every item kind uses.
    {
      key: "settings",
      label: tp("common.settings"),
      tone: "settings",
      disabled: readOnly,
      onClick: onSettings,
    },
    /*
     * THE PUBLISH CARD IS GONE, and it was never a product-level act.
     *
     * `publishProduct` loaded this product's community_listings and flipped
     * every PAUSED one back to ACTIVE, in one named community, erroring when
     * there were none. So one press changed several agreements at once and
     * named none of them, and on a product nobody carries it could only fail --
     * where the honest message is not "publish" but "nobody can buy this yet".
     *
     * A product has no published state to begin with: products.status is
     * DRAFT | CREATED and nothing else. Everything that decides whether a thing
     * can be bought lives on the LISTING (PENDING | ACTIVE | PAUSED | CANCELLED
     * | REVOKED), one per community, each with its own commission.
     *
     * Pausing was already per-listing; only un-pausing was bulk, so the two
     * halves of one act disagreed about what they operated on. Both are per
     * listing now, on the listing row, in the words the product already uses:
     * "Take off the shelf" and "Put back on the shelf".
     *
     * The endpoints stay for now -- removing them is a separate change with its
     * own caller audit.
     */
    {
      key: "delete",
      label: tp(isCourse ? "overviewActionCards.deleteCourse" : "overviewActionCards.deleteProduct"),
      tone: "delete",
      destructive: true,
      disabled: readOnly || !canDelete,
      onClick: onDelete,
    },
  ];

  const rail = useRailScroll();
  const tile = (c: Card) => (
    <button
      key={c.key}
      type="button"
      data-action={c.key}
      onClick={c.disabled ? undefined : c.onClick}
      disabled={c.disabled}
      className={["pmui-qa-tile", c.destructive ? "pmui-qa-del" : ""].filter(Boolean).join(" ")}
      style={toneStyle(c.tone)}
    >
      <span className="pmui-qa-ico"><ActionIcon tone={c.tone} /></span>
      <span className="pmui-qa-lbl">{c.label}</span>
    </button>
  );

  return (
    <>
      <style>{QUICK_ACTIONS_CSS}</style>
      <div className="pmui-qa-wrap" data-prev={rail.canPrev || undefined} data-next={rail.canNext || undefined}>
        <nav ref={rail.ref} className="pmui-qa" aria-label={tp("overviewActionCards.label")}>
          {cards.map(tile)}
        </nav>
        {rail.canPrev && (
          <button type="button" className="pmui-qa-arrow pmui-qa-prev" aria-label={tp("overviewActionCards.scrollPrev")} onClick={() => rail.page(-1)}>
            <Chevron dir="left" />
          </button>
        )}
        {rail.canNext && (
          <button type="button" className="pmui-qa-arrow pmui-qa-next" aria-label={tp("overviewActionCards.scrollNext")} onClick={() => rail.page(1)}>
            <Chevron dir="right" />
          </button>
        )}
      </div>
    </>
  );
}

/** The event row's: whether more tiles sit past either edge, and a way to slide by most of a view. */
function useRailScroll() {
  const ref = React.useRef<HTMLElement>(null);
  const [edges, setEdges] = React.useState({ canPrev: false, canNext: false });
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const next = { canPrev: el.scrollLeft > 2, canNext: el.scrollLeft < max - 2 };
      setEdges((cur) => (cur.canPrev === next.canPrev && cur.canNext === next.canNext ? cur : next));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro?.disconnect();
    };
  }, []);
  const page = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: still ? "auto" : "smooth" });
  };
  return { ref, ...edges, page };
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === "left" ? "M15 18l-6-6 6-6" : "M9 18l6-6-6-6"} />
    </svg>
  );
}

/**
 * event-management-ui QUICK_ACTIONS_CSS, prefixed. Unlayered: never toggle these by Tailwind width classes.
 * Each tile is a light button (grey fill, icon left of the label) sized to its
 * label, and never grows: three tiles stretched across the row read as a fixed
 * column grid (T-502). Glyphs are ink; only Delete is red.
 */
export const QUICK_ACTIONS_CSS = `
.pmui-qa-wrap{position:relative;--qa-fade:48px}
.pmui-qa{display:flex;align-items:center;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 2px;padding:2px 2px 8px;scrollbar-width:none;overscroll-behavior-x:contain}
.pmui-qa::-webkit-scrollbar{display:none}
.pmui-qa-wrap[data-next] .pmui-qa{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - var(--qa-fade)),transparent);mask-image:linear-gradient(to right,#000 calc(100% - var(--qa-fade)),transparent)}
.pmui-qa-wrap[data-prev] .pmui-qa{-webkit-mask-image:linear-gradient(to left,#000 calc(100% - var(--qa-fade)),transparent);mask-image:linear-gradient(to left,#000 calc(100% - var(--qa-fade)),transparent)}
.pmui-qa-wrap[data-prev][data-next] .pmui-qa{-webkit-mask-image:linear-gradient(to right,transparent,#000 var(--qa-fade),#000 calc(100% - var(--qa-fade)),transparent);mask-image:linear-gradient(to right,transparent,#000 var(--qa-fade),#000 calc(100% - var(--qa-fade)),transparent)}
.pmui-qa-tile{flex:0 0 auto;scroll-snap-align:start;position:relative;display:flex;flex-direction:row;align-items:center;justify-content:center;gap:8px;height:44px;padding:0 14px;box-sizing:border-box;border-radius:10px;background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent);border:0;font:inherit;font-size:14px;font-weight:500;line-height:1.25;color:var(--mg-ink,#151515);white-space:nowrap;cursor:pointer;transition:background-color .15s ease}
.pmui-qa-tile:hover:not(:disabled){background:color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.pmui-qa-tile:focus-visible{outline:2px solid #151515;outline-offset:2px}
.pmui-qa-ico{width:18px;height:18px;color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent);display:flex;align-items:center;justify-content:center;flex:none}
.pmui-qa-ico svg{width:18px;height:18px}
.pmui-qa-del,.pmui-qa-del .pmui-qa-ico{color:var(--mg-danger,#c0392b)}
.pmui-qa-tile:disabled{opacity:.45;cursor:not-allowed}
.pmui-qa-arrow{display:none;position:absolute;top:calc(50% - 4px);transform:translateY(-50%);z-index:1;width:36px;height:36px;border-radius:999px;border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);background:var(--mg-paper,#fff);color:var(--mg-ink,#151515);align-items:center;justify-content:center;cursor:pointer;box-shadow:0 1px 3px #00000008,0 2px 8px #0000000d;transition:transform .15s ease,border-color .15s ease}
.pmui-qa-arrow:hover{border-color:color-mix(in srgb,var(--mg-ink,#151515) 24%,transparent)}
.pmui-qa-arrow:active{transform:translateY(-50%) scale(.94)}
.pmui-qa-arrow:focus-visible{outline:3px solid #18181b;outline-offset:2px}
.pmui-qa-prev{left:-6px}
.pmui-qa-next{right:-6px}
@media (hover:hover) and (pointer:fine){.pmui-qa-arrow{display:flex}}
@media (max-width:767px){
  .pmui-qa-wrap{--qa-fade:56px}
  /* Phones keep ONE row that scrolls sideways (the fade on the right says there is more),
     lined up with the title above it. */
  .pmui-qa{gap:8px;margin:0;padding:2px 0 8px}
  .pmui-qa-tile{padding:0 12px}
}
@media (prefers-reduced-motion:reduce){.pmui-qa-tile,.pmui-qa-arrow{transition:none}}
`;
