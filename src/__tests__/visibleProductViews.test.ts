import { describe, it, expect } from "vitest";
import { visibleProductViews } from "../page/ProductManagePage";
import { SECTION_KEYS } from "../page/ProductSectionsNav";

/**
 * Which tabs a viewer gets. The rule that matters is the FAILURE direction:
 * dropping a tab the owner needs is the same class of bug as the manage route
 * 404ing on someone who could manage — the page silently loses features for
 * the person it belongs to, and nothing surfaces an error.
 */

/*
 * "details" is in this set, and that is the point of the test.
 *
 * The nav's SECTIONS list and this allowed list are INTERSECTED, so a tab in
 * one and not the other silently vanishes. That shipped: Details was added to
 * the nav only, and editing a product became unreachable in production. Pinning
 * the exact set here is what makes the next such omission fail loudly.
 *
 * "listings" left the set when Overview began carrying the listings itself,
 * with more per listing than that tab ever showed. The KEY still resolves so an
 * existing ?view=listings link keeps working; it is simply not a tab.
 */
const SELLER_SET = ["overview", "communities", "details", "pricing", "collaborators", "buyers", "activity"];
const MODERATOR_SET = ["overview", "communities", "details", "pricing", "collaborators", "buyers", "activity"];

describe("visibleProductViews", () => {
  it("gives the owner every tab", () => {
    expect(visibleProductViews({ product: { ownerId: "u1" }, viewerUserId: "u1" })).toEqual(SELLER_SET);
  });

  it("gives a co-seller every tab", () => {
    expect(
      visibleProductViews({
        product: { ownerId: "u1", collaborators: [{ userId: "u2" }] },
        viewerUserId: "u2",
      }),
    ).toEqual(SELLER_SET);
  });

  it("gives a leader reviewing someone else's product the moderator set", () => {
    // Not their bench to rewrite, not their listings to place.
    expect(visibleProductViews({ product: { ownerId: "u1" }, viewerUserId: "leader" })).toEqual(MODERATOR_SET);
  });

  it("defaults an UNKNOWN viewer to the full set, not the reduced one", () => {
    // A host app that forgets viewerUserId must not silently strip the
    // owner's own tabs. Reaching this page already required canManageProduct,
    // so the permissive answer is never a leak.
    expect(visibleProductViews({ product: { ownerId: "u1" } })).toEqual(SELLER_SET);
    expect(visibleProductViews({ product: { ownerId: "u1" }, viewerUserId: null })).toEqual(SELLER_SET);
  });

  it("honours forceModerator as an explicit assertion", () => {
    // The only way to get the reduced set without knowing the viewer — it has
    // to be said, it cannot happen by omission.
    expect(visibleProductViews({ product: { ownerId: "u1" }, forceModerator: true })).toEqual(MODERATOR_SET);
  });

  it("lets forceModerator win even over the owner", () => {
    // The app is asserting "this surface is review", and a surface that shows
    // one leader the seller tools and another the review tools on the same
    // route is worse than one that is consistently a review surface.
    expect(
      visibleProductViews({ product: { ownerId: "u1" }, viewerUserId: "u1", forceModerator: true }),
    ).toEqual(MODERATOR_SET);
  });

  it("survives a product shape it does not recognise", () => {
    // owner may arrive nested or missing entirely depending on which endpoint
    // loaded it; neither should throw or blank the page.
    expect(visibleProductViews({ product: { owner: { id: "u1" } }, viewerUserId: "u1" })).toEqual(SELLER_SET);
    expect(visibleProductViews({ product: null, viewerUserId: "u1" })).toEqual(MODERATOR_SET);
    expect(visibleProductViews({ product: undefined })).toEqual(SELLER_SET);
  });

  it("always includes overview and activity", () => {
    // Overview is where every route lands; activity answers "who changed
    // this", which is the moderator's main question.
    for (const opts of [
      { product: { ownerId: "u1" }, viewerUserId: "u1" },
      { product: { ownerId: "u1" }, viewerUserId: "other" },
      { product: { ownerId: "u1" }, forceModerator: true },
    ]) {
      const views = visibleProductViews(opts);
      expect(views).toContain("overview");
      expect(views).toContain("activity");
    }
  });
});

/**
 * The Ledger tab appears only when the host has a panel to put behind it.
 *
 * Both apps pass one; a host on an older pin should show one tab fewer rather
 * than a tab that opens onto nothing. This is the same guard that caught
 * "details" being added to the nav and not to the allowed set, which made
 * editing a product unreachable in production.
 */
describe("the syllabus tab", () => {
    const owner = { ownerId: "u1", collaborators: [] };

    it("is absent when the host passes no panel", () => {
        /*
         * A download has no syllabus and never will, and a host on an older
         * pin passes nothing - both must see exactly the tabs they see today
         * rather than an eighth that opens onto an empty panel. Same rule as
         * the ledger, for the same reason.
         */
        expect(visibleProductViews({ product: owner, viewerUserId: "u1" }))
            .not.toContain("syllabus");
    });

    it("appears when it does, before the ledger", () => {
        const views = visibleProductViews({
            product: owner, viewerUserId: "u1", hasSyllabus: true, hasLedger: true,
        });
        expect(views).toEqual([
            "overview", "communities", "details", "pricing", "syllabus", "participants", "collaborators", "buyers", "ledger", "activity",
        ]);
    });

    it("does not need the ledger to be there", () => {
        // The two flags are independent: a course with no ledger panel still
        // has lessons to arrange.
        const views = visibleProductViews({ product: owner, viewerUserId: "u1", hasSyllabus: true });
        expect(views).toContain("syllabus");
        expect(views).not.toContain("ledger");
    });

    it("is offered to a moderator too, like every other tab", () => {
        /*
         * `isModerator` no longer changes what is VISIBLE - only what
         * `canEdit` permits - so a community leader carrying somebody's course
         * can read its syllabus. The reduced set is what once locked carriers
         * and the superadmin out of Details and Collaborators.
         */
        expect(visibleProductViews({ product: owner, forceModerator: true, hasSyllabus: true }))
            .toContain("syllabus");
    });
});

describe("the submissions tab (T-520)", () => {
    const owner = { ownerId: "u1", collaborators: [] };

    it("is absent unless the host passes a submissions panel", () => {
        // Only a course has assignments; a host on an older pin passes nothing.
        expect(visibleProductViews({ product: owner, viewerUserId: "u1", hasSyllabus: true }))
            .not.toContain("submissions");
    });

    it("sits right after Syllabus when it is there", () => {
        const views = visibleProductViews({
            product: owner, viewerUserId: "u1", hasSyllabus: true, hasSubmissions: true,
        });
        expect(views.indexOf("submissions")).toBe(views.indexOf("syllabus") + 1);
    });
});

describe("the ledger tab", () => {
    const owner = { ownerId: "u1", collaborators: [] };

    it("is absent when the host passes no panel", () => {
        expect(visibleProductViews({ product: owner, viewerUserId: "u1" }))
            .not.toContain("ledger");
    });

    it("appears after the people tabs when it does", () => {
        const views = visibleProductViews({ product: owner, viewerUserId: "u1", hasLedger: true });
        expect(views).toEqual(["overview", "communities", "details", "pricing", "collaborators", "buyers", "ledger", "activity"]);
    });

    /*
     * The ORDER a person sees comes from SECTIONS in ProductSectionsNav, which
     * renders SECTIONS.filter(visible) -- this list decides WHETHER a tab shows,
     * that one decides WHERE. An earlier version of this test pinned the
     * position here and nowhere else, which pinned it in the list that does not
     * order anything.
     */
    it("is ordered after details in the nav, which is what decides", () => {
        /*
         * Stated as a RELATION, not an offset. This asserted `details + 1`
         * until the optional Syllabus tab landed between the two, which broke
         * a test about the ledger for a reason that had nothing to do with the
         * ledger. Syllabus is the only key allowed to sit in the gap.
         */
        const keys = SECTION_KEYS;
        expect(keys.indexOf("ledger")).toBeGreaterThan(keys.indexOf("details"));
        /*
         * STOP PINNING THE EXACT MEMBERSHIP OF THIS SLICE.
         *
         * It has now been rewritten three times for reasons that had nothing
         * to do with the ledger: Syllabus landing in the gap, then Pricing,
         * then the 2026-11-01 reorder that moved Collaborators ahead of Ledger
         * (which left this red on main unnoticed), then Referrals. Every time,
         * the RULE held and only the list changed, so the list was never what
         * the test was about.
         *
         * What actually matters is that the ledger comes after the surfaces
         * used to describe and price the thing, and that is asserted directly.
         * Anything else may sit in the gap without touching this test.
         */
        const gap = keys.slice(keys.indexOf("details") + 1, keys.indexOf("ledger"));
        for (const editing of ["pricing", "syllabus"]) {
            expect(gap).toContain(editing);
        }
        expect(keys.indexOf("ledger")).toBeGreaterThan(keys.indexOf("pricing"));
    });

    /*
     * A MODERATOR GETS IT TOO, and this is the line that matters.
     *
     * The reduced set exists because a moderator cannot EDIT, not because they
     * may not look. A community leader reviewing a member's product is a
     * moderator by this definition -- they are not the owner -- and they are
     * also the party the community column is for. Excluding them would hide
     * the ledger from exactly the person it was built to answer.
     */
    it("is offered to a moderator, alongside the other read-only tabs", () => {
        const views = visibleProductViews({ product: owner, forceModerator: true, hasLedger: true });
        expect(views).toEqual(["overview", "communities", "details", "pricing", "collaborators", "buyers", "ledger", "activity"]);
    });

    it("is still absent for a moderator when no panel is passed", () => {
        expect(visibleProductViews({ product: owner, forceModerator: true }))
            .toEqual(["overview", "communities", "details", "pricing", "collaborators", "buyers", "activity"]);
    });
});

/**
 * Reading and editing are different questions, and the tab set answers only
 * the first.
 *
 * A reduced "moderator" set used to hide Details and Collaborators from anyone
 * who was not the seller -- which is the community leader carrying the product,
 * and the superadmin. Both were reported as "I cannot open the tab". Whether
 * they may CHANGE anything is `canEdit`, resolved server-side and enforced on
 * every control; this decides only whether they may LOOK.
 */
describe("everyone who may look gets the same tabs", () => {
    const owner = { ownerId: "u1", collaborators: [] };

    it("gives a moderator Details and Collaborators too", () => {
        const views = visibleProductViews({ product: owner, forceModerator: true, hasLedger: true });
        expect(views).toContain("details");
        expect(views).toContain("collaborators");
    });

    /*
     * The two sets are now IDENTICAL, which is the point rather than an
     * oversight: what you may LOOK at does not depend on whether you may edit.
     * `canEdit` is resolved server-side and gates every control on these tabs.
     *
     * Written as a comparison rather than a literal so it keeps holding when a
     * tab is added -- the invariant is "the same for both", not "these five".
     */
    it("shows a moderator and the seller exactly the same tabs", () => {
        const mod = visibleProductViews({ product: owner, forceModerator: true, hasLedger: true });
        const seller = visibleProductViews({ product: owner, viewerUserId: "u1", hasLedger: true });
        expect(mod).toEqual(seller);
    });
});

/**
 * The trap this file exists for, applied to Pricing.
 *
 * A key in the nav's SECTIONS but not in the allowed list renders nothing; a
 * key in the allowed list but not SECTIONS is unreachable. Either way the tab
 * silently does not exist -- which is how Details became unreachable in
 * production once before.
 */
describe("the pricing tab", () => {
    // Its own fixture: the sibling describes each declare a local `owner`, so
    // reaching for theirs would depend on block scope that is not shared.
    const owner = { ownerId: "u1", collaborators: [] };

    it("is in the allowed set for the owner", () => {
        expect(visibleProductViews({ product: owner, viewerUserId: "u1" })).toContain("pricing");
    });

    it("is in the nav's own list too, so the intersection keeps it", () => {
        expect(SECTION_KEYS).toContain("pricing");
    });

    it("sits immediately after details, which is where it was asked for", () => {
        expect(SECTION_KEYS.indexOf("pricing")).toBe(SECTION_KEYS.indexOf("details") + 1);
    });

    it("is offered to a carrying community's leader, read-only", () => {
        // Visible, like Details: what a product costs is not a secret from the
        // leader listing it. PricingView's own gate blocks the editors.
        expect(visibleProductViews({ product: owner, forceModerator: true })).toContain("pricing");
    });
});

/*
 * Reviews (unified reviews, backend docs/features/unified-reviews.md): a host
 * slot like Ledger and Referrals. Listed in BOTH lists, because the nav renders
 * their intersection.
 */
describe("the reviews tab", () => {
    const owner = { ownerId: "u1", collaborators: [] };

    it("is absent when the host passes no panel", () => {
        expect(visibleProductViews({ product: owner, viewerUserId: "u1" })).not.toContain("reviews");
    });

    it("appears when it does, after buyers and their affiliates", () => {
        const views = visibleProductViews({ product: owner, viewerUserId: "u1", hasReviews: true });
        expect(views).toContain("reviews");
        expect(SECTION_KEYS).toContain("reviews");
        expect(SECTION_KEYS.indexOf("referrals")).toBe(SECTION_KEYS.indexOf("buyers") + 1);
        expect(SECTION_KEYS.indexOf("reviews")).toBe(SECTION_KEYS.indexOf("referrals") + 1);
    });

    it("is offered to a moderator too, like every other tab", () => {
        expect(visibleProductViews({ product: owner, forceModerator: true, hasReviews: true })).toContain("reviews");
    });
});

/*
 * The manage-tabs redesign order, pinned whole ONCE, here: describing the
 * thing, then the people attached to it, then the money and the record. The
 * event page runs the same order, so a seller moving between the two finds
 * every tab where it was. Both lists agree, so neither silently drops a tab.
 */
describe("the tab order", () => {
    const ORDER = [
        "overview", "communities", "details", "pricing", "syllabus", "submissions", "participants",
        "collaborators", "buyers", "referrals", "reviews",
        "ledger", "activity",
    ];

    it("is the nav's order", () => {
        expect(SECTION_KEYS).toEqual(ORDER);
    });

    it("is also the allowed list's order, with every slot passed", () => {
        expect(visibleProductViews({
            product: { ownerId: "u1" }, viewerUserId: "u1",
            hasSyllabus: true, hasSubmissions: true, hasReferrals: true, hasReviews: true, hasLedger: true,
        })).toEqual(ORDER);
    });
});

describe("the participants tab", () => {
    const owner = { ownerId: "u1", collaborators: [] };

    it("comes with the syllabus, after Submissions: only a course has learners", () => {
        const views = visibleProductViews({ product: owner, viewerUserId: "u1", hasSyllabus: true, hasSubmissions: true });
        expect(views.indexOf("participants")).toBe(views.indexOf("submissions") + 1);
        expect(visibleProductViews({ product: owner, viewerUserId: "u1", hasSyllabus: true })).toContain("participants");
    });

    it("is absent on a product that is not a course", () => {
        expect(visibleProductViews({ product: owner, viewerUserId: "u1" })).not.toContain("participants");
    });

    it("is in the nav's list, so the intersection keeps it", () => {
        expect(SECTION_KEYS).toContain("participants");
        expect(SECTION_KEYS.indexOf("participants")).toBe(SECTION_KEYS.indexOf("submissions") + 1);
    });
});
