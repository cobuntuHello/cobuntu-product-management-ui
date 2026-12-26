import * as React from "react";
import { useProductManagementConfig } from "../../config";
import { UserAvatarFallback } from "../../ui/user-avatar-fallback";
import {
  ResponsiveDrawer,
  ExportMenu,
  downloadTable,
  ManageSectionHeader,
  EmptyState,
  PeopleIcon,
  type ExportFormat,
} from "@cobuntu/management-ui-shared";
import {
  TOKENS,
  ROW_HOVER,
  OUTLINE_BUTTON,
  OUTLINE_BUTTON_SMALL,
  PRIMARY_BUTTON_SMALL,
  TableCard,
  TableHead,
  TableRows,
  SearchField,
  Segments,
  ChevronRightIcon,
  DownloadIcon as ExportIcon,
} from "../../ui/manage-table";
import { useProductT } from "../../i18n/productCopy";
import {
  barParts,
  calendarDaysBetween,
  filterParticipants,
  minutes,
  participantsExportTable,
  shortDate,
  whenLabel,
  type LessonState,
  type Participant,
  type ParticipantDetailResponse,
  type ParticipantFilter,
  type ParticipantStatus,
  type ParticipantsResponse,
} from "./participantsModel";

/**
 * PARTICIPANTS (course manage page): who is taking the course and how far
 * each person has got (backend docs/features/course-participants.md).
 *
 * The answer to "I don't know when my clients watch the videos": Activity is a
 * log of what happens to the offer and stays as it is; this tab is about the
 * learners. Sorted by last activity, so opening it answers "what happened
 * yesterday".
 *
 * Two marks per learner, never one: DONE (they marked the lesson complete)
 * and WATCHED (they played the video to 90% or more). Most learners watch and
 * never mark, so a count of completions alone would say "0 of 21" about
 * someone who watched everything.
 */

const COLS = "md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.35fr)_128px_20px]";

const STATUS_DOT: Record<ParticipantStatus, string> = {
  IN_PROGRESS: "#2563eb",
  FINISHED: "#16a34a",
  INACTIVE: "#d97706",
  NOT_STARTED: "#c4c4c8",
  ACCESS_ENDED: "#a1a1aa",
};

/** How they got it and since when, and when it ended if it did: "Gift · Oct 12 · Access ended Jan 5". */
function accessLine(p: Participant, tp: T, locale: string): string {
  const got = tp(`participantsView.access.${p.access.kind}`, { date: shortDate(p.access.at, locale) });
  return p.access.endedAt ? `${got} · ${tp("participantsView.accessEndedOn", { date: shortDate(p.access.endedAt, locale) })}` : got;
}

export function ParticipantsView({
  product,
  onMessage,
}: {
  product: any;
  /** Opens a chat with this person (the host's DM). Absent: no Message button. */
  onMessage?: (userId: string) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const locale = safeLocale(tp("common.locale"));
  const { apiBaseUrl, authHeaders, UserAvatar: ConfigAvatar } = useProductManagementConfig();
  const UserAvatar = ConfigAvatar ?? UserAvatarFallback;

  const [data, setData] = React.useState<ParticipantsResponse | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [reload, setReload] = React.useState(0);
  const [filter, setFilter] = React.useState<ParticipantFilter>("all");
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState<Participant | null>(null);
  const [detail, setDetail] = React.useState<Record<string, ParticipantDetailResponse | "loading" | "error">>({});
  const now = React.useMemo(() => new Date(), [data]);

  React.useEffect(() => {
    if (!product?.id) return;
    let alive = true;
    setFailed(false);
    fetch(`${apiBaseUrl}/api/courses/${encodeURIComponent(product.id)}/participants`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: ParticipantsResponse) => { if (alive) setData(body); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [apiBaseUrl, authHeaders, product?.id, reload]);

  const openParticipant = React.useCallback(async (p: Participant) => {
    setOpen(p);
    if (detail[p.userId] && detail[p.userId] !== "error") return;
    setDetail((d) => ({ ...d, [p.userId]: "loading" }));
    try {
      const r = await fetch(
        `${apiBaseUrl}/api/courses/${encodeURIComponent(product.id)}/participants/${encodeURIComponent(p.userId)}`,
        { headers: authHeaders() },
      );
      if (!r.ok) throw new Error(String(r.status));
      const body = (await r.json()) as ParticipantDetailResponse;
      setDetail((d) => ({ ...d, [p.userId]: body }));
    } catch {
      setDetail((d) => ({ ...d, [p.userId]: "error" }));
    }
  }, [apiBaseUrl, authHeaders, product?.id, detail]);

  const list = data?.participants ?? [];
  const shown = React.useMemo(() => filterParticipants(list, filter, query), [list, filter, query]);
  const lessonCount = data?.lessonCount ?? 0;
  const s = data?.summary;

  function exportParticipants(format: ExportFormat) {
    const table = participantsExportTable(shown, lessonCount, tp);
    downloadTable(table, format, `${product?.slug || product?.id || "course"}-participants`);
  }

  return (
    <div data-testid="participants-view">
      <ManageSectionHeader
        title={tp("participantsView.title")}
        count={data ? s!.total : null}
        subtitle={tp((s?.accessEnded ?? 0) > 0 ? "participantsView.subtitleWithEnded" : "participantsView.subtitle")}
        actions={list.length > 0 ? (
          <ExportMenu
            label={<><ExportIcon />{tp("participantsView.export")}</>}
            onExport={exportParticipants}
            data-testid="participants-export"
            className={OUTLINE_BUTTON}
          />
        ) : undefined}
      />

      {failed ? (
        <TableCard>
          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
            <p className="text-[14px]" style={{ color: TOKENS.muted }}>{tp("participantsView.failed")}</p>
            <button type="button" className={OUTLINE_BUTTON_SMALL} onClick={() => setReload((n) => n + 1)}>{tp("participantsView.retry")}</button>
          </div>
        </TableCard>
      ) : !data ? (
        <TableCard>
          <p className="px-6 py-10 text-center text-[13px]" style={{ color: TOKENS.faint }}>{tp("common.loading")}</p>
        </TableCard>
      ) : list.length === 0 ? (
        <EmptyState icon={<PeopleIcon />} title={tp("participantsView.emptyTitle")} body={tp("participantsView.emptyBody")} />
      ) : (
        <>
          <div
            className="mb-5 grid grid-cols-2 overflow-hidden rounded-2xl border md:grid-cols-4"
            style={{ borderColor: TOKENS.hairline, background: TOKENS.bg }}
            data-testid="participants-summary"
          >
            <Stat index={0} value={String(s!.activeThisWeek)} label={tp("participantsView.statActive")} hint={tp("participantsView.statActiveHint")} />
            <Stat index={1} value={`${s!.averagePercent}%`} label={tp("participantsView.statAverage")} hint={tp("participantsView.statAverageHint")} />
            <Stat index={2} value={String(s!.notStarted)} label={tp("participantsView.statNotStarted")} hint={tp("participantsView.statNotStartedHint")} />
            <Stat index={3} value={String(s!.finished)} label={tp("participantsView.statFinished")} hint={tp("participantsView.statFinishedHint")} />
          </div>

          <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <Segments<ParticipantFilter>
              label={tp("participantsView.filters")}
              active={filter}
              onChange={setFilter}
              items={[
                { key: "all", label: tp("participantsView.filterAll"), count: s!.total },
                { key: "IN_PROGRESS", label: tp("participantsView.filterInProgress"), count: s!.inProgress },
                { key: "NOT_STARTED", label: tp("participantsView.filterNotStarted"), count: s!.notStarted },
                { key: "INACTIVE", label: tp("participantsView.filterInactive"), count: s!.inactive },
                { key: "FINISHED", label: tp("participantsView.filterFinished"), count: s!.finished },
                // Only once someone's access has ended: an empty filter on every course is noise.
                ...((s!.accessEnded ?? 0) > 0
                  ? [{ key: "ACCESS_ENDED" as const, label: tp("participantsView.filterAccessEnded"), count: s!.accessEnded! }]
                  : []),
              ]}
            />
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder={tp("participantsView.findSomeone")}
              label={tp("participantsView.searchLabel")}
            />
          </div>

          {shown.length === 0 ? (
            <TableCard>
              <p className="px-6 py-10 text-center text-[13.5px]" style={{ color: TOKENS.muted }}>{tp("participantsView.noMatch")}</p>
            </TableCard>
          ) : (
            <TableCard>
              <TableHead
                cols={COLS}
                labels={[
                  tp("participantsView.colParticipant"),
                  tp("participantsView.colProgress"),
                  tp("participantsView.colLastActivity"),
                  tp("participantsView.colStatus"),
                  "",
                ]}
              />
              <TableRows>
                {shown.map((p) => {
                  const bar = barParts(p, lessonCount);
                  return (
                    <button
                      key={p.userId}
                      type="button"
                      onClick={() => void openParticipant(p)}
                      aria-haspopup="dialog"
                      data-testid="participant-row"
                      className={`flex w-full cursor-pointer flex-col items-stretch gap-2.5 px-4 py-3.5 text-left md:grid md:items-center md:gap-4 md:px-5 md:py-3.5 ${COLS} ${ROW_HOVER}`}
                      style={{ color: TOKENS.text }}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <UserAvatar user={{ id: p.userId, name: p.name, profileImage: p.profileImage, usertag: p.usertag }} className="h-9 w-9 shrink-0" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-[14px] font-semibold">{p.name}</span>
                          <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>
                            {accessLine(p, tp, locale)}
                          </span>
                        </span>
                        {/* Phone: the status rides on the name line. */}
                        <span className="md:hidden"><StatusDot status={p.status} label={tp(`participantsView.status.${p.status}`)} /></span>
                      </span>
                      <span className="flex min-w-0 flex-col gap-1.5">
                        <ProgressBar done={bar.done} watched={bar.watched} />
                        <span className="text-[12.5px]" style={{ color: p.lastActivityAt ? TOKENS.text : TOKENS.muted }}>
                          {p.lastActivityAt
                            ? tp(p.completed > 0 ? "participantsView.progressLine" : "participantsView.progressLineNoneDone", {
                              watched: p.watched, total: lessonCount, completed: p.completed,
                            })
                            : tp("participantsView.notOpened")}
                        </span>
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        {p.lastActivityAt ? (
                          <>
                            <span className="text-[13.5px] font-medium">{whenLabel(p.lastActivityAt, now, locale, tp)}</span>
                            <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>{lastLessonLine(p, tp)}</span>
                          </>
                        ) : (
                          <>
                            <span className="text-[13.5px] font-medium" style={{ color: TOKENS.muted }}>{tp("participantsView.never")}</span>
                            <span className="truncate text-[12.5px]" style={{ color: TOKENS.muted }}>
                              {tp("participantsView.accessFor", { days: Math.max(0, calendarDaysBetween(new Date(p.access.at), now)) })}
                            </span>
                          </>
                        )}
                      </span>
                      <span className="hidden md:block"><StatusDot status={p.status} label={tp(`participantsView.status.${p.status}`)} /></span>
                      <ChevronRightIcon className="hidden shrink-0 opacity-50 md:block" />
                    </button>
                  );
                })}
              </TableRows>
            </TableCard>
          )}

          <div className="mt-3 flex flex-wrap gap-4 text-[12.5px]" style={{ color: TOKENS.muted }}>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-1.5 w-3.5 rounded-full" style={{ background: TOKENS.text }} />{tp("participantsView.legendDone")}</span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-1.5 w-3.5 rounded-full" style={{ background: WATCHED_FILL }} />{tp("participantsView.legendWatched")}</span>
          </div>
        </>
      )}

      <ResponsiveDrawer
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? <ParticipantHeader participant={open} locale={locale} /> : undefined}
      >
        {open && (
          <ParticipantPanel
            participant={open}
            lessonCount={lessonCount}
            detail={detail[open.userId]}
            now={now}
            locale={locale}
            onRetry={() => void openParticipant(open)}
            onMessage={onMessage ? () => onMessage(open.userId) : undefined}
          />
        )}
      </ResponsiveDrawer>
    </div>
  );
}

/* Solid greys, not a tint of the text colour: a tint vanished on the white page. */
const WATCHED_FILL = "#a1a1aa";

function ProgressBar({ done, watched, wide = false }: { done: number; watched: number; wide?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex overflow-hidden rounded-full ${wide ? "h-2 w-full" : "h-1.5 w-full max-w-[170px]"}`}
      style={{ background: "color-mix(in srgb, var(--text-color, #18181b) 7%, transparent)" }}
    >
      <span style={{ width: `${done}%`, background: TOKENS.text }} />
      <span style={{ width: `${watched}%`, background: WATCHED_FILL }} />
    </span>
  );
}

function StatusDot({ status, label }: { status: ParticipantStatus; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium" style={{ color: status === "NOT_STARTED" || status === "ACCESS_ENDED" ? TOKENS.muted : TOKENS.text }}>
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS_DOT[status] }} />
      {label}
    </span>
  );
}

/*
 * Four figures: a 2 x 2 grid on a phone, one row from md up. The hairlines are
 * classes so they can differ by width: right of the left column on a phone
 * (right of every figure but the last on desktop), under the top row on a
 * phone only.
 */
const STAT_LINES = [
  "border-r border-b md:border-b-0",
  "border-b md:border-b-0 md:border-r",
  "border-r",
  "",
];

function Stat({ index, value, label, hint }: { index: number; value: string; label: string; hint: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 px-4 py-4 md:px-5 ${STAT_LINES[index] ?? ""}`} style={{ borderColor: TOKENS.rule }}>
      <span className="text-[28px] font-semibold leading-none tabular-nums" style={{ color: TOKENS.text }}>{value}</span>
      <span className="mt-1 text-[13.5px] font-medium" style={{ color: TOKENS.text }}>{label}</span>
      <span className="text-[12px]" style={{ color: TOKENS.faint }}>{hint}</span>
    </div>
  );
}

type T = (key: string, values?: Record<string, string | number>) => string;

function lastLessonLine(p: Participant, tp: T): string {
  const l = p.lastLesson;
  if (!l) return "";
  if (l.state === "DONE") return tp("participantsView.lessonDone", { lesson: l.title });
  if (l.state === "WATCHED") return tp("participantsView.lessonWatched", { lesson: l.title });
  if (l.state === "WATCHING" && l.durationSeconds) {
    return tp("participantsView.lessonStoppedAt", { lesson: l.title, at: minutes(l.positionSeconds), total: minutes(l.durationSeconds) });
  }
  return l.title;
}

function ParticipantPanel({
  participant,
  lessonCount,
  detail,
  now,
  locale,
  onRetry,
  onMessage,
}: {
  participant: Participant;
  lessonCount: number;
  detail: ParticipantDetailResponse | "loading" | "error" | undefined;
  now: Date;
  locale: string;
  onRetry: () => void;
  onMessage?: () => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const p = participant;
  const bar = barParts(p, lessonCount);
  return (
    <div className="flex flex-col gap-5" data-testid="participant-panel">
      {onMessage && (
        <button type="button" onClick={onMessage} className={`${PRIMARY_BUTTON_SMALL} self-start`}>{tp("participantsView.message")}</button>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border p-4" style={{ borderColor: TOKENS.hairline }}>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[15px]" style={{ color: TOKENS.text }}>
            {tp("participantsView.watchedOf", { watched: p.watched, total: lessonCount })}
          </span>
          <span className="text-[13px]" style={{ color: TOKENS.muted }}>{tp("participantsView.markedDone", { count: p.completed })}</span>
        </div>
        <ProgressBar done={bar.done} watched={bar.watched} wide />
        <div className="grid grid-cols-3 gap-3 pt-1">
          <Fact label={tp("participantsView.started")} value={p.startedAt ? shortDate(p.startedAt, locale) : tp("participantsView.never")} />
          <Fact label={tp("participantsView.lastActive")} value={p.lastActivityAt ? whenLabel(p.lastActivityAt, now, locale, tp) : tp("participantsView.never")} />
          <div className="flex flex-col gap-0.5">
            <span className="text-[12px]" style={{ color: TOKENS.muted }}>{tp("participantsView.colStatus")}</span>
            <StatusDot status={p.status} label={tp(`participantsView.status.${p.status}`)} />
          </div>
        </div>
      </div>
      {p.access.endedAt && (
        <p className="m-0 text-[12.5px]" style={{ color: TOKENS.muted, marginTop: -8 }} data-testid="participant-access-ended">
          {tp("participantsView.accessEndedNote", { date: shortDate(p.access.endedAt, locale) })}
        </p>
      )}

      <div className="flex flex-col">
        <h3 className="m-0 mb-1 text-[14px] font-semibold" style={{ color: TOKENS.text }}>{tp("participantsView.lessons")}</h3>
        {detail === "error" ? (
          <div className="flex flex-col items-start gap-2 py-3">
            <p className="text-[13.5px]" style={{ color: TOKENS.muted }}>{tp("participantsView.failed")}</p>
            <button type="button" className={OUTLINE_BUTTON_SMALL} onClick={onRetry}>{tp("participantsView.retry")}</button>
          </div>
        ) : !detail || detail === "loading" ? (
          <p className="py-3 text-[13px]" style={{ color: TOKENS.faint }}>{tp("common.loading")}</p>
        ) : (
          detail.sections.map((section) => (
            <div key={section.id} className="flex flex-col" role="group" aria-label={section.title}>
              <span className="pb-1 pt-3 text-[11.5px] font-semibold uppercase tracking-[.06em]" style={{ color: TOKENS.faint }}>{section.title}</span>
              {section.lessons.map((l) => (
                <div key={l.id} className="flex items-center gap-3 py-2" data-testid="participant-lesson" data-state={l.state}>
                  <LessonIcon state={l.state} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[14px]" style={{ color: l.state === "NOT_OPENED" ? TOKENS.muted : TOKENS.text }}>{l.title}</span>
                    {l.state === "WATCHING" && l.durationSeconds ? (
                      <span className="text-[12.5px]" style={{ color: STATUS_DOT.IN_PROGRESS }}>
                        {tp("participantsView.watchingAt", { at: minutes(l.positionSeconds), total: minutes(l.durationSeconds) })}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[12.5px]" style={{ color: TOKENS.muted }}>{lessonTrail(l, now, locale, tp)}</span>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      <div className="flex flex-wrap gap-4 border-t pt-3 text-[12px]" style={{ borderColor: TOKENS.rule, color: TOKENS.muted }}>
        <span className="inline-flex items-center gap-1.5"><LessonIcon state="DONE" small />{tp("participantsView.legendDoneShort")}</span>
        <span className="inline-flex items-center gap-1.5"><LessonIcon state="WATCHED" small />{tp("participantsView.legendWatchedShort")}</span>
        <span className="inline-flex items-center gap-1.5"><LessonIcon state="WATCHING" small />{tp("participantsView.legendWatchingShort")}</span>
      </div>
    </div>
  );
}

function lessonTrail(
  l: { state: LessonState; completedAt: string | null; lastOpenedAt: string | null },
  now: Date,
  locale: string,
  tp: T,
): string {
  if (l.state === "DONE" && l.completedAt) return tp("participantsView.trailDone", { date: shortDate(l.completedAt, locale) });
  if (l.state === "WATCHED" && l.lastOpenedAt) return tp("participantsView.trailWatched", { date: shortDate(l.lastOpenedAt, locale) });
  if ((l.state === "WATCHING" || l.state === "OPENED") && l.lastOpenedAt) return whenLabel(l.lastOpenedAt, now, locale, tp);
  return tp("participantsView.trailNotOpened");
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[12px]" style={{ color: TOKENS.muted }}>{label}</span>
      <span className="truncate text-[13.5px] font-medium" style={{ color: TOKENS.text }}>{value}</span>
    </div>
  );
}

function LessonIcon({ state, small = false }: { state: LessonState; small?: boolean }) {
  const size = small ? 14 : 20;
  if (state === "DONE") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
        <circle cx="12" cy="12" r="10" fill="var(--text-color, #18181b)" />
        <path d="M8 12.5l2.6 2.6L16 9.7" fill="none" stroke="var(--bg-color, #fff)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === "WATCHED") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
        <circle cx="12" cy="12" r="9" fill="none" stroke={WATCHED_FILL} strokeWidth="2" />
        <path d="M8 12.5l2.6 2.6L16 9.7" fill="none" stroke={WATCHED_FILL} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === "WATCHING" || state === "OPENED") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
        <circle cx="12" cy="12" r="9" fill="none" stroke="color-mix(in srgb, #2563eb 22%, transparent)" strokeWidth="3" />
        <path d="M12 3a9 9 0 0 1 8.2 12.7" fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="9" fill="none" stroke="color-mix(in srgb, var(--text-color, #18181b) 18%, transparent)" strokeWidth="2" />
    </svg>
  );
}

function safeLocale(l: string): string {
  try {
    return Intl.NumberFormat.supportedLocalesOf([l]).length ? l : "en-US";
  } catch {
    return "en-US";
  }
}

/** The drawer's title: avatar, name, and how they got the course. */
function ParticipantHeader({ participant: p, locale }: { participant: Participant; locale: string }) {
  const tp = useProductT("marketplaceUi.productUi");
  const { UserAvatar: ConfigAvatar } = useProductManagementConfig();
  const UserAvatar = ConfigAvatar ?? UserAvatarFallback;
  return (
    <div className="flex items-center gap-3">
      <UserAvatar user={{ id: p.userId, name: p.name, profileImage: p.profileImage, usertag: p.usertag }} className="h-10 w-10 shrink-0" />
      <div className="min-w-0">
        <p className="truncate text-[15px] font-semibold text-zinc-900">{p.name}</p>
        <p className="truncate text-[12px] font-normal text-zinc-500">{accessLine(p, tp, locale)}</p>
      </div>
    </div>
  );
}

/**
 * One participant's progress, opened from somewhere other than the list: the
 * Activity tab, where a learner's row opens the same panel the Participants
 * tab shows. Fetches the participant by id; closed while `userId` is null.
 */
export function ParticipantDrawer({
  productId,
  userId,
  onClose,
  onMessage,
}: {
  productId: string;
  userId: string | null;
  onClose: () => void;
  onMessage?: (userId: string) => void;
}) {
  const tp = useProductT("marketplaceUi.productUi");
  const locale = safeLocale(tp("common.locale"));
  const { apiBaseUrl, authHeaders } = useProductManagementConfig();
  const [detail, setDetail] = React.useState<ParticipantDetailResponse | "loading" | "error" | undefined>(undefined);
  const [attempt, setAttempt] = React.useState(0);
  const now = React.useMemo(() => new Date(), [detail]);

  React.useEffect(() => {
    if (!userId) { setDetail(undefined); return; }
    let alive = true;
    setDetail("loading");
    fetch(`${apiBaseUrl}/api/courses/${encodeURIComponent(productId)}/participants/${encodeURIComponent(userId)}`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: ParticipantDetailResponse) => { if (alive) setDetail(body); })
      .catch(() => { if (alive) setDetail("error"); });
    return () => { alive = false; };
  }, [apiBaseUrl, authHeaders, productId, userId, attempt]);

  const loaded = detail && detail !== "loading" && detail !== "error" ? detail : null;
  const lessonCount = loaded ? loaded.sections.reduce((n, sec) => n + sec.lessons.length, 0) : 0;

  return (
    <ResponsiveDrawer
      open={!!userId}
      onClose={onClose}
      title={loaded ? <ParticipantHeader participant={loaded.participant} locale={locale} /> : undefined}
    >
      {userId && (loaded ? (
        <ParticipantPanel
          participant={loaded.participant}
          lessonCount={lessonCount}
          detail={loaded}
          now={now}
          locale={locale}
          onRetry={() => setAttempt((n) => n + 1)}
          onMessage={onMessage ? () => onMessage(userId) : undefined}
        />
      ) : detail === "error" ? (
        <div className="flex flex-col items-start gap-2 py-3" data-testid="participant-drawer-error">
          <p className="text-[13.5px]" style={{ color: TOKENS.muted }}>{tp("participantsView.failed")}</p>
          <button type="button" className={OUTLINE_BUTTON_SMALL} onClick={() => setAttempt((n) => n + 1)}>{tp("participantsView.retry")}</button>
        </div>
      ) : (
        <p className="py-3 text-[13px]" style={{ color: TOKENS.faint }}>{tp("common.loading")}</p>
      ))}
    </ResponsiveDrawer>
  );
}
