/**
 * Every footer keeps its buttons on the right, nothing pinned left, and no
 * text squeezed between them: why a variant's Delete is off reads on its own
 * line above the buttons.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("footers", () => {
  it("the variant window has no spacer pushing a button left", () => {
    const s = src("components/PriceEditModal.tsx");
    expect(s).not.toContain('<div className="flex-1" />');
    expect(s).not.toContain('<span className="flex-1" />');
    // Delete, then Cancel, then Save, all in one right-aligned row.
    const row = s.indexOf('<VariantDeleteButton manage');
    const cancel = s.indexOf('{tp("common.cancel")}', row);
    const save = s.indexOf('{saving ? tp("common.saving") : tp("common.save")}', cancel);
    expect(row).toBeGreaterThan(-1);
    expect(cancel).toBeGreaterThan(row);
    expect(save).toBeGreaterThan(cancel);
    expect(s).toContain("{deleteBlockedReason && <VariantDeleteReason reason={deleteBlockedReason} />}");
  });

  it("the reason is a right-aligned line, not a span beside Delete", () => {
    const s = src("components/PriceEditModal/VariantDeleteControls.tsx");
    expect(s).toContain('className="m-0 mb-2.5 text-right text-[12px] leading-snug text-zinc-500" data-testid="variant-delete-why"');
    expect(s).not.toContain('<span id="variant-delete-why"');
  });

  it.each([
    "components/PriceEditModal/sub-flows/EditFieldFlow.tsx",
    "components/PriceEditModal/sub-flows/EditPageBreakFlow.tsx",
  ])("%s puts Remove and Done together on the right", (f) => {
    const s = src(f);
    expect(s).not.toContain("justify-between mt-4 pt-3");
    expect(s).toContain('className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-zinc-100"');
  });

  it("member prices: Turn off beside Save, not pinned left", () => {
    const s = src("components/ItemMemberPricesModal.tsx");
    expect(s).not.toContain('<span className="flex-1" />');
    expect(s).toContain('justify-end gap-2" data-testid="item-member-prices-footer"');
  });
});
