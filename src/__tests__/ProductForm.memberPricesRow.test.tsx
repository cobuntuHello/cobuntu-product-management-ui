import { describe, it, expect, vi, afterEach } from "vitest";
import { lightLook } from "@cobuntu/management-ui-shared";
import { screen, waitFor, cleanup, fireEvent, within } from "@testing-library/react";
import { ProductForm } from "../components/ProductForm";
import { renderWithConfig } from "./test-utils";
import { blankTier } from "../components/PriceEditModal/helpers";
import { memberPricingSummary, variantTakesMemberPricing } from "../components/memberPricesRow";

/**
 * The "Member prices" row for the whole product or course (T-448, boards
 * T448-ProductStep, T448-CourseStep, T448-TicketsOff, T448-TicketsAllFree):
 * one row under "For the whole product", amber, summarising the product's
 * member prices; "Off. Members pay the full price." when none; greyed while
 * every variant is free. A variant keeping its own prices says so on its row.
 */

const SEGMENTS = [
  { id: "seg-creators", name: "Creators membership" },
  { id: "seg-coach", name: "Pathseekers Coach" },
];

const tier = (o: Record<string, unknown> = {}) => ({
  ...blankTier({ currency: "EUR" }), name: "Printed guide", price: "25", ...o,
});

function stubSegments(segments: unknown[] = SEGMENTS) {
  const fetchSpy = vi.fn(async (url: string) => {
    if (/\/member-pricing\/segments(\?scope=community)?$/.test(String(url))) {
      return { ok: true, json: async () => segments } as any;
    }
    return { ok: false, json: async () => ({}) } as any;
  });
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

function renderForm(tiers: unknown[], extra: Record<string, unknown> = {}, initial: Record<string, unknown> = {}) {
  const onChange = vi.fn();
  renderWithConfig(
    <ProductForm
      communityTag="pathseekers"
      showTiers
      showMemberPricing
      ownership="community"
      page="tickets"
      onChange={onChange}
      initialData={{
        name: "P", description: "", tags: [], mediaItems: [], productFiles: [],
        isPaid: true, price: "", currency: "EUR", isRecurring: false,
        recurringInterval: "monthly", ctaText: "", tiers, ...initial,
      } as any}
      {...extra}
    />,
  );
  return onChange;
}

const lastEmit = (onChange: ReturnType<typeof vi.fn>) => onChange.mock.calls[onChange.mock.calls.length - 1][0];

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("memberPricesRow helpers", () => {
  it("a variant that charges takes member pricing; a free one does not", () => {
    expect(variantTakesMemberPricing({ price: "275", priceMode: "fixed" })).toBe(true);
    expect(variantTakesMemberPricing({ price: "0", priceMode: "fixed" })).toBe(false);
    expect(variantTakesMemberPricing({ price: "", priceMode: "fixed" })).toBe(true); // "Price needed" after Paid
    expect(variantTakesMemberPricing({ price: "0", priceMode: "pwyw" })).toBe(true);
  });

  it("summarises a variant's own overrides", () => {
    expect(memberPricingSummary({
      currency: "EUR",
      draftMemberPricing: [{ segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 }],
    } as any, SEGMENTS)).toBe("Creators membership 20% off");
  });
});

describe("ProductForm: Member prices for the whole product", () => {
  it("sits under 'Extras' and summarises the product's prices ('20% off')", async () => {
    stubSegments();
    renderForm([tier()], {}, {
      itemMemberPricing: [
        { segmentId: "seg-coach", mode: "PERCENT_OFF", value: 30 },
        { segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
      ],
    });
    const row = await screen.findByTestId("member-prices-row");
    expect(row.textContent).toContain("Member prices");
    expect(row.textContent).toContain("Creators membership 20% off · Pathseekers Coach 30% off");
    expect(within(screen.getByTestId("v2-section-extras")).getByTestId("member-prices-row")).toBe(row);
  });

  it("a course keeps it under 'Extras' too", async () => {
    stubSegments();
    renderForm([tier({ name: "Full course", price: "120" })], { productType: "COURSE" });
    await screen.findByTestId("member-prices-row");
    expect(within(screen.getByTestId("v2-section-extras")).getByTestId("member-prices-row")).toBeInTheDocument();
  });

  it("unset: Off. Members pay the full price.", async () => {
    stubSegments();
    renderForm([tier()]);
    expect((await screen.findByTestId("member-prices-row")).textContent).toContain("Off. Members pay the full price.");
  });

  it("every variant free: greyed, 'Add a paid variant first', and it does not open", async () => {
    stubSegments();
    renderForm([tier({ price: "0" })]);
    const row = await screen.findByTestId("member-prices-row");
    expect(row.textContent).toContain("Add a paid variant first");
    expect(row).toBeDisabled();
    fireEvent.click(row);
    expect(screen.queryByTestId("item-member-prices")).toBeNull();
  });

  it("hidden when the community has no membership to price for", async () => {
    const fetchSpy = stubSegments([]);
    renderForm([tier()]);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(screen.queryByTestId("member-prices-row")).toBeNull();
  });

  it("a variant with its own prices says 'Own member prices' on its row", async () => {
    stubSegments();
    renderForm([tier(), tier({ name: "Digital guide", price: "15", memberPricingSource: "OWN" })]);
    await screen.findByTestId("member-prices-row");
    expect(screen.getByRole("button", { name: /^Digital guide/ }).textContent).toContain("Own member prices");
    expect(screen.getByRole("button", { name: /^Printed guide/ }).textContent).not.toContain("Own member prices");
  });

  it("a variant the product's amount off makes free says so on its row, in amber (a warning, not the red error)", async () => {
    stubSegments();
    renderForm(
      [tier({ name: "Printed guide", price: "25" }), tier({ name: "Sticker", price: "5" })],
      {},
      { itemMemberPricing: [{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 500 }] },
    );
    await screen.findByTestId("member-prices-row");
    const warn = await screen.findByTestId("variant-row-free-warning");
    expect(warn.textContent).toBe("Pathseekers Coach would pay nothing for this variant");
    expect(lightLook(warn.getAttribute("style") ?? "")).toContain("color: #b45309");
    expect(screen.getByRole("button", { name: /^Sticker/ }).contains(warn)).toBe(true);
    expect(screen.getByRole("button", { name: /^Printed guide/ }).textContent).not.toContain("would pay nothing for this variant");
  });

  it("EQUAL to a variant's price stays a warning: the wizard still moves on (no memberPricingError)", async () => {
    stubSegments();
    const onChange = renderForm(
      [tier({ name: "Printed guide", price: "25" }), tier({ name: "Sticker", price: "5" })],
      {},
      { itemMemberPricing: [{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 500 }] },
    );
    await screen.findByTestId("variant-row-free-warning");
    expect(screen.queryByTestId("variant-row-over-price-error")).toBeNull();
    await waitFor(() => expect(lastEmit(onChange).memberPricingError).toBeNull());
  });

  it("MORE than a variant's price is an error on its row and blocks Next (memberPricingError names the variant)", async () => {
    stubSegments();
    const onChange = renderForm(
      [tier({ name: "Printed guide", price: "25" }), tier({ name: "Sticker", price: "5" })],
      {},
      { itemMemberPricing: [{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 800 }] },
    );
    const err = await screen.findByTestId("variant-row-over-price-error");
    expect(err.textContent).toBe("Pathseekers Coach gets €8 off, more than this variant costs");
    expect(lightLook(err.getAttribute("style") ?? "")).toContain("color: #b42318");
    expect(screen.getByRole("button", { name: /^Sticker/ }).contains(err)).toBe(true);
    expect(screen.queryByTestId("variant-row-free-warning")).toBeNull();
    await waitFor(() => expect(lastEmit(onChange).memberPricingError).toBe(
      "Pathseekers Coach gets €8 off, more than Sticker costs (€5). Lower the amount off or give this variant its own member prices.",
    ));
  });

  it("a variant with its own prices is not held to the product's amount off", async () => {
    stubSegments();
    const onChange = renderForm(
      [tier({ name: "Printed guide", price: "25" }), tier({ name: "Sticker", price: "5", memberPricingSource: "OWN" })],
      {},
      { itemMemberPricing: [{ segmentId: "seg-coach", mode: "FLAT_OFF", value: 800 }] },
    );
    await screen.findByTestId("member-prices-row");
    await waitFor(() => expect(lastEmit(onChange).memberPricingError).toBeNull());
    expect(screen.queryByTestId("variant-row-over-price-error")).toBeNull();
  });

  it("the old memberPricesStep prop no longer hides the row", async () => {
    stubSegments();
    renderForm([tier()], { memberPricesStep: true });
    expect(await screen.findByTestId("member-prices-row")).toBeInTheDocument();
  });

  it("saving the window emits itemMemberPricing for the host to write after create", async () => {
    stubSegments();
    const onChange = renderForm([tier({ price: "40", name: "Standard" })]);
    fireEvent.click(await screen.findByTestId("member-prices-row"));
    const win = await screen.findByTestId("item-member-prices");
    fireEvent.click(within(win).getByRole("switch", { name: "Member price for Creators membership" }));
    fireEvent.change(within(win).getByLabelText("Discount for Creators membership"), { target: { value: "20" } });
    expect(within(win).getByTestId("item-price-result").textContent).toBe("Standard €40 → €32");
    fireEvent.click(within(screen.getByTestId("item-member-prices-footer")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(lastEmit(onChange).itemMemberPricing).toEqual([
      { segmentId: "seg-creators", mode: "PERCENT_OFF", value: 20 },
    ]));
    expect((await screen.findByTestId("member-prices-row")).textContent).toContain("Creators membership 20% off");
  });

  it("a leader's community-owned item reads every tier with scope=community", async () => {
    const fetchSpy = stubSegments();
    renderForm([tier()]);
    await screen.findByTestId("member-prices-row");
    expect(fetchSpy.mock.calls.map((c) => String(c[0]))).toContain("/api/communities/pathseekers/member-pricing/segments?scope=community");
  });

  it("a seller's own item reads the public tiers", async () => {
    const fetchSpy = stubSegments();
    renderForm([tier()], { ownership: "personal" });
    await screen.findByTestId("member-prices-row");
    expect(fetchSpy.mock.calls.map((c) => String(c[0]))).toContain("/api/communities/pathseekers/member-pricing/segments");
  });
});
