import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { scrollLockCount } from "@cobuntu/management-ui-shared";
import { ModalShell } from "../ui/modal-shell";
import { ModalShell as PageModalShell } from "../page/helpers";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";

/**
 * T-450: the page behind every popup in this package stays put, iOS included.
 * Each popup takes the one shared, ref-counted lock (management-ui-shared's
 * useScrollLock), which pins the body rather than setting overflow:hidden,
 * the only thing that holds on iOS Safari.
 */
describe("popups lock the page behind them", () => {
  it("the responsive ModalShell locks while open and releases on close", () => {
    const before = scrollLockCount();
    const { unmount } = render(<ModalShell onClose={vi.fn()}>body</ModalShell>);
    expect(scrollLockCount()).toBe(before + 1);
    expect(document.body.style.position).toBe("fixed");
    unmount();
    expect(scrollLockCount()).toBe(before);
    expect(document.body.style.position).toBe("");
  });

  it("the page ModalShell locks too", () => {
    const before = scrollLockCount();
    const { unmount } = render(<PageModalShell onClose={vi.fn()}>body</PageModalShell>);
    expect(scrollLockCount()).toBe(before + 1);
    unmount();
    expect(scrollLockCount()).toBe(before);
  });

  it("a Dialog locks only while it is open", () => {
    const before = scrollLockCount();
    const { rerender, unmount } = render(
      <Dialog open={false}><DialogContent><DialogTitle>t</DialogTitle></DialogContent></Dialog>,
    );
    expect(scrollLockCount()).toBe(before);
    rerender(<Dialog open><DialogContent><DialogTitle>t</DialogTitle></DialogContent></Dialog>);
    expect(scrollLockCount()).toBe(before + 1);
    unmount();
    expect(scrollLockCount()).toBe(before);
  });

  it("stacked popups unlock in any order", () => {
    const before = scrollLockCount();
    const a = render(<ModalShell onClose={vi.fn()}>a</ModalShell>);
    const b = render(<PageModalShell onClose={vi.fn()}>b</PageModalShell>);
    expect(scrollLockCount()).toBe(before + 2);
    a.unmount();
    expect(document.body.style.position).toBe("fixed");
    b.unmount();
    expect(scrollLockCount()).toBe(before);
  });
});
