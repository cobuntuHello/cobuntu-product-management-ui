import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PriceEditModal } from "../components/PriceEditModal";
import { ProductForm } from "../components/ProductForm";
import { blankTier, draftTiersToCreatePayload, formSummary, tierFormMode } from "../components/PriceEditModal/helpers";
import { buildProductCreateFormData } from "../lib/productCreatePayload";
import { renderWithConfig, mockFetch } from "./test-utils";

/**
 * T-421, products and courses: one sign-up form for every variant (the events
 * package's sharedForm.test.tsx has the same cases for tickets). A variant asks
 * the product's form unless it has its own; no switch.
 */
const SIZE = { fields: [{ id: "size", type: "SINGLE_CHOICE", label: "T-shirt size", required: true }], stepLabels: [""] };
const NOTE = { fields: [{ id: "note", type: "SHORT_TEXT", label: "Gift note" }], stepLabels: [""] };

const draftProps = (over: any = {}) => ({
  product: { price: 0, currency: "EUR", isRecurring: false, recurringInterval: "monthly" },
  productId: "", communityTag: "orbis", onClose: vi.fn(), onSaved: vi.fn(), showToast: vi.fn(),
  draftMode: true, onDraftCommit: vi.fn(), ...over,
});
const variants = () => [
  { ...blankTier({ currency: "EUR" }), localId: "v1", name: "Standard", price: "10" },
  { ...blankTier({ currency: "EUR" }), localId: "v2", name: "Deluxe", price: "20", formMode: "own" as const, draftForm: NOTE },
];

describe("what a variant asks", () => {
  it("a staged form with no choice is the variant's own; otherwise the product's", () => {
    expect(tierFormMode({ draftForm: NOTE })).toBe("own");
    expect(tierFormMode({ draftForm: null })).toBe("shared");
    expect(tierFormMode({ formMode: "shared", draftForm: NOTE })).toBe("shared");
  });
  it("the create payload carries only a variant's OWN form", () => {
    const [follows, own] = draftTiersToCreatePayload([
      { ...blankTier({ currency: "EUR" }), name: "Standard", price: "10", formMode: "shared", draftForm: NOTE },
      { ...blankTier({ currency: "EUR" }), name: "Deluxe", price: "20", formMode: "own", draftForm: NOTE },
    ]);
    expect(follows.form).toBeUndefined();
    expect(own.form).toEqual(NOTE);
  });
  it("the product's form rides the multipart create as JSON, only with variants", () => {
    const data: any = {
      name: "Tee", description: "", ctaText: "", tags: [], categoryId: null, subCategoryId: null, mediaItems: [], isPaid: true, price: "",
      currency: "EUR", viewability: "PUBLIC", accessibility: "PUBLIC", viewTierIds: [], buyTierIds: [],
      tiers: [{ ...blankTier({ currency: "EUR" }), name: "Standard", price: "10" }], sharedForm: SIZE,
    };
    const fd = buildProductCreateFormData({ data, productType: "DIGITAL", communityTag: "orbis", ownership: "personal", packageId: null, access: { view: { visibility: "PUBLIC", tierIds: [] }, buy: { visibility: "PUBLIC", tierIds: [] } }, draft: { draftId: null, savedDraftId: null, asDraft: false, step: "access" }, action: {} } as any);
    expect(JSON.parse(String(fd.get("sharedForm")))).toEqual(SIZE);
  });
  it("summarises a form's questions", () => {
    expect(formSummary({ fields: [{ label: "Name" }, { label: "Size" }] })).toBe("Name, Size");
  });
});

describe("the product's form while creating", () => {
  it("opens on it and says who asks it", async () => {
    mockFetch([]);
    renderWithConfig(<PriceEditModal {...draftProps({ initialDraftTiers: variants(), initialDraftSharedForm: SIZE, openProductForm: true })} />);
    const c = await screen.findByTestId("product-form-coverage");
    expect(c.textContent).toContain("Asked by Standard and variants you add later.");
    expect(c.textContent).toContain("Deluxe has its own form.");
  });
  it("hands the form back on Save with each variant's choice", async () => {
    mockFetch([]);
    const user = userEvent.setup();
    const props = draftProps({ initialDraftTiers: variants(), initialDraftSharedForm: SIZE, openProductForm: true });
    renderWithConfig(<PriceEditModal {...props} />);
    await screen.findByTestId("product-form-coverage");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(props.onDraftCommit).toHaveBeenCalled());
    const c = props.onDraftCommit.mock.calls[0][0];
    expect(c.sharedForm).toEqual(SIZE);
    expect(c.tiers.map((t: any) => tierFormMode(t))).toEqual(["shared", "own"]);
  });
  it("a variant shows the product's questions and can ask its own", async () => {
    mockFetch([]);
    renderWithConfig(<PriceEditModal {...draftProps({ initialDraftTiers: variants(), initialDraftSharedForm: SIZE, openTierLocalId: "v1" })} />);
    // The shared custom Select (T-456): a combobox trigger showing the choice, no native <select>.
    const asks = await screen.findByRole("combobox", { name: "This variant asks" });
    expect(asks.tagName).not.toBe("SELECT");
    expect(asks.textContent).toContain("The product's form");
    expect(screen.getByRole("button", { name: /Questions/ }).textContent).toContain("T-shirt size");
  });
  it("v1 (no product form passed) keeps each variant's own form row", async () => {
    mockFetch([]);
    renderWithConfig(<PriceEditModal {...draftProps({ initialDraftTiers: variants(), openTierLocalId: "v1" })} />);
    expect(await screen.findByRole("button", { name: /Registration form/i })).toBeTruthy();
    expect(screen.queryByText("This variant asks")).toBeNull();
  });
});

describe("the form's slices", () => {
  it("variants step shows the product-form row; the drawer (all) neither shows nor sends it", async () => {
    const onChange = vi.fn();
    renderWithConfig(<ProductForm communityTag="acme" showTiers categories={[]} onChange={onChange} page="tickets" initialData={{ sharedForm: SIZE } as any} />);
    const row = await screen.findByTestId("product-form-row");
    expect(row.textContent).toContain("T-shirt size");
    const all = vi.fn();
    renderWithConfig(<ProductForm communityTag="acme" showTiers categories={[]} onChange={all} />);
    await waitFor(() => expect(all).toHaveBeenCalled());
    expect("sharedForm" in all.mock.calls.at(-1)![0]).toBe(false);
  });
});

describe("a saved product", () => {
  const row = (id: string, name: string) => ({ id, name, description: null, capacity: null, priceMode: "fixed", publishedAt: "2026-11-01T00:00:00Z", products: { price: 1000, currency: "EUR" } });
  it("an older core without the endpoint keeps every form per variant", async () => {
    mockFetch([
      { method: "GET", url: /\/products\/p1\/tiers$/, body: [row("a", "Std")] },
      { method: "GET", url: /\/products\/p1\/shared-form$/, status: 404, body: {} },
      { method: "GET", url: /\/tiers\/a\/form$/, body: { formData: NOTE } },
    ]);
    renderWithConfig(<PriceEditModal product={{ price: 0, currency: "EUR", isRecurring: false, recurringInterval: "monthly" } as any} productId="p1" communityTag="orbis" onClose={vi.fn()} onSaved={vi.fn()} showToast={vi.fn()} openTierLocalId="a" />);
    expect(await screen.findByRole("button", { name: /Registration form/i })).toBeTruthy();
    expect(screen.queryByText("This variant asks")).toBeNull();
  });
});
