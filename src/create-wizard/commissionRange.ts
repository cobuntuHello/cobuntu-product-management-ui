/**
 * One short line for "what the community takes" when a membership tier is
 * offered several packages: the lowest and highest rate ("10-18%"), or the rate
 * itself when they are all the same ("12%").
 *
 * A range keeps the ownership card's Commission row one line high however many
 * packages a tier has (a list wrapped long names and pushed rates onto their own
 * lines). The names stay in the package picker, where the member chooses one.
 *
 * A package's `rate` is already a percentage (10 = 10%), unlike the 0..1
 * `platformFeeRate`, so it is printed as given. Two decimals at most, trailing
 * zeros dropped (22.5, not 22.50).
 */
export function formatCommissionRange(rates: number[]): string {
  const clean = rates.filter((r) => Number.isFinite(r));
  if (clean.length === 0) return "";
  const fmt = (n: number) => String(Number(n.toFixed(2)));
  const lo = Math.min(...clean);
  const hi = Math.max(...clean);
  return lo === hi ? `${fmt(lo)}%` : `${fmt(lo)}-${fmt(hi)}%`;
}
