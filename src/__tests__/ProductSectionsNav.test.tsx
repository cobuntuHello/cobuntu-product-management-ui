import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProductSectionsNav } from "../page/ProductSectionsNav";

/**
 * What a seller actually sees in the strip: the redesign's order, and the
 * referrals tab under its new name.
 *
 * "Affiliates" is a LABEL change only. The view key stays `referrals`, because
 * saved links (?view=referrals) and both host apps route on it, so clicking
 * the tab must still report "referrals".
 */
describe("ProductSectionsNav", () => {
  it("renders the tabs in the redesign order, with Affiliates", () => {
    render(<ProductSectionsNav activeView="overview" onViewChange={() => {}} />);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Overview", "Communities", "Details", "Pricing", "Syllabus", "Submissions", "Participants",
      "Collaborators", "Buyers", "Affiliates", "Reviews",
      "Ledger", "Activity",
    ]);
    expect(screen.queryByText("Referrals")).not.toBeInTheDocument();
  });

  it("keeps the referrals key behind the Affiliates label", async () => {
    const onViewChange = vi.fn();
    render(<ProductSectionsNav activeView="overview" onViewChange={onViewChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Affiliates" }));
    expect(onViewChange).toHaveBeenCalledWith("referrals");
  });

  it("drops the slot tabs a host does not pass, keeping the order of the rest", () => {
    render(
      <ProductSectionsNav
        activeView="overview"
        onViewChange={() => {}}
        visibleViews={["overview", "details", "pricing", "collaborators", "buyers", "activity"]}
      />,
    );
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Overview", "Details", "Pricing", "Collaborators", "Buyers", "Activity",
    ]);
  });
});
