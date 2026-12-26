/**
 * The Participants tab's data and the pure helpers behind it (filters, labels,
 * the export). The shapes mirror core's GET /api/courses/:id/participants
 * (backend docs/features/course-participants.md); dates arrive as ISO strings.
 */
import type { ExportTable } from "@cobuntu/management-ui-shared";

export type LessonState = "DONE" | "WATCHED" | "WATCHING" | "OPENED" | "NOT_OPENED";
/** ACCESS_ENDED: they had access and no longer do (a gift taken back, a refund). */
export type ParticipantStatus = "NOT_STARTED" | "IN_PROGRESS" | "INACTIVE" | "FINISHED" | "ACCESS_ENDED";

export interface Participant {
  userId: string;
  name: string;
  usertag: string | null;
  profileImage: string | null;
  /** `endedAt`: when their access ended; null (or absent, on an older backend) while they have it. */
  access: { kind: "BOUGHT" | "GIFT" | "ADDED"; at: string; endedAt?: string | null };
  watched: number;
  completed: number;
  percent: number;
  status: ParticipantStatus;
  startedAt: string | null;
  lastActivityAt: string | null;
  lastLesson: {
    id: string;
    title: string;
    state: LessonState;
    positionSeconds: number | null;
    durationSeconds: number | null;
  } | null;
}

export interface ParticipantsResponse {
  lessonCount: number;
  summary: {
    total: number;
    inProgress: number;
    notStarted: number;
    inactive: number;
    finished: number;
    activeThisWeek: number;
    averagePercent: number;
    /** People whose access ended. The other figures count only those who still have it. */
    accessEnded?: number;
  };
  participants: Participant[];
}

export interface ParticipantLesson {
  id: string;
  title: string;
  state: LessonState;
  positionSeconds: number | null;
  durationSeconds: number | null;
  firstOpenedAt: string | null;
  lastOpenedAt: string | null;
  completedAt: string | null;
}

export interface ParticipantDetailResponse {
  participant: Participant;
  sections: Array<{ id: string; title: string; lessons: ParticipantLesson[] }>;
}

export type ParticipantFilter = "all" | ParticipantStatus;

export function filterParticipants(list: Participant[], filter: ParticipantFilter, query: string): Participant[] {
  const q = query.trim().toLowerCase();
  return list.filter((p) => {
    if (filter !== "all" && p.status !== filter) return false;
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || (p.usertag ?? "").toLowerCase().includes(q);
  });
}

/** Whole minutes, never 0 for a video someone actually started. */
export function minutes(seconds: number | null | undefined): number {
  if (!seconds || seconds <= 0) return 0;
  return Math.max(1, Math.round(seconds / 60));
}

/** The share of the bar each part takes: done (dark) then watched-not-done (grey). */
export function barParts(p: { watched: number; completed: number }, lessonCount: number): { done: number; watched: number } {
  if (lessonCount <= 0) return { done: 0, watched: 0 };
  const done = Math.min(p.completed, lessonCount) / lessonCount;
  const watched = Math.max(0, Math.min(p.watched, lessonCount) - Math.min(p.completed, lessonCount)) / lessonCount;
  return { done: Math.round(done * 1000) / 10, watched: Math.round(watched * 1000) / 10 };
}

const DAY = 86_400_000;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days between two dates (0 = same day). */
export function calendarDaysBetween(from: Date, to: Date): number {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY);
}

/**
 * "Today, 09:12", "Yesterday, 21:40", "3 days ago", or a date past a month.
 * `t` is the package translator (participantsView namespace).
 */
export function whenLabel(
  iso: string,
  now: Date,
  locale: string,
  t: (key: string, values?: Record<string, string | number>) => string,
): string {
  const d = new Date(iso);
  const days = calendarDaysBetween(d, now);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(d);
  if (days <= 0) return t("participantsView.todayAt", { time });
  if (days === 1) return t("participantsView.yesterdayAt", { time });
  if (days <= 30) return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-days, "day");
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(d);
}

export function shortDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(new Date(iso));
}

/** The export: one row per participant, as shown (filters applied). */
export function participantsExportTable(
  list: Participant[],
  lessonCount: number,
  t: (key: string, values?: Record<string, string | number>) => string,
): ExportTable {
  return {
    sheetName: t("participantsView.title").slice(0, 31),
    columns: [
      { header: t("participantsView.colParticipant") },
      { header: "@" },
      { header: t("participantsView.exportAccess") },
      { header: t("participantsView.exportAccessDate"), kind: "date" },
      { header: t("participantsView.exportAccessEnded"), kind: "date" },
      { header: t("participantsView.exportWatched"), kind: "number" },
      { header: t("participantsView.exportDone"), kind: "number" },
      { header: t("participantsView.exportLessons"), kind: "number" },
      { header: t("participantsView.exportPercent"), kind: "number" },
      { header: t("participantsView.colStatus") },
      { header: t("participantsView.exportStarted"), kind: "date" },
      { header: t("participantsView.colLastActivity"), kind: "date" },
      { header: t("participantsView.exportLastLesson") },
    ],
    rows: list.map((p) => [
      p.name,
      p.usertag ?? "",
      t(`participantsView.accessKind.${p.access.kind}`),
      new Date(p.access.at),
      p.access.endedAt ? new Date(p.access.endedAt) : null,
      p.watched,
      p.completed,
      lessonCount,
      p.percent,
      t(`participantsView.status.${p.status}`),
      p.startedAt ? new Date(p.startedAt) : null,
      p.lastActivityAt ? new Date(p.lastActivityAt) : null,
      p.lastLesson?.title ?? "",
    ]),
  };
}
