import { describe, expect, it } from "vitest";
import { formatCommissionRange } from "../create-wizard/commissionRange";

/** The ownership card's commission fact: one short line however many packages. */
describe("formatCommissionRange", () => {
  it("is low-high for several packages, the rate for one or all equal", () => {
    expect(formatCommissionRange([10, 18])).toBe("10-18%");
    expect(formatCommissionRange([18, 10, 22.5, 5])).toBe("5-22.5%");
    expect(formatCommissionRange([12])).toBe("12%");
    expect(formatCommissionRange([8, 8])).toBe("8%");
  });

  it("prints a percentage as given (never multiplied again)", () => {
    expect(formatCommissionRange([7.5])).toBe("7.5%");
  });

  it("trims float noise and ignores non-numbers", () => {
    expect(formatCommissionRange([7.5, 0.1 + 0.2])).toBe("0.3-7.5%");
    expect(formatCommissionRange([Number.NaN])).toBe("");
    expect(formatCommissionRange([])).toBe("");
  });
});
