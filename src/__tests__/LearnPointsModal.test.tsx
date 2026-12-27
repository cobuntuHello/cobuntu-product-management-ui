import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { LearnPointsModal } from "../components/LearnPointsModal";

/**
 * The editor for a course's "What you will learn" (option A on the design
 * canvas). The limits are enforced in the window itself, so a seller never
 * meets the server's 400: 120 characters a point, 8 points.
 */
function open(initial: string[] | null = [], over: { onSave?: any; onClose?: any } = {}) {
  const onSave = over.onSave ?? vi.fn();
  const onClose = over.onClose ?? vi.fn();
  renderWithConfig(<LearnPointsModal initial={initial} onSave={onSave} onClose={onClose} />);
  return { onSave, onClose };
}
const input = (n: number) => screen.getByLabelText(`Point ${n}`) as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch([{ method: "GET", url: /.*/, body: {} }]);
});

describe("the window", () => {
  it("seeds a row per saved point, or one empty row to type into", () => {
    open(["Plan a first step", "Spot your habits"]);
    expect(input(1).value).toBe("Plan a first step");
    expect(input(2).value).toBe("Spot your habits");
  });

  it("opens on a single empty row when there is nothing saved", () => {
    open(null);
    expect(screen.getAllByLabelText(/^Point \d$/)).toHaveLength(1);
    expect(input(1).value).toBe("");
  });

  it("has an X at the top and a muted Cancel in the footer", async () => {
    const { onClose } = open(["A"]);
    await userEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByLabelText(/close/i));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("the 120 character limit", () => {
  it("stops each input at the limit", () => {
    open(["A"]);
    expect(input(1).maxLength).toBe(120);
  });

  it("shows no counter until a point is close to the limit", () => {
    open(["x".repeat(99)]);
    expect(screen.queryByTestId("learn-point-counter")).toBeNull();
  });

  it("shows the counter from 100 characters and turns it red at 120", () => {
    open(["x".repeat(100)]);
    expect(screen.getByTestId("learn-point-counter").textContent).toBe("100/120");
    expect(screen.getByTestId("learn-point-counter").className).not.toContain("text-red-600");

    fireEvent.change(input(1), { target: { value: "x".repeat(120) } });
    expect(screen.getByTestId("learn-point-counter").textContent).toBe("120/120");
    expect(screen.getByTestId("learn-point-counter").className).toContain("text-red-600");
  });

  it("says so when a paste would overflow, and clears the note on the next keystroke", () => {
    open(["Start"]);
    fireEvent.paste(input(1), { clipboardData: { getData: () => "y".repeat(130) } });
    expect(screen.getByRole("status").textContent).toBe("Shortened to 120 characters");
    fireEvent.change(input(1), { target: { value: "Start!" } });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("stays quiet when a paste fits", () => {
    open([""]);
    fireEvent.paste(input(1), { clipboardData: { getData: () => "short" } });
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("the 8 point limit", () => {
  const eight = Array.from({ length: 8 }, (_, i) => `Point number ${i + 1}`);

  it("counts the points and lets a seller add up to the maximum", async () => {
    open(["One"]);
    expect(screen.getByTestId("learn-points-count").textContent).toBe("1 of 8 points");
    const add = screen.getByText("Add a point").closest("button") as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    await userEvent.click(add);
    expect(screen.getAllByLabelText(/^Point \d$/)).toHaveLength(2);
  });

  it("disables Add a point at 8", () => {
    open(eight);
    expect(screen.getByTestId("learn-points-count").textContent).toBe("8 of 8 points");
    expect((screen.getByText("Add a point").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("frees a slot again when a point is removed", async () => {
    open(eight);
    await userEvent.click(screen.getByLabelText("Remove point 3"));
    expect(screen.getAllByLabelText(/^Point \d$/)).toHaveLength(7);
    expect((screen.getByText("Add a point").closest("button") as HTMLButtonElement).disabled).toBe(false);
  });

  it("removing the last row leaves one empty row, never a blank window", async () => {
    open(["Only one"]);
    await userEvent.click(screen.getByLabelText("Remove point 1"));
    expect(screen.getAllByLabelText(/^Point \d$/)).toHaveLength(1);
    expect(input(1).value).toBe("");
  });
});

describe("reordering from the keyboard", () => {
  it("Alt+ArrowDown moves a point down and Alt+ArrowUp moves it back", () => {
    open(["First", "Second", "Third"]);
    fireEvent.keyDown(input(1), { key: "ArrowDown", altKey: true });
    expect([input(1).value, input(2).value, input(3).value]).toEqual(["Second", "First", "Third"]);
    fireEvent.keyDown(input(2), { key: "ArrowUp", altKey: true });
    expect([input(1).value, input(2).value, input(3).value]).toEqual(["First", "Second", "Third"]);
  });

  it("does nothing without Alt, and nothing past either end", () => {
    open(["First", "Second"]);
    fireEvent.keyDown(input(1), { key: "ArrowDown" });
    fireEvent.keyDown(input(1), { key: "ArrowUp", altKey: true });
    fireEvent.keyDown(input(2), { key: "ArrowDown", altKey: true });
    expect([input(1).value, input(2).value]).toEqual(["First", "Second"]);
  });
});

describe("saving", () => {
  it("hands back the cleaned list: trimmed, blanks dropped, order kept", async () => {
    const { onSave } = open(["  Plan a first step  ", "", "Spot your habits"]);
    await userEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(["Plan a first step", "Spot your habits"]);
  });

  it("saves an empty list when every point was cleared", async () => {
    const { onSave } = open(["Gone"]);
    fireEvent.change(input(1), { target: { value: "" } });
    await userEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith([]));
  });

  it("stays open and lets the seller try again when saving fails", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("nope"));
    open(["Keep me"], { onSave });
    await userEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    // Back to a pressable Save, with what was typed still there.
    await waitFor(() => expect(screen.getByText("Save")).toBeTruthy());
    expect(input(1).value).toBe("Keep me");
  });
});
