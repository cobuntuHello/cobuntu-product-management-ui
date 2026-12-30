"use client";

import * as React from "react";
import { ModalShell, V2WindowProvider, WizardMotionStyles } from "@cobuntu/management-ui-shared";
import { ACTION_TONES, ActionIcon, type ActionTone } from "../page/sections/actionTones";

/**
 * A copy of event-management-ui's ActionDialog (classes prefixed pmui-), so a
 * product's and a course's Share and Delete open the same window the event
 * manage page's do. Keep in step with it.
 *
 * The window every quick action opens.
 *
 * It is the creation wizard's v2 window (the shared ModalShell inside a
 * V2WindowProvider), so the manage page's dialogs look like the wizard's: the
 * tilted badge, the big title, the white footer bar. The badge takes the
 * colour of the tile that opened it (actionTones), so the dialog visibly
 * belongs to its button.
 *
 * On a phone (<640px) the window becomes a bottom sheet with full-width,
 * stacked buttons, the primary one nearest the thumb.
 */
export interface ActionDialogProps {
  tone: ActionTone;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  /** The buttons. Wrap them in <DialogButtons>. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

export function ActionDialog({ tone, title, subtitle, onClose, footer, children }: ActionDialogProps) {
  return (
    <V2WindowProvider>
      <WizardMotionStyles />
      <style>{ACTION_DIALOG_CSS}</style>
      <ModalShell
        onClose={onClose}
        title={title}
        subtitle={subtitle}
        icon={<ActionIcon tone={tone} size={26} />}
        footer={footer}
        width="w-full sm:w-[480px]"
        maxHeight="90vh"
        className={`pmui-act pmui-act-${tone} pmui-sheet`}
      >
        {children}
      </ModalShell>
    </V2WindowProvider>
  );
}

/** The footer row: secondary first, primary last (on a phone: primary on top). */
export function DialogButtons({ children }: { children: React.ReactNode }) {
  return <div className="pmui-foot">{children}</div>;
}

type ButtonVariant = "secondary" | "primary" | "warn" | "danger";

export function DialogButton({
  variant = "secondary",
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  const v = { secondary: "pmui-btn-s", primary: "pmui-btn-p", warn: "pmui-btn-warn", danger: "pmui-btn-danger" }[variant];
  return <button type="button" {...rest} className={["pmui-btn", v, className].filter(Boolean).join(" ")} />;
}

/** A tinted callout: an icon square and a bold line over a plain one. */
export function DialogNote({
  tone,
  icon,
  title,
  children,
}: {
  tone: "amber" | "red" | "green" | "neutral";
  icon: React.ReactNode;
  title: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className={`pmui-note pmui-note-${tone}`}>
      <span className="pmui-note-ico" aria-hidden="true">{icon}</span>
      <div className="min-w-0">
        <p className="pmui-note-t">{title}</p>
        {children ? <p className="pmui-note-b">{children}</p> : null}
      </div>
    </div>
  );
}

/** Small sentence-case section label, as in the wizard. */
export function DialogSection({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="pmui-sec">
      <h3 className="pmui-lbl">{label}</h3>
      {children}
    </section>
  );
}

const toneRules = (Object.keys(ACTION_TONES) as ActionTone[])
  .map((k) => `.pmui-act-${k}{--pw-c:${ACTION_TONES[k].fg};--pw-cd:${ACTION_TONES[k].edge};--pw-cl:${ACTION_TONES[k].bg}}`)
  .join("\n");

export const ACTION_DIALOG_CSS = `${toneRules}
.pmui-foot{display:flex;justify-content:flex-end;align-items:center;gap:10px}
.pmui-btn{font:inherit;font-size:14.5px;font-weight:500;line-height:1;height:46px;padding:0 20px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;border:0;white-space:nowrap;box-sizing:border-box;transition:background-color .15s ease,filter .15s ease}
.pmui-btn-s{background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent);color:var(--mg-ink,#151515)}
.pmui-btn-s:hover:not(:disabled){background:color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.pmui-btn-p{background:var(--primary-btn-bg,var(--brand-color,#cc8450));color:var(--brand-contrast,#fff)}
.pmui-btn-warn{background:#b45309;color:#fff}
.pmui-btn-danger{background:#c0392b;color:#fff}
.pmui-btn-p:hover:not(:disabled),.pmui-btn-warn:hover:not(:disabled),.pmui-btn-danger:hover:not(:disabled){filter:brightness(.94)}
.pmui-btn:disabled{opacity:.4;cursor:not-allowed}
.pmui-btn:focus-visible{outline:2px solid var(--brand-color,#cc8450);outline-offset:2px}
.pmui-sec+.pmui-sec,.pmui-sec+.pmui-note,.pmui-note+.pmui-sec{margin-top:22px}
.pmui-lbl{margin:0 0 10px;font-size:12.5px;font-weight:500;color:color-mix(in srgb,var(--mg-ink,#151515) 44%,transparent)}
.pmui-note{display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border-radius:12px;font-size:13.5px;line-height:1.5}
.pmui-note+.pmui-note{margin-top:10px}
.pmui-note-ico{width:32px;height:32px;border-radius:999px;background:var(--mg-paper,#fff);display:flex;align-items:center;justify-content:center;flex:none}
.pmui-note-t{margin:0;font-size:14px;font-weight:600}
.pmui-note-b{margin:2px 0 0}
.pmui-note-amber{background:var(--mg-warn-wash,#fdf3e4);color:var(--mg-warn,#5c2d0c)}.pmui-note-amber .pmui-note-ico{color:var(--mg-warn,#b45309)}
.pmui-note-red{background:var(--mg-danger-wash,#fdecea);color:var(--mg-danger,#6e1710)}.pmui-note-red .pmui-note-ico{color:var(--mg-danger,#b42318)}
.pmui-note-green{background:var(--mg-ok-wash,#e8f6ee);color:var(--mg-ok,#14532d)}.pmui-note-green .pmui-note-ico{color:var(--mg-ok,#1a7f45)}
.pmui-note-neutral{background:color-mix(in srgb,var(--mg-ink,#151515) 4%,transparent);color:var(--mg-ink2,#3f3f46)}.pmui-note-neutral .pmui-note-ico{color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
.pmui-rows{border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);border-radius:14px;background:var(--mg-paper,#fff);overflow:hidden}
.pmui-rows>*+*{border-top:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)}
.pmui-row{display:flex;align-items:center;gap:12px;min-height:60px;padding:0 14px}
.pmui-av{width:36px;height:36px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px;flex:none;background:color-mix(in srgb,var(--mg-ink,#151515) 6%,transparent);color:color-mix(in srgb,var(--mg-ink,#151515) 64%,transparent)}
.pmui-pill{display:inline-flex;align-items:center;min-height:24px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
.pmui-opt{display:flex;gap:12px;align-items:flex-start;width:100%;box-sizing:border-box;text-align:left;font:inherit;color:var(--mg-ink,#18181b);padding:14px 16px;background:var(--mg-paper,#fff);border:1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent);border-radius:14px;cursor:pointer;transition:border-color .15s ease,box-shadow .15s ease}
.pmui-opt:hover{border-color:color-mix(in srgb,var(--mg-ink,#151515) 20%,transparent)}
.pmui-opt[aria-checked=true]{border-color:var(--brand-color,#cc8450);box-shadow:inset 0 0 0 1px var(--brand-color,#cc8450)}
.pmui-opt+.pmui-opt{margin-top:10px}
.pmui-dot{margin-top:2px;width:18px;height:18px;border-radius:999px;border:2px solid var(--mg-line,#d4d4d8);flex:none;display:flex;align-items:center;justify-content:center}
.pmui-opt[aria-checked=true] .pmui-dot{border-color:var(--brand-color,#cc8450)}
.pmui-opt[aria-checked=true] .pmui-dot::after{content:"";width:8px;height:8px;border-radius:999px;background:var(--brand-color,#cc8450)}
@keyframes pmuiSheetUp{from{transform:translateY(40px);opacity:.4}}
@media (max-width:639px){
  [data-testid=modal-backdrop]:has(>.pmui-sheet){align-items:flex-end;padding:0}
  .pmui-sheet{width:100%!important;max-height:92vh!important;border-radius:16px 16px 0 0!important;animation:pmuiSheetUp .25s ease-out}
  .pmui-sheet>footer{border-radius:0!important;padding-bottom:max(16px,env(safe-area-inset-bottom))!important}
  .pmui-foot{flex-direction:column-reverse;align-items:stretch}
  .pmui-foot .pmui-btn{width:100%}
}
@media (prefers-reduced-motion:reduce){.pmui-sheet{animation:none}.pmui-btn{transition:none}}
`;
