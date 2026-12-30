"use client";

import * as React from "react";
import { X } from "lucide-react";

import { useProductT } from "../i18n/productCopy";
/**
 * Decorative step banner for the create wizard (feat/wizard-presets-and-banners).
 *
 * Purely decorative — it carries no input of its own, it sits ABOVE the real
 * field/section it introduces. This package had no banner primitive at all
 * (the closest analogue, @cobuntu/event-management-ui's FormNoticeBanner, is
 * an amber warning strip, not a lead-in panel), so this is a small local
 * component rather than a cross-package dependency pulled in for one visual.
 */
export function WizardStepBanner({
  icon,
  title,
  subtitle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  /*
   * Refined look (manage pages + wizards): a neutral lead-in, not a brand-tinted
   * panel. The brand color is kept for on/picked states and primary buttons
   * only, so the banner is a soft grey fill with a grey icon well and ink text.
   */
  return (
    <div
      className="flex items-start gap-3 rounded-[14px] px-4 py-3.5"
      style={{ background: "color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent)" }}
    >
      <span
        className="flex items-center justify-center w-9 h-9 rounded-full shrink-0"
        style={{ background: "color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent)", color: "color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)" }}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[14px] font-semibold leading-snug text-[color:var(--mg-ink,#151515)]">{title}</p>
        <p className="text-[12.5px] mt-0.5 leading-snug" style={{ color: "color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)" }}>{subtitle}</p>
      </div>
    </div>
  );
}

/**
 * Dismissible tip strip ("Good to know…") for the bottom of a wizard step.
 *
 * Dismiss state is LOCAL (useState in the parent), not persisted — this
 * package has no existing persisted-dismiss pattern to hook into (checked:
 * no localStorage/db flag for any other notice here), and building one for a
 * single low-stakes tip would be a bigger change than the tip itself. The
 * tradeoff: the tip reappears on next mount (reopening the wizard, a page
 * refresh). Acceptable for a "by the way" note; revisit if sellers complain
 * about it coming back.
 *
 * Swipe-to-dismiss mirrors @cobuntu/management-ui-shared's ActionModalShell
 * (its drag-down-to-dismiss tracking), adapted from a modal card to an inline
 * strip: same drag arithmetic and the same 80px release threshold. Touch
 * (mobile) and pointer (desktop mouse-drag) events run the SAME drag/release
 * logic in parallel — kept as two handler sets rather than unifying on
 * Pointer Events alone because some mobile browsers still fire touch events
 * ahead of/instead of pointer events on older WebViews; duplicating the three
 * small handlers was cheaper than chasing that compat matrix.
 *
 * Dismissal (X button OR a successful swipe) plays a short close transition
 * (opacity + max-height collapse) before calling the parent's onDismiss,
 * instead of unmounting instantly — local "closing" state drives it, with a
 * setTimeout matching the transition duration to fire onDismiss once the
 * animation finishes. prefers-reduced-motion skips straight to onDismiss.
 */
const CLOSE_TRANSITION_MS = 180;

export function DismissibleTipBanner({
  title: titleProp,
  body,
  onDismiss,
}: {
  title?: string;
  body: string;
  onDismiss: () => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const title = titleProp ?? tp("wizardBanners.goodToKnow");
  const dragStartY = React.useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = React.useState(0);
  const [isClosing, setIsClosing] = React.useState(false);
  const SWIPE_DISMISS_PX = 80;

  function prefersReducedMotion() {
    return typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  }

  function close() {
    if (isClosing) return;
    if (prefersReducedMotion()) {
      onDismiss();
      return;
    }
    setIsClosing(true);
    setTimeout(onDismiss, CLOSE_TRANSITION_MS);
  }

  function dragStart(clientY: number) {
    dragStartY.current = clientY;
  }
  function dragMove(clientY: number) {
    if (dragStartY.current === null) return;
    const delta = clientY - dragStartY.current;
    if (delta > 0) setDragOffsetY(delta);
  }
  function dragEnd() {
    if (dragOffsetY > SWIPE_DISMISS_PX) close();
    setDragOffsetY(0);
    dragStartY.current = null;
  }

  function onTouchStart(e: React.TouchEvent) {
    dragStart(e.touches[0]?.clientY ?? 0);
  }
  function onTouchMove(e: React.TouchEvent) {
    dragMove(e.touches[0]?.clientY ?? 0);
  }
  function onTouchEnd() {
    dragEnd();
  }

  // Mouse-drag on desktop — pointer events so it also covers pen/touch
  // pointers without clashing with the dedicated touch handlers above.
  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "touch") return; // the touch handlers own this
    dragStart(e.clientY);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (e.pointerType === "touch") return;
    dragMove(e.clientY);
  }
  function onPointerUp(e: React.PointerEvent) {
    if (e.pointerType === "touch") return;
    dragEnd();
  }

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      style={{
        ...(dragOffsetY > 0
          ? { transform: `translateY(${dragOffsetY}px)`, opacity: Math.max(1 - dragOffsetY / 200, 0.4) }
          : undefined),
        ...(isClosing ? { opacity: 0, maxHeight: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0, overflow: "hidden" } : undefined),
      }}
      className={`relative flex items-start gap-3 rounded-[14px] bg-black/[.04] px-4 py-3.5 transition-[transform,opacity,max-height,padding,margin] duration-150 ${isClosing ? "" : "cursor-grab"}`}
    >
      {/* Refined look: neutral grey fill + grey icon well, ink title. */}
      <span className="flex items-center justify-center w-7 h-7 rounded-full bg-black/[.06] text-black/[.64] shrink-0 mt-0.5">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="11" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-[color:var(--mg-ink,#151515)]">{title}</p>
        <p className="text-[12px] text-black/[.64] mt-0.5 leading-relaxed">{body}</p>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label={tp("wizardBanners.dismiss")}
        className="w-7 h-7 rounded-full bg-black/[.06] hover:bg-black/[.1] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
      >
        <X className="h-3.5 w-3.5 text-black/[.64]" />
      </button>
    </div>
  );
}
