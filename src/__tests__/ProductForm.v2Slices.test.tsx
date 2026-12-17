import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithConfig } from "./test-utils";
import { ProductForm } from "../components/ProductForm";

/**
 * Creation wizard v2 (T-445) cuts the product form into three steps, as the
 * events form was (approved canvas, boards P2/P3, C2):
 *
 *   details  name, photos, description, tags, category, call to action
 *   tickets  "Variants & sign-up": the variants, approval and refunds
 *   access   "Access & purchases": who can see it, who can buy it (community
 *            owned only), what that adds up to, and repeat purchase
 *
 * A section on the wrong step, or on none, is a setting the seller can no
 * longer reach while creating. The older slices and "all" are unaffected.
 */
const base = { communityTag: "acme", showTiers: true, categories: [] as any[] };

describe("ProductForm v2 slices", () => {
  it("details: the listing, nothing about selling", () => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} page="details" />);
    // The name is a labelled, required field (T-528): found by its label, with a wizard placeholder.
    expect(screen.getByLabelText("Product Name")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Give your product a name")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add variant/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Require approval")).not.toBeInTheDocument();
  });

  it("tickets: the variants and approval; the access questions are not here", () => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} page="tickets" />);
    expect(screen.queryByLabelText("Product Name")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add variant/i })).toBeInTheDocument();
    expect(screen.getByText("Require approval")).toBeInTheDocument();
    expect(screen.queryByText("Can be bought more than once")).not.toBeInTheDocument();
    expect(screen.queryByText("Who can see it")).not.toBeInTheDocument();
    expect(screen.queryByText("What this adds up to")).not.toBeInTheDocument();
  });

  it("access: repeat purchase and what it adds up to; no variants, no approval", () => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} page="access" />);
    expect(screen.getByText("Can be bought more than once")).toBeInTheDocument();
    expect(screen.getByText("What this adds up to")).toBeInTheDocument();
    expect(screen.getByText("Open to everyone")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add variant/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Require approval")).not.toBeInTheDocument();
  });

  it("access: a community's own product asks who can see it and who can buy it", () => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} page="access" hideVisibility={false} />);
    expect(screen.getByText("Who can see it")).toBeInTheDocument();
    expect(screen.getByText("Who can buy it")).toBeInTheDocument();
  });

  it("access: a member's own product does not (the backend refuses those fields)", () => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} page="access" hideVisibility />);
    expect(screen.queryByText("Who can see it")).not.toBeInTheDocument();
    expect(screen.getByText("Open to everyone")).toBeInTheDocument();
  });

  it("a course's access step has no repeat purchase (a course is bought once)", () => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} page="access" productType="COURSE" hideRepeatPurchase />);
    expect(screen.queryByText("Can be bought more than once")).not.toBeInTheDocument();
    expect(screen.getByText("What this adds up to")).toBeInTheDocument();
  });

  it("all (drawer, admin): unchanged, and no v2 summary", () => {
    renderWithConfig(<ProductForm {...base} onChange={vi.fn()} />);
    expect(screen.getByText("Require approval")).toBeInTheDocument();
    expect(screen.getByText("Can be bought more than once")).toBeInTheDocument();
    expect(screen.queryByText("What this adds up to")).not.toBeInTheDocument();
  });
});
