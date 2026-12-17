// @cobuntu/product-management-ui — public exports
//
// Shared marketplace-product management UI consumed by `cobuntu-admin`
// (community leaders) and `cobuntu-community-app` (sellers, via
// `/marketplace/[sku]/manage`).

// Config — every consumer must wrap its product-management surface with
// the provider so components can fetch from the right API and authenticate.
export {
  ProductManagementConfigProvider,
  useProductManagementConfig,
  useJsonHeaders,
  type ProductManagementConfig,
} from "./config";

// Components
export { PriceEditModal, type PriceEditModalProps, CURRENCIES } from "./components/PriceEditModal";
export { NameEditModal } from "./components/NameEditModal";
export {
  PhysicalDetailsFields, CONDITION_OPTIONS, PARCEL_CLASS_OPTIONS,
  conditionLabel, parcelClassLabel,
  type ProductConditionValue, type ParcelClassValue,
} from "./components/PhysicalDetailsFields";
export {
  ShareModal,
  productShareImage,
  type ProductShareQrSlotArgs,
  type RenderProductShareQr,
} from "./components/ShareModal";
export { DeleteModal } from "./components/DeleteModal";
export {
  ProductDistributionModal,
  type ProductDistributionModalProps,
  type ProductDistributionFields,
} from "./components/ProductDistributionModal";
export { ProductForm, type ProductFormData, type ProductFormLabels, type ProductFormProps } from "./components/ProductForm";
// The name cap, exported so a consumer's own submit gate reads the same number
// the form's counter does rather than hard-coding a second copy of it.
export { LISTING_NAME_MAX, listingNameTooLong } from "./lib/listingNameLimit";
export {
  ProductTiersAndDonations,
  type TierDraft,
  type DonationDraft,
  blankTier,
  blankDonation,
  tierDraftsToPayload,
  donationDraftToPayload,
} from "./components/ProductTiersAndDonations";
// Rich draft-tier shape used by the create wizard (ProductForm's draftMode
// PriceEditModal). ProductFormData.tiers is DraftTier[]; consumers build the
// create-product tiers[] via draftTiersToCreatePayload. The simpler TierDraft
// + tierDraftsToPayload above stay exported for any legacy caller.
export { type DraftTier } from "./components/PriceEditModal/types";
export { draftTiersToCreatePayload } from "./components/PriceEditModal/helpers";
// Per-variant file uploads for the SAME create request. Exported beside the
// payload builder deliberately: both must count over the same filtered list,
// or a consumer uploads one variant's files onto another variant's product.
export { tierFileUploads } from "./components/PriceEditModal/helpers";
/*
 * The whole create request, assembled in one place.
 *
 * Exported because the create flow is about to exist twice: /marketplace/new and
 * the forked course wizard at /learning/new. The two diverge above this line and
 * must not diverge below it, for the reason the file's header records.
 */
export {
  buildProductCreateFormData,
  type ProductCreatePayloadInput,
  type ProductCreateType,
  type ProductCreateOwnership,
  type ResolvedAccess,
} from "./lib/productCreatePayload";
export {
  createFilesOf,
  fetchStagedUploadTransport,
  MULTIPART_BUDGET_BYTES,
  needsStaging,
  stageCreateFiles,
} from "./lib/stagedCreateUploads";
export type {
  CreateFile,
  StageProgress,
  StagedFile,
  StagedFiles,
  StagedSession,
  StagedUploadTransport,
} from "./lib/stagedCreateUploads";
export { EditProductDrawer } from "./components/EditProductDrawer";

/*
 * The create wizard — a reusable ProductCreateWizard, mirroring
 * @cobuntu/event-management-ui's EventCreateWizard. See src/create-wizard/
 * for the transport/navigation/copy contract it takes from its host.
 */
export { ProductCreateWizard } from "./create-wizard";
export type {
  ProductCreateWizardProps,
  ProductCreateWizardTransport,
  ProductCreateWizardNavigation,
  ProductCreateWizardHrefs,
  ProductCreateWizardResult,
  ProductCreateWizardExtraStep,
  ProductCreateWizardTheme,
  ProductCreateWizardCommunity,
  ProductDraftSummary,
  ProductDraftRow,
  ProductDraftSnapshot,
  ProductFeePackage,
  MemberStripeStatus,
  ProductWizardPermissions,
  ProductWizardTier,
  SaveDraftResult,
  CreateProductResult,
  ProductCreateWizardCopy,
  WizardTranslate,
  WizardTranslateRich,
  ProductWizardMessages,
} from "./create-wizard";
export { CleanLook, CLEAN_LOOK_CSS } from "./create-wizard/cleanLook";
export {
  createWizardTranslator as createProductWizardTranslator,
  formatMessage as formatProductWizardMessage,
  PRODUCT_WIZARD_MESSAGES_EN,
} from "./create-wizard";

// UI primitives — duplicated from @cobuntu/event-management-ui by design
// (see README). Re-exported here so consumers have a single import point
// for the package's surface.
export { ModalShell } from "./ui/modal-shell";
export { Select, SelectGroup, SelectValue, SelectTrigger, SelectContent, SelectItem } from "./ui/select";

// New shared primitives — exposed for consumers building the redesigned
// PriceEditModal (Phase A2 of the price-modal-redesign feature). The
// existing `ModalShell` above stays put as a thin wrapper around the
// shared shell so call-sites that bring their own close affordance keep
// working unchanged. Components adopting the wizard/hub layout should
// import these directly from "@cobuntu/management-ui-shared" — they're
// re-exported here only for surface symmetry with the existing UI block.
export {
  ModalShell as SharedModalShell,
  TextField,
  NumberField,
  SectionCard,
  WizardProgress,
  DiscardPrompt,
  BillingRadio,
  DiscountModeRadio,
  type ModalShellProps as SharedModalShellProps,
  type TextFieldProps,
  type NumberFieldProps,
  type SectionCardProps,
  type WizardProgressProps,
  type WizardStep,
  type DiscardPromptProps,
  type BillingRadioProps,
  type BillingMode,
  type BillingOption,
  type DiscountModeRadioProps,
  type DiscountMode,
  type DiscountOption,
} from "@cobuntu/management-ui-shared";
export { Input, type InputProps } from "./ui/input";
export { Button, buttonVariants, type ButtonProps } from "./ui/button";
export { Label } from "./ui/label";
export { Switch } from "./ui/switch";
export { Slider } from "./ui/slider";
export {
  Dialog, DialogPortal, DialogOverlay, DialogClose, DialogTrigger,
  DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
} from "./ui/dialog";
export { EventTags } from "./ui/event-tags";
export { MarkdownEditor, type MarkdownEditorProps } from "./ui/markdown-editor";
export { FileUploadZone, type UploadedFile } from "./ui/file-upload-zone";
export { StockPhotoPicker } from "./ui/stock-photo-picker";
export { BannerCropModal, type BannerCropResult } from "./ui/banner-crop-modal";
export type { FocalPoint } from "./ui/sortable-media-gallery";
export { SortableMediaGallery, type MediaItem } from "./ui/sortable-media-gallery";
// The one shape + size a product/course cover is shown and designed at.
export { COVER_ASPECT, COVER_SIZE, COVER_SIZE_HINT } from "./lib/coverFormat";
export { cn } from "./ui/utils";

// Category picker — the consumer loads the options and passes them to
// ProductForm; the type is exported so it can shape that fetch.
export { CategoryPickerRow, type CategoryOption } from "./components/CategoryPickerRow";

/**
 * The product manage PAGE pieces. Both apps mount these rather than each
 * assembling its own — the reason the two product pages diverged is that the
 * package shipped only the parts.
 */
export { ProductSectionsNav, type ProductViewKey } from "./page/ProductSectionsNav";
export {
  ProductManagePage,
  visibleProductViews,
  type ProductManagePageProps,
  type ProductModal,
} from "./page/ProductManagePage";
export { type ProductCommunitiesLinks, type ProductCommunitiesListHere, productPricedTiers } from "./page/views/CommunitiesView";
export { ProductManageHeader, type ProductManageHeaderProps, type ProductManageState } from "./page/ProductManageHeader";
/*
 * The header's owner line, and the two answers it draws: whose item this is
 * and what the viewer is to it. Exported apart from the header because the
 * admin keeps its own PageHeader and renders the same line inside it.
 */
export { ManageOwnerLine, ManageOwnerMark, ownerImageCandidates, type ManageOwnerLineProps } from "./page/ManageOwnerLine";
export {
  productManageOwner,
  productManageRelationship,
  type ManageOwner,
  type ManageRelationship,
  type ManageViewer,
} from "./page/manageOwner";
/*
 * The access grid's answers for a product or course (You / You can / Listed
 * on) and the owner line's price and category, for an app that draws its own
 * header around the shared ManageAccessGrid, as the admin does.
 */
export { productManageAccess, productManageFacts, productManageState, type ProductManageAccessOptions, type ProductManageFact } from "./page/manageAccess";
export { ProductSettingsDrawer, type ProductSettingsDrawerProps } from "./page/ProductSettingsDrawer";
export { ProductDescriptionEditModal, ProductCtaEditModal } from "./components/ProductDescriptionEditModal";
export { ProductMediaModal } from "./components/ProductMediaModal";
export { ProductVisibilityEditModal, type VisibilityAxis } from "./components/ProductVisibilityEditModal";
export { ProductRefundPolicyEditModal } from "./components/ProductRefundPolicyEditModal";
/*
 * The edit stack, exported under BOTH names.
 *
 * It was OverviewView until Overview became a dashboard; this is the same
 * component, renamed to say what it is. The old alias stays so a host that
 * imports ProductOverviewView keeps working -- a rename that breaks every
 * consumer to gain a better word is not worth it.
 */
export { DetailsView, DetailsView as ProductOverviewView } from "./page/views/DetailsView";
export { CollaboratorsView } from "./page/views/CollaboratorsView";
export { ProductActivityTab, type ProductActivityTabProps } from "./components/activity/ProductActivityTab";
export {
  renderProductActivitySentence,
  formatRelativeTime as formatProductActivityTime,
  type ProductActivityEntryForRender,
} from "./components/activity/productActivitySentences";
export { ProductCard as ProductOverviewCard } from "./page/sections/ProductCard";
export { ListingsSection as ProductListingsSection } from "./page/sections/ListingsSection";
export { ListingDetailDrawer as ProductListingDetailDrawer } from "./page/sections/ListingDetailDrawer";
export { OverviewActionCards as ProductOverviewActionCards } from "./page/sections/OverviewActionCards";
export { AfterCheckoutCard } from "./page/sections/AfterCheckoutCard";
export { getProductManagementConfig } from "./config";
export { UserAvatarFallback } from "./ui/user-avatar-fallback";
export type { MemberPricingScope } from "./components/MemberPricingSection";
// T-448: the product's (course's) member prices. Hosts that create products
// themselves (the community app's CreateProductClient / CreateCourseClient)
// write ProductFormData.itemMemberPricing with saveItemMemberPricing once the
// product id exists (before = []); for a seller's own product, after its
// listing request.
//
// trySaveItemMemberPricing never throws and says whether they saved; on
// { saved: false } show itemMemberPricesNotSavedMessage() (the admin create
// wizard's common.memberPricesNotSaved notice) instead of only logging it.
//
// A member's own product or course that leaves the flow before its listing
// request never writes them (the route only prices a listed item): show
// itemMemberPricesNotListedCopy("product" | "course"), "Member prices not saved
// yet", the same notice the events wizard shows.
export {
  saveItemMemberPricing,
  trySaveItemMemberPricing,
  itemMemberPricesNotSavedMessage,
  itemMemberPricesNotListedCopy,
  applyMemberPrice,
  percentOffValue,
  inheritedFreeMemberships,
  inheritedOverPriceErrors,
  inheritedAmountOffCheck,
  firstInheritedOverPriceError,
  type InheritedAmountOffCheck,
  loadItemMemberPricing,
  saveTierMemberPricingSource,
  itemMemberPricingSummary,
  tierMemberPricingSource,
  type ItemMemberPrice,
  type ItemPricingEndpoint,
  type MemberPricingSource,
} from "./components/itemMemberPricing";
export { ItemMemberPricesModal, type ItemMemberPricesModalProps } from "./components/ItemMemberPricesModal";
