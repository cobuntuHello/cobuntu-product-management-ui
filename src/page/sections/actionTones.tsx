"use client";

// A copy of event-management-ui src/page/sections/actionTones.tsx (the event
// manage page redesign): the same tone per action, so Share, Settings and
// Delete look the same on a product, a course and an event. Keep in step.

import * as React from "react";

/**
 * One colour and one glyph per quick action, shared by the action tiles and by
 * the badge at the top of the dialog each tile opens, so a host learns
 * "the green one is the chat" once and finds it everywhere.
 *
 * Colours: every hue sits at the same lightness, so no action shouts louder
 * than another, and each pair (`fg` on `bg`) clears 3:1 for the glyph. No
 * violet: Duplicate is cyan. The two that take the event down (Unpublish,
 * Delete) are amber and red, and sit apart from the rest on the row.
 */
export type ActionTone =
  | "share"
  | "settings"
  | "chat"
  | "duplicate"
  | "privateHire"
  | "addons"
  | "unpublish"
  | "publish"
  | "pause"
  | "delete";

export const ACTION_TONES: Record<ActionTone, { fg: string; bg: string; edge: string }> = {
  share: { fg: "var(--mg-info,#2563c9)", bg: "var(--mg-info-wash,#e9f0fb)", edge: "#1a4a99" },
  settings: { fg: "var(--mg-ink2,#4b5565)", bg: "var(--mg-well-flat,#eef0f3)", edge: "#323a47" },
  chat: { fg: "var(--mg-ok,#1a7f45)", bg: "var(--mg-ok-wash,#e6f4ec)", edge: "#0f5a2f" },
  duplicate: { fg: "var(--mg-info,#0e7490)", bg: "var(--mg-info-wash,#e0f2f6)", edge: "#0a5468" },
  privateHire: { fg: "var(--mg-warn,#a16207)", bg: "var(--mg-warn-wash,#fdf5d3)", edge: "#6e4305" },
  addons: { fg: "var(--mg-violet,#be185d)", bg: "var(--mg-violet-wash,#fce7f0)", edge: "#8a1244" },
  unpublish: { fg: "var(--mg-warn,#b45309)", bg: "var(--mg-warn-wash,#fdf0dc)", edge: "#7c3a06" },
  publish: { fg: "var(--mg-ok,#1a7f45)", bg: "var(--mg-ok-wash,#e6f4ec)", edge: "#0f5a2f" },
  pause: { fg: "var(--mg-ink2,#4b5565)", bg: "var(--mg-well-flat,#eef0f3)", edge: "#323a47" },
  delete: { fg: "var(--mg-danger,#b42318)", bg: "var(--mg-danger-wash,#fdecea)", edge: "#7a1a12" },
};

/** Inline style that hands a tone to the CSS (`--act-fg`, `--act-bg`, `--act-edge`). */
export function toneStyle(tone: ActionTone): React.CSSProperties {
  const t = ACTION_TONES[tone];
  return { ["--act-fg" as string]: t.fg, ["--act-bg" as string]: t.bg, ["--act-edge" as string]: t.edge };
}

const PATHS: Record<ActionTone, React.ReactNode> = {
  share: (
    <>
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" y1="2" x2="12" y2="15" />
    </>
  ),
  settings: (
    <>
      <line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" />
      <line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" />
      <line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" />
      <line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" />
    </>
  ),
  // Two bubbles: a conversation between several people, not a single message.
  chat: (
    <>
      <path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" />
      <path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1" />
    </>
  ),
  duplicate: (
    <>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  // A key: the host rents the space out. The old building read as "venue".
  privateHire: (
    <>
      <path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" />
      <circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />
    </>
  ),
  // A package: things the house brings. The old "+" read as "create".
  addons: (
    <>
      <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
      <path d="M12 22V12" />
      <polyline points="3.29 7 12 12 20.71 7" />
      <path d="m7.5 4.27 9 5.15" />
    </>
  ),
  // An eye struck through: the event comes off every page. Not a pause
  // glyph: unpublishing cancels the event (attendees lose their place).
  unpublish: (
    <>
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </>
  ),
  // Two bars: sales stop, nothing else changes (the Communities tab's Pause listings, T-517).
  pause: (
    <>
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </>
  ),
  publish: (
    <>
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  delete: (
    <>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </>
  ),
};

export function ActionIcon({ tone, size = 20 }: { tone: ActionTone; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[tone]}
    </svg>
  );
}
