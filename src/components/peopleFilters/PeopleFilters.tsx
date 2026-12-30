"use client";

import * as React from "react";
import { useSheet } from "@cobuntu/management-ui-shared";
import {
  ArrowUpDown, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Coins, Gift, Layers,
  ListFilter, Rows3, Search, Ticket, X,
} from "lucide-react";
import {
  activeCount, answerFilterIsSet, applyFilters, NO_FILTERS,
  type AnswerFilter, type DateFilter, type EngineWords, type Filters, type GroupKey, type PaidFilter, type Person,
  type Question, type SortKey,
} from "./engine";

/**
 * The filter, sort and group controls of a people list: one Filter button
 * opening a panel with every filter, Sort and
 * Group as their own menus, active filters as chips you can remove.
 *
 * On a phone the panel and both menus are bottom sheets with a sticky footer,
 * and the chips scroll sideways; from `sm` up the panel is a popover under
 * the button, the list of filters on the left and the one being set on the
 * right. One component, laid out by breakpoint, never a phone copy and a
 * desktop copy.
 *
 * Copy comes in through `t`, already scoped to the "peopleFilters" keys of
 * the package that mounts it, so this file is the same in the event package
 * and the product package.
 */

export type FilterT = (key: string, values?: Record<string, string | number>) => string;

export interface PeopleFilterConfig {
  t: FilterT;
  /** Who the list holds: names the panel ("Filter attendees"). */
  noun: "attendees" | "buyers" | "students";
  /** A ticket (events) or an option (products, courses). */
  optionWord: "ticket" | "option";
  /** The tickets or options, in their own order. */
  options: Array<{ id: string; name: string }>;
  /** Ways in that the list tells apart; omitted, the filter is not offered. */
  how?: Array<{ key: string; label: string }>;
  /** "Registered" (events) or "Bought" (products, courses). */
  dateWord: "registered" | "bought";
  /** Offer "what they paid": off where nobody pays (a free event). */
  showPaid: boolean;
  /** A zero amount in the list's currency ("€0.00"): never the word "free". */
  zeroAmount: string;
  sorts: SortKey[];
  groups: GroupKey[];
}

/* One colour per meaning, the same as on the Overview and Pricing tabs. */
const HUE = {
  ticket: "#d97706",
  option: "#2563eb",
  how: "#e11d48",
  paid: "#16a34a",
  date: "#71717a",
  form: "#2563eb",
} as const;

const TEXT = "var(--text-color, #18181b)";
const BG = "var(--bg-color, #fff)";
const tone = (pct: number) => `color-mix(in srgb, var(--text-color, #18181b) ${pct}%, transparent)`;
/* Muted fill, never a ghost word (the house rule for every secondary button). */
const MUTED_BTN = "inline-flex h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-[14px] font-medium whitespace-nowrap cursor-pointer transition-[filter] hover:brightness-95";
const MUTED_STYLE: React.CSSProperties = { background: tone(5), color: TEXT };
const PRIMARY_BTN = "inline-flex h-11 items-center justify-center rounded-[10px] px-[18px] text-[14px] font-semibold whitespace-nowrap text-white cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-40";
const PRIMARY_STYLE: React.CSSProperties = { background: "var(--brand-color, #18181b)" };

function Well({ hue, size = 32, children }: { hue?: string; size?: number; children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center [&>svg]:h-4 [&>svg]:w-4"
      style={{
        width: size, height: size, borderRadius: size >= 40 ? 11 : 9,
        background: hue ? `color-mix(in srgb, ${hue} 11%, transparent)` : tone(5),
        color: hue ?? tone(75),
      }}
    >
      {children}
    </span>
  );
}

function CheckBox({ on }: { on: boolean }) {
  return (
    <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
      style={on ? { background: TEXT, color: BG } : { border: `1.5px solid ${tone(25)}` }}>
      {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
    </span>
  );
}

const PHONE = "(max-width: 639.98px)";
/** Known on the first render, so a sheet is not drawn as a popover for a frame. */
const phoneNow = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && !!window.matchMedia(PHONE)?.matches;

/** Close on a press outside and on Escape. On a phone the sheet does both itself. */
function useDismiss(open: boolean, ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  React.useEffect(() => {
    if (!open || phoneNow()) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open, ref, onClose]);
}

/*
 * The floating surface both the panel and the menus use: a bottom sheet on a
 * phone (with a dimmed page behind it and a drag handle), a popover under its
 * button from `sm` up. The backdrop is a sibling, so a press on it closes the
 * surface without reaching the page under it.
 */
/** True below `sm`, where the surface is a bottom sheet. */
function usePhone() {
  const [phone, setPhone] = React.useState(phoneNow);
  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(PHONE);
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return phone;
}

function Floating({ onClose, width, children, label }: { onClose: () => void; width: string; label: string;
  /** Given the way to close it: on a phone that slides the sheet away first. */
  children: (close: () => void) => React.ReactNode;
}) {
  const phone = usePhone();
  const sheet = useSheet({ open: phone, onClose });
  const close = phone ? sheet.dismiss : onClose;
  return (
    <>
      <div data-window-dim={phone ? "" : undefined} ref={phone ? sheet.scrimRef : undefined} className="fixed inset-0 z-[90] bg-black/35 sm:bg-transparent" onClick={close} aria-hidden />
      <div
        data-window=""
        ref={phone ? sheet.panelRef : undefined}
        role="dialog"
        aria-label={label}
        className={`fixed inset-x-0 bottom-0 z-[91] flex max-h-[88vh] flex-col rounded-t-[22px] shadow-[0_-8px_30px_rgba(10,10,10,.12)] sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[min(640px,80vh)] sm:rounded-[14px] sm:border sm:shadow-[0_12px_40px_rgba(10,10,10,.14)] ${width}`}
        style={{ background: BG, borderColor: tone(8), color: TEXT }}
      >
        <span aria-hidden className="mx-auto mt-2 h-[5px] w-10 shrink-0 rounded-full sm:hidden" style={{ background: tone(18) }} />
        {children(close)}
      </div>
    </>
  );
}

/** A sheet or popover header: the icon in a grey well, the title, the X at the top right. */
function Heading({ icon, title, subtitle, onClose, closeLabel, onBack, backLabel }: {
  icon: React.ReactNode; title: string; subtitle?: string; onClose: () => void; closeLabel: string;
  onBack?: () => void; backLabel?: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-3 px-4 pb-2.5 pt-3 sm:px-5 sm:pb-3.5 sm:pt-[18px]">
      {onBack ? (
        <button type="button" onClick={onBack} aria-label={backLabel}
          className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] cursor-pointer sm:hidden" style={MUTED_STYLE}>
          <ChevronLeft className="h-5 w-5" />
        </button>
      ) : null}
      <span className={onBack ? "hidden sm:flex" : "flex"}><Well size={40}>{icon}</Well></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-semibold sm:text-[16px]">{title}</span>
        {subtitle && <span className="block truncate text-[13px]" style={{ color: tone(55) }}>{subtitle}</span>}
      </span>
      <button type="button" onClick={onClose} aria-label={closeLabel}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] cursor-pointer hover:bg-[rgba(128,128,128,0.08)]" style={{ color: tone(55) }}>
        <X className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

/* ─── Sort and Group: a short list of choices ─────────────────────────────── */

function ChoiceMenu<K extends string>({ icon, label, title, value, choices, onPick, closeLabel, testId }: {
  icon: React.ReactNode; label: string; title: string; value: K; choices: Array<{ key: K; label: string }>;
  onPick: (k: K) => void; closeLabel: string; testId: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, ref, close);
  return (
    <div ref={ref} className="relative flex-1 sm:flex-none">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open} data-testid={testId}
        className={`${MUTED_BTN} w-full px-2.5 sm:w-auto sm:px-4`} style={MUTED_STYLE}>
        {icon}
        <span className="truncate">{label}</span>
      </button>
      {open && (
        <Floating onClose={close} width="sm:w-[280px]" label={title}>
          {(dismiss) => (<>
          <Heading icon={icon} title={title} onClose={dismiss} closeLabel={closeLabel} />
          <div role="radiogroup" aria-label={title} className="overflow-y-auto px-2 pb-5 sm:pb-2">
            {choices.map((c) => (
              <button key={c.key} type="button" role="radio" aria-checked={c.key === value}
                onClick={() => { onPick(c.key); dismiss(); }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-[10px] px-3 text-left text-[15px] cursor-pointer hover:bg-[rgba(128,128,128,0.06)] sm:min-h-[44px] sm:text-[14px]">
                <span className="flex-1">{c.label}</span>
                {c.key === value && <Check className="h-[18px] w-[18px]" />}
              </button>
            ))}
          </div>
          </>)}
        </Floating>
      )}
    </div>
  );
}

/* ─── The Filter panel ────────────────────────────────────────────────────── */

type Dimension = "options" | "how" | "paid" | "date" | `q:${string}`;

/**
 * Edits a DRAFT of the filters; nothing changes on the list until "Show N
 * people" is pressed, and the count on that button is what pressing it will
 * show. Cancel, the X and a press outside all drop the draft.
 */
function FilterPanel<T>({ cfg, people, questions, value, onApply, onClose, words }: {
  cfg: PeopleFilterConfig; people: Person<T>[]; questions: Question[]; value: Filters;
  onApply: (f: Filters) => void; onClose: () => void; words: EngineWords;
}) {
  const { t } = cfg;
  const [draft, setDraft] = React.useState<Filters>(value);
  const dims: Dimension[] = [
    ...(cfg.options.length > 0 ? ["options" as const] : []),
    ...(cfg.how && cfg.how.length > 0 ? ["how" as const] : []),
    ...(cfg.showPaid ? ["paid" as const] : []),
    "date",
  ];
  const [dim, setDim] = React.useState<Dimension>(dims[0] ?? "date");
  // On a phone the panel is one column: the list, or the filter being set.
  const [drilled, setDrilled] = React.useState(false);
  const pick = (d: Dimension) => { setDim(d); setDrilled(true); };
  React.useEffect(() => {
    if (phoneNow()) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  const shown = applyFilters(people, draft, Date.now(), words).length;

  const countIn = (pred: (p: Person<T>) => boolean) => people.filter(pred).length;
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const answerOf = (key: string): AnswerFilter | undefined => draft.answers.find((a) => a.question === key);
  const setAnswer = (q: Question, patch: Partial<AnswerFilter>) => setDraft((d) => {
    const cur = d.answers.find((a) => a.question === q.key)
      ?? { question: q.key, label: q.label, mode: q.choice ? "any" as const : "contains" as const, values: [], text: "" };
    const next = { ...cur, ...patch };
    return { ...d, answers: [...d.answers.filter((a) => a.question !== q.key), next] };
  });

  const optionWord = t(cfg.optionWord);
  const summary = (d: Dimension): string => {
    if (d === "options") return draft.options.length ? cfg.options.filter((o) => draft.options.includes(o.id)).map((o) => o.name).join(", ") : t("any");
    if (d === "how") return draft.how.length ? (cfg.how ?? []).filter((h) => draft.how.includes(h.key)).map((h) => h.label).join(", ") : t("any");
    if (d === "paid") return draft.paid === "paid" ? t("paidYes") : draft.paid === "nothing" ? t("paidNothing", { amount: cfg.zeroAmount }) : t("any");
    if (d === "date") return draft.date === "7d" ? t("last7") : draft.date === "30d" ? t("last30") : t("anyTime");
    const a = answerOf(d.slice(2));
    return a && answerFilterIsSet(a) ? answerChipText(a, t) : "";
  };
  const dimMeta: Record<"options" | "how" | "paid" | "date", { icon: React.ReactNode; hue: string; label: string }> = {
    options: { icon: cfg.optionWord === "ticket" ? <Ticket /> : <Layers />, hue: cfg.optionWord === "ticket" ? HUE.ticket : HUE.option, label: optionWord },
    how: { icon: <Gift />, hue: HUE.how, label: t("how") },
    paid: { icon: <Coins />, hue: HUE.paid, label: t("paid") },
    date: { icon: <CalendarDays />, hue: HUE.date, label: t(cfg.dateWord) },
  };

  const row = (d: Dimension, icon: React.ReactNode, hue: string, label: string) => {
    const sum = summary(d);
    const set = d.startsWith("q:") ? sum !== "" : sum !== t("any") && sum !== t("anyTime");
    const on = d === dim;
    return (
      <button key={d} type="button" onClick={() => pick(d)} aria-current={on ? "true" : undefined} data-testid={`filter-dim-${d}`}
        className={`flex min-h-[52px] w-full items-center gap-3 rounded-[10px] px-3 py-1.5 text-left cursor-pointer hover:bg-[rgba(128,128,128,0.06)] sm:min-h-[44px] ${on ? "sm:bg-[rgba(128,128,128,0.08)]" : ""}`}>
        <Well hue={hue}>{icon}</Well>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[15px] sm:text-[14px] ${on ? "font-semibold" : "font-medium"}`}>{label}</span>
          {sum && <span className="block truncate text-[12.5px]" style={{ color: set ? TEXT : tone(42) }}>{sum}</span>}
        </span>
        <ChevronRight className={`h-4 w-4 shrink-0 ${on ? "" : "sm:hidden"}`} style={{ color: tone(30) }} />
      </button>
    );
  };

  const checkRow = (key: string, label: string, on: boolean, count: number, onTap: () => void) => (
    <button key={key} type="button" role="checkbox" aria-checked={on} onClick={onTap}
      className="flex min-h-[44px] w-full items-center gap-3 text-left cursor-pointer" style={{ borderTop: `1px solid ${tone(6)}` }}>
      <CheckBox on={on} />
      <span className="min-w-0 flex-1 truncate text-[15px] sm:text-[14px]">{label}</span>
      <span className="text-[13px] tabular-nums" style={{ color: tone(40) }}>{count}</span>
    </button>
  );
  const radioRow = (key: string, label: string, on: boolean, onTap: () => void) => (
    <button key={key} type="button" role="radio" aria-checked={on} onClick={onTap}
      className="flex min-h-[44px] w-full items-center gap-3 text-left cursor-pointer" style={{ borderTop: `1px solid ${tone(6)}` }}>
      <span className="min-w-0 flex-1 text-[15px] sm:text-[14px]">{label}</span>
      {on && <Check className="h-[18px] w-[18px]" />}
    </button>
  );

  const editor = (() => {
    if (dim === "options") return (
      <>
        <EditorTitle over={t("filterBy")} title={optionWord} />
        <div role="group" aria-label={optionWord}>
          {cfg.options.map((o) => checkRow(o.id, o.name, draft.options.includes(o.id), countIn((p) => p.option?.id === o.id),
            () => setDraft((d) => ({ ...d, options: toggle(d.options, o.id) }))))}
        </div>
      </>
    );
    if (dim === "how") return (
      <>
        <EditorTitle over={t("filterBy")} title={t("how")} />
        <div role="group" aria-label={t("how")}>
          {(cfg.how ?? []).map((h) => checkRow(h.key, h.label, draft.how.includes(h.key), countIn((p) => p.how === h.key),
            () => setDraft((d) => ({ ...d, how: toggle(d.how, h.key) }))))}
        </div>
      </>
    );
    if (dim === "paid") return (
      <>
        <EditorTitle over={t("filterBy")} title={t("paid")} />
        <div role="radiogroup" aria-label={t("paid")}>
          {([["any", t("any")], ["paid", t("paidYes")], ["nothing", t("paidNothing", { amount: cfg.zeroAmount })]] as Array<[PaidFilter, string]>)
            .map(([k, l]) => radioRow(k, l, draft.paid === k, () => setDraft((d) => ({ ...d, paid: k }))))}
        </div>
      </>
    );
    if (dim === "date") return (
      <>
        <EditorTitle over={t("filterBy")} title={t(cfg.dateWord)} />
        <div role="radiogroup" aria-label={t(cfg.dateWord)}>
          {([["any", t("anyTime")], ["7d", t("last7")], ["30d", t("last30")]] as Array<[DateFilter, string]>)
            .map(([k, l]) => radioRow(k, l, draft.date === k, () => setDraft((d) => ({ ...d, date: k }))))}
        </div>
      </>
    );
    const q = questions.find((x) => `q:${x.key}` === dim);
    if (!q) return null;
    return <AnswerEditor q={q} value={answerOf(q.key)} onChange={(patch) => setAnswer(q, patch)} t={t} optionWord={cfg.optionWord} />;
  })();

  return (
    <Floating onClose={onClose} width="sm:w-[640px]" label={t(`title_${cfg.noun}`)}>
      {(dismiss) => (<>
      <Heading icon={<ListFilter />} title={t(`title_${cfg.noun}`)} subtitle={t("subtitle")} onClose={dismiss} closeLabel={t("close")}
        onBack={drilled ? () => setDrilled(false) : undefined} backLabel={t("back")} />
      <div className="flex min-h-0 flex-1 overflow-hidden sm:border-t" style={{ borderColor: tone(7) }}>
        <div className={`${drilled ? "hidden" : "block"} min-h-0 w-full overflow-y-auto px-2 pb-2 sm:block sm:w-[270px] sm:shrink-0 sm:border-r sm:p-2.5`}
          style={{ borderColor: tone(7) }} data-testid="filter-dims">
          {dims.map((d) => row(d, dimMeta[d as keyof typeof dimMeta].icon, dimMeta[d as keyof typeof dimMeta].hue, dimMeta[d as keyof typeof dimMeta].label))}
          {questions.length > 0 && (
            <>
              <p className="px-3 pb-1.5 pt-3.5 text-[12px] font-semibold uppercase tracking-[.06em]" style={{ color: tone(40) }}>{t("answersHeading")}</p>
              {questions.map((q) => row(`q:${q.key}`, <ClipboardList />, HUE.form, q.label))}
            </>
          )}
        </div>
        <div className={`${drilled ? "block" : "hidden"} min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-1 sm:block sm:px-5 sm:py-[18px]`} data-testid="filter-editor">
          {editor}
        </div>
      </div>
      {/* Sticky: always on screen, whatever the panel scrolls. */}
      <div className="flex shrink-0 items-center justify-end gap-2 border-t px-4 pb-5 pt-3 sm:px-5 sm:py-3.5" style={{ borderColor: tone(7) }}>
        <button type="button" onClick={dismiss} className={MUTED_BTN} style={MUTED_STYLE}>{t("cancel")}</button>
        <button type="button" onClick={() => onApply(draft)} className={PRIMARY_BTN} style={PRIMARY_STYLE} data-testid="filter-apply">
          {t("show", { count: shown })}
        </button>
      </div>
      </>)}
    </Floating>
  );
}

function EditorTitle({ over, title }: { over: string; title: string }) {
  return (
    <div className="mb-3.5">
      <span className="block text-[12.5px]" style={{ color: tone(55) }}>{over}</span>
      <span className="mt-0.5 block text-[16px] font-semibold">{title}</span>
    </div>
  );
}

/** Long answer lists get a search box; past this many they no longer fit at a glance. */
const SEARCH_FROM = 8;

function AnswerEditor({ q, value, onChange, t, optionWord }: {
  q: Question; value?: AnswerFilter; onChange: (patch: Partial<AnswerFilter>) => void; t: FilterT; optionWord: "ticket" | "option";
}) {
  const [find, setFind] = React.useState("");
  const mode = value?.mode ?? (q.choice ? "any" : "contains");
  const picked = value?.values ?? [];
  const list = find.trim() ? q.values.filter((v) => v.value.toLowerCase().includes(find.trim().toLowerCase())) : q.values;
  return (
    <>
      <EditorTitle over={t("answered")} title={q.label} />
      {q.choice ? (
        <>
          <div role="radiogroup" aria-label={t("matchHow")} className="mb-3 flex gap-1.5">
            {(["any", "none"] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => onChange({ mode: m })}
                className="inline-flex h-11 items-center rounded-full px-3.5 text-[13.5px] cursor-pointer sm:h-9"
                style={mode === m ? { background: TEXT, color: BG, fontWeight: 600 } : { background: tone(5), color: tone(70) }}>
                {m === "any" ? t("isAnyOf") : t("isNoneOf")}
              </button>
            ))}
          </div>
          {q.values.length > SEARCH_FROM && (
            <label className="mb-2 flex h-11 items-center gap-2 rounded-[10px] border px-3" style={{ borderColor: tone(14), color: tone(50) }}>
              <Search className="h-4 w-4 shrink-0" aria-hidden />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("findAnswer")} aria-label={t("findAnswer")}
                className="min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none sm:text-[14px]" style={{ color: TEXT }} />
            </label>
          )}
          <div role="group" aria-label={q.label}>
            {list.map((v) => {
              const on = picked.includes(v.value);
              return (
                <button key={v.value} type="button" role="checkbox" aria-checked={on}
                  onClick={() => onChange({ mode, values: on ? picked.filter((x) => x !== v.value) : [...picked, v.value] })}
                  className="flex min-h-[44px] w-full items-center gap-3 text-left cursor-pointer" style={{ borderTop: `1px solid ${tone(6)}` }}>
                  <CheckBox on={on} />
                  <span className="min-w-0 flex-1 truncate text-[15px] sm:text-[14px]">{v.value}</span>
                  <span className="text-[13px] tabular-nums" style={{ color: tone(40) }}>{v.count}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <label className="block">
          <span className="mb-1.5 block text-[13px]" style={{ color: tone(55) }}>{t("contains")}</span>
          <input value={value?.text ?? ""} onChange={(e) => onChange({ mode: "contains", text: e.target.value })}
            placeholder={t("containsPlaceholder")} data-testid="answer-contains"
            className="h-11 w-full rounded-[10px] border px-3 text-[16px] outline-none sm:text-[14px]"
            style={{ borderColor: tone(14), background: BG, color: TEXT }} />
        </label>
      )}
      <p className="mt-3 text-[12.5px] leading-[1.45]" style={{ color: tone(42) }}>{t(optionWord === "ticket" ? "askedNoteTicket" : "askedNoteOption")}</p>
    </>
  );
}

/** "Dietary needs: Vegetarian", "... : not Vegan", "... : contains “acme”". */
export function answerChipText(a: AnswerFilter, t: FilterT): string {
  if (a.mode === "contains") return t("chipContains", { label: a.label, text: a.text.trim() });
  return t(a.mode === "none" ? "chipNot" : "chipValues", { label: a.label, values: a.values.join(", ") });
}

/* ─── The toolbar: Filter, Sort, Group ────────────────────────────────────── */

export function PeopleFilterToolbar<T>({ cfg, people, questions, filters, onFilters, sort, onSort, group, onGroup, words }: {
  cfg: PeopleFilterConfig;
  /** The list before filters (search already applied), for the panel's counts. */
  people: Person<T>[];
  questions: Question[];
  filters: Filters; onFilters: (f: Filters) => void;
  sort: SortKey; onSort: (s: SortKey) => void;
  group: GroupKey; onGroup: (g: GroupKey) => void;
  words: EngineWords;
}) {
  const { t } = cfg;
  const [open, setOpen] = React.useState(false);
  const n = activeCount(filters);
  const sortLabel: Record<SortKey, string> = { newest: t("sortNewest"), oldest: t("sortOldest"), name: t("sortName"), paid: t("sortPaid") };
  const groupLabel: Record<GroupKey, string> = { none: t("groupNone"), option: t(cfg.optionWord), how: t("how") };
  return (
    <div className="relative flex w-full gap-2 sm:w-auto" data-testid="people-filter-toolbar">
      <div className="flex-1 sm:flex-none">
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} data-testid="filter-open"
          className={`${MUTED_BTN} w-full px-2.5 sm:w-auto sm:px-4`} style={MUTED_STYLE}>
          <ListFilter className="h-4 w-4" aria-hidden />
          {t("filter")}
          {n > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[12px] font-semibold"
              style={{ background: TEXT, color: BG }} data-testid="filter-count">{n}</span>
          )}
        </button>
      </div>
      {cfg.sorts.length > 1 && (
        <ChoiceMenu<SortKey> testId="sort-open" icon={<ArrowUpDown className="h-4 w-4" aria-hidden />}
          label={t("sortValue", { value: sortLabel[sort] })} title={t("sort")} value={sort}
          choices={cfg.sorts.map((k) => ({ key: k, label: sortLabel[k] }))} onPick={onSort} closeLabel={t("close")} />
      )}
      {cfg.groups.length > 1 && (
        <ChoiceMenu<GroupKey> testId="group-open" icon={<Rows3 className="h-4 w-4" aria-hidden />}
          label={t("groupValue", { value: groupLabel[group] })} title={t("group")} value={group}
          choices={cfg.groups.map((k) => ({ key: k, label: groupLabel[k] }))} onPick={onGroup} closeLabel={t("close")} />
      )}
      {open && (
        <FilterPanel cfg={cfg} people={people} questions={questions} value={filters} words={words}
          onApply={(f) => { onFilters(f); setOpen(false); }} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}

/* ─── Active filters, as chips ────────────────────────────────────────────── */

export function ActiveFilterChips({ cfg, filters, onFilters, shown, total }: {
  cfg: PeopleFilterConfig; filters: Filters; onFilters: (f: Filters) => void; shown: number; total: number;
}) {
  const { t } = cfg;
  if (activeCount(filters) === 0) return null;
  const chips: Array<{ key: string; label: string; clear: () => Filters }> = [];
  if (filters.options.length) chips.push({
    key: "options",
    label: `${t(cfg.optionWord)}: ${cfg.options.filter((o) => filters.options.includes(o.id)).map((o) => o.name).join(", ")}`,
    clear: () => ({ ...filters, options: [] }),
  });
  if (filters.how.length) chips.push({
    key: "how",
    label: `${t("how")}: ${(cfg.how ?? []).filter((h) => filters.how.includes(h.key)).map((h) => h.label).join(", ")}`,
    clear: () => ({ ...filters, how: [] }),
  });
  if (filters.paid !== "any") chips.push({
    key: "paid",
    label: filters.paid === "paid" ? t("paidYes") : t("paidNothing", { amount: cfg.zeroAmount }),
    clear: () => ({ ...filters, paid: "any" }),
  });
  if (filters.date !== "any") chips.push({
    key: "date",
    label: `${t(cfg.dateWord)}: ${filters.date === "7d" ? t("last7") : t("last30")}`,
    clear: () => ({ ...filters, date: "any" }),
  });
  for (const a of filters.answers.filter(answerFilterIsSet)) chips.push({
    key: `q:${a.question}`,
    label: answerChipText(a, t),
    clear: () => ({ ...filters, answers: filters.answers.filter((x) => x.question !== a.question) }),
  });
  return (
    <div className="mb-3.5 flex items-center gap-2" data-testid="active-filters">
      {/* Sideways on a phone, so the list does not drop below the fold. */}
      <div className="-mx-1 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
        {chips.map((c) => (
          <span key={c.key} className="inline-flex h-11 shrink-0 items-center gap-0 rounded-full pl-3.5 pr-0 text-[13.5px] sm:h-9 sm:gap-1 sm:pr-1"
            style={{ background: tone(5), color: TEXT }} data-testid={`chip-${c.key}`}>
            <span className="max-w-[260px] truncate">{c.label}</span>
            <button type="button" onClick={() => onFilters(c.clear())} aria-label={t("removeFilter", { label: c.label })}
              className="flex h-11 w-11 items-center justify-center rounded-full cursor-pointer hover:bg-[rgba(128,128,128,0.1)] sm:h-7 sm:w-7" style={{ color: tone(55) }}>
              <X className="h-3.5 w-3.5" strokeWidth={2.2} />
            </button>
          </span>
        ))}
        <button type="button" onClick={() => onFilters(NO_FILTERS)}
          className="inline-flex h-11 shrink-0 items-center px-2 text-[13.5px] font-medium underline underline-offset-[3px] cursor-pointer sm:h-9"
          style={{ color: tone(70), textDecorationColor: tone(25) }}>
          {t("clearAll")}
        </button>
      </div>
      <span className="hidden shrink-0 text-[13.5px] tabular-nums sm:block" style={{ color: tone(55) }} data-testid="filter-shown">
        {t("shownOf", { shown, total })}
      </span>
    </div>
  );
}

/** The phone's "9 of 86 people" line, under the chips (the chips row has no room for it). */
export function ShownCount({ cfg, filters, shown, total }: { cfg: PeopleFilterConfig; filters: Filters; shown: number; total: number }) {
  if (activeCount(filters) === 0) return null;
  return <p className="-mt-1.5 mb-2.5 text-[13px] tabular-nums sm:hidden" style={{ color: tone(55) }}>{cfg.t("shownOf", { shown, total })}</p>;
}

/* ─── Grouped lists ───────────────────────────────────────────────────────── */

/**
 * A group's heading row inside the list card: what the group is, how many,
 * and what they paid in all. Pressing it folds the group away.
 */
export function GroupHeader({ cfg, by, name, count, total, open, onToggle, first }: {
  cfg: PeopleFilterConfig; by: GroupKey; name: string; count: number; total: string | null;
  open: boolean; onToggle: () => void; first: boolean;
}) {
  const { t } = cfg;
  const icon = by === "how" ? <Gift /> : cfg.optionWord === "ticket" ? <Ticket /> : <Layers />;
  const hue = by === "how" ? HUE.how : cfg.optionWord === "ticket" ? HUE.ticket : HUE.option;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} data-testid="group-header"
      className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left cursor-pointer md:px-5"
      style={{ background: "rgba(128,128,128,0.045)", ...(first ? {} : { borderTop: `1px solid ${tone(7)}` }) }}>
      <Well hue={hue}>{icon}</Well>
      <span className="truncate text-[14.5px] font-semibold" style={{ color: TEXT }}>{name}</span>
      <span className="truncate text-[13px] tabular-nums" style={{ color: tone(55) }}>
        {total ? t("groupMetaPaid", { count, total }) : t("groupMeta", { count })}
      </span>
      <span className="flex-1" />
      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} style={{ color: tone(40) }} aria-hidden />
    </button>
  );
}

/** Nobody passes the filters: say so, and offer the way back. */
export function NoFilterMatches({ cfg, onClear }: { cfg: PeopleFilterConfig; onClear: () => void }) {
  const { t } = cfg;
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center" data-testid="filter-no-matches">
      <Well size={44}><ListFilter /></Well>
      <p className="mt-3 text-[15px] font-semibold" style={{ color: TEXT }}>{t("noMatchTitle")}</p>
      <p className="mt-1 max-w-[42ch] text-[13px]" style={{ color: tone(55) }}>{t("noMatchBody")}</p>
      <button type="button" onClick={onClear} className={`${MUTED_BTN} mt-4`} style={MUTED_STYLE}>{t("clearFilters")}</button>
    </div>
  );
}

/** An answer shown beside a person (desktop column, phone line), lightly tinted so it reads as theirs. */
export function AnswerTag({ text }: { text: string }) {
  if (!text) return null;
  return (
    <span className="inline-flex h-[26px] max-w-full items-center truncate rounded-[7px] px-[9px] text-[13px]"
      style={{ background: `color-mix(in srgb, ${HUE.form} 8%, transparent)`, color: "var(--mg-info,#1e40af)" }}>
      {text}
    </span>
  );
}

/** Everything a tab needs to wire the controls: state, and the list they produce. */
export function usePeopleFilters(defaults: { sort?: SortKey; group?: GroupKey } = {}) {
  const [filters, setFilters] = React.useState<Filters>(NO_FILTERS);
  const [sort, setSort] = React.useState<SortKey>(defaults.sort ?? "newest");
  const [group, setGroup] = React.useState<GroupKey>(defaults.group ?? "none");
  const [folded, setFolded] = React.useState<Set<string>>(() => new Set());
  const toggleFold = (k: string) => setFolded((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return { filters, setFilters, sort, setSort, group, setGroup, folded, toggleFold };
}
