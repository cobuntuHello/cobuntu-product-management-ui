/**
 * A course's "What you will learn": a short checklist of plain strings.
 *
 * The limits mirror the backend (services/core shared/learnPoints.ts), which
 * refuses anything over them with a 400. The editor stops typing at the limit
 * so a seller never meets that error; this file is the single place the
 * numbers live on the front end.
 */

export const MAX_LEARN_POINTS = 8;
export const MAX_LEARN_POINT_LENGTH = 120;
/**
 * The character counter appears once a point is this long. A counter on every
 * row from the first keystroke is noise for a seller who never gets near the
 * limit; at 100 they are close enough to want it.
 */
export const LEARN_POINT_COUNTER_FROM = 100;

/** One editable row. The id is stable across reordering so React keeps focus on the right input. */
export type LearnRow = { id: string; text: string };

let seq = 0;
const nextId = () => `lp${++seq}`;

/** Rows for the editor: the saved points, or a single empty row to type into. */
export function toRows(points: readonly string[] | null | undefined): LearnRow[] {
  const rows = (points ?? []).map((text) => ({ id: nextId(), text }));
  return rows.length > 0 ? rows : [{ id: nextId(), text: "" }];
}

export function emptyRow(): LearnRow {
  return { id: nextId(), text: "" };
}

/**
 * What gets saved: trimmed, blanks dropped, each point cut at the limit and
 * the list cut at the maximum. The editor already enforces these, so the cut
 * is a last guard for a value that arrives some other way (a draft saved
 * before a limit changed), never a silent edit of what a seller just typed.
 */
export function cleanLearnPoints(points: readonly string[] | null | undefined): string[] {
  return (points ?? [])
    .map((p) => (typeof p === "string" ? p.trim().slice(0, MAX_LEARN_POINT_LENGTH) : ""))
    .filter(Boolean)
    .slice(0, MAX_LEARN_POINTS);
}

/** The points a product carries, as the API returns them (null / missing = none). */
export function learnPointsOf(product: unknown): string[] {
  const raw = (product as { learnPoints?: unknown } | null | undefined)?.learnPoints;
  return Array.isArray(raw) ? cleanLearnPoints(raw.filter((p): p is string => typeof p === "string")) : [];
}

export function sameLearnPoints(a: readonly string[] | null | undefined, b: readonly string[] | null | undefined): boolean {
  const x = cleanLearnPoints(a);
  const y = cleanLearnPoints(b);
  return x.length === y.length && x.every((p, i) => p === y[i]);
}

/** Move one row, for drag and drop and the keyboard shortcut. Out-of-range moves return the list unchanged. */
export function moveRow<T>(rows: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return [...rows];
  const next = [...rows];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
