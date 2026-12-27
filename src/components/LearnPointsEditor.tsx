"use client";

import { useState } from "react";
import { GripVertical, Plus, X } from "lucide-react";
import { useProductT } from "../i18n/productCopy";
import {
  LEARN_POINT_COUNTER_FROM, MAX_LEARN_POINTS, MAX_LEARN_POINT_LENGTH,
  emptyRow, moveRow, type LearnRow,
} from "../lib/learnPoints";

/**
 * The rows of a course's "What you will learn" (option A of the design canvas):
 * a drag handle, the point, a remove button, and a character counter that only
 * shows up near the limit.
 *
 * Controlled: the owner (the modal) holds the rows, because it also decides
 * what Save does with them. Limits are enforced here, not only on the server:
 *   - an input stops at 120 characters (maxLength), so typing never overflows;
 *   - a paste that would overflow is cut by the browser the same way, and the
 *     row says so, because a silent cut of pasted text looks like a lost word;
 *   - "Add a point" disables at 8 and the footer reads "8 of 8 points".
 * The server still refuses anything over (400), so a stale client cannot write it.
 */
export function LearnPointsEditor({
  rows, onChange,
}: {
  rows: LearnRow[];
  onChange: (rows: LearnRow[]) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  /** The row whose pasted text was shortened, until the seller types again. */
  const [shortenedId, setShortenedId] = useState<string | null>(null);

  const update = (id: string, text: string) => {
    if (shortenedId === id) setShortenedId(null);
    onChange(rows.map((r) => (r.id === id ? { ...r, text } : r)));
  };
  const remove = (id: string) => {
    const next = rows.filter((r) => r.id !== id);
    onChange(next.length > 0 ? next : [emptyRow()]);
  };
  const filled = rows.filter((r) => r.text.trim()).length;
  const atMax = rows.length >= MAX_LEARN_POINTS;

  return (
    <div>
      <ul className="space-y-2" data-testid="learn-points-rows">
        {rows.map((row, i) => {
          const len = row.text.length;
          const showCounter = len >= LEARN_POINT_COUNTER_FROM;
          const atLimit = len >= MAX_LEARN_POINT_LENGTH;
          return (
            <li
              key={row.id}
              onDragOver={(e) => { if (dragFrom !== null) e.preventDefault(); }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragFrom !== null) onChange(moveRow(rows, dragFrom, i));
                setDragFrom(null);
              }}
            >
              <div className="flex items-center gap-2">
                {/* Only the handle drags, so selecting text in the input still works. */}
                <span
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(i)); setDragFrom(i); }}
                  onDragEnd={() => setDragFrom(null)}
                  aria-hidden
                  title={tp("learnPoints.dragToReorder")}
                  className="flex h-9 w-6 shrink-0 cursor-grab items-center justify-center text-zinc-300 hover:text-zinc-500 active:cursor-grabbing"
                >
                  <GripVertical className="h-4 w-4" />
                </span>
                <div className="relative min-w-0 flex-1">
                  <input
                    value={row.text}
                    maxLength={MAX_LEARN_POINT_LENGTH}
                    onChange={(e) => update(row.id, e.target.value)}
                    onPaste={(e) => {
                      // maxLength cuts a long paste without telling anyone.
                      const el = e.currentTarget;
                      const pasted = e.clipboardData.getData("text");
                      // The selection is null on input types without one; treat that as no selection.
                      const kept = el.value.length - ((el.selectionEnd ?? 0) - (el.selectionStart ?? 0));
                      if (kept + pasted.length > MAX_LEARN_POINT_LENGTH) setShortenedId(row.id);
                    }}
                    onKeyDown={(e) => {
                      // Keyboard route for what the handle does with a mouse.
                      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                        e.preventDefault();
                        onChange(moveRow(rows, i, e.key === "ArrowUp" ? i - 1 : i + 1));
                      }
                    }}
                    placeholder={tp("learnPoints.pointPlaceholder")}
                    aria-label={tp("learnPoints.pointLabel", { n: i + 1 })}
                    className={`h-10 w-full rounded-lg border bg-white px-3 text-[14px] text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-zinc-400 ${
                      showCounter ? "pr-16" : ""
                    } ${atLimit ? "border-red-300" : "border-zinc-200"}`}
                  />
                  {showCounter && (
                    <span
                      className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] tabular-nums ${
                        atLimit ? "font-medium text-red-600" : "text-zinc-400"
                      }`}
                      data-testid="learn-point-counter"
                    >
                      {len}/{MAX_LEARN_POINT_LENGTH}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => remove(row.id)}
                  aria-label={tp("learnPoints.removePoint", { n: i + 1 })}
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {shortenedId === row.id && (
                <p className="mt-1 pl-8 text-[12px] text-zinc-500" role="status">
                  {tp("learnPoints.shortened", { max: MAX_LEARN_POINT_LENGTH })}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onChange([...rows, emptyRow()])}
          disabled={atMax}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-zinc-100 px-3 text-[13px] font-medium text-zinc-700 hover:bg-zinc-200 disabled:cursor-default disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" /> {tp("learnPoints.addPoint")}
        </button>
        <span className="text-[12.5px] tabular-nums text-zinc-500" data-testid="learn-points-count">
          {tp("learnPoints.pointsOf", { count: filled, max: MAX_LEARN_POINTS })}
        </span>
      </div>
    </div>
  );
}
