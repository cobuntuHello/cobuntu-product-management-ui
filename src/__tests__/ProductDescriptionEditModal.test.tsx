/**
 * The product description quick-edit runs on the shared DescriptionDialog:
 * the editor fills the dialog, Save sits in the same row as the counter, and the X every window has. Save still PATCHes the personal route.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { act, screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithConfig, mockFetch } from "./test-utils";
import { descriptionText, loadDescriptionEditor, rewriteDescription } from "@cobuntu/management-ui-shared/testing/descriptionEditor.ts";
import { ProductDescriptionEditModal } from "../components/ProductDescriptionEditModal";

function renderModal() {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const showToast = vi.fn();
  renderWithConfig(
    <ProductDescriptionEditModal
      product={{ description: "Old text" }}
      productId="p1"
      onClose={onClose}
      onSaved={onSaved}
      showToast={showToast}
    />,
  );
  return { onClose, onSaved, showToast };
}

beforeAll(() => loadDescriptionEditor());

describe("ProductDescriptionEditModal", () => {
  it("opens the shared dialog with the saved text and the X every window has", () => {
    renderModal();
    expect(screen.getByRole("dialog", { name: "Edit description" })).toBeTruthy();
    expect(descriptionText(screen.getByRole("dialog"))).toBe("Old text");
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("Save PATCHes the trimmed description, then reports it saved", async () => {
    const fetchMock = mockFetch([
      { method: "PATCH", url: "/api/users/me/products/p1", bodyFn: (init) => JSON.parse(String(init?.body)) },
    ]);
    const { onSaved, showToast } = renderModal();
    act(() => { rewriteDescription("  New text  "); });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init.body))).toEqual({ description: "New text" });
    expect(showToast).toHaveBeenCalledWith("Description updated");
  });

  it("Cancel closes without saving", () => {
    const fetchMock = mockFetch([]);
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
