import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, waitFor, cleanup } from "@testing-library/react";
import { ProductForm } from "../components/ProductForm";
import { renderWithConfig } from "./test-utils";
import { blankTier } from "../components/PriceEditModal/helpers";

/**
 * ProductForm's `memberPricingApi`: a host whose API is on another origin with
 * a Bearer token (the admin app) points the memberships read there, so the
 * "Member prices" row can load. Without it the read stays same-origin with no
 * headers, which is what the community app's cookie session needs.
 */

const SEGMENTS = [{ id: "seg-creators", name: "Creators membership" }];

function stubFetch() {
  const fetchSpy = vi.fn(async (url: string, _init?: RequestInit) => {
    if (/\/member-pricing\/segments(\?scope=community)?$/.test(String(url))) {
      return { ok: true, json: async () => SEGMENTS } as any;
    }
    return { ok: false, json: async () => ({}) } as any;
  });
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

function renderForm(extra: Record<string, unknown> = {}) {
  renderWithConfig(
    <ProductForm
      communityTag="pathseekers"
      showTiers
      showMemberPricing
      ownership="community"
      memberPricingScope="community"
      page="tickets"
      initialData={{
        name: "P", description: "", tags: [], mediaItems: [], productFiles: [],
        isPaid: true, price: "", currency: "EUR", isRecurring: false,
        recurringInterval: "monthly", ctaText: "",
        tiers: [{ ...blankTier({ currency: "EUR" }), name: "Guide", price: "25" }],
      } as any}
      {...extra}
    />,
  );
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ProductForm memberPricingApi", () => {
  it("reads the memberships same-origin with no headers when the host gives no API", async () => {
    const f = stubFetch();
    renderForm();
    await waitFor(() => expect(f).toHaveBeenCalled());
    const call = f.mock.calls.find(([u]) => String(u).includes("member-pricing/segments"))!;
    expect(call[0]).toBe("/api/communities/pathseekers/member-pricing/segments?scope=community");
    expect(call[1]).toBeUndefined();
  });

  it("reads them from the host's API with its headers when it gives one", async () => {
    const f = stubFetch();
    renderForm({
      memberPricingApi: { apiBaseUrl: "https://api.example.com", authHeaders: () => ({ Authorization: "Bearer t1" }) },
    });
    await waitFor(() => expect(f).toHaveBeenCalled());
    const call = f.mock.calls.find(([u]) => String(u).includes("member-pricing/segments"))!;
    expect(call[0]).toBe("https://api.example.com/api/communities/pathseekers/member-pricing/segments?scope=community");
    expect(call[1]).toEqual({ headers: { Authorization: "Bearer t1" } });
    // The row loads from that answer.
    const row = await screen.findByTestId("member-prices-row");
    expect(row.textContent).toContain("Member prices");
  });
});
