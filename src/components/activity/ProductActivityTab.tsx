"use client";

import * as React from "react";
import { EmptyState as SharedEmptyState, ActivityIcon, ManageSectionHeader } from "@cobuntu/management-ui-shared";
import { TableCard, Segments, ROW_HOVER } from "../../ui/manage-table";
import { ParticipantDrawer } from "../../page/views/ParticipantsView";
import { useProductManagementConfig } from "../../config";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import {
  renderProductActivitySentence,
  formatRelativeTime,
  type ProductActivityEntryForRender,
} from "./productActivitySentences";

import { useProductT } from "../../i18n/productCopy";
/**
 * Activity tab on the product manage page — reverse-chronological feed of
 * every manager-visible action on the product, paged through
 * GET /api/communities/:tag/products/:productId/activity.
 *
 * Structurally the event tab: one row per entry (actor avatar + sentence +
 * relative time), first page on mount, infinite scroll via an
 * IntersectionObserver sentinel, a single retry block on error.
 *
 * ACCESS. The endpoint answers 404 — not 403 — for a viewer who cannot manage
 * the product, because 403 would confirm it exists. That means "not found"
 * here is ambiguous by design, so the copy says the log is unavailable rather
 * than asserting the product is gone.
 */

export interface ProductActivityTabProps {
  /** Id or sku — the BE controller resolves either. */
  product: { id: string; sku?: string | null };
  /** Community tag of the manage page hosting this tab. */
  communityTag: string;
  /** Initial page size. 25 fits a phone viewport; scroll fills the rest. */
  pageSize?: number;
}

interface ActivityEntry {
  id: string;
  source: "PRODUCT_AUDIT" | "COLLABORATOR_AUDIT" | "SALE" | "PARTICIPANT";
  action: string;
  createdAt: string;
  actor: { id: string; name: string | null; usertag: string | null; profileImage: string | null } | null;
  payload: Record<string, unknown> | null;
}

export function ProductActivityTab({ product, communityTag, pageSize = 25 }: ProductActivityTabProps) {
  const tp = useProductT("marketplaceUi.productUi");
  const config = useProductManagementConfig();
  const API = config.apiBaseUrl;
  const UserAvatar = config.UserAvatar ?? UserAvatarFallback;

  const [entries, setEntries] = React.useState<ActivityEntry[]>([]);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [exhausted, setExhausted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /*
   * On a course, seen by its team, the feed also carries what participants
   * did, and the backend sends per-filter totals. Their arrival is what shows
   * the filter: a product that is not a course (or a viewer outside its team)
   * gets no counts and the tab looks as it always did.
   */
  type Scope = "all" | "participants" | "changes";
  const [scope, setScope] = React.useState<Scope>("all");
  const [counts, setCounts] = React.useState<Record<Scope, number> | null>(null);
  const [openUserId, setOpenUserId] = React.useState<string | null>(null);
  const sentinelRef = React.useRef<HTMLDivElement | null>(null);

  // One timer for the whole list rather than one per row: "2m ago" stays
  // honest without N intervals on a feed that can run to hundreds of rows.
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const productRef = product.id || product.sku || "";

  // A ref, not the `loading` state, guards re-entry: the observer and the
  // mount effect can both fire within one render pass, and a state read
  // there is a render behind.
  const inFlight = React.useRef(false);
  // Bumped on every reset (a new filter): a page still loading for the old one
  // is dropped when it lands, instead of filling the new list.
  const generation = React.useRef(0);

  const loadPage = React.useCallback(
    async (pageCursor: string | null) => {
      if (inFlight.current) return;
      inFlight.current = true;
      const gen = generation.current;
      setLoading(true);
      setError(null);
      try {
        /*
         * Built as a STRING, not with `new URL()`.
         *
         * The community app passes apiBaseUrl: "" — its API is same-origin, so
         * the session cookie rides along and no Bearer is read from JS. `new
         * URL("/api/...")` with no base throws "Failed to construct 'URL':
         * Invalid URL", so the tab rendered an error instead of the log for
         * every seller on that app. URLSearchParams still handles the encoding;
         * only the base-resolution is dropped, and that is the part that
         * assumed an absolute origin.
         */
        const qs = new URLSearchParams({ limit: String(pageSize) });
        if (pageCursor) qs.set("cursor", pageCursor);
        if (scope !== "all") qs.set("scope", scope);
        const res = await fetch(
          `${API}/api/communities/${communityTag}/products/${productRef}/activity?${qs.toString()}`,
          { headers: config.authHeaders() },
        );
        if (!res.ok) {
          if (res.status === 401) throw new Error("Sign in to view this product's activity.");
          // 404 covers both "no such product" and "not yours" — see the
          // header note. Claiming it does not exist would be a guess.
          if (res.status === 404) throw new Error("This product's activity isn't available.");
          throw new Error(`Couldn't load activity (${res.status})`);
        }
        const data = (await res.json()) as { entries: ActivityEntry[]; nextCursor: string | null; counts?: Record<Scope, number> | null };
        if (gen !== generation.current) return;
        if (!pageCursor && data.counts) setCounts(data.counts);
        setEntries((prev) => {
          if (!pageCursor) return data.entries;
          // Belt and braces on top of the BE's own de-dup: a double-fired
          // observer would otherwise render duplicate React keys, and a key
          // collision is a much louder failure than a missing row.
          const seen = new Set(prev.map((e) => e.id));
          return [...prev, ...data.entries.filter((e) => !seen.has(e.id))];
        });
        setCursor(data.nextCursor);
        if (!data.nextCursor) setExhausted(true);
      } catch (err: any) {
        setError(err?.message ?? tp("productActivityTab.couldnTLoadActivity"));
      } finally {
        // A stale page (an older filter) must not clear the flag the current one holds.
        if (gen === generation.current) {
          inFlight.current = false;
          setLoading(false);
        }
      }
    },
    [API, communityTag, productRef, pageSize, config, scope],
  );

  React.useEffect(() => {
    generation.current += 1;
    inFlight.current = false;
    setEntries([]);
    setCursor(null);
    setExhausted(false);
    setError(null);
    void loadPage(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productRef, communityTag, scope]);

  React.useEffect(() => {
    if (exhausted || loading || error || !cursor) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (obs) => { if (obs.some((e) => e.isIntersecting)) void loadPage(cursor); },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, exhausted, loading, error, loadPage]);

  return (
    /* Full width, like the other tabs. max-w-2xl made Activity a narrow
       column under a full-width tab row — the only tab that did not line up
       with its own header. */
    <section>
      {/* The standard tab header. Activity has no action, so nothing on the right. */}
      <ManageSectionHeader
        title={tp("productActivityTab.activity")}
        subtitle={tp(counts ? "productActivityTab.courseSubtitle" : "productActivityTab.everyMeaningfulChangeToThis")}
      />

      {counts && (
        <div className="mb-3">
          <Segments<Scope>
            label={tp("productActivityTab.filters")}
            active={scope}
            onChange={setScope}
            items={[
              { key: "all", label: tp("productActivityTab.filterAll"), count: counts.all },
              { key: "participants", label: tp("productActivityTab.filterParticipants"), count: counts.participants },
              { key: "changes", label: tp("productActivityTab.filterChanges"), count: counts.changes },
            ]}
          />
        </div>
      )}

      {entries.length === 0 && !loading && !error ? (
        <EmptyState />
      ) : (
        /* The page-colour card every manage table uses: `bg-white` is re-mapped
           to a grey card colour in the community app. */
        <TableCard>
          {/* The divider colour on the children: divide-y alone is currentColor in Tailwind v4. */}
          <ul className="divide-y divide-[color-mix(in_srgb,var(--text-color,#18181b)_6%,transparent)]">
            {entries.map((entry) => (
              <ActivityRow
                key={entry.id}
                entry={entry}
                now={now}
                UserAvatar={UserAvatar}
                onOpen={entry.source === "PARTICIPANT" && entry.actor?.id ? () => setOpenUserId(entry.actor!.id) : undefined}
              />
            ))}
          </ul>

        {loading && <LoadingRow />}

        {error && (
          <div className="px-6 py-6 text-center">
            <p className="text-[13px] text-red-600 mb-2">{error}</p>
            <button
              type="button"
              onClick={() => void loadPage(cursor)}
              className="px-3 py-1.5 text-[12px] font-medium text-zinc-700 border border-zinc-200 rounded-lg hover:bg-zinc-50 cursor-pointer"
            >
              {tp("productActivityTab.retry")}
            </button>
          </div>
        )}

        {cursor && !exhausted && !error && <div ref={sentinelRef} className="h-6" aria-hidden />}

        {exhausted && entries.length > 0 && (
          <p className="px-6 py-4 text-center text-[11px] text-zinc-400">{tp("productActivityTab.endOfActivity")}</p>
        )}
        </TableCard>
      )}

      {/* A learner's row opens their progress, the same panel as the Participants tab. */}
      {counts && product.id && (
        <ParticipantDrawer productId={product.id} userId={openUserId} onClose={() => setOpenUserId(null)} />
      )}
    </section>
  );
}

type AvatarComponent = React.ComponentType<{
  user: {
    name?: string | null;
    imageUrl?: string | null;
    profileImage?: string | null;
    usertag?: string | null;
    email?: string | null;
    id?: string | null;
  };
  className?: string;
}>;

function ActivityRow({
  entry,
  now,
  UserAvatar,
  onOpen,
}: {
  entry: ActivityEntry;
  now: Date;
  UserAvatar: AvatarComponent;
  /** Present on a participant's row: opens their progress. */
  onOpen?: () => void;
}) {
  const sentence = renderProductActivitySentence(entry as ProductActivityEntryForRender);
  const exactTime = React.useMemo(() => {
    const d = new Date(entry.createdAt);
    return Number.isNaN(d.getTime()) ? entry.createdAt : d.toLocaleString();
  }, [entry.createdAt]);

  const body = (
    <>
      <UserAvatar
        user={{
          id: entry.actor?.id ?? null,
          name: entry.actor?.name ?? null,
          usertag: entry.actor?.usertag ?? null,
          profileImage: entry.actor?.profileImage ?? null,
        }}
        className="w-8 h-8 shrink-0"
      />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] text-zinc-800 leading-snug">{withEmphasis(sentence.text, sentence.emphasis)}</p>
        {/* The relative label is scannable; the exact instant is what someone
            reconciling against a Stripe event or a support thread needs. */}
        <p className="text-[11px] text-zinc-400 mt-0.5" title={exactTime}>
          {sentence.note ? `${sentence.note} · ` : ""}
          {formatRelativeTime(entry.createdAt, now)}
        </p>
      </div>
    </>
  );

  return (
    <li>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          data-testid="activity-participant-row"
          className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left sm:px-6 ${ROW_HOVER}`}
        >
          {body}
        </button>
      ) : (
        <div className="flex items-start gap-3 px-4 sm:px-6 py-3">{body}</div>
      )}
    </li>
  );
}

/** The sentence with its emphasised part (a lesson's title) in bold, where it appears. */
function withEmphasis(text: string, emphasis?: string | null): React.ReactNode {
  if (!emphasis) return text;
  const at = text.indexOf(emphasis);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="font-semibold">{emphasis}</span>
      {text.slice(at + emphasis.length)}
    </>
  );
}

function LoadingRow() {
  return (
    <div className="px-6 py-4 flex items-center gap-3" aria-busy="true">
      <div className="w-8 h-8 rounded-full bg-zinc-100 animate-pulse shrink-0" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3 w-3/4 rounded bg-zinc-100 animate-pulse" />
        <div className="h-2.5 w-1/3 rounded bg-zinc-100/70 animate-pulse" />
      </div>
    </div>
  );
}

function EmptyState() {
  const tp = useProductT("marketplaceUi.productUi");
  return (
    /* What fills it, said truthfully: the feed carries sales, product and tier
       edits, gifts and access, listing decisions and collaborator changes.
       There are no messages in it, so the copy does not promise any. */
    <SharedEmptyState
      icon={<ActivityIcon />}
      title={tp("productActivityTab.nothingHasHappenedYet")}
      body={tp("productActivityTab.emptyBody")}
    />
  );
}
