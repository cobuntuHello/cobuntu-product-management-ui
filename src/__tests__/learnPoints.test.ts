import { describe, it, expect } from "vitest";
import {
  MAX_LEARN_POINTS, MAX_LEARN_POINT_LENGTH,
  cleanLearnPoints, learnPointsOf, sameLearnPoints, moveRow, toRows, emptyRow,
} from "../lib/learnPoints";

/**
 * A course's "What you will learn": the limits (8 points of 120 characters)
 * match the backend, which answers anything over them with a 400.
 */
describe("cleanLearnPoints", () => {
  it("trims, drops blanks and keeps the order", () => {
    expect(cleanLearnPoints(["  One  ", "", "   ", "Two"])).toEqual(["One", "Two"]);
  });

  it("cuts a point at the limit and the list at the maximum", () => {
    const long = "x".repeat(MAX_LEARN_POINT_LENGTH + 30);
    expect(cleanLearnPoints([long])[0]).toHaveLength(MAX_LEARN_POINT_LENGTH);
    const many = Array.from({ length: MAX_LEARN_POINTS + 3 }, (_, i) => `Point ${i + 1}`);
    expect(cleanLearnPoints(many)).toHaveLength(MAX_LEARN_POINTS);
  });

  it("treats missing input as none", () => {
    expect(cleanLearnPoints(null)).toEqual([]);
    expect(cleanLearnPoints(undefined)).toEqual([]);
  });
});

describe("learnPointsOf", () => {
  it("reads the list off a product, and nothing else", () => {
    expect(learnPointsOf({ learnPoints: ["A", "B"] })).toEqual(["A", "B"]);
    expect(learnPointsOf({ learnPoints: null })).toEqual([]);
    expect(learnPointsOf({})).toEqual([]);
    expect(learnPointsOf(null)).toEqual([]);
    expect(learnPointsOf({ learnPoints: "A, B" })).toEqual([]);
    // A malformed element is dropped, the rest survives.
    expect(learnPointsOf({ learnPoints: ["A", 5, null, "B"] })).toEqual(["A", "B"]);
  });
});

describe("sameLearnPoints", () => {
  it("compares what would be saved, so blanks and spacing are not a change", () => {
    expect(sameLearnPoints(["A", "B"], ["A", "B"])).toBe(true);
    expect(sameLearnPoints(["A", ""], ["  A  "])).toBe(true);
    expect(sameLearnPoints(null, [])).toBe(true);
    expect(sameLearnPoints(["A"], ["B"])).toBe(false);
    expect(sameLearnPoints(["A", "B"], ["B", "A"])).toBe(false);
  });
});

describe("moveRow", () => {
  it("moves one row and leaves the input alone", () => {
    const rows = ["a", "b", "c"];
    expect(moveRow(rows, 0, 2)).toEqual(["b", "c", "a"]);
    expect(rows).toEqual(["a", "b", "c"]);
  });

  it("ignores a move off either end", () => {
    expect(moveRow(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveRow(["a", "b"], 1, 2)).toEqual(["a", "b"]);
    expect(moveRow(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});

describe("rows", () => {
  it("always gives one empty row to type into, with unique ids", () => {
    const rows = toRows([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe("");
    expect(new Set([...toRows(["a", "b"]).map((r) => r.id), emptyRow().id]).size).toBe(3);
  });
});
