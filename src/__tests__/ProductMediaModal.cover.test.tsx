import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import * as React from "react";

/*
 * The product's photos from the manage page, and its cover (backend
 * docs/features/listing-covers.md): the modal starts from the stored choice,
 * and Save sends `coverStyle` only when it changed ("" = back to the first
 * photo), so the photos stay as they are either way. The photo manager is
 * stubbed to report the cover and to choose.
 */

const h = vi.hoisted(() => ({ cover: undefined as any }));
vi.mock("@cobuntu/management-ui-shared", async (orig) => {
  const real = await orig<Record<string, unknown>>();
  return {
    ...real,
    MediaManager: (p: any) => {
      h.cover = p.cover;
      return (
        <div>
          <button type="button" onClick={() => p.cover.onStyleChange("masthead-brand")}>use a made cover</button>
          <button type="button" onClick={() => p.cover.onStyleChange(null)}>use the first photo</button>
        </div>
      );
    },
  };
});

import { ProductMediaModal } from "../components/ProductMediaModal";
import { renderWithConfig, mockFetch } from "./test-utils";

const PRODUCT = {
  id: "p1", name: "Wheel throwing", productType: "DIGITAL", owner: { name: "Ana" },
  media: [{ id: "m1", url: "https://s/1.jpg", order: 0 }, { id: "m2", url: "https://s/2.jpg", order: 1 }],
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  h.cover = undefined;
  fetchMock = mockFetch([
    { method: "PUT", url: /\/comprehensive$/, body: { jobId: "j1" } },
    { method: "GET", url: /\/update\/status\/j1$/, body: { status: "completed" } },
  ]);
});

async function savedForm(product: Record<string, unknown>, act?: string): Promise<FormData> {
  renderWithConfig(<ProductMediaModal product={product} onClose={() => {}} onSaved={() => {}} showToast={() => {}} />);
  if (act) fireEvent.click(screen.getByRole("button", { name: act }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(fetchMock.mock.calls.some(([, init]: any) => init?.method === "PUT")).toBe(true));
  return fetchMock.mock.calls.find(([, init]: any) => init?.method === "PUT")![1].body as FormData;
}

describe("ProductMediaModal: the cover", () => {
  it("hands the manager a cover drawn from this product, starting from its stored choice", () => {
    renderWithConfig(<ProductMediaModal product={{ ...PRODUCT, coverStyle: "seal-brand" }} onClose={() => {}} onSaved={() => {}} showToast={() => {}} />);
    expect(h.cover.listing).toMatchObject({ kind: "digital", id: "p1", name: "Wheel throwing", sellerName: "Ana" });
    expect(h.cover.style).toBe("seal-brand");
  });

  it("choosing a made cover saves it, and the photos keep their order", async () => {
    const fd = await savedForm(PRODUCT, "use a made cover");
    expect(fd.getAll("coverStyle")).toEqual(["masthead-brand"]);
    expect(fd.get("mediaReordered")).toBe(JSON.stringify(["m1", "m2"]));
  });

  it("going back to the first photo sends \"\"", async () => {
    const fd = await savedForm({ ...PRODUCT, coverStyle: "seal-brand" }, "use the first photo");
    expect(fd.getAll("coverStyle")).toEqual([""]);
  });

  it("an unchanged choice is not sent", async () => {
    const fd = await savedForm({ ...PRODUCT, coverStyle: "seal-brand" });
    expect(fd.get("coverStyle")).toBeNull();
  });
});
