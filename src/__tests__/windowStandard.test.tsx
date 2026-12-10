/**
 * Every window looks the same at its edges: the icon well, title and line in
 * the header with the X chip at the top right, and right-aligned footer
 * buttons where the secondary (Cancel / Close / Back) is a MUTED FILL, never a
 * ghost word, and the primary is the brand colour.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { ModalHeading, MODAL_BUTTON_SECONDARY, MODAL_BUTTON_SECONDARY_STYLE, MODAL_BUTTON_PRIMARY } from "../ui/modal-heading";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

const EDIT_WINDOWS = [
  "CategoryEditModal", "NameEditModal", "ProductDescriptionEditModal", "ProductDistributionModal",
  "ProductMediaModal", "ProductRefundPolicyEditModal", "ProductVisibilityEditModal", "TagsEditModal",
].map((n) => `components/${n}.tsx`);

describe("the footer buttons", () => {
  it("make the secondary a muted fill, the same height as the primary", () => {
    expect(MODAL_BUTTON_SECONDARY).toContain("h-10");
    expect(MODAL_BUTTON_PRIMARY).toContain("h-10");
    expect(MODAL_BUTTON_SECONDARY).not.toContain("bg-transparent");
    expect(String(MODAL_BUTTON_SECONDARY_STYLE.background)).toContain("7%");
  });

  it.each(EDIT_WINDOWS)("%s uses them, with no ghost Cancel left", (f) => {
    const s = src(f);
    expect(s).toContain("MODAL_BUTTON_SECONDARY");
    expect(s).toContain("MODAL_BUTTON_PRIMARY");
    expect(s).not.toContain("text-zinc-500 rounded-lg hover:bg-zinc-100");
  });

  it("the variant editor's buttons no longer stretch half and half", () => {
    const s = src("components/PriceEditModal.tsx");
    expect(s).not.toContain("flex-1 basis-0 px-4");
    expect(s).not.toContain("text-zinc-600 hover:text-zinc-900");
  });

  it.each(["page/views/BuyersView.tsx", "components/ItemMemberPricesModal.tsx", "page/ProductSettingsDrawer.tsx"])("%s uses them too", (f) => {
    expect(src(f)).toContain("MODAL_BUTTON_SECONDARY");
  });
});

describe("the X", () => {
  it("ModalHeading draws it when given onClose, and it closes", () => {
    const onClose = vi.fn();
    render(<ModalHeading icon={<span />} title="Button text" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(EDIT_WINDOWS)("%s passes onClose to its heading", (f) => {
    expect(src(f)).toContain("<ModalHeading onClose={onClose}");
  });
});
