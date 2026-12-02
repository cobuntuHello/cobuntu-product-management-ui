/**
 * Member-pricing data layer for the PriceEditModal redesign —
 * marketplace product variant.
 *
 * Lifts the row state + API integration out of MemberPricingSection
 * (which used to own them via useState + useImperativeHandle) up to
 * PriceEditModal. The section becomes presentational; this module is
 * the controller. Mirrors the events package's member-pricing.ts with
 * the product-specific recurringScope field (ALWAYS vs FIRST_ONLY)
 * carried on each row.
 *
 * Why: the section's lifetime tracked the tier card's expand/collapse
 * state (it was rendered inside <Collapse>), so collapsing a tier
 * unmounted the section and dropped any dirty rows. The user thought
 * they had saved; nothing did. Lifting the state up means the rows
 * survive collapse/expand cycles and across hub↔step transitions —
 * tied to the modal's lifetime instead.
 */

import { fromSmallestUnit, toSmallestUnit } from "./helpers";

export type MemberPricingMode = "FREE" | "PERCENT_OFF" | "FLAT_OFF" | "FIXED_PRICE";
export type RecurringScope = "ALWAYS" | "FIRST_ONLY";

/**
 * The backend member-pricing payload object — one per (tier, segment)
 * override. This is exactly what buildUpsertBody emits and what the
 * create-product/create-event endpoints now accept inline on a tier's
 * `memberPricing[]` array (created atomically with the tier). Money
 * (FLAT_OFF / FIXED_PRICE `value`) is in the currency's smallest unit;
 * PERCENT_OFF `value` is 1-100; FREE ignores `value`. `recurringScope`
 * is product-only (subscription tiers) — events omit it.
 */
export interface MemberPricingUpsert {
  segmentId: string;
  mode: MemberPricingMode;
  value?: number;
  recurringScope?: RecurringScope;
  priority?: number;
}

/**
 * The whole percent a typed "% off" stands for, or null while it is not a
 * number. The backend stores a whole percent (1-100), so 12.5 is 13% off, 0.5
 * is 1% and 0.4 is 0% (not a discount, refused before Save). Every place that
 * shows a percent off (result lines, summaries), judges one (the windows'
 * errors, Save) and saves one goes through here, so the screen, the check and
 * the saved row never disagree: before, 0.4 passed the check, showed "0% off"
 * and the save got a 400 from core. A comma is read as the decimal point.
 * Same helper as the events package's percentOffValue.
 */
export function percentOffValue(typed: string | number | null | undefined): number | null {
  const n = typeof typed === "number" ? typed : parseFloat(String(typed ?? "").trim().replace(",", "."));
  return Number.isFinite(n) ? Math.round(n) : null;
}

export interface CommunitySegment {
  id: string;
  name: string;
  color?: string | null;
  /**
   * Whether joining is free. Drives the whole-item window's muted
   * "Free membership" / "Paid membership" line; unknown (the segments route
   * does not send it yet) hides that line rather than guessing.
   */
  isFree?: boolean | null;
}

export interface MemberPricingRow {
  /** Override row id, present only once the buyer has saved at least
   *  one override for this (tier, segment). */
  id?: string;
  segmentId: string;
  segmentName: string;
  enabled: boolean;
  mode: MemberPricingMode;
  /** Display string. Mode-dependent: FREE ignores it, PERCENT_OFF is
   *  1–100, FLAT_OFF / FIXED_PRICE are display-unit (e.g. "10" = €10). */
  value: string;
  priority: string;
  /** Product-only delta vs events: subscription tiers can scope the
   *  discount to renewals (ALWAYS) vs the first invoice only
   *  (FIRST_ONLY). Hidden in the UI for non-recurring tiers. */
  recurringScope: RecurringScope;
  /** Snapshot of the row's persisted shape so isDirty can tell whether
   *  the user changed something since the last successful commit. */
  initial?: {
    enabled: boolean;
    mode: MemberPricingMode;
    value: string;
    priority: string;
    recurringScope: RecurringScope;
    id?: string;
  };
}

/** Per-tier slot in the modal-level state map. */
export type MemberPricingTierState =
  | { loading: true; error: null; rows: never[] }
  | { loading: false; error: string; rows: never[] }
  | { loading: false; error: null; rows: MemberPricingRow[] };

/** Builds the initial row set from the segments list + any existing
 *  overrides fetched from the backend. Mirrors what MemberPricingSection
 *  used to do on its own useEffect. */
export function buildRowsFromOverrides(
  segments: CommunitySegment[],
  overrides: Array<Record<string, any>>,
  currencyCode: string,
): MemberPricingRow[] {
  const byId = new Map<string, any>(overrides.map((o) => [o.segmentId, o]));
  return segments.map((s) => {
    const o = byId.get(s.id);
    const valueRaw: string = o
      ? o.mode === "FLAT_OFF" || o.mode === "FIXED_PRICE"
        ? fromSmallestUnit(o.value, currencyCode)
        : String(o.value ?? "")
      : "";
    const initial = {
      enabled: !!o,
      mode: (o?.mode as MemberPricingMode) ?? "PERCENT_OFF",
      value: valueRaw,
      priority: String(o?.priority ?? "0"),
      recurringScope: (o?.recurringScope as RecurringScope) ?? "ALWAYS",
      id: o?.id,
    };
    return {
      id: o?.id,
      segmentId: s.id,
      segmentName: s.name,
      enabled: initial.enabled,
      mode: initial.mode,
      value: initial.value,
      priority: initial.priority,
      recurringScope: initial.recurringScope,
      initial,
    };
  });
}

export function rowIsDirty(r: MemberPricingRow): boolean {
  if (!r.initial) return r.enabled;
  return (
    r.enabled !== r.initial.enabled ||
    r.mode !== r.initial.mode ||
    r.value.trim() !== r.initial.value.trim() ||
    r.priority.trim() !== r.initial.priority.trim() ||
    r.recurringScope !== r.initial.recurringScope
  );
}

/** Returns the first validation error encountered across the rows, or
 *  null when everything is valid. Stops the save loop early on failure. */
export function findFirstValidationError(rows: MemberPricingRow[]): string | null {
  for (const r of rows) {
    if (!r.enabled) continue;
    if (r.mode === "FREE") continue;
    const v = parseFloat(r.value.trim().replace(",", "."));
    if (isNaN(v) || v < 0) {
      return `${r.segmentName}: value must be a non-negative number.`;
    }
    // Judged as saved: the whole percent percentOffValue keeps (0.5 is 1%).
    const pct = r.mode === "PERCENT_OFF" ? percentOffValue(r.value) : null;
    if (r.mode === "PERCENT_OFF" && (pct == null || pct < 1 || pct > 100)) {
      return `${r.segmentName}: percent off must be between 1 and 100.`;
    }
  }
  return null;
}

/** Resets the local `initial` baseline after a successful commit so
 *  isDirty starts returning false again. Called by the modal's save
 *  loop once the network round-trips succeed. */
export function resetRowsBaseline(rows: MemberPricingRow[]): MemberPricingRow[] {
  return rows.map((r) => ({
    ...r,
    initial: {
      enabled: r.enabled,
      mode: r.mode,
      value: r.value,
      priority: r.priority,
      recurringScope: r.recurringScope,
      id: r.id ?? r.initial?.id,
    },
  }));
}

/** Builds the upsert body the backend expects. Per-mode value
 *  conversion: FLAT_OFF / FIXED_PRICE expect smallest unit,
 *  PERCENT_OFF expects 1-100 (no conversion).
 *
 *  Product-specific: includes recurringScope on the payload only when
 *  the parent tier is recurring; the backend ignores the field for
 *  non-recurring tiers, but sending it on every tier would surprise
 *  debuggers reading the wire. */
export function buildUpsertBody(
  r: MemberPricingRow,
  currencyCode: string,
  isRecurringTier: boolean,
): MemberPricingUpsert {
  let backendValue = 0;
  if (r.mode === "PERCENT_OFF") {
    // The whole percent the screen shows (percentOffValue), so "12.5" saves
    // the 13% the result line showed.
    backendValue = percentOffValue(r.value) ?? 0;
  } else if (r.mode === "FLAT_OFF" || r.mode === "FIXED_PRICE") {
    backendValue = toSmallestUnit(parseFloat(r.value), currencyCode);
  }
  const body: MemberPricingUpsert = {
    segmentId: r.segmentId,
    mode: r.mode,
    value: backendValue,
    priority: parseInt(r.priority || "0", 10) || 0,
  };
  if (isRecurringTier) {
    body.recurringScope = r.recurringScope;
  }
  return body;
}
