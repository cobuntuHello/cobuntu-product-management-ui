/**
 * Filter, sort and group a list of people (attendees, buyers, students).
 *
 * Client-side on purpose: every list this serves is already loaded whole by
 * its tab (the event read carries its attendees with their form answers, the
 * product's customers route carries each sale's), so a filter is a pass over
 * memory, not a request. Kept free of React and of any copy so the same file
 * serves the event package and the product package, and so the rules below
 * are tested as plain functions.
 *
 * The tab maps its own rows into `Person`s once; everything here reads only
 * those fields, never the row's raw shape.
 */

/** One question on a sign-up form, as stored with the answers. */
export interface AnswerField {
  id: string;
  type?: string;
  label?: string;
  options?: Array<{ id: string; label: string }>;
}

/** A person's answers: the form's fields at the time, and what they gave. */
export interface FormAnswers {
  fields: AnswerField[];
  answer: Record<string, unknown>;
}

export interface Person<T = unknown> {
  /** Stable and unique within the list. */
  key: string;
  name: string;
  /** The ticket (events) or option (products, courses) they hold. */
  option: { id: string; name: string } | null;
  /** How they got their place, as one of the tab's own keys (see `how` lists). */
  how: string | null;
  /** What they paid, in the smallest unit. null = no payment found: reads as €0.00. */
  paid: { minor: number; currency: string } | null;
  /** When they registered or bought (ISO). */
  at: string | null;
  answers: FormAnswers | null;
  /** The tab's own row, handed back untouched. */
  item: T;
}

export type PaidFilter = "any" | "paid" | "nothing";
export type DateFilter = "any" | "7d" | "30d";
/**
 * One sign-up question being filtered on. `question` is the question's key
 * (see questionKey). A choice question uses `values` with "any" (gave one of
 * them) or "none" (answered, but gave none of them); a free-text question
 * uses "contains" with `text`.
 */
export interface AnswerFilter {
  question: string;
  label: string;
  mode: "any" | "none" | "contains";
  values: string[];
  text: string;
}

export interface Filters {
  options: string[];
  how: string[];
  paid: PaidFilter;
  date: DateFilter;
  answers: AnswerFilter[];
}

export const NO_FILTERS: Filters = { options: [], how: [], paid: "any", date: "any", answers: [] };

export type SortKey = "newest" | "oldest" | "name" | "paid";
export type GroupKey = "none" | "option" | "how";

/** Words the engine needs for answers that are not text (a ticked box). */
export interface EngineWords { yes: string; no: string }
const DEFAULT_WORDS: EngineWords = { yes: "Yes", no: "No" };

/*
 * A question is known by its LABEL, not its field id. Each ticket can carry
 * its own form, and two forms asking "Dietary needs" have two different field
 * ids for what the host reads as one question. Case and spacing are folded so
 * "Dietary needs " and "dietary needs" are the same question too.
 */
export function questionKey(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

/** A field that asks something (a separator or an unlabelled field does not). */
function asks(f: AnswerField): boolean {
  return !!f && f.type !== "SEPARATOR" && typeof f.label === "string" && f.label.trim() !== "";
}

function fieldFor(p: Person, key: string): AnswerField | undefined {
  return p.answers?.fields?.find((f) => asks(f) && questionKey(f.label!) === key);
}

/**
 * What a person answered to one question, as the words they picked.
 * Choice answers are stored as option ids ("opt-1"); they become the option's
 * label, or the raw id when the option has since been removed from the form.
 */
export function answerValues(p: Person, key: string, words: EngineWords = DEFAULT_WORDS): string[] {
  const f = fieldFor(p, key);
  if (!f) return [];
  const raw = p.answers?.answer?.[f.id];
  if (raw == null || raw === "") return [];
  const one = (v: unknown): string => {
    if (typeof v === "boolean") return v ? words.yes : words.no;
    return f.options?.find((o) => o.id === v)?.label ?? String(v);
  };
  return (Array.isArray(raw) ? raw : [raw]).map(one).filter((s) => s.trim() !== "");
}

/** True when this person's form asks the question at all. */
export function isAsked(p: Person, key: string): boolean {
  return !!fieldFor(p, key);
}

export interface Question {
  key: string;
  label: string;
  /** Picked from options (or a yes/no box): filtered by values. Else free text. */
  choice: boolean;
  /** Each answer given, with how many people gave it, most common first. */
  values: Array<{ value: string; count: number }>;
}

/** Every question the loaded answers contain, in the order the forms ask them. */
export function questionsOf(people: Person[], words: EngineWords = DEFAULT_WORDS): Question[] {
  const byKey = new Map<string, { label: string; choice: boolean; counts: Map<string, number> }>();
  for (const p of people) {
    for (const f of p.answers?.fields ?? []) {
      if (!asks(f)) continue;
      const key = questionKey(f.label!);
      let q = byKey.get(key);
      if (!q) { q = { label: f.label!.trim(), choice: false, counts: new Map() }; byKey.set(key, q); }
      const isChoice = (f.options?.length ?? 0) > 0 || typeof p.answers?.answer?.[f.id] === "boolean";
      if (isChoice) q.choice = true;
    }
  }
  for (const [key, q] of byKey) {
    for (const p of people) {
      // Each person counts once per answer, even if two of their fields share the label.
      for (const v of new Set(answerValues(p, key, words))) q.counts.set(v, (q.counts.get(v) ?? 0) + 1);
    }
  }
  return Array.from(byKey, ([key, q]) => ({
    key,
    label: q.label,
    choice: q.choice,
    values: Array.from(q.counts, ([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
  }));
}

/** An answer filter that would narrow nothing yet (no value ticked, no text typed). */
export function answerFilterIsSet(a: AnswerFilter): boolean {
  return a.mode === "contains" ? a.text.trim() !== "" : a.values.length > 0;
}

/** How many filters are on: what the Filter button's badge counts. */
export function activeCount(f: Filters): number {
  return (f.options.length > 0 ? 1 : 0)
    + (f.how.length > 0 ? 1 : 0)
    + (f.paid !== "any" ? 1 : 0)
    + (f.date !== "any" ? 1 : 0)
    + f.answers.filter(answerFilterIsSet).length;
}

const DAY = 24 * 60 * 60 * 1000;

/** Does this person pass every filter? Filters add up: each one narrows further. */
export function matches(p: Person, f: Filters, now: number = Date.now(), words: EngineWords = DEFAULT_WORDS): boolean {
  if (f.options.length > 0 && !(p.option && f.options.includes(p.option.id))) return false;
  if (f.how.length > 0 && !(p.how && f.how.includes(p.how))) return false;
  const minor = p.paid?.minor ?? 0;
  if (f.paid === "paid" && !(minor > 0)) return false;
  if (f.paid === "nothing" && minor > 0) return false;
  if (f.date !== "any") {
    const t = p.at ? Date.parse(p.at) : NaN;
    if (!Number.isFinite(t)) return false;
    if (now - t > (f.date === "7d" ? 7 : 30) * DAY) return false;
  }
  for (const a of f.answers) {
    if (!answerFilterIsSet(a)) continue;
    /*
     * Someone whose form never asked the question matches neither "is any of"
     * nor "is none of": "is none of Vegan" means "answered, and not Vegan",
     * not "everyone except the vegans", which would sweep in every ticket
     * that has no such question. The panel says so under the answers.
     */
    if (!isAsked(p, a.question)) return false;
    const given = answerValues(p, a.question, words);
    if (a.mode === "contains") {
      const needle = a.text.trim().toLowerCase();
      if (!given.some((v) => v.toLowerCase().includes(needle))) return false;
    } else {
      const hit = given.some((v) => a.values.includes(v));
      if (a.mode === "any" ? !hit : hit) return false;
    }
  }
  return true;
}

export function applyFilters<T>(people: Person<T>[], f: Filters, now: number = Date.now(), words: EngineWords = DEFAULT_WORDS): Person<T>[] {
  return activeCount(f) === 0 ? people : people.filter((p) => matches(p, f, now, words));
}

/** A new array in the chosen order; ties fall back to the name so the order is stable. */
export function sortPeople<T>(people: Person<T>[], sort: SortKey): Person<T>[] {
  const time = (p: Person) => { const t = p.at ? Date.parse(p.at) : NaN; return Number.isFinite(t) ? t : null; };
  const byName = (a: Person, b: Person) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  return [...people].sort((a, b) => {
    if (sort === "name") return byName(a, b);
    if (sort === "paid") return (b.paid?.minor ?? 0) - (a.paid?.minor ?? 0) || byName(a, b);
    const ta = time(a), tb = time(b);
    // Undated rows go last either way: they are not "oldest", they are unknown.
    if (ta === null || tb === null) return ta === tb ? byName(a, b) : ta === null ? 1 : -1;
    return (sort === "newest" ? tb - ta : ta - tb) || byName(a, b);
  });
}

export interface Group<T> {
  key: string;
  people: Person<T>[];
  /** What the group paid in all, when every payment in it is in one currency. */
  total: { minor: number; currency: string } | null;
}

/** The key a person falls under; "" = none (no ticket, no known way in). */
function groupKeyOf(p: Person, by: GroupKey): string {
  if (by === "option") return p.option?.id ?? "";
  if (by === "how") return p.how ?? "";
  return "all";
}

/**
 * Split an already-sorted list into groups, keeping the sort inside each.
 * Groups follow `order` (the tab's ticket or option order, or its list of
 * ways in), then any key not in it, then the people with none.
 */
export function groupPeople<T>(people: Person<T>[], by: GroupKey, order: string[] = []): Group<T>[] {
  const buckets = new Map<string, Person<T>[]>();
  for (const p of people) {
    const k = groupKeyOf(p, by);
    const list = buckets.get(k);
    if (list) list.push(p); else buckets.set(k, [p]);
  }
  const rank = (k: string) => (k === "" ? Number.MAX_SAFE_INTEGER : order.includes(k) ? order.indexOf(k) : order.length);
  return Array.from(buckets.keys())
    .sort((a, b) => rank(a) - rank(b))
    .map((key) => {
      const list = buckets.get(key)!;
      const paid = list.map((p) => p.paid).filter((x): x is { minor: number; currency: string } => !!x && x.minor > 0);
      const currencies = new Set(paid.map((x) => x.currency.toUpperCase()));
      return {
        key,
        people: list,
        total: paid.length === 0
          ? null
          : currencies.size === 1 ? { minor: paid.reduce((n, x) => n + x.minor, 0), currency: paid[0]!.currency } : null,
      };
    });
}

/** The questions the active answer filters ask, in filter order: the answer column(s). */
export function answerColumns(f: Filters): AnswerFilter[] {
  return f.answers.filter(answerFilterIsSet);
}
