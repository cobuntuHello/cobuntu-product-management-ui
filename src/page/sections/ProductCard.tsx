"use client";

import * as React from "react";
import { formatMoney } from "@cobuntu/management-ui-shared";
import { useState } from "react";
import { PencilIcon } from "../helpers";
import { useProductManagementConfig } from "../../config";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import { useCan } from "../../lib/manageAccess";

import { useProductT } from "../../i18n/productCopy";
import { ListChecks } from "lucide-react";
import { learnPointsOf } from "../../lib/learnPoints";
interface Props {
  product: any;
  communityTag: string;
  listingId: string | null;
  onEditName: () => void;
  /** Opens the media manager — banner and gallery are one surface. */
  onEditMedia: () => void;
  /** Opens the CTA-text editor. Omit to hide the row. */
  onEditCta?: () => void;
  /** Opens the description editor. Omit to hide the row. */
  /** Opens the tags editor. Omit to hide the row. */
  onEditTags?: () => void;
  /** Opens the category picker. Omit to hide the row. */
  onEditCategory?: () => void;
  /** What buyers get (value lines, PBN feedback L2). */
  onEditValueLines?: () => void;
  /** A course's "What you will learn". Omit to hide the row (non-courses never pass it). */
  onEditLearnPoints?: () => void;
  /**
   * Where this product's PUBLIC page lives, e.g. "/learning/".
   *
   * Defaults to the marketplace, which is what every existing host means. A
   * course's page is /learning/:id, and the marketplace route resolves by sku,
   * so a course id under /marketplace/ does not resolve — the copied link
   * simply 404'd.
   */
  publicUrlBase?: string;
}

export function ProductCard({
  publicUrlBase = "/marketplace/",
  product, communityTag, listingId,
  onEditName, onEditMedia, onEditCta, onEditTags, onEditCategory, onEditValueLines, onEditLearnPoints,
}: Props) {
  const tp = useProductT("marketplaceUi.productUi");
  // Injected by the host app; the package ships its own fallback so no host
  // is forced to supply one.
  const { UserAvatar: ConfigAvatar } = useProductManagementConfig();
  const UserAvatar = ConfigAvatar ?? UserAvatarFallback;
  const [urlCopied, setUrlCopied] = useState(false);
  /*
   * READ-ONLY LOOKS READ-ONLY.
   *
   * A viewer who may not change this product (a leader of a community that
   * CARRIES it, or the superadmin) used to get the owner's card: every row
   * hovered, swapped its icon for a pencil and looked live. The page's guard
   * stopped the editor opening, so each click simply did nothing, which reads
   * as broken rather than as "not yours to change". Rows now render disabled
   * (no pencil, no hover, muted, not clickable), the image controls go, and
   * the empty-state prompts stop offering to add things. The values stay
   * fully readable: reading is what this viewer is here for. Mirrors the
   * event card's `readOnly`.
   */
  const canEdit = useCan("details");
  const edit = (fn?: () => void) => (canEdit ? fn : undefined);
  /*
   * NO MEASUREMENT. The media column used to size itself from the RIGHT
   * column's measured height, so a square image matched the rows beside it.
   *
   * That had a fixed point only while the left column was exactly one square.
   * Adding the thumbnail strip broke it into a runaway: left = image + strip,
   * so left > right; the row takes the taller side; the right column stretches
   * to the row; the observer reads the taller right column and grows the image
   * again. The card inflated until it filled the viewport.
   *
   * A fixed column width has no such loop, and "as tall as the rows happen to
   * be" was never a real design requirement — it was a way to avoid choosing
   * a size.
   */

  async function copyProductLink() {
    /*
     * The PUBLIC path is the host's to name, not this package's to assume.
     *
     * It was hardcoded to /marketplace/, which is right for a download and
     * wrong for a course: a course's page is /learning/:id, and the
     * marketplace route resolves by sku through getProductBySku, so a course
     * id pasted there does not resolve at all. The copied link simply 404'd.
     */
    const url = `https://${communityTag}.cobuntu.com${publicUrlBase}${product.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setUrlCopied(true);
      setTimeout(() => setUrlCopied(false), 2000);
    } catch { /* */ }
  }

  /*
   * The row shows a one-line preview, so the markup has to come off first —
   * a raw "<p>Two days…" in a card row is a bug the reader can see.
   */
  const plainDescription = React.useMemo(() => {
    const raw: string = product?.description || "";
    return raw.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  }, [product?.description]);

  /*
   * Row summaries — the value is stated on the row, so opening the editor is
   * for CHANGING it, never for finding out what it is.
   *
   * AN UNSET VALUE IS NOT A DISABLED ONE. Empty rows print their placeholder
   * at zinc-500 against a zinc-400 label; both were zinc-400, which left the
   * whole row one flat grey and reading as inert. "Add a description" is an
   * invitation — it has to look clickable.
   */
  const tagNames: string = (product?.tags || [])
    .map((t: any) => (typeof t === "string" ? t : t?.name))
    .filter(Boolean)
    .join(", ");
  const categoryLabel: string = [product?.category?.name, product?.subCategory?.name]
    .filter(Boolean)
    .join(" · ");

  const isPaid = product?.price > 0;
  const currency = product?.currency || "EUR";

  const sortedMedia = [...(product?.media || [])].sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0));

  /*
   * WHICH IMAGE IS THE BANNER — all four sources, in the storefront's order.
   *
   * This read `media[0]` and nothing else, so a product whose banner lives on
   * `bannerImageUrl` with no media rows rendered "Add your first image" while
   * the storefront cheerfully displayed that banner. The card was not hiding
   * the image; it never looked for it.
   *
   * `isBanner` leads because the column exists and events already honour it in
   * five places — products ignoring it is the reason "which one is the banner"
   * had two different answers depending on the entity.
   */
  const bannerMedia = sortedMedia.find((m: any) => m.isBanner) ?? sortedMedia[0];
  const legacyBanner: string | null = product?.cardImageUrl || product?.bannerImageUrl || null;
  const bannerUrl: string | null = bannerMedia?.url ?? legacyBanner;
  /* The rail carries every image that is not the banner, in order. */
  const railMedia = sortedMedia.filter((m: any) => m !== bannerMedia);

  return (
    <div className="rounded-2xl bg-white shadow-sm ring-1 ring-zinc-100 overflow-hidden">
      <div className="flex flex-col sm:flex-row items-start p-4 sm:p-5 gap-4 sm:gap-5">

        {/*
          MEDIA COLUMN — the events card's geometry, plus a gallery rail.

          A 280-wide frame with the pencil top-right and the copy bar along the
          bottom edge, full width on mobile. The pencil and the copy bar are
          lifted from EventCard so the two manage pages stop looking like
          different products.

          THE SHAPE IS NOT THE EVENTS CARD'S. This was a square to match it,
          and that made it the one surface showing a cover in a shape no buyer
          ever sees: a course seller (2026-11-11) could not design a cover that
          looked right here AND on the 4:3 marketplace card. Every product and
          course cover is now 4:3 everywhere (lib/coverFormat), this frame
          included, at every width.

          THE ONE DELIBERATE DIFFERENCE: events size that square with a
          ResizeObserver reading the info column. Products cannot. The rail
          makes the left column taller than the right, the row takes the taller
          side, the right column stretches to the row, and the observer reads
          THAT and grows the image again — the card inflated until it filled
          the viewport. A fixed 280 is identical at rest with no fixed point to
          run away from.
        */}
        <div className="shrink-0 w-[280px] max-sm:w-full">
          <div className="overflow-hidden rounded-xl relative group w-[280px] aspect-[4/3] max-sm:!w-full">
            {canEdit && (
              <button
                onClick={onEditMedia}
                aria-label={bannerUrl ? tp("productCard.manageImages") : tp("productCard.addImages")}
                className="absolute inset-0 w-full h-full z-10 cursor-pointer"
                style={{ bottom: "40px" }}
              />
            )}

            {bannerUrl ? (
              <img src={bannerUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              /*
                The empty state gives a REASON, not an instruction — "Add
                images" only restates what the button already says. No rail is
                drawn here either: an add tile beside an add frame is the same
                offer made twice.
              */
              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-center px-4 border-[1.5px] border-dashed border-zinc-300 rounded-xl">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className="text-zinc-400">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="m21 15-5-5L5 21" />
                </svg>
                {canEdit ? (
                  <>
                    <span className="text-[12.5px] font-semibold text-zinc-600">{tp("productCard.addYourFirstImage")}</span>
                    <span className="text-[11.5px] leading-snug text-zinc-400 max-w-[22ch]">
                      {tp("productCard.listingsWithAPhotoAre")}
                    </span>
                  </>
                ) : (
                  <span className="text-[12.5px] font-semibold text-zinc-500">{tp("productCard.noImagesYet")}</span>
                )}
              </div>
            )}

            {/* How many there are. Nine and three were indistinguishable —
                the extras appeared nowhere on this card. */}
            {sortedMedia.length > 1 && (
              <span className="absolute top-3 left-3 h-8 px-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-sm text-white text-[11.5px] font-semibold z-20 pointer-events-none">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="m21 15-5-5L5 21" />
                </svg>
                {sortedMedia.length}
              </span>
            )}

            {bannerUrl && canEdit && (
              <div
                onClick={onEditMedia}
                className="absolute top-3 right-3 h-8 w-8 bg-black/60 backdrop-blur-sm rounded-full flex items-center justify-center cursor-pointer hover:bg-black/80 transition-all z-20 opacity-0 group-hover:opacity-100"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
              </div>
            )}

            {/* Copy link sits ON the image, exactly where events puts it. */}
            <button
              onClick={copyProductLink}
              className={`absolute bottom-0 left-0 right-0 backdrop-blur-md px-4 py-2.5 flex items-center gap-3 cursor-pointer rounded-b-xl border-t border-white/10 transition-all z-20 ${
                urlCopied ? "bg-emerald-600/90" : "bg-black/70 hover:bg-black/80"
              }`}
            >
              <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${urlCopied ? "bg-white/20" : "bg-white/10"}`}>
                {urlCopied ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                ) : (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" className="opacity-80"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                )}
              </div>
              <span className="text-sm font-medium text-white/90">{urlCopied ? tp("productCard.linkCopied") : tp("productCard.copyProductLink")}</span>
            </button>
          </div>

          {/* The rail: one tile per image after the banner, then a single add
              tile. It used to be four fixed slots whose "+" only appeared at
              one image or fewer, so a three-image product showed two dead
              tiles you could not add through.

              IT IS ALWAYS DRAWN, including at zero images. I had it appear
              only once a banner existed, on the argument that an add tile
              beside an add frame is the same offer twice. That was wrong: a
              seller opening a new product then sees one empty square and no
              sign that a product HAS a gallery. The rail is what says "there
              is more than one image here" — hiding it until you already have
              one means you never find out. */}
          {(
            <div className="flex gap-2 mt-2 overflow-x-auto scrollbar-hide">
              {railMedia.map((m: any) => canEdit ? (
                <button
                  key={m.id ?? m.url}
                  onClick={onEditMedia}
                  aria-label={tp("productCard.manageImages")}
                  className="shrink-0 w-[52px] h-[52px] rounded-lg overflow-hidden cursor-pointer"
                >
                  <img src={m.url} alt="" className="w-full h-full object-cover" />
                </button>
              ) : (
                <div key={m.id ?? m.url} className="shrink-0 w-[52px] h-[52px] rounded-lg overflow-hidden">
                  <img src={m.url} alt="" className="w-full h-full object-cover" />
                </div>
              ))}
              {/* The add tile is an offer to add: nothing to offer read-only. */}
              {canEdit && (
                <button
                  onClick={onEditMedia}
                  aria-label={tp("productCard.addImages")}
                  className="shrink-0 w-[52px] h-[52px] rounded-lg cursor-pointer grid place-items-center text-[17px] leading-none
                             text-zinc-400 hover:text-zinc-600 hover:border-zinc-400 transition-colors
                             border-[1.5px] border-dashed border-zinc-300 bg-zinc-50"
                >
                  +
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Info Rows */}
        <div className="flex-1 flex flex-col gap-1 min-w-0">
          <div className="flex flex-col gap-1 flex-1">
            {/* Name */}
            <InfoRow onClick={edit(onEditName)} disabled={!canEdit}
              icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>}>
              <p className="text-sm font-medium text-zinc-900 truncate">{product.name || tp("productCard.untitledProduct")}</p>
            </InfoRow>

            {/* No price row.
                Pricing has its own tab now, carrying the variant list and the
                donations sidecar. A row here showed ONE number for a product
                that can carry several variants, and opened the same editor by
                a second route -- two entry points to one thing, one of which
                could only ever tell half the story. */}

            {/*
              Description — the product manage page had NO way to edit one.
              The only route was the full edit drawer, which reopens the entire
              create form for one paragraph. Events have had a single-field
              modal since the quick-edit set shipped.

              Rendered even when empty, for the same reason the button-text row
              is: a row that only appears once the field has a value cannot be
              the thing you use to give it one.
            */}
            {/*
              CTA text — always rendered, even when empty. It used to appear
              only once set, so there was no way to set it from here: the row
              you would click did not exist until after you had used another
              surface to fill it in.
            */}
            {onEditCta && (
              <InfoRow onClick={edit(onEditCta)} disabled={!canEdit}
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>}>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-zinc-400">{tp("common.buttonText")}</p>
                  <p className={`text-sm font-medium truncate ${product.ctaText ? "text-zinc-900" : "text-zinc-500"}`}>
                    {product.ctaText || tp("productCard.buyNowDefault")}
                  </p>
                </div>
              </InfoRow>
            )}

            {/*
              TAGS AND CATEGORY were reachable ONLY through the Edit Product
              drawer — the entire create form reopened to change one chip.
              Every other property here has a one-field editor; these two were
              the exception because nobody had given them a row, not because
              they needed the form. Adding them is what lets the drawer go.
            */}
            {onEditCategory && (
              <InfoRow onClick={edit(onEditCategory)} disabled={!canEdit}
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>}>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-zinc-400">{tp("common.category")}</p>
                  <p className={`text-sm truncate ${categoryLabel ? "font-medium text-zinc-900" : "text-zinc-500"}`}>
                    {categoryLabel || tp("productCard.uncategorised")}
                  </p>
                </div>
              </InfoRow>
            )}

            {onEditTags && (
              <InfoRow onClick={edit(onEditTags)} disabled={!canEdit}
                icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>}>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-zinc-400">{tp("common.tags")}</p>
                  <p className={`text-sm truncate ${tagNames ? "font-medium text-zinc-900" : "text-zinc-500"}`}>
                    {tagNames || (canEdit ? tp("common.addTags") : tp("productCard.noTags"))}
                  </p>
                </div>
              </InfoRow>
            )}

            {onEditValueLines && (() => {
              const lines: { label: string; value: number }[] = Array.isArray((product as any).valueLines) ? (product as any).valueLines : [];
              const total = lines.reduce((sum, l) => sum + l.value, 0);
              return (
                <InfoRow onClick={edit(onEditValueLines)} disabled={!canEdit}
                  icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13"/></svg>}>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-zinc-400">{tp("common.whatBuyersGet")}</p>
                    <p className={`text-sm truncate ${lines.length ? "font-medium text-zinc-900" : "text-zinc-500"}`}>
                      {lines.length
                        ? `${lines.length} ${lines.length === 1 ? "line" : "lines"} · ${formatMoney(total, (product as any).currency || "EUR")} total value`
                        : canEdit ? tp("common.addWhatBuyersGet") : tp("common.notSet")}
                    </p>
                  </div>
                </InfoRow>
              );
            })()}

            {/* A course's "What you will learn": one row like its neighbours, not an
                inline section, so the card stays short. The summary is the points
                themselves, so the seller sees what buyers will read. */}
            {onEditLearnPoints && (() => {
              const points = learnPointsOf(product);
              return (
                <InfoRow onClick={edit(onEditLearnPoints)} disabled={!canEdit}
                  icon={<ListChecks className="h-4 w-4 text-zinc-400" />}>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-zinc-400">{tp("learnPoints.title")}</p>
                    <p className={`text-sm truncate ${points.length ? "font-medium text-zinc-900" : "text-zinc-500"}`}>
                      {points.length
                        ? points.join(" · ")
                        : canEdit ? tp("learnPoints.addTitle") : tp("learnPoints.notSet")}
                    </p>
                  </div>
                </InfoRow>
              );
            })()}

            {/* Owner */}
            {(product.owner || product.user) && (() => {
              const owner = product.owner || product.user;
              return (
                <div className="flex items-center gap-3 py-1">
                  <div className="shrink-0 w-11 h-11 rounded-lg border border-zinc-200 bg-white flex items-center justify-center">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-zinc-400"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                  </div>
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <UserAvatar user={owner} className="h-7 w-7" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-900 truncate">{owner.name || tp("common.unknown")}</p>
                      {owner.usertag && <p className="text-[11px] text-zinc-400">@{owner.usertag}</p>}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/*
              Publish status — a ROW, and the only place publishing happens.
              It used to be click-to-publish one way and a BUTTON the other,
              so unpublishing lived somewhere the publishing did not. Both
              directions are the row now: the card is a list of properties and
              publish is one of them.
            */}
            {/*
              * THE PUBLISH ROW IS GONE, and it was the second of two surfaces
              * for an act that does not exist on a product.
              *
              * products.status is DRAFT | CREATED. Whether anything can be
              * bought is decided per LISTING, one per community, each with its
              * own commission -- so "Product is not published yet" described a
              * state the product never had, and pressing it bulk-moved every
              * paused listing in one community without naming any of them.
              *
              * Where a thing can be bought, and how to take it off a shelf, is
              * the Overview tab and the listing's own page.
              */}
          </div>

          {/*
            NO BUTTONS. The card is a list of the product's properties, each
            row opening the editor for that one thing — the event card's
            shape. "Edit Product" was a second, competing way to reach the same
            fields, and a button labelled with the whole noun invites a
            full-form edit where a row edit is what people actually want.
            Publishing is the row above; the drawer is a quick action.
          */}
        </div>
      </div>
    </div>
  );
}

// Reusable clickable info row
function InfoRow({ children, onClick, disabled, icon, customIcon }: {
  /** Where this product's PUBLIC page lives, e.g. "/learning/". */
  publicUrlBase?: string;
  children: React.ReactNode; onClick?: () => void; disabled?: boolean;
  icon?: React.ReactNode; customIcon?: React.ReactNode;
}) {
  const Component = onClick ? "button" : "div";
  return (
    <Component onClick={onClick} disabled={disabled} aria-disabled={disabled || undefined}
      /*
        * pr-3, because the value TRUNCATES.
        *
        * The row had vertical padding and none horizontal, so a long
        * description ran its ellipsis right into the card's border -- the text
        * looked clipped by the card rather than shortened on purpose. The
        * padding gives the cut somewhere to land.
        */
      className={`w-full flex items-center gap-3 rounded-lg transition-all text-left group py-1 pr-3 ${
        onClick ? "hover:bg-zinc-50 cursor-pointer" : ""
      } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}>
      {customIcon || (
        <div className="shrink-0 w-11 h-11 rounded-lg border border-zinc-200 bg-white flex items-center justify-center relative overflow-hidden">
          {/* The pencil promises an edit: only on a row that opens one. */}
          <div className={onClick ? "group-hover:opacity-0 transition-opacity" : ""}>{icon}</div>
          {onClick && (
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-zinc-100"><PencilIcon /></div>
          )}
        </div>
      )}
      {children}
    </Component>
  );
}
