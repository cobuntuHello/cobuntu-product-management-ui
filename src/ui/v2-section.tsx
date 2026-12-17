"use client";

import * as React from "react";

/**
 * A section of the wizard's pricing step: a real heading, one line saying what
 * the section is for, and room above it. The small grey uppercase labels this
 * replaces read as captions, so a section's start was easy to miss and the
 * rows beneath looked like one long list.
 */
export function V2Section({ title, sub, first, children }: { title: string; sub?: string; first?: boolean; children: React.ReactNode }) {
  return (
    <section className={first ? "mt-7" : "mt-10"} data-testid={`v2-section-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
      <h3 className="text-[15px] font-semibold leading-tight text-zinc-900">{title}</h3>
      {sub ? <p className="mt-1 text-[13px] leading-snug text-zinc-500">{sub}</p> : null}
      <div className="cw2-rows mt-3.5 flex flex-col gap-2.5">{children}</div>
    </section>
  );
}
