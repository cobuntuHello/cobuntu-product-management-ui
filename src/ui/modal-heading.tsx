"use client";

import * as React from "react";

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
  className = "",
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <ModalIconWell>{icon}</ModalIconWell>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold leading-snug text-zinc-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[12.5px] leading-snug text-zinc-500">{subtitle}</p>}
      </div>
    </div>
  );
}
