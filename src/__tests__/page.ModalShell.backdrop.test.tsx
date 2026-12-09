import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { ModalShell } from "../page/helpers";

/**
 * T-482: on iPhone a modal taller than the screen (keyboard up, long steps)
 * must scroll. The backdrop scrolls; the panel centres with m-auto, because
 * items-center on a flex parent clips the overflowing top and bottom.
 */
describe("page ModalShell backdrop", () => {
  it("scrolls, and centres the panel with m-auto instead of items-center", () => {
    render(<ModalShell onClose={vi.fn()}><p>tall body</p></ModalShell>);
    const panel = document.body.querySelector("p")!.parentElement!;
    const backdrop = panel.parentElement!;
    expect(backdrop.className).toContain("overflow-y-auto");
    expect(backdrop.className).toContain("overscroll-contain");
    expect(backdrop.className).not.toContain("items-center");
    expect(panel.className).toContain("m-auto");
    expect(panel.className).toContain("max-w-full");
  });
});
