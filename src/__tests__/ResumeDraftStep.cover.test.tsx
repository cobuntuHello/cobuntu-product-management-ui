/*
 * Every draft gets its made cover in the drafts list: the list carries no
 * picture, and the same artwork on every visit is what tells rows apart.
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { ResumeDraftStep } from "../create-wizard/ResumeDraftStep";

const draft = (id: string, over: Record<string, unknown> = {}) => ({
  id, kind: "product" as const, name: `Draft ${id}`, draftStep: null, updatedAt: "2026-12-27T10:00:00Z", communityId: null, ...over,
});

describe("the drafts list", () => {
  it("gives every draft its made cover", () => {
    const { container } = render(<ResumeDraftStep drafts={[draft("a"), draft("b", { name: null })]} onResume={vi.fn()} communityName="Pathseekers" />);
    expect(container.querySelectorAll("[data-cover]")).toHaveLength(2);
  });

  it("draws a course's draft as a course in the course wizard, and honours a draft's own type", () => {
    const course = render(<ResumeDraftStep drafts={[draft("c")]} onResume={vi.fn()} communityName="Pathseekers" wizardKind="course" />);
    const physical = render(<ResumeDraftStep drafts={[draft("p", { productType: "PHYSICAL" })]} onResume={vi.fn()} communityName="Pathseekers" />);
    const digital = render(<ResumeDraftStep drafts={[draft("d")]} onResume={vi.fn()} communityName="Pathseekers" />);
    const markOf = (c: HTMLElement) => c.querySelector("[data-cover] svg")?.getAttribute("class") ?? "";
    expect(markOf(course.container)).toMatch(/graduation/i);
    expect(markOf(physical.container)).toMatch(/package/i);
    expect(markOf(digital.container)).toMatch(/file/i);
  });
});
