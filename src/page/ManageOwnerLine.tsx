"use client";

import * as React from "react";
import type { ManageOwner } from "./manageOwner";
import { avatarCandidates } from "../ui/user-avatar-fallback";

/**
 * The line under the manage page's title: the owner's mark and name, then the
 * viewer's relationship to it ("You manage this as a collaborator").
 *
 * Exported on its own as well as drawn by ProductManageHeader, because the
 * admin app keeps its own PageHeader and drops this into it. One component,
 * so the two apps cannot draw the owner two ways.
 *
 * The event package carries a twin of this file. The packages are siblings,
 * not dependencies of each other, and the line is small enough that a copy is
 * cheaper than a third package.
 */

/**
 * The pictures to try for the owner, in order, without repeats.
 *
 * A person follows Cobuntu's avatar library through the same avatarCandidates
 * the seller banner uses: their own photo, the library avatar they were given,
 * then the neutral campfire. A community has only its icon; a missing one
 * falls straight to its initial.
 */
export function ownerImageCandidates(owner: ManageOwner): string[] {
  if (owner.kind === "community") return owner.iconUrl ? [owner.iconUrl] : [];
  return avatarCandidates({ id: owner.id, usertag: owner.usertag, profileImage: owner.profileImage });
}

/**
 * The owner's picture: 20px in the line, 44px as the header's owner tile.
 * A community's icon is drawn bare, with no ring: it is a logo with its own
 * edge, and a ring around it read as a frame around a frame.
 */
export function ManageOwnerMark({ owner, size = 20 }: { owner: ManageOwner; size?: 20 | 44 }) {
  const candidates = ownerImageCandidates(owner);
  const [failed, setFailed] = React.useState<string[]>([]);
  const current = candidates.find((url) => !failed.includes(url)) ?? null;
  // The shape says which kind of owner it is before the name is read.
  const community = owner.kind === "community";
  const box: React.CSSProperties = { width: size, height: size, borderRadius: community ? (size > 20 ? 12 : 5) : "9999px" };
  if (current) {
    return (
      <img
        src={current}
        alt=""
        data-owner-mark={owner.kind}
        style={box}
        className={`shrink-0 object-cover ${community ? "" : "ring-1 ring-zinc-200"}`}
        onError={() => setFailed((f) => (f.includes(current) ? f : [...f, current]))}
      />
    );
  }
  // Only when every picture failed (offline, or a community with no icon).
  return (
    <span
      aria-hidden
      data-owner-mark={owner.kind}
      style={{ ...box, fontSize: size > 20 ? 17 : 10 }}
      className="shrink-0 inline-flex items-center justify-center bg-zinc-200 font-semibold text-zinc-600"
    >
      {owner.name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

export interface ManageOwnerLineProps {
  owner?: ManageOwner | null;
  /** The viewer's relationship, already worded by the app. */
  relationship?: string | null;
  className?: string;
}

export function ManageOwnerLine({ owner, relationship, className = "" }: ManageOwnerLineProps) {
  if (!owner && !relationship) return null;
  return (
    /*
     * One line at every width: a long owner name is cut with an ellipsis and
     * the short label after it ("Community-owned") stays whole. When the line
     * wrapped instead, a phone could end a row on a lone "·".
     */
    <div data-testid="manage-owner-line" className={`mt-1 flex min-w-0 items-center gap-x-2 text-sm ${className}`}>
      {owner && (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <ManageOwnerMark owner={owner} />
          <span className="truncate font-medium text-zinc-700">{owner.name}</span>
        </span>
      )}
      {owner && relationship && <span aria-hidden className="shrink-0 text-zinc-300">·</span>}
      {relationship && <span className="shrink-0 whitespace-nowrap text-zinc-500">{relationship}</span>}
    </div>
  );
}
