"use client";

import { useState } from "react";
import { Lock, Minus, Plus, Ticket } from "lucide-react";
import { useProductT } from "../../i18n/productCopy";

/**
 * How many of a variant can be sold: an explicit Unlimited | Limited choice
 * (boards T449-PlacesUnlimited and T449-PlacesLimitedZero).
 *
 * The stored shape is DraftTier.capacity, a string: "" is unlimited (saved as
 * null) and any digits are a cap, INCLUDING "0". Zero is a real setting (a
 * variant that is sold out on purpose, e.g. held back before a launch), and it
 * used to be unreachable: an empty field and a 0 both read as "no cap" in
 * several places, so typing 0 silently meant the opposite. That is why the mode
 * is chosen with its own control instead of being inferred from a blank field,
 * and why Limited never lets the field go blank (clearing it reads as 0, so a
 * Limited variant can never be saved as unlimited by accident).
 *
 * `limited` is local state rather than derived from `value`, so the control
 * does not flip back to Unlimited mid-edit.
 */
export interface CapacityControlProps {
  value: string;
  onChange: (next: string) => void;
  /** Already sold: the cap can never go below it. */
  sold: number;
  /** The product's shared limit (T-442): a variant cannot ask for more. */
  max?: number;
  /** A course counts places; a product counts stock. */
  isCourse?: boolean;
}

/** "" → null (unlimited); digits → that number, 0 included. */
export function parseCapacity(value: string | null | undefined): number | null {
  const s = (value ?? "").trim();
  if (s === "") return null;
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const FOCUS_RING =
  "outline-none focus-visible:shadow-[0_0_0_2px_#fff,0_0_0_4px_#cc8450]";

export function CapacityControl({ value, onChange, sold, max, isCourse }: CapacityControlProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const [limited, setLimited] = useState(value.trim() !== "");
  const n = parseCapacity(value) ?? 0;
  const floor = Math.max(0, sold);
  const ceiling = max != null && Number.isFinite(max) ? Math.max(floor, max) : Infinity;
  const clamp = (x: number) => Math.min(ceiling, Math.max(floor, x));
  const title = tp(isCourse ? "capacityControl.places" : "capacityControl.stock");
  const left = n - sold;

  function choose(nextLimited: boolean) {
    if (nextLimited === limited) return;
    setLimited(nextLimited);
    // Limited starts at one (or what is already sold) so switching it on never
    // reads as sold out before the seller has typed anything.
    onChange(nextLimited ? String(clamp(Math.max(1, floor))) : "");
  }

  const segBtn = (on: boolean) =>
    `h-[38px] min-w-[92px] px-[14px] rounded-[9px] text-[14px] cursor-pointer transition-colors ${FOCUS_RING} ${
      on ? "bg-white font-semibold text-zinc-900" : "bg-transparent font-medium text-zinc-600"
    }`;
  const onShadow = "0 1px 2px rgba(0,0,0,.08)";

  return (
    <div
      className="w-full rounded-[16px] border border-black/[.08] bg-white py-3 pl-4 pr-3"
      data-testid="capacity-control"
    >
      <div className="flex flex-wrap items-center gap-x-[14px] gap-y-2">
        <span aria-hidden className="flex flex-none text-[color:var(--mg-tile-ink,#8f5c38)]">
          <Ticket size={18} strokeWidth={1.9} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <b className="text-[15px] font-medium text-zinc-900">{title}</b>
          <span className="text-[13px] leading-[1.45] text-zinc-500">
            {limited ? tp("capacityControl.limitedSub") : tp("capacityControl.unlimitedSub")}
          </span>
        </span>
        <span role="group" aria-label={title} className="inline-flex flex-none items-center gap-0.5 rounded-[12px] bg-[color:var(--mg-well-flat,#f4f4f5)] p-[3px]">
          <button type="button" aria-pressed={!limited} onClick={() => choose(false)} className={segBtn(!limited)} style={!limited ? { boxShadow: onShadow } : undefined}>
            {tp("capacityControl.unlimited")}
          </button>
          <button type="button" aria-pressed={limited} onClick={() => choose(true)} className={segBtn(limited)} style={limited ? { boxShadow: onShadow } : undefined}>
            {tp("capacityControl.limited")}
          </button>
        </span>
      </div>

      {limited && (
        <div className="mt-2.5 flex flex-wrap items-center gap-[14px] pl-8">
          <span className="inline-flex flex-none items-center rounded-[10px] bg-[color:var(--mg-well-flat,#f4f4f5)]">
            <button
              type="button"
              aria-label={tp("capacityControl.oneFewer")}
              disabled={n <= floor}
              onClick={() => onChange(String(clamp(n - 1)))}
              className={`flex h-11 w-11 items-center justify-center rounded-[10px] text-zinc-700 disabled:cursor-not-allowed disabled:text-zinc-300 cursor-pointer ${FOCUS_RING}`}
            >
              <Minus size={16} />
            </button>
            <input
              aria-label={title}
              inputMode="numeric"
              value={value}
              onChange={(e) => {
                // Never blank while Limited: an empty field would save as
                // unlimited. Clearing reads as 0; typing replaces the 0.
                const digits = e.target.value.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
                const next = digits === "" ? 0 : parseInt(digits, 10);
                onChange(String(Math.min(ceiling, next)));
              }}
              onBlur={() => { if (n < floor) onChange(String(floor)); }}
              className="w-16 border-0 bg-transparent text-center text-[16px] font-semibold text-zinc-900 outline-none tabular-nums"
            />
            <button
              type="button"
              aria-label={tp("capacityControl.oneMore")}
              disabled={n >= ceiling}
              onClick={() => onChange(String(clamp(n + 1)))}
              className={`flex h-11 w-11 items-center justify-center rounded-[10px] text-zinc-700 disabled:cursor-not-allowed disabled:text-zinc-300 cursor-pointer ${FOCUS_RING}`}
            >
              <Plus size={16} />
            </button>
          </span>
          {left <= 0 ? (
            <span className="flex items-center gap-2 text-[13px] font-medium text-[color:var(--mg-warn,#b45309)]" data-testid="capacity-sold-out">
              <Lock size={15} aria-hidden />
              {tp(isCourse ? "capacityControl.soldOutPlaces" : "capacityControl.soldOutStock")}
            </span>
          ) : sold > 0 ? (
            <span className="text-[13px] text-zinc-500">{tp("common.minAlreadySold", { count: sold })}</span>
          ) : null}
        </div>
      )}
    </div>
  );
}
