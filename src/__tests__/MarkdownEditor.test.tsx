import { describe, it, expect } from "vitest";
import { MarkdownEditor as Shared } from "@cobuntu/management-ui-shared";
import { MarkdownEditor } from "../ui/markdown-editor";

/**
 * There is one description editor, in management-ui-shared, with its own tests
 * there. What matters here is that this package does not grow a second one.
 */
describe("MarkdownEditor", () => {
  it("is the shared editor", () => {
    expect(MarkdownEditor).toBe(Shared);
  });
});
