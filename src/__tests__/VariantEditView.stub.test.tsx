import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { V2WindowProvider } from "@cobuntu/management-ui-shared";
import { renderWithConfig } from "./test-utils";
import { VariantEditView } from "../components/PriceEditModal/VariantEditView";
import { blankTier } from "../components/PriceEditModal/helpers";
import type { DraftTier } from "../components/PriceEditModal/types";

/**
 * T-451 (boards EditTicket-Top, EditTicket-Full, EditTicket-StubFocus) and
 * T-456 (EditTicket-AsksOpen) on the product variant editor inside a v2 window.
 */
const byId = (id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not rendered`);
  return el;
};

function Harness({ initial, isDigital = false }: { initial: Partial<DraftTier>; isDigital?: boolean }) {
  const [t, setT] = React.useState<DraftTier>({ ...blankTier(), ...initial });
  return (
    <V2WindowProvider>
      <VariantEditView
        t={t}
        onUpdate={(p) => setT((x) => ({ ...x, ...p }))}
        isDigital={isDigital}
        communityTag="acme"
        onOpenStep={vi.fn()}
        productForm={{ form: null, mode: "shared", onChooseMode: vi.fn(), onOpenProductForm: vi.fn() }}
      />
    </V2WindowProvider>
  );
}

describe("variant stub (T-451)", () => {
  it("keeps VARIANT | PRICE, with the price big and the currency apart from it", () => {
    renderWithConfig(<Harness initial={{ name: "Standard", price: "40", currency: "EUR" }} />);
    expect(screen.getByTestId("variant-card-v2")).toBeInTheDocument();
    expect(byId("variant-v2-name")).toHaveValue("Standard");
    const price = byId("variant-v2-price") as HTMLInputElement;
    expect(price.value).toBe("40");
    expect(price.style.fontSize).toBe("34px");
    expect(price.style.fontWeight).toBe("700");
    expect(screen.getByTestId("variant-price-currency").textContent).toBe("€");
  });

  it("the name shows its n/80 count while focused, and is capped at 80", () => {
    renderWithConfig(<Harness initial={{ name: "Early-bird founders pass" }} />);
    const name = byId("variant-v2-name");
    expect(name).toHaveAttribute("maxLength", "80");
    expect(screen.queryByTestId("variant-name-count")).toBeNull();
    fireEvent.focus(name);
    expect(screen.getByTestId("variant-name-count").textContent).toBe("24 / 80");
    fireEvent.blur(name);
    expect(screen.queryByTestId("variant-name-count")).toBeNull();
  });

  it("the description left the stub for its own box with a live n/200 count", () => {
    renderWithConfig(<Harness initial={{ name: "Standard" }} />);
    const card = screen.getByTestId("variant-card-v2");
    const desc = byId("variant-v2-desc") as HTMLTextAreaElement;
    expect(desc.tagName).toBe("TEXTAREA");
    expect(card.contains(desc)).toBe(false);
    expect(desc).toHaveAttribute("maxLength", "200");
    expect(desc).toHaveAttribute("placeholder", "Add what's included (optional)");
    expect(screen.getByTestId("variant-desc-count").textContent).toBe("0 / 200");
    fireEvent.change(desc, { target: { value: "Signed copy" } });
    expect(screen.getByTestId("variant-desc-count").textContent).toBe("11 / 200");
  });

  it("stock is the explicit Unlimited | Limited control (T-449)", () => {
    renderWithConfig(<Harness initial={{ name: "Standard", capacity: "0" }} />);
    expect(screen.getByRole("button", { name: "Limited" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("capacity-sold-out")).toBeInTheDocument();
  });
});

describe("no native selects in the editor (T-456)", () => {
  it("physical: condition, parcel and the form choice are custom comboboxes", () => {
    const { container } = renderWithConfig(<Harness initial={{ name: "Standard" }} />);
    expect(container.ownerDocument.querySelector("select")).toBeNull();
    const asks = screen.getByRole("combobox", { name: "This variant asks" });
    expect(asks.textContent).toContain("The product's form");
    expect(screen.getByRole("combobox", { name: "Condition" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Parcel size" })).toBeInTheDocument();
  });

  it("opening the form choice lists both answers as options", () => {
    renderWithConfig(<Harness initial={{ name: "Standard" }} />);
    fireEvent.click(screen.getByRole("combobox", { name: "This variant asks" }));
    const list = screen.getByRole("listbox");
    expect(list).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /The product's form/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Its own form/ })).toBeInTheDocument();
  });
});
