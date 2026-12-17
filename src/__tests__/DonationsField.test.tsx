/**
 * Donations on the product create-wizard pricing step (T-529).
 *
 * The editor lives in @cobuntu/management-ui-shared; this pins what is the
 * PRODUCT's about it: the plain row, the window that holds the switch AND every
 * setting, the "variant" wording, and the Stripe gate that blocks the SAVE.
 *
 * T-529 reversed the older design (switch on the row, window only once on):
 * hosts found a card with a toggle confusing. The row is plain (state on the
 * right, a chevron) and the window owns the on/off switch.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, within, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DonationsField } from "../components/PriceEditModal/DonationsField";
import type { DonationDraft } from "../components/PriceEditModal/types";

afterEach(() => cleanup());

const draft = (over: Partial<DonationDraft> = {}): DonationDraft => ({
  enabled: false,
  mode: "fixed",
  amounts: [""],
  minAmount: "",
  label: "",
  currency: "EUR",
  ...(over as any),
});

function setup(over: Partial<DonationDraft> = {}) {
  const onUpdate = vi.fn();
  render(<DonationsField donation={draft(over)} onUpdate={onUpdate} defaultCurrency="EUR" />);
  return { onUpdate, user: userEvent.setup() };
}

describe("DonationsField: the row is plain, the window owns the switch", () => {
  it("has no switch on the row; nothing expands inline", () => {
    setup();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.getByTestId("donations-row")).toBeInTheDocument();
    expect(screen.queryByText(/how buyers give/i)).not.toBeInTheDocument();
  });

  it("states Off, and says what it is for, in a product's words", () => {
    setup({ enabled: false });
    expect(screen.getByText("Off")).toBeInTheDocument();
    expect(screen.getByText(/optional extra on top of any variant price/i)).toBeInTheDocument();
  });

  it("opens the window even while off, with the switch inside", async () => {
    const { user } = setup({ enabled: false });
    await user.click(screen.getByTestId("donations-row"));
    expect(screen.getByRole("switch", { name: /enable donations/i })).toBeInTheDocument();
    expect(screen.queryByText(/how buyers give/i)).not.toBeInTheDocument();
  });

  it("turning it on in the window shows the settings, and Save sends one update", async () => {
    const { onUpdate, user } = setup({ enabled: false });
    await user.click(screen.getByTestId("donations-row"));
    await user.click(screen.getByRole("switch", { name: /enable donations/i }));
    expect(screen.getByText(/how buyers give/i)).toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toMatchObject({ enabled: true });
  });

  it("Cancel throws the draft away", async () => {
    const { onUpdate, user } = setup({ enabled: false });
    await user.click(screen.getByTestId("donations-row"));
    await user.click(screen.getByRole("switch", { name: /enable donations/i }));
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.queryByText(/how buyers give/i)).not.toBeInTheDocument();
  });

  it("a product asks at checkout only: no 'when to ask'", async () => {
    const { user } = setup({ enabled: true, amounts: ["5"] });
    await user.click(screen.getByTestId("donations-row"));
    expect(screen.queryByText(/when to ask/i)).not.toBeInTheDocument();
  });

  it("never says ticket or event", async () => {
    const { user } = setup({ enabled: true, amounts: ["5"] });
    expect(screen.queryByText(/ticket/i)).not.toBeInTheDocument();
    await user.click(screen.getByTestId("donations-row"));
    expect(screen.queryByText(/ticket/i)).not.toBeInTheDocument();
  });
});

describe("DonationsField: Stripe gate (block the save, not just the look)", () => {
  /*
   * Donations are charged through the same Connect account a priced variant is,
   * so they need the same gate. `stripeConnected`/`onNeedsStripe` are optional:
   * omitted, nothing is gated.
   */
  function gated(over: Partial<DonationDraft> = {}) {
    const onUpdate = vi.fn();
    const onNeedsStripe = vi.fn();
    render(
      <DonationsField
        donation={draft(over)}
        onUpdate={onUpdate}
        defaultCurrency="EUR"
        stripeConnected={false}
        onNeedsStripe={onNeedsStripe}
      />,
    );
    return { onUpdate, onNeedsStripe, user: userEvent.setup() };
  }

  it("the row says Needs Stripe", () => {
    gated();
    expect(screen.getByText("Needs Stripe")).toBeInTheDocument();
  });

  it("the window shows the notice, locks the switch and blocks Save", async () => {
    const { onUpdate, onNeedsStripe, user } = gated();
    await user.click(screen.getByTestId("donations-row"));
    expect(screen.getByTestId("donations-stripe-notice")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /enable donations/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    // The row's own text also says "Connect Stripe first", so scope to the notice.
    await user.click(within(screen.getByTestId("donations-stripe-notice")).getByRole("button", { name: /connect stripe/i }));
    expect(onNeedsStripe).toHaveBeenCalledTimes(1);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("refuses to SAVE an already-on donation while disconnected: blocks the save, not merely the switch", async () => {
    const { onUpdate, onNeedsStripe, user } = gated({ enabled: true, amounts: ["5"] });
    await user.click(screen.getByTestId("donations-row"));
    await user.click(screen.getByRole("button", { name: /^any amount$/i }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(onNeedsStripe).toHaveBeenCalled();
  });

  it("still lets a seller who lost Stripe switch donations OFF", async () => {
    const { onUpdate, user } = gated({ enabled: true, amounts: ["5"] });
    await user.click(screen.getByTestId("donations-row"));
    await user.click(screen.getByRole("switch", { name: /enable donations/i }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toMatchObject({ enabled: false });
  });

  it("allows every write once connected (the default)", async () => {
    const { onUpdate, user } = setup({ enabled: false });
    await user.click(screen.getByTestId("donations-row"));
    await user.click(screen.getByRole("switch", { name: /enable donations/i }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(onUpdate.mock.calls[0][0]).toMatchObject({ enabled: true });
  });

  it("renders the owner pair the wizard hands it", async () => {
    render(
      <DonationsField
        donation={draft()}
        onUpdate={vi.fn()}
        defaultCurrency="EUR"
        stripeConnected={false}
        onNeedsStripe={vi.fn()}
        stripePair={<span data-testid="owner-pair" />}
      />,
    );
    await userEvent.setup().click(screen.getByTestId("donations-row"));
    expect(screen.getByTestId("owner-pair")).toBeInTheDocument();
  });
});

describe("DonationsField: the row summarises the live config", () => {
  it("says On and lists the suggested amounts", () => {
    setup({ enabled: true, amounts: ["5", "10", "25"] });
    expect(screen.getByText("On")).toBeInTheDocument();
    expect(screen.getByText("€5 · €10 · €25")).toBeInTheDocument();
  });

  it("reports a pay-what-you-want minimum", () => {
    setup({ enabled: true, mode: "pwyw", minAmount: "3" });
    expect(screen.getByText("Any amount · min €3")).toBeInTheDocument();
  });

  it("reports an unbounded pay-what-you-want", () => {
    setup({ enabled: true, mode: "pwyw", minAmount: "" });
    expect(screen.getByText("Any amount")).toBeInTheDocument();
  });
});
