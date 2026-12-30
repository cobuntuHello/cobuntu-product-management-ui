"use client";

import * as React from "react";
import { CircleAlert } from "lucide-react";
import { useProductT } from "../i18n/productCopy";
import { getSymbol } from "./PriceEditModal/helpers";
import type { CommunitySegment } from "./PriceEditModal/member-pricing";
import { shortMoney, type ItemPriceDraftRow } from "./itemMemberPricing";

const BORDER = "color-mix(in srgb,var(--mg-ink,#151515) 12%,transparent)";
const ACCENT = "#cc8450";
export const MEMBER_PRICE_ERROR = "#b42318";
/**
 * The boards' amber (the "keeps its own member prices" line's colour), for a
 * note that blocks nothing. Same value as the events package's WARNING.
 */
export const MEMBER_PRICE_WARNING = "#b45309";

export interface MemberPriceResult {
  /** "Standard €40" */
  before: string;
  /** What a member pays, in the smallest unit. */
  after: number;
}

export interface MemberPriceListProps {
  /** The community's memberships, for each row's name and its free/paid line. */
  segments: Pick<CommunitySegment, "id" | "name" | "isFree">[];
  /** One row per membership, in the community's order. */
  rows: ItemPriceDraftRow[];
  /** Each row's error (same order), or null. */
  errors: Array<string | null>;
  /** Each row's result (same order), or null. */
  results: Array<MemberPriceResult | null>;
  currency: string;
  onPatch: (segmentId: string, patch: Partial<ItemPriceDraftRow>) => void;
  /**
   * "row": a result line under every row ("Standard €40 → €32"), the
   * whole-item window (boards T448-WholeModal / T448-WholeModalPersonal).
   * "below": one line under the list for the first membership that is on
   * ("VIP €80 → €60 for Creators membership"), a variant's own prices (board
   * T448-EditTicketOwn).
   */
  resultPlacement?: "row" | "below";
  /**
   * More controls under a row that is on, after its value and its result:
   * a variant's own prices put the subscription's "Every renewal | First
   * invoice only" there. Index is the row's position in `rows`.
   */
  renderRowExtra?: (row: ItemPriceDraftRow, index: number) => React.ReactNode;
}

/**
 * The flat list of memberships both member-price editors share: a membership
 * that is off is one line with its switch; one that is on shows
 * "% off | € off", one value with its unit, and either its error or what a
 * member then pays.
 */
export function MemberPriceList({
  segments, rows, errors, results, currency, onPatch, resultPlacement = "row", renderRowExtra,
}: MemberPriceListProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const sym = getSymbol(currency);
  const nameOf = (id: string) => segments.find((s) => s.id === id)?.name ?? "";
  const firstOn = resultPlacement === "below" ? rows.findIndex((r, i) => r.on && results[i]) : -1;
  const below = firstOn >= 0 ? results[firstOn] : null;

  return (
    <>
      <div style={{ background: "var(--mg-paper,#fff)", border: "1px solid color-mix(in srgb,var(--mg-ink,#151515) 8%,transparent)", borderRadius: 14 }}>
        {rows.map((r, i) => {
          const seg = segments.find((s) => s.id === r.segmentId);
          const name = seg?.name ?? "";
          const err = errors[i];
          const res = resultPlacement === "row" && !err ? results[i] : null;
          return (
            <div
              key={r.segmentId}
              data-testid={`item-price-row-${r.segmentId}`}
              style={{ padding: "8px 12px 8px 16px", borderTop: i > 0 ? "1px solid #f1ebe5" : undefined }}
            >
              <div className="flex items-center gap-3.5" style={{ minHeight: 44 }}>
                <span className="flex-1 min-w-0 flex flex-col gap-px">
                  <b className="text-[15px] font-semibold text-zinc-900">{name}</b>
                  {seg?.isFree != null && (
                    <span className="text-[12.5px] text-zinc-500" data-testid="membership-kind">
                      {seg.isFree ? tp("itemMemberPrices.freeMembership") : tp("itemMemberPrices.paidMembership")}
                    </span>
                  )}
                </span>
                <MemberPriceToggle
                  on={r.on}
                  label={tp("itemMemberPrices.toggleLabel", { name })}
                  onChange={(on) => onPatch(r.segmentId, { on })}
                />
              </div>
              {r.on && (
                <>
                  <div className="flex items-center gap-2.5 flex-wrap" style={{ margin: "4px 0 6px" }}>
                    <span role="group" aria-label={tp("itemMemberPrices.kindLabel")} className="inline-flex gap-0.5 p-[3px] rounded-xl bg-[color:var(--mg-well-flat,#f4f4f5)]">
                      {(["percent", "amount"] as const).map((k) => {
                        const pressed = r.kind === k;
                        return (
                          <button
                            key={k}
                            type="button"
                            aria-pressed={pressed}
                            onClick={() => pressed || onPatch(r.segmentId, { kind: k, value: "" })}
                            className="flex items-center h-[38px] px-3.5 rounded-[9px] text-[14px] cursor-pointer"
                            style={pressed
                              ? { background: "var(--mg-paper,#fff)", color: "var(--mg-ink,#18181b)", fontWeight: 600, boxShadow: `0 1px 2px rgba(0,0,0,.08),0 0 0 2px ${BORDER}` }
                              : { color: "var(--mg-ink2,#52525b)", fontWeight: 500 }}
                          >
                            {k === "percent" ? tp("itemMemberPrices.percentOff") : tp("itemMemberPrices.amountOff", { symbol: sym })}
                          </button>
                        );
                      })}
                    </span>
                    <label
                      className="inline-flex items-center gap-1.5 h-11 w-[112px] rounded-xl bg-white px-3 text-[15px] font-semibold focus-within:border-[#cc8450]"
                      style={{ border: `1px solid ${err ? "#e5a3a3" : BORDER}` }}
                    >
                      {r.kind === "amount" && <span className="text-zinc-400 font-medium">{sym}</span>}
                      <input
                        type="text"
                        inputMode="decimal"
                        value={r.value}
                        aria-label={tp("itemMemberPrices.valueLabel", { name })}
                        aria-invalid={err ? true : undefined}
                        onChange={(e) => onPatch(r.segmentId, { value: e.target.value.replace(",", ".").replace(/[^0-9.]/g, "") })}
                        className="w-full min-w-0 bg-transparent outline-none border-0 p-0 text-[15px] font-semibold text-zinc-900"
                      />
                      {r.kind === "percent" && <span className="ml-auto text-zinc-400 font-medium">%</span>}
                    </label>
                  </div>
                  {err ? (
                    <MemberPriceError>{err}</MemberPriceError>
                  ) : res ? (
                    <p className="text-[13.5px] text-zinc-600 m-0 mb-1.5" data-testid="item-price-result">
                      {res.before} {"→"}{" "}
                      <b className="text-zinc-900 font-semibold">
                        {shortMoney(res.after, currency)}
                      </b>
                    </p>
                  ) : null}
                  {renderRowExtra?.(r, i)}
                </>
              )}
            </div>
          );
        })}
      </div>
      {below && (
        <p className="text-[13.5px] text-zinc-600 mt-2.5 mb-0 px-1" data-testid="member-price-result-below">
          {below.before} {"→"}{" "}
          <b className="text-zinc-900 font-semibold">
            {shortMoney(below.after, currency)}
          </b>{" "}
          {tp("itemMemberPrices.resultFor", { name: nameOf(rows[firstOn].segmentId) })}
        </p>
      )}
    </>
  );
}

/**
 * The windows' error line: red, with the alert icon. A span laid out as a
 * block, so it can also sit inside a row that is itself a button. `row`: the
 * smaller line under a variant row's name, which is not announced as an alert
 * every time the list renders.
 */
export function MemberPriceError({ children, testId, row }: { children: React.ReactNode; testId?: string; row?: boolean }) {
  return (
    <span
      role={row ? undefined : "alert"}
      data-testid={testId}
      className={row ? "flex items-start gap-1 text-[12px] mt-0.5 whitespace-normal" : "flex items-start gap-1.5 text-[13px] m-0 mb-1.5"}
      style={{ color: MEMBER_PRICE_ERROR }}
    >
      <CircleAlert size={row ? 13 : 15} aria-hidden className="shrink-0 mt-px" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/**
 * A note that blocks nothing: an amount off that makes a variant exactly free
 * ("VIPs would get this variant free"). Amber, like the events package's
 * MemberPriceWarning, so it never reads as the red error that does block
 * (an amount off ABOVE the price). Same layout as MemberPriceError, never an
 * alert.
 */
export function MemberPriceWarning({ children, testId, row }: { children: React.ReactNode; testId?: string; row?: boolean }) {
  return (
    <span
      data-testid={testId}
      className={row ? "flex items-start gap-1 text-[12px] mt-0.5 whitespace-normal" : "flex items-start gap-1.5 text-[13px] m-0 mb-1.5"}
      style={{ color: MEMBER_PRICE_WARNING }}
    >
      <CircleAlert size={row ? 13 : 15} aria-hidden className="shrink-0 mt-px" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** The board's 40x24 switch, inside a 44px tap target. */
export function MemberPriceToggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="shrink-0 flex items-center justify-center w-11 h-11 -mr-1 cursor-pointer"
    >
      <span
        aria-hidden
        className="relative block w-10 h-6 rounded-full transition-colors"
        style={{ background: on ? ACCENT : "var(--mg-track,#d4d4d8)" }}
      >
        <span
          className="absolute top-[3px] w-[18px] h-[18px] rounded-full bg-white transition-[left]"
          style={{ left: on ? 19 : 3 }}
        />
      </span>
    </button>
  );
}
