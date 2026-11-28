import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ProductSettingsDrawer } from "../page/ProductSettingsDrawer";
import { DetailsView } from "../page/views/DetailsView";

/**
 * Products and courses render the SHARED Settings drawer (T-444 step 3c,
 * direction C): three groups, the same rows and words as events.
 *
 *   Who can find it   Visibility, Access
 *   Where people go   Landing page, After checkout
 *   How you sell      Approval, Refund policy
 *
 * A community's own product keeps its tier pickers, locked for a viewer who
 * cannot configure them. A member's own product gets the rows too now, with
 * the shared MemberAccessModal saving through the multipart update (the JSON
 * PATCH drops viewability and accessibility). Approval is a row that opens a
 * modal, never a switch. A free item shows Refund policy greyed out.
 */

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch([{ method: "GET", url: /.*/, body: {} }]);
});

const communityProduct = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  name: "Founders Dinner",
  communityId: "c1",
  creator: { isCommunity: true, name: "Finance Social Club" },
  viewability: "PUBLIC",
  accessibility: "PUBLIC",
  externalDetailUrl: null,
  price: 2500,
  ...over,
});

const memberProduct = (over: Record<string, unknown> = {}) => ({
  id: "p2",
  name: "The Build Room",
  communityId: null,
  viewability: "PUBLIC",
  accessibility: "PUBLIC",
  listed: true,
  externalDetailUrl: null,
  price: 1500,
  viewerCanConfigureAccess: true,
  viewerCanUseUpsell: false,
  listings: [
    { status: "ACTIVE", community: { name: "PBN" } },
    { status: "PENDING", community: { name: "Impact Hub" } },
  ],
  ...over,
});

function drawer(product: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const props = {
    product,
    communityTag: "fsc",
    productId: String(product.id),
    isOpen: true,
    onClose: vi.fn(),
    onSaved: vi.fn(),
    showToast: vi.fn(),
    ...extra,
  };
  renderWithConfig(<ProductSettingsDrawer {...(props as any)} />);
  return props;
}

const rowEl = (id: string) => screen.getByTestId(`settings-row-${id}`);

describe("a community's product", () => {
  it("has three groups, each with its rows, in the shared order", () => {
    drawer(communityProduct(), { onSaveApproval: vi.fn() });
    const find = screen.getByTestId("settings-group-find");
    const go = screen.getByTestId("settings-group-go");
    const sell = screen.getByTestId("settings-group-sell");
    expect(within(find).getByText("Who can find it")).toBeInTheDocument();
    expect(within(go).getByText("Where people go")).toBeInTheDocument();
    expect(within(sell).getByText("How you sell")).toBeInTheDocument();
    expect(within(find).getByText("Visibility")).toBeInTheDocument();
    expect(within(find).getByText("Access")).toBeInTheDocument();
    expect(within(go).getByText("Landing page")).toBeInTheDocument();
    expect(within(go).getByText("After checkout")).toBeInTheDocument();
    expect(within(sell).getByText("Approval")).toBeInTheDocument();
    expect(within(sell).getByText("Refund policy")).toBeInTheDocument();
    // After checkout moved out of the seller's settings into "Where people go".
    expect(screen.queryByText("Your settings")).not.toBeInTheDocument();
  });

  it("says which community the rules apply on", () => {
    drawer(communityProduct());
    expect(within(screen.getByTestId("settings-group-find")).getByText("Applies on Finance Social Club.")).toBeInTheDocument();
  });

  it("summarises each row without opening it", () => {
    drawer(communityProduct({ externalDetailUrl: "https://example.com", afterCheckoutMode: "EXTERNAL" }), { onSaveApproval: vi.fn(), requiresApproval: true });
    expect(rowEl("visibility")).toHaveTextContent("Everyone");
    expect(rowEl("landingPage")).toHaveTextContent("Your own page");
    expect(rowEl("afterCheckout")).toHaveTextContent("Send to a page");
    expect(rowEl("approval")).toHaveTextContent("You approve each one");
    expect(rowEl("refundPolicy")).toHaveTextContent("Standard refunds");
  });

  it("is square, not rounded on the left", () => {
    drawer(communityProduct());
    expect(screen.getByTestId("settings-drawer").className).not.toMatch(/rounded/);
  });

  it("opens today's tier-aware visibility modal from Visibility", async () => {
    drawer(communityProduct());
    await userEvent.click(rowEl("visibility"));
    expect(await screen.findByText("Who can see this")).toBeInTheDocument();
    // The member modal is for a member's own product only.
    expect(screen.queryByTestId("member-access-view")).not.toBeInTheDocument();
  });

  it("opens the Landing page modal, with no Featured control", async () => {
    drawer(communityProduct());
    await userEvent.click(rowEl("landingPage"));
    expect(await screen.findByRole("radio", { name: /custom landing page/i })).toBeInTheDocument();
    expect(screen.queryByText(/featured/i)).not.toBeInTheDocument();
  });

  it("offers the membership upsell to a leader (flag absent: today's rule)", async () => {
    drawer(communityProduct());
    await userEvent.click(rowEl("afterCheckout"));
    await userEvent.click(await screen.findByRole("button", { name: "Configure" }));
    expect(screen.getByRole("button", { name: "Membership upsell" })).toBeInTheDocument();
  });

  it("hides the upsell when the read says the viewer may not use it", async () => {
    drawer(communityProduct({ viewerCanUseUpsell: false }));
    await userEvent.click(rowEl("afterCheckout"));
    await userEvent.click(await screen.findByRole("button", { name: "Configure" }));
    expect(screen.queryByRole("button", { name: "Membership upsell" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send to a page" })).toBeInTheDocument();
  });

  it("drops After checkout when the host says the viewer is not a leader", () => {
    drawer(communityProduct(), { hideAfterCheckout: true });
    expect(screen.getByText("Visibility")).toBeInTheDocument();
    expect(screen.queryByText("After checkout")).not.toBeInTheDocument();
  });
});

describe("a viewer who cannot configure a community's product", () => {
  const NOTE = "Only community leaders with marketplace permissions can change these.";

  it("sees Visibility and Access locked, with who can change them", () => {
    drawer(communityProduct({ viewerCanConfigureAccess: false }));
    for (const id of ["visibility", "access", "landingPage", "afterCheckout"]) {
      expect(rowEl(id), id).toHaveAttribute("data-locked", "true");
      expect(rowEl(id).tagName, id).not.toBe("BUTTON");
    }
    expect(within(screen.getByTestId("settings-group-find")).getByTestId("settings-group-locked-note")).toHaveTextContent(NOTE);
  });

  it("falls back to viewerCanConfigureCommunity while the new flag is absent", () => {
    drawer(communityProduct({ viewerCanConfigureCommunity: false }));
    expect(rowEl("visibility")).toHaveAttribute("data-locked", "true");
    expect(within(screen.getByTestId("settings-group-find")).getByTestId("settings-group-locked-note")).toHaveTextContent(NOTE);
  });

  it("lets the new flag win over the old one", () => {
    drawer(communityProduct({ viewerCanConfigureAccess: true, viewerCanConfigureCommunity: false }));
    expect(rowEl("visibility").tagName).toBe("BUTTON");
    expect(screen.queryByTestId("settings-group-locked-note")).not.toBeInTheDocument();
  });

  it("keeps After checkout visible, locked, even when the host hides it", () => {
    drawer(communityProduct({ viewerCanConfigureAccess: false }), { hideAfterCheckout: true });
    expect(rowEl("afterCheckout")).toHaveAttribute("data-locked", "true");
  });

  it("cannot open the editors", async () => {
    drawer(communityProduct({ viewerCanConfigureAccess: false }));
    await userEvent.click(screen.getByText("Visibility"));
    await new Promise((r) => setTimeout(r, 450));
    expect(screen.queryByText("Who can see this")).not.toBeInTheDocument();
    expect(screen.getByTestId("settings-drawer")).toBeInTheDocument();
  });

  it("still has the seller's own rows: Approval and Refund policy", () => {
    drawer(communityProduct({ viewerCanConfigureAccess: false }), { onSaveApproval: vi.fn() });
    expect(rowEl("approval").tagName).toBe("BUTTON");
    expect(rowEl("refundPolicy").tagName).toBe("BUTTON");
  });
});

describe("a member's own product", () => {
  it("gets the Settings action on its manage page, and the drawer opens", async () => {
    renderWithConfig(
      <DetailsView
        product={memberProduct()}
        communityTag="pbn"
        productId="p2"
        isPublished
        listingId={null}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
        showToast={vi.fn()}
        // An older host still passing the old hide switch must not hide it.
        canConfigureSettings={false}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(await screen.findByTestId("settings-drawer")).toBeInTheDocument();
    expect(rowEl("visibility").tagName).toBe("BUTTON");
  });

  it("names the communities with an ACTIVE listing as its members", () => {
    drawer(memberProduct());
    const helper = within(screen.getByTestId("settings-group-find"));
    expect(helper.getByText(/Your product is listed by PBN\./)).toBeInTheDocument();
    expect(screen.queryByText(/Impact Hub/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Applies on/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("settings-group-locked-note")).not.toBeInTheDocument();
  });

  it("says Only people with the link for an unlisted product", () => {
    drawer(memberProduct({ listed: false }));
    expect(rowEl("visibility")).toHaveTextContent("Only people with the link");
  });

  it("saves who can see it through the multipart update, and waits for the job", async () => {
    let sent: FormData | null = null;
    const fetchMock = mockFetch([
      {
        method: "PUT",
        url: "/api/users/me/products/p2/comprehensive",
        bodyFn: (init) => { sent = init?.body as FormData; return { jobId: "job-1" }; },
      },
      { method: "GET", url: "/api/users/me/products/update/status/job-1", body: { status: "completed" } },
      { method: "GET", url: /.*/, body: {} },
    ]);
    const props = drawer(memberProduct());

    await userEvent.click(rowEl("visibility"));
    const modal = await screen.findByTestId("member-access-view");
    expect(within(modal).getByText(/Today that is PBN\./)).toBeInTheDocument();
    await userEvent.click(within(modal).getByTestId("radio-card-members"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(props.onSaved).toHaveBeenCalled(), { timeout: 3000 });
    expect(sent).not.toBeNull();
    expect(sent!.get("viewability")).toBe("MEMBERS_ONLY");
    expect(sent!.get("accessibility")).toBe("MEMBERS_ONLY");
    expect(sent!.get("listed")).toBe("true");
    // Not the JSON PATCH, which would answer 200 and write nothing.
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === "PATCH")).toBe(false);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).endsWith("/update/status/job-1"))).toBe(true);
    // Back to the drawer once saved.
    expect(await screen.findByTestId("settings-drawer", {}, { timeout: 2000 })).toBeInTheDocument();
  });

  it("keeps the modal open with the server's reason when the save fails", async () => {
    mockFetch([
      { method: "PUT", url: "/api/users/me/products/p2/comprehensive", status: 403, body: { error: "Not yours" } },
      { method: "GET", url: /.*/, body: {} },
    ]);
    const props = drawer(memberProduct());
    await userEvent.click(rowEl("access"));
    const modal = await screen.findByTestId("member-access-buy");
    await userEvent.click(within(modal).getByTestId("radio-card-members"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not yours");
    expect(props.onSaved).not.toHaveBeenCalled();
  });

  it("shows After checkout even when the host hides it, with no membership upsell", async () => {
    // The host computes hideAfterCheckout from a community permission a
    // member's product never needs; its "send to a page" is the seller's.
    drawer(memberProduct(), { hideAfterCheckout: true });
    await userEvent.click(rowEl("afterCheckout"));
    await userEvent.click(await screen.findByRole("button", { name: "Configure" }));
    expect(screen.queryByRole("button", { name: "Membership upsell" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Normal confirmation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send to a page" })).toBeInTheDocument();
  });

  it("opens its own landing page editor", async () => {
    drawer(memberProduct());
    await userEvent.click(rowEl("landingPage"));
    expect(await screen.findByRole("radio", { name: /custom landing page/i })).toBeInTheDocument();
  });
});

describe("Approval", () => {
  it("is a row that opens the shared modal and saves through onSaveApproval", async () => {
    const onSaveApproval = vi.fn().mockResolvedValue(undefined);
    drawer(communityProduct(), { requiresApproval: false, onSaveApproval });
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(rowEl("approval")).toHaveTextContent("Confirm instantly");

    await userEvent.click(rowEl("approval"));
    const modal = await screen.findByTestId("approval-modal");
    await userEvent.click(within(modal).getByTestId("radio-card-review"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaveApproval).toHaveBeenCalledWith(true));
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("keeps the modal open with the error when the save is refused", async () => {
    const onSaveApproval = vi.fn().mockRejectedValue(new Error("Could not save"));
    drawer(memberProduct(), { requiresApproval: false, onSaveApproval });
    await userEvent.click(rowEl("approval"));
    const modal = await screen.findByTestId("approval-modal");
    await userEvent.click(within(modal).getByTestId("radio-card-review"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
  });

  it("is absent when the host gives no way to save it", () => {
    drawer(communityProduct());
    expect(screen.queryByTestId("settings-row-approval")).not.toBeInTheDocument();
    expect(rowEl("refundPolicy")).toBeInTheDocument();
  });
});

describe("Refund policy", () => {
  it("is greyed out on a free product, with the reason", async () => {
    drawer(communityProduct({ price: 0 }));
    const r = rowEl("refundPolicy");
    expect(r).toHaveAttribute("aria-disabled", "true");
    expect(r).toHaveTextContent("Add a price first");
    expect(r.tagName).not.toBe("BUTTON");
  });

  it("opens the refund policy modal on a paid product", async () => {
    drawer(memberProduct({ refundPolicy: { customBuyerWindowDays: 0 } }));
    expect(rowEl("refundPolicy")).toHaveTextContent("No self-service refunds");
    await userEvent.click(rowEl("refundPolicy"));
    expect(await screen.findByText(/Choose whether buyers can refund this themselves\./)).toBeInTheDocument();
  });
});

describe("a course", () => {
  const course = (over: Record<string, unknown> = {}) => communityProduct({ productType: "COURSE", name: "Python 101", ...over });

  it("uses the enrolments wording", async () => {
    drawer(course(), { onSaveApproval: vi.fn(), requiresApproval: false });
    expect(rowEl("landingPage")).toHaveTextContent("Cobuntu course page");
    await userEvent.click(rowEl("approval"));
    expect(await screen.findByText("What happens when someone enrols.")).toBeInTheDocument();
  });

  it("says Your course on a member's own course", () => {
    drawer(memberProduct({ productType: "COURSE" }));
    expect(screen.getByText(/Your course is listed by PBN\./)).toBeInTheDocument();
  });

  it("greys out Refund policy on a free course", () => {
    drawer(course({ price: 0 }));
    expect(rowEl("refundPolicy")).toHaveTextContent("Add a price first");
  });
});

describe("the drawer and its modals take turns", () => {
  it("steps aside while a modal is open and comes back when it closes", async () => {
    drawer(communityProduct());
    await userEvent.click(rowEl("landingPage"));
    await screen.findByRole("radio", { name: /custom landing page/i });
    await waitFor(() => expect(screen.queryByTestId("settings-drawer")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(await screen.findByTestId("settings-drawer")).toBeInTheDocument();
  });

  it("renders nothing when closed", () => {
    const { container } = renderWithConfig(
      <ProductSettingsDrawer
        product={communityProduct()}
        communityTag="fsc"
        productId="p1"
        isOpen={false}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        showToast={vi.fn()}
      />,
    );
    expect(container.textContent).toBe("");
    expect(screen.queryByTestId("settings-drawer")).not.toBeInTheDocument();
  });
});
