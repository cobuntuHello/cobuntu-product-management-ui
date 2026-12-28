import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import * as React from "react";

/*
 * The product's cover in the form (backend docs/features/listing-covers.md).
 * With the product's id (the wizard's draft row, or the product being edited)
 * the photos offer the cover picker; the choice is emitted only once the
 * seller makes it, or when the caller seeded it, so a form that never offered
 * the picker never clears one. The photo manager is the shared one (tested in
 * management-ui-shared), stubbed to report the cover it is given and to choose.
 */

const h = vi.hoisted(() => ({ cover: undefined as any }));
vi.mock("@cobuntu/management-ui-shared", async (orig) => {
  const real = await orig<Record<string, unknown>>();
  return {
    ...real,
    MediaManager: (p: any) => {
      h.cover = p.cover;
      return p.cover ? <button type="button" onClick={() => p.cover.onStyleChange("seal-page")}>use a made cover</button> : null;
    },
  };
});

import { ProductForm, type ProductFormData } from "../components/ProductForm";
import { renderWithConfig } from "./test-utils";

const initialData = {
  name: "Wheel throwing", description: "", tags: [], mediaItems: [], productFiles: [],
  isPaid: false, price: "", currency: "EUR", isRecurring: false, recurringInterval: "monthly" as const, ctaText: "",
};
const last = (onChange: ReturnType<typeof vi.fn>): ProductFormData => onChange.mock.calls.at(-1)![0];

describe("ProductForm: the cover", () => {
  it("offers no cover without the product's id, as before", async () => {
    const onChange = vi.fn();
    renderWithConfig(<ProductForm communityTag="orbis" initialData={initialData} onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(h.cover ?? null).toBeNull();
  });

  it("draws the made cover from the product's id, name, kind and seller", async () => {
    renderWithConfig(
      <ProductForm communityTag="orbis" listingId="p-1" productType="COURSE" ownership="community" communityName="Orbis"
        initialData={initialData} onChange={vi.fn()} />,
    );
    await waitFor(() => expect(h.cover).toBeTruthy());
    expect(h.cover.listing).toMatchObject({ kind: "course", id: "p-1", name: "Wheel throwing", sellerName: "Orbis" });
    expect(h.cover.style).toBeNull();
  });

  it("emits no coverStyle until the seller chooses, then the choice", async () => {
    const onChange = vi.fn();
    renderWithConfig(<ProductForm communityTag="orbis" listingId="p-1" initialData={initialData} onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(last(onChange)).not.toHaveProperty("coverStyle");
    fireEvent.click(await screen.findByRole("button", { name: "use a made cover" }));
    await waitFor(() => expect(last(onChange).coverStyle).toBe("seal-page"));
  });

  it("seeds from initialData (the product being edited) and emits it back", async () => {
    const onChange = vi.fn();
    renderWithConfig(<ProductForm communityTag="orbis" listingId="p-1" initialData={{ ...initialData, coverStyle: "plate-deep" }} onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(last(onChange).coverStyle).toBe("plate-deep");
    expect(h.cover.style).toBe("plate-deep");
  });
});
