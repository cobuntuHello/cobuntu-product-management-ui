import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithConfig, mockFetch } from "./test-utils";
import { ParticipantsView } from "../page/views/ParticipantsView";
import {
  barParts,
  filterParticipants,
  minutes,
  participantsExportTable,
  whenLabel,
  type Participant,
} from "../page/views/participantsModel";

/**
 * The course Participants tab (backend docs/features/course-participants.md):
 * who is taking the course, how far each has got, and every lesson of one.
 */

const LIST_URL = /\/api\/courses\/c1\/participants$/;
const DETAIL_URL = /\/api\/courses\/c1\/participants\/u-rita$/;

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

function person(over: Partial<Participant> = {}): Participant {
  return {
    userId: "u-rita", name: "Rita Moreira", usertag: "rita", profileImage: null,
    access: { kind: "BOUGHT", at: daysAgo(70) },
    watched: 8, completed: 3, percent: 38, status: "IN_PROGRESS",
    startedAt: daysAgo(68), lastActivityAt: hoursAgo(1),
    lastLesson: { id: "l2", title: "Lead with Impact", state: "WATCHING", positionSeconds: 2520, durationSeconds: 3480 },
    ...over,
  };
}

const LIST = {
  lessonCount: 21,
  summary: { total: 3, inProgress: 2, notStarted: 1, inactive: 0, finished: 0, activeThisWeek: 2, averagePercent: 26 },
  participants: [
    person(),
    person({ userId: "u-marta", name: "Marta Lopes", usertag: "marta", watched: 5, completed: 0, percent: 24, lastActivityAt: daysAgo(2),
      lastLesson: { id: "l5", title: "Confidence to Commit", state: "WATCHING", positionSeconds: 1080, durationSeconds: 3840 } }),
    person({ userId: "u-dani", name: "Daniela Sousa", usertag: "dani", access: { kind: "GIFT", at: daysAgo(21) }, watched: 0, completed: 0, percent: 0,
      status: "NOT_STARTED", startedAt: null, lastActivityAt: null, lastLesson: null }),
  ],
};

describe("ParticipantsView", () => {
  it("shows the summary and one row per participant, with watched and done apart", async () => {
    mockFetch([{ method: "GET", url: LIST_URL, body: LIST }]);
    renderWithConfig(<ParticipantsView product={{ id: "c1" }} />);

    const rows = await screen.findAllByTestId("participant-row");
    expect(rows).toHaveLength(3);
    const summary = screen.getByTestId("participants-summary");
    expect(within(summary).getByText("26%")).toBeInTheDocument();
    expect(within(rows[0]).getByText("8 of 21 watched · 3 done")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Lead with Impact · stopped at 42 of 58 min")).toBeInTheDocument();
    // Watching without ever marking a lesson: the case a completion count hides.
    expect(within(rows[1]).getByText("5 of 21 watched · none done")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Not opened yet")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Has had access for 21 days")).toBeInTheDocument();
  });

  it("filters by status and finds by name", async () => {
    mockFetch([{ method: "GET", url: LIST_URL, body: LIST }]);
    renderWithConfig(<ParticipantsView product={{ id: "c1" }} />);
    await screen.findAllByTestId("participant-row");

    await userEvent.click(screen.getByRole("tab", { name: /Not started/ }));
    expect(screen.getAllByTestId("participant-row")).toHaveLength(1);
    expect(screen.getByText("Daniela Sousa")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: /All/ }));
    await userEvent.type(screen.getByPlaceholderText("Find someone"), "marta");
    expect(screen.getAllByTestId("participant-row")).toHaveLength(1);
  });

  it("opens one participant with every lesson and its state", async () => {
    mockFetch([
      { method: "GET", url: LIST_URL, body: LIST },
      {
        method: "GET", url: DETAIL_URL,
        body: {
          participant: person(),
          sections: [{
            id: "s1", title: "Purpose", lessons: [
              { id: "l1", title: "What change are you creating?", state: "DONE", positionSeconds: 600, durationSeconds: 600, firstOpenedAt: daysAgo(60), lastOpenedAt: daysAgo(60), completedAt: daysAgo(60) },
              { id: "l2", title: "Lead with Impact", state: "WATCHING", positionSeconds: 2520, durationSeconds: 3480, firstOpenedAt: hoursAgo(30), lastOpenedAt: hoursAgo(1), completedAt: null },
              { id: "l3", title: "Ready to Receive", state: "NOT_OPENED", positionSeconds: null, durationSeconds: 1800, firstOpenedAt: null, lastOpenedAt: null, completedAt: null },
            ],
          }],
        },
      },
    ]);
    renderWithConfig(<ParticipantsView product={{ id: "c1" }} />);
    await userEvent.click((await screen.findAllByTestId("participant-row"))[0]);

    const lessons = await screen.findAllByTestId("participant-lesson");
    // The drawer renders a desktop and a phone copy; read the first.
    expect(lessons.slice(0, 3).map((l) => l.getAttribute("data-state"))).toEqual(["DONE", "WATCHING", "NOT_OPENED"]);
    expect(screen.getAllByText("Watching · stopped at 42 of 58 min").length).toBeGreaterThan(0);
    expect(screen.getAllByText("8 of 21 lessons watched").length).toBeGreaterThan(0);
  });

  it("says so when nobody is taking the course, and when the read fails", async () => {
    mockFetch([{ method: "GET", url: LIST_URL, body: { ...LIST, participants: [], summary: { ...LIST.summary, total: 0 } } }]);
    const { unmount } = renderWithConfig(<ParticipantsView product={{ id: "c1" }} />);
    expect(await screen.findByText("Nobody is taking this course yet")).toBeInTheDocument();
    unmount();

    mockFetch([{ method: "GET", url: LIST_URL, status: 500, body: {} }]);
    renderWithConfig(<ParticipantsView product={{ id: "c1" }} />);
    expect(await screen.findByText("Couldn't load the participants.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("participantsModel", () => {
  it("splits the bar into done and watched-not-done", () => {
    expect(barParts({ watched: 8, completed: 3 }, 21)).toEqual({ done: 14.3, watched: 23.8 });
    expect(barParts({ watched: 0, completed: 0 }, 0)).toEqual({ done: 0, watched: 0 });
  });

  it("rounds minutes, never to 0 for a started video", () => {
    expect(minutes(2520)).toBe(42);
    expect(minutes(10)).toBe(1);
    expect(minutes(null)).toBe(0);
  });

  it("filters by status and by name or handle", () => {
    const list = LIST.participants;
    expect(filterParticipants(list, "NOT_STARTED", "").map((p) => p.userId)).toEqual(["u-dani"]);
    expect(filterParticipants(list, "all", "RITA").map((p) => p.userId)).toEqual(["u-rita"]);
  });

  it("labels today and yesterday with the time, then days", () => {
    const t = (k: string, v?: Record<string, string | number>) => `${k.split(".").pop()}:${v?.time ?? ""}`;
    const now = new Date(2026, 11, 23, 12, 0);
    expect(whenLabel(new Date(2026, 11, 23, 9, 12).toISOString(), now, "en-GB", t)).toBe("todayAt:09:12");
    expect(whenLabel(new Date(2026, 11, 22, 21, 40).toISOString(), now, "en-GB", t)).toBe("yesterdayAt:21:40");
    expect(whenLabel(new Date(2026, 11, 20, 8, 0).toISOString(), now, "en-GB", t)).toBe("3 days ago");
  });

  it("keeps people whose access ended, with the date, a filter of their own and a note in their panel", async () => {
    const ended = person({
      userId: "u-rita", status: "ACCESS_ENDED",
      access: { kind: "GIFT", at: "2026-10-12T10:00:00.000Z", endedAt: "2027-01-05T10:00:00.000Z" },
    });
    mockFetch([
      {
        method: "GET", url: LIST_URL,
        body: { ...LIST, summary: { ...LIST.summary, total: 4, accessEnded: 1 }, participants: [...LIST.participants.slice(1), ended] },
      },
      { method: "GET", url: DETAIL_URL, body: { participant: ended, sections: [] } },
    ]);
    renderWithConfig(<ParticipantsView product={{ id: "c1" }} />);
    const rows = await screen.findAllByTestId("participant-row");
    const row = rows.find((r) => within(r).queryByText("Rita Moreira"))!;
    expect(within(row).getByText("Gift · Oct 12 · Access ended Jan 5")).toBeInTheDocument();
    expect(within(row).getAllByText("Access ended").length).toBeGreaterThan(0);
    expect(screen.getByText(/Everyone who has or had access/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: /Access ended/ }));
    expect(screen.getAllByTestId("participant-row")).toHaveLength(1);

    await userEvent.click(screen.getByTestId("participant-row"));
    expect((await screen.findAllByTestId("participant-access-ended"))[0]).toHaveTextContent(
      "Their access ended on Jan 5. Everything they did up to then stays here.",
    );
  });

  it("shows no Access ended filter while nobody's access has ended", async () => {
    mockFetch([{ method: "GET", url: LIST_URL, body: LIST }]);
    renderWithConfig(<ParticipantsView product={{ id: "c1" }} />);
    await screen.findAllByTestId("participant-row");
    expect(screen.queryByRole("tab", { name: /Access ended/ })).toBeNull();
  });

  it("exports one row per participant", () => {
    const t = (k: string) => k;
    const table = participantsExportTable(LIST.participants, 21, t);
    expect(table.rows).toHaveLength(3);
    expect(table.rows[0].slice(0, 3)).toEqual(["Rita Moreira", "rita", "participantsView.accessKind.BOUGHT"]);
    expect(table.columns).toHaveLength(table.rows[0].length);
  });
});
