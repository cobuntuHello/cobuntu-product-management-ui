import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ProductForm } from "../components/ProductForm";
import { blankTier } from "../components/PriceEditModal/helpers";

/**
 * Covers feat/wizard-presets-and-banners's pricing-step changes:
 *   1. The "Variants" title/subtext + wrapper card are gone; tier cards
 *      still render standalone.
 *   2. The three preset cards derive their "selected" state from the actual
 *      tier/donation config, in all four combinations the spec calls out.
 *   3. The reset-confirm (DiscardPrompt) gate: raised only once the seller
 *      has manually touched config a preset tap would overwrite.
 *   4. The dismissible pricing tip's dismiss behavior.
 *
 * Behavioral assertions, not snapshots — per this repo's test conventions.
 */

const base = { communityTag: "acme", onChange: vi.fn(), showTiers: true, categories: [] as any[] };

function connectStripe() {
  return mockFetch([
    { method: "GET", url: /\/stripe\/connected$/, body: { connected: true } },
  ]);
}

/** Turn donations on the way a seller does since T-529: row, switch, Save. */
function enableDonationsByHand() {
  fireEvent.click(screen.getByTestId("donations-row"));
  fireEvent.click(screen.getByRole("switch", { name: /enable donations/i }));
  fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
}

describe("the old Variants header and wrapper card are gone", () => {
  it("no longer renders the 'Variants' title or its subtext", () => {
    renderWithConfig(<ProductForm {...base} />);
    expect(screen.queryByText("Variants")).not.toBeInTheDocument();
    expect(screen.queryByText(/Open one to add its downloadable content/)).not.toBeInTheDocument();
  });

  it("still renders the seeded tier as its own standalone card", () => {
    renderWithConfig(<ProductForm {...base} initialData={{ tiers: [blankTier({ currency: "EUR" })] }} />);
    expect(screen.getByText("Standard")).toBeInTheDocument();
    // "Add variant" is discoverable directly below the last tier card now,
    // with no enclosing wrapper or dashed-card panel around the list.
    expect(screen.getByText("Add variant")).toBeInTheDocument();
  });

  it("documents the removal with a WHY comment, not just deleted code", () => {
    const src = readFileSync(resolve(__dirname, "../components/ProductForm.tsx"), "utf8");
    expect(src).toContain("old in-card \"Variants\" title + subtext and the enclosing");
  });
});

describe("preset-card selection sync", () => {
  const seedTier = (price: string) => ({ ...blankTier({ currency: "EUR" }), price });

  it("selects Free when price is 0 and donations are off", () => {
    renderWithConfig(<ProductForm {...base} initialData={{ tiers: [seedTier("0")] }} />);
    expect(screen.getByRole("button", { name: /^No charge$/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Paid/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "No charge, with donations" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows the pick as a brand ring, one treatment for every preset (refined look)", () => {
    renderWithConfig(<ProductForm {...base} initialData={{ tiers: [seedTier("0")] }} />);
    const picked = screen.getByRole("button", { name: /^No charge$/ });
    expect(picked.className).toContain("shadow-[inset_0_0_0_1px_var(--brand-color,#151515)]");
    expect(picked.className).not.toMatch(/emerald|violet|blue-/);
    expect(screen.getByRole("button", { name: /^Paid/ }).className).toContain("border-black/[.08]");
  });

  it("selects Paid when price is positive and donations are off", () => {
    renderWithConfig(<ProductForm {...base} initialData={{ tiers: [seedTier("25")] }} />);
    expect(screen.getByRole("button", { name: /^Paid/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^No charge$/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("selects No charge, with donations when price is 0 and donations are on", () => {
    renderWithConfig(<ProductForm {...base} initialData={{
      tiers: [seedTier("0")],
      donation: { enabled: true, mode: "fixed", amounts: ["5"], minAmount: "", currency: "EUR", label: "" },
    }} />);
    expect(screen.getByRole("button", { name: "No charge, with donations" })).toHaveAttribute("aria-pressed", "true");
  });

  it("still highlights Paid when price is positive AND donations are on (closest match, per spec)", () => {
    renderWithConfig(<ProductForm {...base} initialData={{
      tiers: [seedTier("25")],
      donation: { enabled: true, mode: "fixed", amounts: ["5"], minAmount: "", currency: "EUR", label: "" },
    }} />);
    expect(screen.getByRole("button", { name: /^Paid/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "No charge, with donations" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("reset-confirm guard on preset taps", () => {
  // These tests are about the discard-confirm flow, not the Stripe gate —
  // pass a connected override so "No charge, with donations" / the donations row
  // behave exactly as they did before the gate existed.
  const connected = { stripeStatusOverride: { connected: true } };

  it("applies immediately with no modal on a pristine form", () => {
    renderWithConfig(<ProductForm {...base} {...connected} />);
    fireEvent.click(screen.getByRole("button", { name: "No charge, with donations" }));
    // No discard prompt — nothing was configured yet to lose.
    expect(screen.queryByText("Replace your pricing setup?")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No charge, with donations" })).toHaveAttribute("aria-pressed", "true");
  });

  it("applies immediately when the tapped preset already matches the current state", () => {
    renderWithConfig(<ProductForm {...base} {...connected} initialData={{ tiers: [blankTier({ currency: "EUR" })] }} />);
    fireEvent.click(screen.getByRole("button", { name: /^No charge$/ }));
    expect(screen.queryByText("Replace your pricing setup?")).not.toBeInTheDocument();
  });

  it("confirms before overwriting donation config the seller set manually", async () => {
    renderWithConfig(<ProductForm {...base} {...connected} />);
    // Manually enable donations via the real donations field (sets the
    // pricingDirty flag), not via a preset tap. Since T-529 the switch lives
    // in the donations window: open the row, turn it on, Save.
    enableDonationsByHand();

    fireEvent.click(screen.getByRole("button", { name: /^No charge$/ }));
    expect(screen.getByText("Replace your pricing setup?")).toBeInTheDocument();

    // Cancelling keeps the manual config intact.
    fireEvent.click(screen.getByRole("button", { name: "Keep my setup" }));
    expect(screen.queryByText("Replace your pricing setup?")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No charge, with donations" })).toHaveAttribute("aria-pressed", "true");
  });

  it("applies the preset once the discard is confirmed", async () => {
    renderWithConfig(<ProductForm {...base} {...connected} />);
    enableDonationsByHand();

    fireEvent.click(screen.getByRole("button", { name: /^No charge$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use preset" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^No charge$/ })).toHaveAttribute("aria-pressed", "true");
    });
  });
});

describe("pricing tip banner dismiss", () => {
  it("renders the tip and removes it once dismissed", async () => {
    // Dismiss now plays a short close transition before unmounting (local
    // "closing" state + setTimeout in DismissibleTipBanner), so the removal
    // is asynchronous — wait for it instead of asserting immediately.
    renderWithConfig(<ProductForm {...base} />);
    expect(screen.getByText("Good to know")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => {
      expect(screen.queryByText("Good to know")).not.toBeInTheDocument();
    });
  });
});

describe("the Paid preset respects the Stripe-connected gate", () => {
  // The card is now ALWAYS a real click target (product-owner feedback: a
  // dead disabled card with nothing to click was worse than one that guides
  // the seller toward connecting Stripe) — never `disabled`. It stays
  // visually muted and does not apply the preset until Stripe is connected.
  it("stays clickable (not disabled) and does not apply the preset until the community has a connected account", () => {
    renderWithConfig(<ProductForm {...base} />);
    const paidButton = screen.getByRole("button", { name: /^Paid/ });
    expect(paidButton).not.toBeDisabled();
    expect(within(paidButton).getByText(/Connect Stripe to sell for a price/)).toBeInTheDocument();
    fireEvent.click(paidButton);
    expect(paidButton).toHaveAttribute("aria-pressed", "false");
  });

  it("confirms before leaving for Stripe Connect, rather than redirecting immediately", () => {
    const hrefSpy = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, set href(v: string) { hrefSpy(v); } },
      writable: true,
    });
    renderWithConfig(
      <ProductForm {...base} stripeStatusOverride={{ connected: false, connectUrl: "https://connect.stripe.com/x" }} />,
    );
    const paidButton = screen.getByRole("button", { name: /^Paid/ });
    fireEvent.click(paidButton);
    // No immediate navigation — a confirm dialog interrupts first.
    expect(hrefSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/Connect Stripe to accept payments/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Continue to Stripe/ }));
    expect(hrefSpy).toHaveBeenCalledWith("https://connect.stripe.com/x");
  });

  it("drops the Stripe-connect hint once useStripeStatus resolves connected: true, and clicking applies the preset path (not a navigation)", async () => {
    connectStripe();
    renderWithConfig(<ProductForm {...base} />);
    const paidButton = screen.getByRole("button", { name: /^Paid/ });
    await waitFor(() => {
      expect(within(paidButton).queryByText(/Connect Stripe to sell for a price/)).not.toBeInTheDocument();
    });
    // Clicking now goes through tapPricingPreset rather than the
    // connect-Stripe redirect — the rich description (not the connect hint)
    // stays on screen.
    fireEvent.click(paidButton);
    expect(screen.getByText(/Buyers pay to get access/)).toBeInTheDocument();
  });

  it("opens the price editor after applying Paid, since clearing the price to blank gives no other visible feedback", async () => {
    connectStripe();
    renderWithConfig(<ProductForm {...base} />);
    const paidButton = await screen.findByRole("button", { name: /^Paid/ });
    await waitFor(() => {
      expect(within(paidButton).queryByText(/Connect Stripe to sell for a price/)).not.toBeInTheDocument();
    });
    fireEvent.click(paidButton);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("stripeStatusOverride wins over the internal useStripeStatus check", () => {
    // No mockFetch stub here on purpose: the internal hook's own fetch would
    // fail with "Unmocked fetch" if it were ever awaited for this assertion,
    // which proves the override short-circuits it synchronously (the override
    // path sets `loading: false, known: true` immediately, no fetch needed).
    // The internal hook still runs (same hook order every render) and is
    // left to resolve `connected: false` in the background — irrelevant,
    // since the override must win.
    renderWithConfig(<ProductForm {...base} stripeStatusOverride={{ connected: true }} />);
    const paidButton = screen.getByRole("button", { name: /^Paid/ });
    expect(within(paidButton).queryByText(/Connect Stripe to sell for a price/)).not.toBeInTheDocument();
    fireEvent.click(paidButton);
    expect(screen.getByText(/Buyers pay to get access/)).toBeInTheDocument();
  });
});

describe("the 'No charge, with donations' preset respects the same Stripe-connected gate", () => {
  // Donations are charged through the same Connect account a priced tier is
  // — this used to have NO Stripe awareness at all; it now mirrors "Paid"
  // exactly: muted visual + redirect-to-connect, never a disabled dead card.
  it("stays clickable, shows the locked copy, and does not enable donations until connected", () => {
    renderWithConfig(<ProductForm {...base} />);
    const donationsButton = screen.getByRole("button", { name: "No charge, with donations" });
    expect(donationsButton).not.toBeDisabled();
    expect(within(donationsButton).getByText(/Connect Stripe to sell for a price/)).toBeInTheDocument();
    fireEvent.click(donationsButton);
    expect(donationsButton).toHaveAttribute("aria-pressed", "false");
  });

  it("confirms before leaving for Stripe Connect from the donations card too", () => {
    const hrefSpy = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, set href(v: string) { hrefSpy(v); } },
      writable: true,
    });
    renderWithConfig(
      <ProductForm {...base} stripeStatusOverride={{ connected: false, connectUrl: "https://connect.stripe.com/x" }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "No charge, with donations" }));
    expect(hrefSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/Connect Stripe to accept payments/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Continue to Stripe/ }));
    expect(hrefSpy).toHaveBeenCalledWith("https://connect.stripe.com/x");
  });

  it("applies once connected", async () => {
    connectStripe();
    renderWithConfig(<ProductForm {...base} />);
    const donationsButton = await screen.findByRole("button", { name: "No charge, with donations" });
    await waitFor(() => {
      expect(within(donationsButton).queryByText(/Connect Stripe to sell for a price/)).not.toBeInTheDocument();
    });
    fireEvent.click(donationsButton);
    expect(donationsButton).toHaveAttribute("aria-pressed", "true");
  });

  it("the donations ROW (DonationsField) is also locked while disconnected — the tile isn't the only path to it", () => {
    renderWithConfig(<ProductForm {...base} />);
    // The donations window must refuse to enable donations directly,
    // bypassing the preset tile entirely, while Stripe isn't connected: its
    // switch is locked and Save is blocked.
    fireEvent.click(screen.getByTestId("donations-row"));
    expect(screen.getByRole("switch", { name: /enable donations/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: /enable donations/i }));
    // Blocked: the preset card never flips to selected.
    expect(screen.getByRole("button", { name: "No charge, with donations" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("ownership-aware Stripe status (no override supplied)", () => {
  it("defaults to the community-scoped endpoint when `ownership` is omitted", async () => {
    const fetchFn = mockFetch([
      { method: "GET", url: /\/api\/communities\/acme\/stripe\/connected$/, body: { connected: true } },
    ]);
    renderWithConfig(<ProductForm {...base} />);
    await waitFor(() => expect(fetchFn).toHaveBeenCalled());
    const urls = fetchFn.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => /\/api\/communities\/acme\/stripe\/connected$/.test(u))).toBe(true);
    expect(urls.some((u) => /\/api\/users\/me\/stripe\/status$/.test(u))).toBe(false);
  });

  it("hits the user-scoped endpoint instead when ownership=\"personal\"", async () => {
    const fetchFn = mockFetch([
      { method: "GET", url: /\/api\/users\/me\/stripe\/status$/, body: { connected: true } },
    ]);
    renderWithConfig(<ProductForm {...base} ownership="personal" />);
    await waitFor(() => expect(fetchFn).toHaveBeenCalled());
    const urls = fetchFn.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => /\/api\/users\/me\/stripe\/status$/.test(u))).toBe(true);
    expect(urls.some((u) => /\/api\/communities\/acme\/stripe\/connected$/.test(u))).toBe(false);
  });
});
