"use client";

import * as React from "react";
import { ProductSectionsNav, type ProductViewKey } from "./ProductSectionsNav";
import { DetailsView, type ProductModal } from "./views/DetailsView";
import { ManageQuickActions } from "./sections/ManageQuickActions";
import { PricingView } from "./views/PricingView";
import { CollaboratorsView } from "./views/CollaboratorsView";
import { BuyersView } from "./views/BuyersView";
import { CommunitiesView, type ProductCommunitiesLinks, type ProductCommunitiesListHere } from "./views/CommunitiesView";
import { ListingsSection } from "./sections/ListingsSection";
import { ListingDetailDrawer } from "./sections/ListingDetailDrawer";
import { ProductActivityTab } from "../components/activity/ProductActivityTab";
import { ParticipantsView } from "./views/ParticipantsView";
import { getProductManagementConfig } from "../config";
import { ProductManageHeader, type ProductManageHeaderProps } from "./ProductManageHeader";
import { ManageAccessGrid, MANAGE_DEPTH_CLASS, MANAGE_DEPTH_CSS } from "@cobuntu/management-ui-shared";
import { productManageAccess, productManageState } from "./manageAccess";
import { ManageAccessProvider } from "../lib/manageAccess";
import { UserAvatarFallback } from "../ui/user-avatar-fallback";
import type { MemberPricingScope } from "../components/MemberPricingSection";
import type { RenderProductShareQr } from "../components/ShareModal";

import { useProductT, type ProductT } from "../i18n/productCopy";
/**
 * THE product manage page. One implementation, both apps.
 *
 * The package used to export a KIT — forms, modals, drawers — and never the
 * PAGE, so each app composed its own from the same parts and nothing forced
 * the two to converge. The admin app's got months of refinement; the
 * community app's did not. This is the event page's answer applied to
 * products.
 *
 * WHAT THE HOST APP STILL OWNS, deliberately:
 *
 *   the URL     `view` / `onViewChange`. The admin app routes tabs on a query
 *               param; the community app may want a path segment. Owning the
 *               router here would force one on both.
 *   the fetch   the host app loads the product so it can gate the route
 *               before anything renders.
 *   the extras  sales and donations cards come from packages this one does
 *               not depend on, and belong to a moderation surface rather than
 *               to a member managing their own product.
 *
 * Everything else — tabs, views, edit rows, modals — lives here, so a change
 * lands in both apps or in neither.
 */

export type { ProductViewKey, ProductModal };

/**
 * Which tabs this viewer gets.
 *
 * OWNER vs MODERATOR is the whole distinction, and it is NOT "is this an
 * admin app". A leader reviewing a member's submission is a moderator even in
 * the community app; a leader managing the community's own product is its
 * owner even in the admin app.
 *
 *   Collaborators — the seller's own bench. A moderator has no business
 *                   rewriting who sells someone else's product.
 *   Listings      — where the product is offered. Owner-facing: it is the
 *                   seller who asks a community to carry it.
 *   Activity      — available to both. It is the answer to "who changed
 *                   this", which is the question a moderator asks most.
 */
export function visibleProductViews(opts: {
  product: any;
  viewerUserId?: string | null;
  /** Host app override for a surface that is moderation by definition. */
  forceModerator?: boolean;
  /**
   * Whether the host is passing a Ledger panel.
   *
   * The tab is offered only when there is something behind it. A host on an
   * older pin should show one tab fewer, not a tab that opens onto nothing --
   * and this is a parameter rather than a read of the slot because this
   * function is exported and tested on its own, away from any rendered tree.
   */
  hasLedger?: boolean;
  /**
   * Whether the host is passing a Syllabus panel.
   *
   * Same rule as `hasLedger`, for the same reason: the tab is offered only
   * when there is something behind it. A course passes one; a download never
   * will, and a host on an older pin shows the seven tabs it shows today
   * rather than an eighth that opens onto nothing.
   */
  hasSyllabus?: boolean;
  /** The host passed `submissionsSlot`: a course with assignments (T-520). */
  hasSubmissions?: boolean;
  /** The host passed a Referrals slot, so the tab can appear. */
  hasReferrals?: boolean;
  /** The host passed a Reviews slot (unified reviews), so the tab can appear. */
  hasReviews?: boolean;
}): ProductViewKey[] {
  const ownerId = opts.product?.ownerId ?? opts.product?.owner?.id ?? null;
  const collaborators: any[] = opts.product?.collaborators ?? [];

  /*
   * UNKNOWN VIEWER GETS THE FULL SET, and this is the important line.
   *
   * "Not identified as the seller" is not the same as "is a moderator", and
   * conflating them means a host app that simply forgot to pass viewerUserId
   * silently loses Listings and Collaborators for the actual owner — a page
   * that quietly drops features for the person it belongs to, which is the
   * same failure as the manage route 404ing on people who could manage.
   *
   * Reaching this page at all already required canManageProduct, so the
   * permissive answer is never a leak. An app that wants the moderator set
   * must say so with forceModerator; it cannot happen by omission.
   */
  const knowsViewer = !!opts.viewerUserId;
  const isSeller =
    !knowsViewer ||
    ownerId === opts.viewerUserId ||
    collaborators.some((c) => c?.userId === opts.viewerUserId);

  // forceModerator is the app ASSERTING this is a review surface, so it wins
  // outright — it is the one case where the reduced set is a deliberate
  // statement rather than a gap in what we know. Otherwise a seller who is
  // also a leader keeps the seller set: the more permissive answer is the
  // true one, and they are still that product's seller.
  const isModerator = opts.forceModerator === true || !isSeller;

  /*
   * "details" MUST be here, not only in the nav's SECTIONS list.
   *
   * SectionsNav renders the intersection of SECTIONS and this list, so adding a
   * tab in one place and not the other silently drops it -- which is exactly
   * what shipped: Overview became the dashboard, the edit stack moved to
   * Details, and Details was filtered out. Editing a product became unreachable
   * in production. A moderator does not get it, because they cannot edit.
   */
  /*
   * EVERYONE WHO MAY LOOK GETS THE SAME TABS. Only what they can DO differs.
   *
   * There used to be a reduced "moderator" set -- overview, ledger, activity --
   * on the reasoning that a moderator cannot edit. That confused two questions.
   * Whether you may CHANGE a product is `canEdit`, resolved server-side and
   * already enforced on every control; whether you may LOOK at it is this. Cut
   * to three tabs, the reduced set hid Details and Collaborators from a
   * community leader carrying the product -- who is a "moderator" here purely
   * by not being the seller -- and from the superadmin, whose whole purpose is
   * reaching everything. Both were reported.
   *
   * The events package never made this distinction: its base set includes
   * details for everyone and hands carriers a read-only view. This is that.
   *
   * "listings" is deliberately absent: the Communities tab carries the
   * listings now, with more per listing than that tab showed. The page maps
   * an existing ?view=listings link onto it rather than falling through.
   */
  /*
   * In the nav's order (Overview, Details, Pricing, Syllabus, Collaborators,
   * Buyers, Affiliates, Reviews, Ledger, Activity) so the two lists read the
   * same. SECTIONS still decides WHERE a tab sits; this decides WHETHER.
   */
  const base: ProductViewKey[] = [
    // "pricing" rides with "details": same audience, same permission, and a
    // carrier's leader gets the read-only version of both. Listed HERE as well
    // as in SECTIONS -- the nav renders the intersection, so a key in one and
    // not the other is silently dropped.
    // Communities second, as on the event page (8 Dec 2026).
    "overview", "communities", "details", "pricing",
    // Listed HERE as well as in SECTIONS — the nav renders the intersection,
    // so a tab in one and not the other is silently dropped.
    ...(opts.hasSyllabus ? (["syllabus"] as ProductViewKey[]) : []),
    // Right after Syllabus: what learners sent back for its assignments (T-520).
    // Listed HERE as well as in SECTIONS, because the nav renders the intersection.
    ...(opts.hasSubmissions ? (["submissions"] as ProductViewKey[]) : []),
    // A course's learners and their progress, after its lessons (and Submissions). Same
    // signal as Syllabus (only a course passes one), listed HERE as well as
    // in SECTIONS because the nav renders the intersection.
    ...(opts.hasSyllabus ? (["participants"] as ProductViewKey[]) : []),
    "collaborators",
    // Listed HERE as well as in SECTIONS. The nav renders the intersection of
    // the two, so a tab added to one and not the other is silently dropped —
    // which is exactly how Details became unreachable once before.
    "buyers",
    // Host slots, same rule as ledger and syllabus: listed HERE as well as in
    // SECTIONS, because the nav renders the intersection.
    ...(opts.hasReferrals ? (["referrals"] as ProductViewKey[]) : []),
    ...(opts.hasReviews ? (["reviews"] as ProductViewKey[]) : []),
    ...(opts.hasLedger ? (["ledger"] as ProductViewKey[]) : []),
  ];

  /*
   * ONE SET, for everyone who may open the page at all.
   *
   * `isModerator` no longer changes what is VISIBLE, and saying so plainly is
   * better than keeping a branch whose two arms are identical. It still
   * decides plenty elsewhere -- `canEdit` is resolved server-side and gates
   * every control on these tabs -- but which tabs EXIST is not a function of
   * it. Activity was in both arms all along; the reduced set only ever removed
   * Details, Collaborators and Ledger, which is exactly the removal that
   * locked out carriers and the superadmin.
   */
  void isModerator;
  return [...base, "activity"];
}

export interface ProductManagePageProps {
  /**
   * May this viewer CHANGE the product, as opposed to merely open this page?
   *
   * Send the backend's `viewerCanEdit`. It is resolved there by the same
   * predicate the write endpoints enforce, so the controls this page offers
   * and the writes the server accepts cannot disagree.
   *
   * False renders read-only: every editing surface stops opening and a notice
   * explains where to go instead. Used for a leader of a community that
   * CARRIES someone else's product. DEFAULTS TRUE.
   */
  canEdit?: boolean;
  /** The community's product taxonomy, loaded by the host app. */
  categories?: import("../components/CategoryPickerRow").CategoryOption[];
  communityTag: string;
  /** Id or sku, whichever the host app routes on. */
  productId: string;
  /** The loaded product. The host app owns the fetch so it can gate the route. */
  product: any;

  onUpdate: () => void | Promise<void>;
  onDelete: () => void | Promise<void>;
  showToast: (msg: string) => void;

  view: ProductViewKey;
  onViewChange: (v: ProductViewKey) => void;

  isPublished: boolean;
  listingId: string | null;

  /**
   * The shared header's inputs. Preferred over `header` — passing these gets
   * both apps the same breadcrumbs, icons and buttons, which is the point. A
   * slot per app is how the two headers diverged in the first place.
   */
  headerProps?: ProductManageHeaderProps;
  /** Escape hatch for a genuinely app-specific header. Wins over headerProps. */
  header?: React.ReactNode;

  /** Lifted so the host app's page header can drive the same modals. */
  modal?: ProductModal;
  setModal?: (m: ProductModal) => void;
  showEditDrawer?: boolean;
  setShowEditDrawer?: (v: boolean) => void;

  /** Communities the viewer belongs to, for the Listings tab. */
  hubs?: React.ComponentProps<typeof ListingsSection>["hubs"];

  viewerUserId?: string | null;
  forceModerator?: boolean;
  showMemberPricing?: boolean;
  /**
   * "seller" when this is the seller's own product or course priced for the
   * members of `communityTag` (the community it is listed in). See
   * PriceEditModal's prop of the same name. Default "community".
   */
  memberPricingScope?: MemberPricingScope;

  /**
   * @deprecated Ignored. Every product and course has the Settings action now
   * (T-444); the drawer decides its rows from the product and the viewer.
   */
  canConfigureSettings?: boolean;

  /**
   * Leader capability (MARKETPLACE_MANAGE), resolved by the host app. Drops
   * the After checkout row on a community's product when false; a member's
   * own product ignores it.
   */
  canConfigureAfterCheckout?: boolean;

  /** Approval + escrow. Omit onSaveApproval to drop the Approval row. */
  requiresApproval?: boolean;
  onSaveApproval?: (next: boolean) => void | Promise<void>;
  /** @deprecated Ignored: the shared ApprovalModal has its own words. */
  approvalCopy?: { title: string; body: string };

  /** App-specific cards under the product card on Overview. */
  overviewExtras?: React.ReactNode;
  /**
   * What the Overview tab renders: the host app's `<ManageOverview>`.
   *
   * A slot rather than something this package builds, so the dashboard can use
   * the current shared package while this one keeps its own pin. Omitted, the
   * tab renders nothing, which is what an un-updated host should get rather
   * than a crash.
   */
  overviewSlot?: React.ReactNode;
  /**
   * The Ledger tab: every money movement for this item.
   *
   * A SLOT, like the Overview and for the same reason -- the host fetches it,
   * so the package's pin stays independent of the dashboard's. Absent means the
   * tab does not appear at all rather than rendering an empty panel: a host on
   * an older pin should show one tab fewer, not a blank one.
   */
  ledgerSlot?: React.ReactNode;
  /** The Referrals tab. A slot like the ledger: the host fetches and renders it. */
  referralsSlot?: React.ReactNode;
  /**
   * What the Communities tab's "Add a community or review requests" opens: the
   * host's own listing manager (the community app has one for a member's
   * item: every listing with its state, package and rate). Omitted, the
   * package's ListingsSection. The event page's `communitiesSlot`, the same.
   */
  communitiesSlot?: React.ReactNode;
  /** Each Communities row opens its listing's page in the host app. */
  communitiesLinks?: ProductCommunitiesLinks;
  /**
   * The Communities tab offers the community whose app this is: ask to list
   * it there, or list it now for someone who runs its listings. Omitted (the
   * admin), the tab only lists.
   */
  communitiesListHere?: ProductCommunitiesListHere;
  /**
   * The Reviews tab (unified reviews): the seller's reviews panel, with reply,
   * hide-the-comment and the reviews switches. A slot like the ledger: the host
   * owns the API client. Absent means no tab.
   */
  reviewsSlot?: React.ReactNode;
  /**
   * The Syllabus panel, for a product that has an ordered body of lessons.
   *
   * A slot rather than a component, because what goes in it is a course
   * builder this package has no business knowing about: it writes through the
   * learning endpoints, it drags lessons between modules, and it is the host's
   * to own. This page's job is to give it a tab and get out of the way.
   */
  syllabusSlot?: React.ReactNode;
  /**
   * The Submissions panel (T-520): what learners sent for a course's
   * assignments. A slot for the same reason as the syllabus: it reads the
   * learning endpoints, which are the host's. Absent means no tab.
   */
  submissionsSlot?: React.ReactNode;
  /**
   * Opens a direct conversation with a collaborator: the Message button in the
   * collaborator panel. Messaging belongs to the host (its chat, its routes),
   * so the package only asks. Omitted, the panel shows no Message button
   * rather than one that does nothing.
   */
  onMessageCollaborator?: (userId: string) => void;
  /**
   * Where a person's profile lives in this host, for the panel's View profile
   * link (the community app's is /members/<usertag>). Omitted, or returning
   * null for someone with no public profile, and the link is not shown.
   */
  collaboratorProfileHref?: (user: { id: string; usertag?: string | null }) => string | null | undefined;
  /**
   * Item roles: the host app's "What each role can do" page (the community
   * app's /help/roles), linked from a collaborator's panel. Omitted: no link.
   */
  rolesHelpHref?: string | null;
  /**
   * Where this product's PUBLIC page lives, e.g. "/learning/". Forwarded to
   * the Details tab's copy-link and its Share modal. Defaults to the marketplace.
   */
  publicUrlBase?: string;
  /**
   * The Share modal's QR code block: the host app's branded code for exactly
   * the link the modal shares (the community app passes its ManageShareQr).
   * Omitted, the modal has no code, which is what the admin app gets.
   */
  renderShareQr?: RenderProductShareQr;
}

export function ProductManagePage({
  categories,
  communityTag,
  productId,
  product,
  onUpdate,
  onDelete,
  showToast,
  view,
  onViewChange,
  isPublished,
  listingId,
  headerProps,
  header,
  modal,
  setModal,
  showEditDrawer,
  setShowEditDrawer,
  hubs,
  viewerUserId,
  forceModerator,
  showMemberPricing,
  memberPricingScope,
  canConfigureAfterCheckout,
  requiresApproval,
  onSaveApproval,
  overviewExtras,
  overviewSlot,
  ledgerSlot,
  referralsSlot,
  reviewsSlot,
  syllabusSlot,
  submissionsSlot,
  communitiesSlot,
  communitiesLinks,
  communitiesListHere,
  publicUrlBase,
  renderShareQr,
  onMessageCollaborator,
  collaboratorProfileHref,
  rolesHelpHref,
  // Defaults true: every consumer that has not been taught about this renders
  // exactly as before, and read-only is opt-in by the page that knows it is
  // showing someone else's product.
  canEdit = true,
}: ProductManagePageProps) {
  const tp = useProductT("marketplaceUi.productUi");
  // Touch the config early so a host app that forgot the provider fails here,
  // loudly, rather than three views deep on a fetch.
  getProductManagementConfig();

  /*
   * One modal state for the page: the host's when it lifts it, ours when not.
   * The quick actions under the header (Share, Delete) and the Details tab's
   * editors read the same one, so a lifted "share" opens the single dialog.
   */
  const [ownModal, setOwnModal] = React.useState<ProductModal>(null);
  const pageModal = modal !== undefined ? modal : ownModal;
  const setPageModal = setModal ?? setOwnModal;

  const allowed = React.useMemo(
    () => visibleProductViews({ product, viewerUserId, forceModerator, hasLedger: !!ledgerSlot, hasSyllabus: !!syllabusSlot, hasSubmissions: !!submissionsSlot, hasReferrals: !!referralsSlot, hasReviews: !!reviewsSlot }),
    [product, viewerUserId, forceModerator, ledgerSlot, syllabusSlot, submissionsSlot, referralsSlot, reviewsSlot],
  );

  // A `view` this viewer may not use falls back rather than rendering an
  // empty frame — these URLs get shared between people with different roles.
  // The old Listings tab's key opens Communities, which took its place.
  const wanted: ProductViewKey = view === "listings" ? "communities" : view;
  const active: ProductViewKey = allowed.includes(wanted) ? wanted : "overview";
  const isSeller = allowed.includes("collaborators");

  // The Listings tab opens a drawer for one listing. Kept at page level
  // because the drawer overlays the whole page, not the tab panel.
  const [detailListing, setDetailListing] = React.useState<any | null>(null);

  let content: React.ReactNode;
  switch (active) {
    case "buyers":
      content = (
        <BuyersView
          product={product}
          onUpdate={onUpdate}
          showToast={showToast}
          canEdit={isSeller}
          communityTag={communityTag}
          currentUserId={viewerUserId}
        />
      );
      break;
    case "collaborators":
      content = (
        <CollaboratorsView
          product={product}
          onUpdate={onUpdate}
          showToast={showToast}
          canEdit={isSeller}
          currentUserId={viewerUserId}
          communityTag={communityTag}
          onMessageCollaborator={onMessageCollaborator}
          collaboratorProfileHref={collaboratorProfileHref}
          rolesHelpHref={rolesHelpHref}
        />
      );
      break;
    /*
     * COMMUNITIES (the old Listings key arrives here, see `wanted`): the
     * per-community table, with the listing manager folded under it. The
     * manager mounts INLINE: as a drawer it slid over the page and left the
     * tab panel empty.
     */
    case "communities":
      content = (
        <CommunitiesView
          product={product}
          productId={productId}
          communityTag={communityTag}
          kind={headerProps?.kind ?? (syllabusSlot ? "course" : "product")}
          onUpdate={onUpdate}
          showToast={showToast}
          onShowDetail={setDetailListing}
          hubs={hubs}
          manageSlot={communitiesSlot}
          {...(communitiesLinks ? { links: communitiesLinks } : {})}
          {...(communitiesListHere ? { listHere: communitiesListHere } : {})}
          canEdit={canEdit}
        />
      );
      break;
    case "participants":
      content = <ParticipantsView product={product ?? { id: productId }} onMessage={onMessageCollaborator} />;
      break;
    case "activity":
      content = <ProductActivityTab product={product ?? { id: productId }} communityTag={communityTag} />;
      break;
    /*
     * DETAILS keeps every prop the old Overview had -- it is the same view,
     * renamed and moved second. Overview is the dashboard now.
     */
    case "details":
      content = (
        <DetailsView
          publicUrlBase={publicUrlBase}
          renderShareQr={renderShareQr}
          categories={categories}
          product={product}
          communityTag={communityTag}
          productId={productId}
          isPublished={isPublished}
          listingId={listingId}
          onUpdate={onUpdate}
          onDelete={onDelete}
          showToast={showToast}
          modal={pageModal}
          setModal={setPageModal}
          showEditDrawer={showEditDrawer}
          setShowEditDrawer={setShowEditDrawer}
          showMemberPricing={showMemberPricing}
          isOwnerView={isSeller}
          // The Settings action is on every product and course; the drawer
          // scopes its own rows from the product and the viewer (T-444).
          canConfigureAfterCheckout={canConfigureAfterCheckout}
          requiresApproval={requiresApproval}
          onSaveApproval={onSaveApproval}
          extras={overviewExtras}
        />
      );
      break;

    case "pricing":
      content = (
        <PricingView
          product={product}
          productId={productId}
          communityTag={communityTag}
          publicUrlBase={publicUrlBase}
          onUpdate={onUpdate}
          showToast={showToast}
          showMemberPricing={showMemberPricing}
          memberPricingScope={memberPricingScope}
        />
      );
      break;

    case "ledger":
      /* A slot, like the Overview -- the host fetches it. */
      content = ledgerSlot ?? null;
      break;

    case "referrals":
      /* A slot too: who promotes this item lives in the host, which owns the
       * API client and the clipboard. */
      content = referralsSlot ?? null;
      break;

    case "reviews":
      /* A slot: the reviews panel lives in the host, which owns the API client. */
      content = reviewsSlot ?? null;
      break;

    case "syllabus":
      /* A slot too. What goes in it is a course builder this package has no
         business knowing about -- see the prop. */
      content = syllabusSlot ?? null;
      break;

    case "submissions":
      /* A slot: the course's Submissions tab lives in the host (T-520). */
      content = submissionsSlot ?? null;
      break;

    /*
     * OVERVIEW is now the landing: how this product is doing, and whether it
     * can be sold at all. Default too, so an unknown view key lands on the
     * dashboard rather than on a form.
     */
    case "overview":
    default:
      /*
       * A SLOT, not a component this package owns.
       *
       * The dashboard is `ManageOverview` in @cobuntu/management-ui-shared, and
       * the host fetches it and passes it down. That keeps this package's pin
       * independent of the dashboard's release cadence, and it is the same
       * reason the community app keeps its own copy of the tab strip.
       *
       * AN EARLIER VERSION OF THIS COMMENT WAS WRONG and is worth correcting
       * rather than deleting: it claimed the shared bump broke fifteen tests
       * across ProductForm, EditProductDrawer and PriceEditModal. It does not.
       * Those fifteen fail at the old pin too -- they are this package's
       * baseline. The bump was measured against a stale symlinked node_modules,
       * which reported an old version while the locked tree held another, and
       * the reading stuck for several releases. Diff the failing test NAMES
       * either side of a bump, with the timings stripped, before believing a
       * dependency caused anything.
       */
      content = overviewSlot ?? null;
  }

  /*
   * The access grid (You / You can / Listed on), filled in here from the
   * product and `canEdit`, the same truth the views enforce. An app passes
   * `viewer` in headerProps so leaders are recognised.
   *
   * It opens the OVERVIEW tab, not the header (10 Dec 2026), as on the event
   * page: the header says who owns it, its price and category; what the
   * viewer is and may do sits with the overview of the thing. Only with the
   * package's own header: a custom `header` slot keeps its note.
   */
  const accessGrid = headerProps && !header
    ? (headerProps.accessGrid !== undefined
        ? headerProps.accessGrid
        : productManageAccess(product, {
            kind: headerProps.kind ?? (syllabusSlot ? "course" : "product"),
            viewer: headerProps.viewer ?? (viewerUserId ? { viewerUserId, communityTag } : null),
            forceModerator,
            canEdit,
          }))
    : null;
  const openListings = headerProps?.onOpenListings ?? (allowed.includes("communities") ? () => onViewChange("communities") : undefined);

  return (
    /*
     * The nav sits outside the read-only effect on purpose: moving between
     * tabs is reading, and a read-only viewer is here precisely to look.
     */
    /*
     * Item roles: the payload's `viewerCapabilities` (the viewer's role on
     * this product or course) decides what each surface lets them change.
     * Absent on an older API: everything follows canEdit.
     */
    <ManageAccessProvider canEdit={canEdit} capabilities={Array.isArray(product?.viewerCapabilities) ? product.viewerCapabilities : null}>
    {/* T-533: the raised look. Scoped to this root; windows mount on <body>, outside it. */}
    <div className={MANAGE_DEPTH_CLASS}>
      <style>{MANAGE_DEPTH_CSS}</style>
      {/*
        * As on the event manage page: the header carries the state, owner,
        * price and category. It is handed the access grid only so it knows not
        * to draw the Your access card the grid replaces; the grid itself opens
        * the Overview tab, below. A host's own header (`header`) has none of
        * this, so the note stays for it.
        */}
      {header ?? (headerProps ? (
        <ProductManageHeader
          {...headerProps}
          kind={headerProps.kind ?? (syllabusSlot ? "course" : "product")}
          state={headerProps.state ?? productManageState(product, isPublished)}
          // No price or category in the header (Dec 2026): who owns it and its state.
          facts={headerProps.facts ?? null}
          accessGrid={accessGrid}
          accessGridOnOverview
          onOpenListings={openListings}
          access={headerProps.access !== undefined ? headerProps.access : (!canEdit ? readOnlyAccessCopy(product, communityTag, tp) : undefined)}
        />
      ) : null)}
      {!canEdit && !(headerProps && !header) && <ReadOnlyNotice product={product} communityTag={communityTag} />}
      {/* As on the event page: the action tiles under the header, on every tab. */}
      <ManageQuickActions
        product={product}
        productId={productId}
        communityTag={communityTag}
        publicUrlBase={publicUrlBase}
        renderShareQr={renderShareQr}
        isPublished={isPublished}
        onUpdate={onUpdate}
        onDelete={onDelete}
        showToast={showToast}
        modal={pageModal}
        setModal={setPageModal}
        canConfigureAfterCheckout={canConfigureAfterCheckout}
        requiresApproval={requiresApproval}
        onSaveApproval={onSaveApproval}
      />
      <ProductSectionsNav activeView={active} onViewChange={onViewChange} visibleViews={allowed} />
      {active === "overview" && accessGrid ? (
        <div className="flex flex-col gap-5">
          <ManageAccessGrid {...accessGrid} onOpenListings={openListings} />
          {content}
        </div>
      ) : content}

      {detailListing && (
        <ListingDetailDrawer
          listing={detailListing}
          communityTag={communityTag}
          onClose={() => setDetailListing(null)}
          onRefresh={() => { setDetailListing(null); void onUpdate(); }}
        />
      )}
    </div>
    </ManageAccessProvider>
  );
}

/**
 * Says WHOSE product this is and where changes actually happen.
 *
 * A page that simply refuses to save reads as broken. Naming the seller and
 * pointing at the listing conversation makes it a relationship instead: the
 * community decides whether it carries this and on what terms, and the seller
 * decides what it is.
 */
/**
 * ReadOnlyNotice's words as the header's "Your access" card: who owns it, and
 * where changes happen. Same keys, same cases (community-owned here, or a
 * carried product's seller).
 */
export function readOnlyAccessCopy(product: any, communityTag: string | undefined, tp: ProductT): { title: string; body: string } {
  const creator = product?.creator ?? null;
  const ownedHere = !!creator && (creator.isCommunity || creator.type === "COMMUNITY")
    && !!communityTag && !!creator.communityTag
    && String(creator.communityTag).toLowerCase() === communityTag.toLowerCase();
  if (ownedHere) {
    const name: string = creator.name || communityTag;
    return { title: tp("productManagePage.communityOwnsThis", { name }), body: tp("productManagePage.communityOwnedReadOnlyBody", { name }) };
  }
  const seller = product?.owner ?? product?.creator ?? null;
  const sellerName: string | null = seller?.name || null;
  const firstName = sellerName ? sellerName.split(/\s+/)[0] : null;
  return {
    title: sellerName ? tp("productManagePage.sellsThis", { name: sellerName }) : tp("productManagePage.thisProductBelongsToIts"),
    body: tp("productManagePage.readOnlyBody", { name: firstName ?? tp("productManagePage.theSeller") }),
  };
}

export function ReadOnlyNotice({ product, communityTag }: { product: any; communityTag?: string }) {
  const tp = useProductT("marketplaceUi.productUi");

  /*
   * A product THIS community owns, seen by one of its leaders who is not on
   * the product's team (2026-12-07: a Método Semillas admin on the funnel
   * product its founder created). The carried-product text below is wrong
   * there: there is no listing conversation, no terms or commission, and its
   * "ask {name}" took the first word of the community's name as a person.
   * Only when the owner IS the community this page is managed from: a
   * community-owned product carried by ANOTHER community keeps the carried
   * text for that community's leaders.
   */
  const creator = product?.creator ?? null;
  const ownedHere = !!creator && (creator.isCommunity || creator.type === "COMMUNITY")
    && !!communityTag && !!creator.communityTag
    && String(creator.communityTag).toLowerCase() === communityTag.toLowerCase();
  if (ownedHere) {
    const name: string = creator.name || communityTag;
    return (
      <div role="note" className="mb-4 flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
        {creator.iconUrl ? (
          <img src={creator.iconUrl} alt="" className="mt-0.5 h-8 w-8 flex-none rounded-lg object-cover ring-1 ring-zinc-200" />
        ) : (
          <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-white text-[13px] font-semibold text-zinc-500 ring-1 ring-inset ring-zinc-200">
            {name.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 text-[13.5px] leading-relaxed text-zinc-600">
          <p className="font-semibold text-zinc-900">{tp("productManagePage.communityOwnsThis", { name })}</p>
          <p className="mt-0.5">{tp("productManagePage.communityOwnedReadOnlyBody", { name })}</p>
        </div>
      </div>
    );
  }

  const seller = product?.owner ?? product?.creator ?? null;
  const sellerName: string | null = seller?.name || null;
  const firstName = sellerName ? sellerName.split(/\s+/)[0] : null;

  /*
   * THE LOOK (24 Nov 2026): a quiet neutral note, not a warning. It was amber
   * with `dark:` variants, and a host page that is light while the viewer's
   * system is dark got the dark variant: a brown box with yellow text. No
   * `dark:` here on purpose; the hosts drawing this page are light.
   *
   * The seller's face, not a generic person icon: the note is about one
   * person. UserAvatarFallback on purpose, not the app's injected UserAvatar:
   * it walks Cobuntu's avatar library (photo, the library avatar they were
   * given, the campfire), which a host's own avatar component may not.
   */
  return (
    <div role="note" className="mb-4 flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
      {seller ? (
        <UserAvatarFallback user={seller} className="mt-0.5 h-8 w-8 ring-1 ring-zinc-200" />
      ) : (
        <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-full bg-white text-zinc-500 ring-1 ring-inset ring-zinc-200">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        </span>
      )}
      <div className="min-w-0 text-[13.5px] leading-relaxed text-zinc-600">
        <p className="font-semibold text-zinc-900">
          {sellerName ? tp("productManagePage.sellsThis", { name: sellerName }) : tp("productManagePage.thisProductBelongsToIts")}
        </p>
        <p className="mt-0.5">
          {tp("productManagePage.readOnlyBody", { name: firstName ?? tp("productManagePage.theSeller") })}
        </p>
      </div>
    </div>
  );
}
