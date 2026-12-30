"use client";

import * as React from "react";

import { getProductT } from "../i18n/productCopy";
/**
 * The product manage tabs.
 *
 * Modelled on the event page's SectionsNav rather than invented: same
 * underline treatment, same sizes, same active colours. The admin app's
 * product nav was ROUTE-based (Overview at the base path, Listings at
 * /manage-listings), which is why it could never grow a tab that has no page
 * of its own. This is view-state, like events, so tabs are cheap to add.
 */

export type ProductViewKey = "overview" | "communities" | "details" | "pricing" | "syllabus" | "participants" | "submissions" | "collaborators" | "referrals" | "buyers" | "reviews" | "listings" | "ledger" | "activity";

/**
 * The tab strip, IN ORDER.
 *
 * SectionsNav renders `SECTIONS.filter(visible)`, so this array decides where a
 * tab sits and `visibleProductViews` decides whether it appears at all. Order
 * pinned only in that other list is pinned in the wrong place.
 */
const SECTIONS: Array<{ key: ProductViewKey; label: string }> = [
  { key: "overview", label: "Overview" },
  /*
   * COMMUNITIES, second, as on the event page (8 Dec 2026): every community
   * selling this, with its own views, sales, commission and share. It left the
   * Overview when that took the event layout exactly.
   */
  { key: "communities", label: "Communities" },
  /*
   * Details is where the editing went.
   *
   * Overview used to BE this tab: a column of Name, Price, Category and
   * Description rows that each opened a modal, which meant opening a product
   * answered a question nobody arrived with. Overview is now a dashboard --
   * how it is doing, and whether it can be sold at all -- and the form has its
   * own place, second, because changing the thing is the second reason to be
   * here rather than the first.
   */
  { key: "details", label: "Details" },
  /*
   * PRICING SITS IMMEDIATELY AFTER DETAILS.
   *
   * Variants used to be reachable only through a small control on the Details
   * card, which opened the editor on its own compact list. What a product
   * costs and how many can be sold is a first-class part of it, and the create
   * wizard already gives it its own step -- so it gets its own tab here, with
   * the same card-per-variant list the wizard shows.
   *
   * Adding it HERE is only half: this array decides ORDER, while the page's
   * visibleViews() decides WHETHER a tab shows, and the nav renders the
   * intersection. A key in one and not the other is silently dropped -- which
   * is exactly how Details became unreachable in production once before.
   */
  { key: "pricing", label: "Pricing" },
  /*
   * SYLLABUS is a host-supplied tab, and it is the only one here that some
   * products do not have at all.
   *
   * A course IS a products row - same table, same tiers, same listings - so it
   * belongs on this page rather than on a page of its own. What it has that a
   * download does not is an ordered body of lessons, and that is a third
   * reason to open this page: not "how is it doing" and not "change the
   * thing", but "arrange what is inside it".
   *
   * Straight after Details because it is the other half of describing the
   * product, and ahead of the people and money tabs because arranging it is
   * what an author does repeatedly while money is something they check.
   *
   * It appears only when the host passes `syllabusSlot` - see `hasSyllabus` in
   * visibleProductViews. A product page on any pin, old or new, shows exactly
   * the tabs it shows today.
   */
  { key: "syllabus", label: "Syllabus" },
  /*
   * What learners sent for the course's assignments (T-520). Beside Syllabus,
   * because it is the other half of the same lessons: what was asked, then
   * what came back. Host-supplied like Syllabus: only a course has it.
   */
  { key: "submissions", label: "Submissions" },
  /*
   * Who is taking the course and how far each one has got (course
   * participants, backend docs/features/course-participants.md). After
   * Syllabus and Submissions: the lessons and the work sent back, then the
   * people going through them. Only a course
   * has it, so it rides on the same host signal as Syllabus.
   */
  { key: "participants", label: "Participants" },
  /*
   * THE PEOPLE, THEN THE MONEY (the manage-tabs redesign).
   *
   * Describing the thing (Overview, Details, Pricing, Syllabus), then the
   * people attached to it in the order a seller meets them: Collaborators
   * (who sells it), Buyers (who got it), Affiliates (who promotes it), Reviews
   * (what those buyers said). Then the money and the record: Ledger, Activity.
   * The event page runs the same order (Hosts, Attendees, Referrals, Reviews,
   * then Agenda, Ledger, Activity), so moving between an event and a product
   * finds every tab where it was.
   *
   * THIS list is the one that orders the tabs -- SectionsNav renders
   * SECTIONS.filter(visible), so the allowed-views array decides WHETHER a tab
   * shows and this decides WHERE. A position pinned only in the other list is
   * pinned in the wrong place.
   */
  { key: "collaborators", label: "Collaborators" },
  /*
   * Who HAS this product, and who was asked to buy it.
   *
   * Events put both on Attendees; a product had nowhere for either to live,
   * which is why giving one away and inviting somebody to buy one did not
   * exist here at all.
   */
  { key: "buyers", label: "Buyers" },
  /*
   * Labelled "Affiliates" (the English is in messages.en under
   * productSectionsNav.referrals); the KEY stays "referrals" because saved
   * links and both host apps route on it.
   *
   * Like Ledger and Syllabus this is a host SLOT, so it appears only where the
   * host passes one. And like every key here it must ALSO be listed in
   * visibleProductViews: the nav renders the intersection, so a key in one and
   * not the other is silently dropped.
   */
  { key: "referrals", label: "Affiliates" },
  /*
   * Reviews (unified reviews, backend docs/features/unified-reviews.md): what
   * buyers said, with the seller's reply and hide-the-comment controls. A host
   * slot, like Ledger and Referrals, so the tab exists only when the host
   * passes a panel.
   */
  { key: "reviews", label: "Reviews" },
  /*
   * Ledger after the people: every money movement for this item. Still after
   * Details, Pricing and Syllabus, which is the relation its tests pin.
   */
  { key: "ledger", label: "Ledger" },
  /*
   * "listings" is still a valid KEY -- a link or a saved URL may carry it --
   * but it is no longer a TAB: the page opens it as Communities, which holds
   * the per-community numbers and, folded under them, the listing manager.
   */
  // Activity landed with feat/product-audits (product_audits + the
  // /activity endpoint), so the tab this file used to say could not exist
  // now can. It is last on purpose: it answers questions about the other
  // three rather than being somewhere work starts.
  { key: "activity", label: "Activity" },
];

export function ProductSectionsNav({
  activeView,
  onViewChange,
  visibleViews,
}: {
  activeView: ProductViewKey;
  onViewChange: (v: ProductViewKey) => void;
  /** Omitted = all. Filtered for viewers who cannot use a given surface. */
  visibleViews?: readonly ProductViewKey[];
}) {
  const shown = SECTIONS.filter((s) => !visibleViews || visibleViews.includes(s.key));

  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const tabRefs = React.useRef<Map<ProductViewKey, HTMLButtonElement | null>>(new Map());
  /*
   * Which ends have more strip behind them. Drives the fades below.
   *
   * One object rather than two booleans so a scroll sets state once, and so
   * the common case -- a desktop where every tab fits and both are false --
   * settles after the first pass and stops re-rendering.
   */
  const [edges, setEdges] = React.useState({ left: false, right: false });

  function recompute() {
    const c = scrollerRef.current;
    if (!c) return;
    /*
     * The 1px slack is not superstition: scrollLeft is fractional under a
     * browser zoom or a fractional device pixel ratio, so `scrollLeft < max`
     * stays true by a quarter-pixel at the end of the strip and the right
     * fade never goes away.
     */
    const max = c.scrollWidth - c.clientWidth;
    const next = { left: c.scrollLeft > 1, right: c.scrollLeft < max - 1 };
    setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
  }

  /*
   * Put the active tab on screen before the fades are measured.
   *
   * Landing on Activity from a saved URL used to show the first three tabs and
   * the underline nowhere, which reads as a broken nav rather than a scrolled
   * one. Done by setting scrollLeft rather than scrollIntoView: that walks
   * every scrollable ancestor and would drag the page itself.
   */
  React.useLayoutEffect(() => {
    const c = scrollerRef.current;
    const node = tabRefs.current.get(activeView);
    if (c && node) {
      const left = node.offsetLeft;
      const right = left + node.offsetWidth;
      if (left < c.scrollLeft) c.scrollLeft = left - 8;
      else if (right > c.scrollLeft + c.clientWidth) c.scrollLeft = right - c.clientWidth + 8;
    }
    recompute();
  }, [activeView, visibleViews]);

  React.useEffect(() => {
    function onResize() { recompute(); }
    window.addEventListener("resize", onResize);
    const c = scrollerRef.current;
    if (c) c.addEventListener("scroll", recompute, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      if (c) c.removeEventListener("scroll", recompute);
    };
  }, []);

  return (
    /*
     * THE FADES LIVE OUTSIDE THE SCROLLER, THE BORDER WITH THEM.
     *
     * An overlay inside an overflow-x-auto element scrolls away with the
     * content it is supposed to be masking. So the wrapper holds the fades and
     * the bottom rule, and only the tabs scroll. The scrollbar itself is
     * hidden: a visible one on a phone is a desktop widget rendered at the
     * wrong size, and the fade is the affordance that replaces it. The event
     * page's twin.
     */
    <div className="relative -mx-1 mb-6 border-b border-black/[.08]">
      <div
        ref={scrollerRef}
        className="relative flex items-center gap-[22px] overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {shown.map((s) => {
          const active = s.key === activeView;
          return (
            <button
              key={s.key}
              ref={(el) => { tabRefs.current.set(s.key, el); }}
              onClick={() => onViewChange(s.key)}
              aria-current={active ? "page" : undefined}
              /*
               * The event manage page's tab strip (event-management-ui
               * SectionsNav): underline tabs, grey text, the current tab in ink
               * with a 2px ink underline on the strip's hairline; 44px tall at
               * every width.
               */
              className={`relative inline-flex min-h-11 items-center px-0 text-[14px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? "text-[color:var(--mg-ink,#151515)] shadow-[inset_0_-2px_0_var(--mg-ink,#151515)]"
                  : "text-black/[.44] hover:text-[color:var(--mg-ink,#151515)]"
              }`}
            >
              {getProductT("marketplaceUi.productUi")(`productSectionsNav.${s.key}`)}
            </button>
          );
        })}
      </div>

      {/*
        * The fades. Present only while there is something behind that edge,
        * which is what makes them an indicator rather than decoration -- a
        * strip that fits shows neither, so a desktop never sees them.
        *
        * They sit above the rule (bottom-px) so the border reads as one
        * unbroken line under them.
        *
        * The colour is the PAGE's, not white. The community app themes its
        * background per community (lib/theme.ts sets --bg-color from the
        * community's own bgColor), so a hardcoded white fade paints a white
        * smear over a branded page. The admin app sets no such variable and
        * takes the #fff fallback, which is what it was already.
        */}
      <span
        aria-hidden
        className={`pointer-events-none absolute left-0 top-0 bottom-px w-8 bg-gradient-to-r from-[var(--bg-color,#fff)] to-transparent transition-opacity duration-200 motion-reduce:transition-none ${edges.left ? "opacity-100" : "opacity-0"}`}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute right-0 top-0 bottom-px w-8 bg-gradient-to-l from-[var(--bg-color,#fff)] to-transparent transition-opacity duration-200 motion-reduce:transition-none ${edges.right ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}

/** The tab order, for tests that assert it without rendering the strip. */
export const SECTION_KEYS: ProductViewKey[] = SECTIONS.map((s) => s.key);
