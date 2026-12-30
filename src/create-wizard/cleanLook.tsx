import * as React from "react";

/**
 * The product creation wizard's clean look (T-528, 17 Dec 2026), ported from the event wizard's (T-527).
 *
 * The wizard's chrome comes from management-ui-shared's `cw2` set: thick
 * bottom borders, hover bounce, a tilted badge with twinkling stars, a fat
 * progress bar with a riding knob, a brand-tinted wash. Courses
 * still use it as it is until they are redone. This overrides it for the wizards that opt in, from here, so the
 * shared package does not change under the others: every rule is scoped to
 * `.cw2-clean`, which the product wizard puts on its own root AND on `<body>`
 * while it is mounted (the app mounts windows on `<body>`, outside the root).
 *
 * ── The rules it follows ────────────────────────────────────────────────────
 *
 *  - Depth, not colour. Cards, rows and windows lift off the page with a soft
 *    layered shadow and an inner top highlight. Every shade is a grey or ink,
 *    never the community's brand colour: the wizard is white label, so nothing
 *    here may depend on, or fight, a brand.
 *  - The page is white. The warm wash and the drifting aura are gone.
 *  - Nothing bounces, tilts or twinkles. The step still moves to the next with
 *    a short, plain fade.
 *  - A picked choice is shown by a thicker border and a check.
 *  - Main buttons, switches, the progress bar and what is picked wear the
 *    community's colour (--mg-fill, --mg-accent, --mg-edge). Where nobody sets
 *    those names, the admin app, they are ink. Icons stay neutral.
 *
 * `!important` is used on purpose: the shared rules are written with the same
 * or higher specificity and some set inline styles. Scoping to `.cw2-clean`
 * keeps the blast radius to this wizard.
 */
const INK = "var(--text-color,#18181b)";
const RAISED = "0 1px 0 color-mix(in srgb,var(--bg-color,#fff) 70%,var(--mg-paper,#fff)) inset,0 1px 2px rgba(24,24,27,.07),0 6px 14px -6px rgba(24,24,27,.14)";
const RAISED_HOVER = "0 1px 0 color-mix(in srgb,var(--bg-color,#fff) 70%,var(--mg-paper,#fff)) inset,0 2px 4px rgba(24,24,27,.09),0 10px 20px -8px rgba(24,24,27,.20)";
const SURFACE = "linear-gradient(180deg,var(--bg-color,#fff) 0%,color-mix(in srgb,var(--text-color,#18181b) 3.5%,var(--bg-color,#fff)) 100%)";
const HAIR = "1px solid color-mix(in srgb,var(--text-color,#18181b) 11%,transparent)";

export const CLEAN_LOOK_CSS = `
.cw2-clean{--primary-btn-bg:var(--mg-fill,var(--text-color,#18181b));--brand-contrast:var(--mg-on-fill,var(--bg-color,#fff));--cw2-accent:${INK};--cw2-edge:${INK};--cw2-wash:color-mix(in srgb,var(--text-color,#18181b) 3.5%,var(--bg-color,#fff));--cw2-line:color-mix(in srgb,var(--mg-ink,#18181b) 10%,transparent)}

/* Page: white, no wash, no drifting aura */
.cw2-clean .cw2-shell{background:var(--bg-color,#fff)!important}
.cw2-clean .cw2-shell::before{display:none!important}

/* Rows, cards and picks: hairline + raised, never a thick bottom edge or a bounce */
.cw2-clean .cw2 .cw2-row,.cw2-clean .cw2 .cw2-card,.cw2-clean .cw2 .cw2-pick,.cw2-clean .cw2 .cw2-don .group{
  background:${SURFACE}!important;border:${HAIR}!important;border-bottom-width:1px!important;border-radius:14px!important;
  box-shadow:${RAISED}!important;transform:none!important;transition:box-shadow .15s ease,border-color .15s ease!important}
.cw2-clean .cw2 .cw2-row:hover,.cw2-clean .cw2 .cw2-card[data-interactive]:hover,.cw2-clean .cw2 .cw2-pick:hover:not(:disabled),.cw2-clean .cw2 .cw2-don .group:hover{
  border-color:color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)!important;box-shadow:${RAISED_HOVER}!important;transform:none!important}
.cw2-clean .cw2 .cw2-row:active{transform:none!important;box-shadow:0 1px 2px rgba(24,24,27,.10) inset!important}
.cw2-clean .cw2 .cw2-pick[aria-checked=true],.cw2-clean .cw2 .cw2-pick[aria-pressed=true]{border:2px solid var(--mg-edge,${INK})!important;background:var(--bg-color,#fff)!important}
.cw2-clean .cw2 .cw2-row .cw2-t b{font-weight:600}

/* Existing form rows (EventForm's own cards) get the same lift */
.cw2-clean .cw2-form .rounded-2xl.bg-zinc-50{background:${SURFACE}!important;border:${HAIR}!important;box-shadow:${RAISED}!important}
.cw2-clean .cw2-form button.rounded-2xl.bg-zinc-50:hover,.cw2-clean .cw2-form [role=button].rounded-2xl.bg-zinc-50:hover{border-color:color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)!important;box-shadow:${RAISED_HOVER}!important}

/* Icon wells: embossed neutral discs, no tint, no wobble */
.cw2-clean .cw2 .cw2-bub,.cw2-clean .cw2 .cw2-pick .cw2-bub,.cw2-clean .cw2 .cw2-don .group>div:first-child{
  background:linear-gradient(180deg,var(--bg-color,#fff),color-mix(in srgb,var(--text-color,#18181b) 6%,var(--bg-color,#fff)))!important;color:color-mix(in srgb,var(--text-color,#18181b) 70%,var(--bg-color,#fff))!important;border-radius:999px!important;
  box-shadow:0 1px 0 var(--mg-shine,#fff) inset,0 0 0 1px rgba(24,24,27,.08),0 1px 2px rgba(24,24,27,.10)!important;transform:none!important}
.cw2-clean .cw2 .cw2-row:hover .cw2-bub,.cw2-clean .cw2 .cw2-pick:hover .cw2-bub{transform:none!important}
.cw2-clean .cw2-form .emui-ib-ico,.cw2-clean .cw2-form .emui-tip-ico{box-shadow:0 0 0 1px rgba(24,24,27,.06)!important}


/* ProductForm's own detail rows (description, tags, category, CTA, access rows) are plain
   rounded-[14px] white buttons, not cw2 rows: they get the same lift. The check disc in
   them reads --brand-color. */
.cw2-clean{--brand-color:var(--mg-accent,var(--mg-ink,#18181b));--brand-on:var(--mg-on-accent,var(--mg-on-ink,#fff));--brand-text:var(--mg-ink,#18181b)}
.cw2-clean .cw2-form button[class*="rounded-[14px]"][class*="bg-white"]{
  background:${SURFACE}!important;border:${HAIR}!important;box-shadow:${RAISED}!important;transition:box-shadow .15s ease,border-color .15s ease!important}
.cw2-clean .cw2-form button[class*="rounded-[14px]"][class*="bg-white"]:hover{border-color:color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)!important;box-shadow:${RAISED_HOVER}!important}

/* No "New" badges anywhere */
.cw2-clean .cw2 .cw2-new{display:none!important}

/* Toggle: the community's colour when on, a plain knob with a small shadow, a short slide */
.cw2-clean .cw2 .cw2-tog{background:color-mix(in srgb,var(--text-color,#18181b) 20%,var(--bg-color,#fff))!important;box-shadow:0 1px 2px rgba(24,24,27,.12) inset}
.cw2-clean .cw2 .cw2-tog::after{box-shadow:0 1px 2px rgba(24,24,27,.28);transition:left .18s ease!important}
/* The knob follows the fill: on a pale brand, or on ink that is white, a white knob would vanish. */
.cw2-clean .cw2 .cw2-tog[data-on=true]::after,.cw2-clean [role=switch][data-state=checked]>span{background-color:var(--mg-on-accent,var(--mg-on-ink,#fff))!important}
.cw2-clean .cw2 .cw2-tog[data-on=true],.cw2-clean .cw2 .cw2-row[role=switch]>.cw2-tog[data-on=true]{background:var(--mg-accent,var(--text-color,#18181b))!important}

/* Add ticket: a quiet dashed box */
.cw2-clean .cw2 .cw2-add{border:1px dashed color-mix(in srgb,var(--mg-ink,#18181b) 22%,transparent)!important;border-radius:14px!important;background:color-mix(in srgb,var(--bg-color,#fff) 70%,transparent)!important;color:color-mix(in srgb,var(--text-color,#18181b) 78%,var(--bg-color,#fff))!important}
.cw2-clean .cw2 .cw2-add:hover{border-color:color-mix(in srgb,var(--mg-ink,#18181b) 40%,transparent)!important;background:var(--bg-color,#fff)!important;color:var(--text-color,#18181b)!important}

/* Step title: no tilted badge, no stars */
.cw2-clean .cw2 .cw2-badge{background:linear-gradient(180deg,var(--bg-color,#fff),color-mix(in srgb,var(--text-color,#18181b) 6%,var(--bg-color,#fff)))!important;color:color-mix(in srgb,var(--text-color,#18181b) 85%,var(--bg-color,#fff))!important;border-radius:14px!important;transform:none!important;animation:none!important;
  box-shadow:0 1px 0 var(--mg-shine,#fff) inset,0 0 0 1px rgba(24,24,27,.08),0 2px 6px rgba(24,24,27,.10)!important}
.cw2-clean .cw2 .cw2-badge .cw2-twinkle{display:none!important}
.cw2-clean .cw2 h2{font-weight:600}

/* Progress: a thin track, a plain fill, no riding knob, no shine */
.cw2-clean .cw2 [role=progressbar]{height:6px!important;background:rgba(24,24,27,.08)!important;box-shadow:none!important;margin-top:12px!important}
.cw2-clean .cw2 [role=progressbar]>div{background:var(--mg-accent,var(--text-color,#18181b))!important;transition:width .3s ease!important;animation:none!important}
.cw2-clean .cw2 [role=progressbar]>div>span{display:none!important}
.cw2-clean .cw2 [role=progressbar]>span[aria-hidden]{display:none!important}
.cw2-clean .cw2 .cw2-shine::after{display:none!important}
.cw2-clean .cw2 [role=progressbar]+*{margin-top:0}

/* Motion: a short plain fade between steps, nothing springs */
.cw2-clean .cw2-stage.cw2-go>*,.cw2-clean .cw2-stage.cw2-go .cw2-rows>*{animation:cw2-clean-fade .22s ease both!important;animation-delay:0s!important}
@keyframes cw2-clean-fade{from{opacity:0}to{opacity:1}}

/* Windows: a calm raised sheet */
.cw2-clean .cw2-window{border-radius:16px!important;box-shadow:0 0 0 1px rgba(24,24,27,.06),0 24px 60px -12px rgba(24,24,27,.30)!important;padding:24px!important}
.cw2-clean .cw2-window [data-slot=dialog-footer],.cw2-clean .cw2-window footer{margin:20px -24px -24px!important;padding:16px 24px!important;border-radius:0 0 16px 16px!important}
.cw2-clean .cw2-window h2{font-size:20px!important;font-weight:600!important}
.cw2-clean .cw2-shell input:not([type=checkbox]):not([type=radio]):not([role=switch]):not([type=range]),.cw2-clean .cw2-shell textarea,.cw2-clean .cw2-shell select,
.cw2-clean .cw2-window input:not([type=checkbox]):not([type=radio]):not([role=switch]):not([type=range]),.cw2-clean .cw2-window textarea,.cw2-clean .cw2-window select{
  border:1px solid color-mix(in srgb,var(--mg-ink,#18181b) 16%,transparent)!important;border-radius:10px!important}
.cw2-clean .cw2-shell input:focus,.cw2-clean .cw2-shell textarea:focus,.cw2-clean .cw2-shell select:focus,.cw2-clean .cw2-window input:focus,.cw2-clean .cw2-window textarea:focus,.cw2-clean .cw2-window select:focus{
  border-color:var(--text-color,#18181b)!important;box-shadow:0 0 0 3px rgba(24,24,27,.08)!important}
.cw2-clean .cw2-shell .rounded-xl.border,.cw2-clean .cw2-shell .rounded-2xl.border,.cw2-clean .cw2-window .rounded-xl.border,.cw2-clean .cw2-window .rounded-2xl.border,
.cw2-clean .cw2-shell .rounded-2xl.bg-zinc-50,.cw2-clean .cw2-shell .rounded-xl.bg-zinc-50{border:${HAIR}!important;border-bottom-width:1px!important;border-radius:14px!important;box-shadow:${RAISED}!important}
.cw2-clean .cw2-window .flex.flex-wrap>button:not([data-slot]),.cw2-clean .cw2-shell .flex.flex-wrap>button.border{border:${HAIR}!important;border-bottom-width:1px!important;box-shadow:${RAISED}!important;transform:none!important}
.cw2-clean .cw2-window .flex.flex-wrap>button[aria-pressed=true],.cw2-clean .cw2-window .flex.flex-wrap>button[aria-checked=true],.cw2-clean .cw2-window .flex.flex-wrap>button[data-state=on]{border:2px solid var(--mg-edge,var(--text-color,#18181b))!important;background:var(--bg-color,#fff)!important}
.cw2-clean .cw2-window label.uppercase,.cw2-clean .cw2-shell label.uppercase{color:color-mix(in srgb,var(--text-color,#18181b) 70%,var(--bg-color,#fff))!important}

/* Buttons: the secondary is a lifted white button, the primary has a soft top highlight */
.cw2-clean button[type=button].cursor-pointer.font-semibold{box-shadow:0 1px 0 var(--mg-shine,rgba(255,255,255,.18)) inset,0 2px 4px rgba(24,24,27,.22),0 8px 16px -8px rgba(24,24,27,.4)}

@media (prefers-reduced-motion:reduce){.cw2-clean *,.cw2-clean *::before,.cw2-clean *::after{animation:none!important;transition:none!important}}
`;

/**
 * Mount point for a host page: renders the stylesheet and, because the apps mount windows on
 * <body> (outside the page's root), switches the look on there for as long as the page is
 * mounted. The host still puts `cw2-clean` on its own root element.
 */
export function CleanLook(): React.ReactElement {
  React.useEffect(() => {
    document.body.classList.add("cw2-clean");
    return () => document.body.classList.remove("cw2-clean");
  }, []);
  return <style dangerouslySetInnerHTML={{ __html: CLEAN_LOOK_CSS }} />;
}
