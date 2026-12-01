import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CapacityControl, parseCapacity } from "../components/PriceEditModal/CapacityControl";

/**
 * T-449, boards T449-PlacesUnlimited and T449-PlacesLimitedZero: an explicit
 * Unlimited | Limited choice where Limited may be 0. Only Unlimited stores ""
 * (saved as null); Limited always stores a number, 0 included.
 */
function Harness({ initial = "", sold = 0, max, isCourse, onValue }: { initial?: string; sold?: number; max?: number; isCourse?: boolean; onValue?: (v: string) => void }) {
  const [v, setV] = React.useState(initial);
  return (
    <>
      <CapacityControl value={v} onChange={(n) => { setV(n); onValue?.(n); }} sold={sold} max={max} isCourse={isCourse} />
      <output data-testid="stored">{JSON.stringify(v)}</output>
    </>
  );
}
const stored = () => JSON.parse(screen.getByTestId("stored").textContent!);

describe("parseCapacity", () => {
  it("reads blank as unlimited and 0 as a real cap", () => {
    expect(parseCapacity("")).toBeNull();
    expect(parseCapacity("  ")).toBeNull();
    expect(parseCapacity(null)).toBeNull();
    expect(parseCapacity("0")).toBe(0);
    expect(parseCapacity("25")).toBe(25);
  });
});

describe("CapacityControl", () => {
  it("starts on Unlimited for a blank value, with the board's copy and no stepper", () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Unlimited" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Limited" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Stock")).toBeInTheDocument();
    expect(screen.getByText("Anyone can buy this variant until sales close.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("a course says Places", () => {
    render(<Harness isCourse />);
    expect(screen.getByText("Places")).toBeInTheDocument();
  });

  it("Limited shows the stepper and stores a number; Unlimited stores blank again", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Limited" }));
    expect(stored()).toBe("1");
    expect(screen.getByText("How many can be sold before this variant is sold out.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "One more" }));
    expect(stored()).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Unlimited" }));
    expect(stored()).toBe("");
  });

  it("0 is allowed and shows the sold-out hint", () => {
    render(<Harness initial="1" />);
    expect(screen.getByRole("button", { name: "Limited" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "One fewer" }));
    expect(stored()).toBe("0");
    expect(screen.getByTestId("capacity-sold-out").textContent).toBe("0 left. This variant is sold out.");
    // Cannot go below zero.
    expect(screen.getByRole("button", { name: "One fewer" })).toBeDisabled();
  });

  it("a stored 0 opens on Limited, never as Unlimited", () => {
    render(<Harness initial="0" isCourse />);
    expect(screen.getByRole("button", { name: "Limited" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("capacity-sold-out").textContent).toBe("0 places left. This variant is sold out.");
  });

  it("clearing the field while Limited reads as 0, so it never saves as unlimited", () => {
    render(<Harness initial="5" />);
    const input = screen.getByRole("textbox", { name: "Stock" });
    fireEvent.change(input, { target: { value: "" } });
    expect(stored()).toBe("0");
    fireEvent.change(input, { target: { value: "07" } });
    expect(stored()).toBe("7");
  });

  it("respects the shared limit and the already-sold floor", () => {
    render(<Harness initial="3" sold={3} max={4} />);
    expect(screen.getByRole("button", { name: "One fewer" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "One more" }));
    expect(stored()).toBe("4");
    expect(screen.getByRole("button", { name: "One more" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Stock" }), { target: { value: "99" } });
    expect(stored()).toBe("4");
  });

  it("all sold on a capped variant reads as sold out", () => {
    const onValue = vi.fn();
    render(<Harness initial="3" sold={3} onValue={onValue} />);
    expect(screen.getByTestId("capacity-sold-out")).toBeInTheDocument();
  });
});
