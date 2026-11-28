"use client";

import * as React from "react";

/**
 * The pieces the manage-tab tables share (Buyers, Collaborators, Activity).
 *
 * The manage-tabs redesign (approved boards: Buyers, Hosts, Attendees) puts
 * every people list in the same card: the page's own background, a hairline
 * border, radius 16, a quiet uppercase column header, and rows that are whole
 * buttons with a hover tint. Written once here so the three tabs cannot drift
 * apart the way the old ones did.
 *
 * ── Why colours are theme variables, never Tailwind's white or zinc ─────────
 *
 * The community app re-maps `bg-white` to its grey "card" colour, which is why
 * the old tables read as grey slabs on a branded page. Cards here take
 * `--bg-color` explicitly and borders are a whisper of `--text-color`, so the
 * same markup reads right on a light page, a dark page and the admin app (which
 * sets no variables and gets the neutral fallbacks).
 */

export const TOKENS = {
  text: "var(--text-color, #18181b)",
  bg: "var(--bg-color, #fff)",
  brand: "var(--brand-color, #18181b)",
  muted: "color-mix(in srgb, var(--text-color, #18181b) 60%, transparent)",
  faint: "color-mix(in srgb, var(--text-color, #18181b) 38%, transparent)",
  hairline: "color-mix(in srgb, var(--text-color, #18181b) 9%, transparent)",
  rule: "color-mix(in srgb, var(--text-color, #18181b) 6%, transparent)",
  headBg: "color-mix(in srgb, var(--text-color, #18181b) 2.5%, var(--bg-color, #fff))",
  danger: "#b42318",
} as const;

/*
 * Buttons as class strings rather than inline styles, because ExportMenu (from
 * the shared package) only takes a className, and an Export button that looks
 * different from the Add people beside it is the drift this file exists to
 * stop. 44px tall on a phone (a thumb), 40px from md up (the approved board).
 */
const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 h-11 md:h-10 px-4 text-[13.5px] whitespace-nowrap cursor-pointer transition-colors rounded-[var(--button-radius,999px)] disabled:cursor-not-allowed disabled:opacity-50";

export const OUTLINE_BUTTON = `${BUTTON_BASE} font-medium border border-[color-mix(in_srgb,var(--text-color,#18181b)_14%,transparent)] bg-[var(--bg-color,#fff)] text-[color:var(--text-color,#18181b)] hover:bg-[color-mix(in_srgb,var(--text-color,#18181b)_4%,var(--bg-color,#fff))]`;

export const PRIMARY_BUTTON = `${BUTTON_BASE} px-5 font-semibold border border-transparent bg-[var(--brand-color,#18181b)] text-[color:var(--brand-contrast,#fff)] hover:opacity-90`;

/*
 * The in-row size (Send again, Remove on a gift row). Its own base rather than
 * the big one with overrides: two height classes on one element are decided by
 * stylesheet order, not by which was written last. Still 44px on a phone.
 */
const SMALL_BASE =
  "inline-flex items-center justify-center gap-1.5 h-11 md:h-8 px-3 text-[12.5px] whitespace-nowrap cursor-pointer transition-colors rounded-[var(--button-radius,999px)] disabled:cursor-not-allowed disabled:opacity-50";

export const OUTLINE_BUTTON_SMALL = `${SMALL_BASE} font-medium border border-[color-mix(in_srgb,var(--text-color,#18181b)_14%,transparent)] bg-[var(--bg-color,#fff)] text-[color:var(--text-color,#18181b)] hover:bg-[color-mix(in_srgb,var(--text-color,#18181b)_4%,var(--bg-color,#fff))]`;

export const PRIMARY_BUTTON_SMALL = `${SMALL_BASE} font-semibold border border-transparent bg-[var(--brand-color,#18181b)] text-[color:var(--brand-contrast,#fff)] hover:opacity-90`;

/** The hover tint every clickable row shares. */
export const ROW_HOVER =
  "transition-colors hover:bg-[color-mix(in_srgb,var(--text-color,#18181b)_3%,transparent)] focus-visible:outline-none focus-visible:bg-[color-mix(in_srgb,var(--text-color,#18181b)_5%,transparent)]";

export function PillButton({
  variant = "outline",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "outline" | "primary" }) {
  return (
    <button
      type="button"
      {...rest}
      className={`${variant === "primary" ? PRIMARY_BUTTON : OUTLINE_BUTTON} ${className}`}
    />
  );
}

/** The card a table sits in. */
export function TableCard({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`overflow-hidden rounded-2xl border ${className}`}
      style={{ background: TOKENS.bg, borderColor: TOKENS.hairline }}
    >
      {children}
    </div>
  );
}

/**
 * The quiet column header. Desktop only: on a phone each row is a single
 * column, so labels above cells that are not there would describe nothing.
 *
 * `cols` must be a literal Tailwind class (e.g. "md:grid-cols-[...]") so the
 * host's Tailwind build sees it; it is shared with the rows so the two cannot
 * misalign. aria-hidden because the rows are buttons, not table cells: a
 * screen reader hears each row's own text, and a header it cannot relate to
 * anything is noise.
 */
export function TableHead({ cols, labels }: { cols: string; labels: React.ReactNode[] }) {
  return (
    <div
      aria-hidden="true"
      className={`hidden md:grid gap-4 px-5 py-[11px] border-b text-[11px] font-semibold uppercase tracking-[0.06em] ${cols}`}
      style={{ background: TOKENS.headBg, borderColor: TOKENS.rule, color: TOKENS.muted }}
    >
      {labels.map((l, i) => <span key={i}>{l}</span>)}
    </div>
  );
}

/** A list whose rows are separated by a hairline, not a heavier divider. */
export function TableRows({ children }: { children: React.ReactNode }) {
  const items = React.Children.toArray(children);
  return (
    <ul className="m-0 list-none p-0">
      {items.map((child, i) => (
        <li key={(child as React.ReactElement).key ?? i} style={i > 0 ? { borderTop: `1px solid ${TOKENS.rule}` } : undefined}>
          {child}
        </li>
      ))}
    </ul>
  );
}

/** A status: a small dot and a plain word. Never a tinted pill. */
export function StatusWord({ tone = "neutral", children }: { tone?: "on" | "neutral" | "off"; children: React.ReactNode }) {
  const dot = tone === "on" ? TOKENS.brand : tone === "off" ? TOKENS.hairline : TOKENS.faint;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: dot }} />
      {children}
    </span>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <label
      className="flex h-11 md:h-10 w-full md:w-[280px] items-center gap-2 rounded-[var(--button-radius,999px)] border px-3.5"
      style={{ borderColor: "color-mix(in srgb, var(--text-color, #18181b) 14%, transparent)", color: TOKENS.faint, background: TOKENS.bg }}
    >
      <SearchIcon />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        /* 16px on a phone: anything smaller and iOS zooms the page on focus. */
        className="min-w-0 flex-1 bg-transparent text-[16px] md:text-[13.5px] outline-none"
        style={{ color: TOKENS.text }}
      />
    </label>
  );
}

/**
 * A pill segmented control (the Attendees board's Registered / Cancelled /
 * Invitations). Real tabs to assistive tech: role="tab" with aria-selected.
 */
export function Segments<K extends string>({
  items,
  active,
  onChange,
  label,
}: {
  items: Array<{ key: K; label: string; count?: number }>;
  active: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    /* Scrolls sideways on a narrow phone rather than wrapping a segment onto
       a second line, which would read as two controls. */
    <div className="max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div
        role="tablist"
        aria-label={label}
        className="inline-flex gap-0.5 rounded-full p-[3px]"
        style={{ background: "color-mix(in srgb, var(--text-color, #18181b) 5%, var(--bg-color, #fff))" }}
      >
        {items.map((it) => {
          const on = it.key === active;
          return (
            <button
              key={it.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(it.key)}
              className={`h-11 md:h-[34px] whitespace-nowrap rounded-full px-3.5 text-[13px] cursor-pointer transition-colors ${on ? "font-semibold" : "font-medium"}`}
              style={on
                ? { background: TOKENS.bg, color: TOKENS.text, boxShadow: "0 1px 2px color-mix(in srgb, var(--text-color, #18181b) 10%, transparent)" }
                : { background: "transparent", color: TOKENS.muted }}
            >
              {it.label}
              {typeof it.count === "number" && (
                <span className="ml-1.5 tabular-nums" style={{ color: TOKENS.faint, fontWeight: 500 }}>{it.count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ChevronRightIcon({ className = "" }: { className?: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function DownloadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </svg>
  );
}
