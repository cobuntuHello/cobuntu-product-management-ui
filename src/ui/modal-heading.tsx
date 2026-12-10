"use client";

import * as React from "react";
import { X } from "lucide-react";
import { useSharedT } from "@cobuntu/management-ui-shared";

/**
 * The two footer buttons every window uses (same as management-ui-shared's
 * MODAL_BUTTON_*): right-aligned, the same height, never stretched. The
 * secondary (Cancel / Close) is a MUTED FILL, never a ghost word: next to a
 * solid button a bare word reads as a link. The primary is the brand colour.
 */
export const MODAL_BUTTON_SECONDARY =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-button,10px)] px-4 text-[13px] font-medium cursor-pointer transition-[filter,opacity] hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed";
export const MODAL_BUTTON_SECONDARY_STYLE: React.CSSProperties = {
  background: "color-mix(in srgb, var(--text-color, #18181b) 7%, transparent)",
  color: "var(--text-color, #18181b)",
};
export const MODAL_BUTTON_PRIMARY =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-button,10px)] px-5 text-[13px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed";
export const MODAL_BUTTON_PRIMARY_STYLE: React.CSSProperties = {
  background: "var(--brand-color, #18181b)",
};

/** The X every window has at its top right: a 32px chip on a muted fill. */
export function ModalCloseButton({ onClose, className = "" }: { onClose: () => void; className?: string }) {
  const tChrome = useSharedT("shared.managementUi.modalChrome");
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={tChrome("close")}
      className={`-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full cursor-pointer transition-colors ${className}`}
      style={{
        color: "color-mix(in srgb, var(--text-color, #18181b) 55%, transparent)",
        background: "color-mix(in srgb, var(--text-color, #18181b) 6%, transparent)",
      }}
    >
      <X className="h-4 w-4" />
    </button>
  );
}

/**
 * The grey icon well every window header leads with (refined look): a 40px
 * circle in a soft grey with the glyph in the secondary ink. Calm, not a
 * badge: no brand tint, no tilt. Mixed from currentColor so it reads the same
 * on white and on a dark community theme. Same well as management-ui-shared's
 * ModalIconWell, kept local so the edit modals' own headers can use it.
 */
export function ModalIconWell({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      aria-hidden
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full [&_svg]:h-5 [&_svg]:w-5 ${className}`}
      style={{ color: "color-mix(in srgb, currentColor 64%, transparent)", background: "color-mix(in srgb, currentColor 10%, transparent)" }}
    >
      {children}
    </span>
  );
}

/** A window's heading: the icon well, then the title over an optional line. */
export function ModalHeading({
  icon,
  title,
  subtitle,
  onClose,
  className = "",
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Draws the X at the top right; every window passes it. */
  onClose?: () => void;
  className?: string;
}) {
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <ModalIconWell>{icon}</ModalIconWell>
      <div className="min-w-0 flex-1 self-center">
        <h3 className="text-[15px] font-semibold leading-snug text-zinc-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[12.5px] leading-snug text-zinc-500">{subtitle}</p>}
      </div>
      {onClose && <ModalCloseButton onClose={onClose} />}
    </div>
  );
}
