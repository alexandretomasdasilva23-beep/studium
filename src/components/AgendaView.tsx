import Link from "next/link";
import type { AgendaItem } from "@/server/services/calendar";
import type { TFn, Locale } from "@/i18n";
import { addDaysKey, dayRange, fmtDay, fmtMonth, fmtTime, todayKey, weekStartKey } from "@/lib/format";
import { utcToWall, wallDateKey } from "@/lib/tz";
import { eventOpAction } from "@/server/actions/personal";
import { Icon } from "./icons";

export const KIND_COLOR: Record<string, string> = { class: "blue", exam: "rose", assignment: "amber", study: "teal", meeting: "violet", school: "slate", personal: "green" };

export function monthGrid(key: string) {
  const [y, m] = key.split("-").map(Number);
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  const start = weekStartKey(first);
  const cells: { key: string; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) { const k = addDaysKey(start, i); cells.push({ key: k, inMonth: k.slice(0, 7) === first.slice(0, 7) }); }
  return { first, cells, start };
}

export function EventRow({ it, tz, t, locale, showOrg }: { it: AgendaItem; tz: string; t: TFn; locale: Locale; showOrg?: boolean }) {
  return (
    <div className="event" data-color={KIND_COLOR[it.kind]} data-testid="event">
      <div className="time">{fmtTime(it.startsAt, tz, locale)}–{fmtTime(it.endsAt, tz, locale)}</div>
      <div className="grow">
        <div className="row wrap" style={{ gap: "var(--sp-2)" }}>
          <strong className="wrap-anywhere">{it.title}</strong>
          <span className="badge">{t(`kind.${it.kind}`)}</span>
          {it.subjectName && <span className="badge accent">{it.subjectName}</span>}
          {showOrg && it.orgName && <span className="badge">{it.orgName}</span>}
          {it.groupName && <span className="badge">{it.groupName}</span>}
        </div>
        {it.description && <div className="small muted wrap-anywhere">{it.description}</div>}
      </div>
      {it.canEdit && (
        <details className="menu">
          <summary className="btn sm ghost" aria-label={`${t("common.edit")}: ${it.title}`}>⋯</summary>
          <div className="menu-panel">
            <form action={eventOpAction}><input type="hidden" name="id" value={it.eventId} /><input type="hidden" name="op" value="skip" /><input type="hidden" name="date" value={it.dateKey} /><button type="submit">{t("agenda.cancelOcc")}</button></form>
            <form action={eventOpAction}><input type="hidden" name="id" value={it.eventId} /><input type="hidden" name="op" value="delete" /><button type="submit">{t("agenda.deleteAll")}</button></form>
          </div>
        </details>
      )}
    </div>
  );
}

export type CalView = "week" | "month" | "day" | "list";
export const viewParam = (v?: string): CalView => (v === "mes" ? "month" : v === "dia" ? "day" : v === "lista" ? "list" : "week");
const vName: Record<CalView, string> = { week: "semana", month: "mes", day: "dia", list: "lista" };
const START_H = 7, END_H = 21, HOUR_PX = 48;
const toMin = (d: Date, tz: string) => { const w = utcToWall(d, tz); return w.h * 60 + w.mi; };

/** Distribui eventos sobrepostos em faixas (lanes) lado a lado. */
function lanes(its: AgendaItem[], tz: string) {
  const sorted = [...its].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const out: { it: AgendaItem; lane: number; of: number; s: number; e: number }[] = [];
  let group: typeof out = []; let groupEnd = -1;
  const flush = () => { const n = Math.max(1, ...group.map((g) => g.lane + 1)); group.forEach((g) => (g.of = n)); out.push(...group); group = []; };
  for (const it of sorted) {
    const s = toMin(it.startsAt, tz); const e = Math.max(s + 20, toMin(it.endsAt, tz));
    if (group.length && s >= groupEnd) { flush(); groupEnd = -1; }
    const used = new Set(group.filter((g) => g.e > s).map((g) => g.lane)); let lane = 0; while (used.has(lane)) lane++;
    group.push({ it, lane, of: 1, s, e }); groupEnd = Math.max(groupEnd, e);
  }
  flush(); return out;
}

function HourGrid({ days, byDay, today, tz, t, locale, q }: { days: string[]; byDay: Map<string, AgendaItem[]>; today: string; tz: string; t: TFn; locale: Locale; q: (v: CalView, a: string) => string }) {
  const hours = Array.from({ length: END_H - START_H + 1 }, (_, i) => START_H + i);
  const nowMin = toMin(new Date(), tz);
  const dowFmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "pt-PT", { weekday: "short", timeZone: "UTC" });
  return (
    <div className="week-grid" style={{ gridTemplateColumns: `54px repeat(${days.length}, minmax(0, 1fr))` }} role="group" aria-label={t("cal.week")}>
      <div className="wg-head" />
      {days.map((k) => <div key={k} className={`wg-head${k === today ? " today" : ""}`}>{dowFmt.format(new Date(k + "T12:00:00Z"))}<Link href={q("day", k)} style={{ textDecoration: "none", color: "inherit" }}><b>{Number(k.slice(8))}</b></Link></div>)}
      <div className="wg-hours" style={{ height: (END_H - START_H) * HOUR_PX }}>{hours.map((h) => <span key={h} style={{ top: (h - START_H) * HOUR_PX }}>{String(h).padStart(2, "0")}:00</span>)}</div>
      {days.map((k) => (
        <div key={k} className={`wg-col${k === today ? " today" : ""}`} style={{ height: (END_H - START_H) * HOUR_PX }}>
          {lanes(byDay.get(k) ?? [], tz).map(({ it, lane, of, s, e }) => {
            const top = Math.max(0, (s - START_H * 60) * HOUR_PX / 60); const h = Math.max(22, (Math.min(e, END_H * 60) - Math.max(s, START_H * 60)) * HOUR_PX / 60);
            if (s >= END_H * 60 || e <= START_H * 60) return null;
            return (
              <Link key={it.eventId + it.dateKey} href={q("list", k)} className={`wg-ev${it.cancelled ? " cancelled" : ""}`} data-testid="event" title={`${it.title} · ${fmtTime(it.startsAt, tz, locale)}–${fmtTime(it.endsAt, tz, locale)}`}
                style={{ top, height: h, left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)`, ["--c" as string]: `var(--c-${KIND_COLOR[it.kind]})`, textDecoration: "none" }}>
                <b>{it.title}</b>{h > 34 && <span>{fmtTime(it.startsAt, tz, locale)}–{fmtTime(it.endsAt, tz, locale)}</span>}
              </Link>
            );
          })}
          {k === today && nowMin >= START_H * 60 && nowMin <= END_H * 60 && <div className="wg-now" style={{ top: (nowMin - START_H * 60) * HOUR_PX / 60 }} aria-hidden="true" />}
        </div>
      ))}
    </div>
  );
}

export function MiniCal({ anchor, view, today, basePath, kinds, locale, t }: { anchor: string; view: CalView; today: string; basePath: string; kinds?: string; locale: Locale; t: TFn }) {
  const g = monthGrid(anchor); const wk = weekStartKey(anchor);
  const href = (a: string) => `${basePath}${basePath.includes("?") ? "&" : "?"}vista=${vName[view]}&data=${a}${kinds ? `&tipo=${kinds}` : ""}`;
  const prev = addDaysKey(g.first, -1); const next = addDaysKey(g.first, 32);
  const dow = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "pt-PT", { weekday: "narrow", timeZone: "UTC" });
  const title = fmtMonth(anchor, locale);
  return (
    <section className="panel" aria-label={t("cal.miniLabel")}>
      <div className="panel-head"><strong className="cap grow" style={{ fontSize: "var(--fs-sm)", whiteSpace: "nowrap" }}>{title}</strong><span className="row" style={{ gap: 2 }}><Link className="icon-btn" style={{ width: 30, height: 30 }} href={href(prev)} aria-label={t("common.prev")}>‹</Link><Link className="icon-btn" style={{ width: 30, height: 30 }} href={href(next)} aria-label={t("common.next")}>›</Link></span></div>
      <div className="panel-body"><div className="mini-cal">
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="h">{dow.format(new Date(Date.UTC(2024, 0, 1 + i)))}</span>)}
        {g.cells.map((c) => <Link key={c.key} href={href(c.key)} className={`${c.key === today ? "today" : ""} ${c.inMonth ? "" : "out"} ${view !== "month" && c.key >= wk && c.key <= addDaysKey(wk, 6) ? "sel" : ""}`} aria-label={fmtDay(c.key, locale)}>{Number(c.key.slice(8))}</Link>)}
      </div></div>
    </section>
  );
}

export function AgendaView({ items, view, anchor, basePath, tz, t, locale, showOrg, kinds }: { items: AgendaItem[]; view: CalView; anchor: string; basePath: string; tz: string; t: TFn; locale: Locale; showOrg?: boolean; kinds?: string }) {
  const today = todayKey(tz);
  const present = [...new Set(items.map((i) => i.kind))];
  const active = kinds ? kinds.split(",").filter(Boolean) : [];
  const shown = active.length ? items.filter((i) => active.includes(i.kind)) : items;
  const byDay = new Map<string, AgendaItem[]>();
  for (const it of shown) { const k = wallDateKey(utcToWall(it.startsAt, tz)); (byDay.get(k) ?? byDay.set(k, []).get(k)!).push(it); }
  const step = view === "month" ? 0 : view === "day" ? 1 : 7;
  const prev = view === "month" ? addDaysKey(anchor.slice(0, 7) + "-01", -1) : addDaysKey(anchor, -step);
  const nextK = view === "month" ? addDaysKey(anchor.slice(0, 7) + "-28", 7) : addDaysKey(anchor, step);
  const kq = kinds ? `&tipo=${kinds}` : "";
  const q = (v: CalView, a: string) => `${basePath}${basePath.includes("?") ? "&" : "?"}vista=${vName[v]}&data=${a}${kq}`;
  const ws = weekStartKey(anchor);
  const title = view === "month" ? fmtMonth(anchor, locale) : view === "day" ? fmtDay(anchor, locale) : `${fmtDay(ws, locale)} – ${fmtDay(addDaysKey(ws, 6), locale)}`;
  const toggle = (k: string) => { const s = new Set(active); s.has(k) ? s.delete(k) : s.add(k); const v = [...s].join(","); return `${basePath}${basePath.includes("?") ? "&" : "?"}vista=${vName[view]}&data=${anchor}${v ? `&tipo=${v}` : ""}`; };
  const weekDays = Array.from({ length: 7 }, (_, i) => addDaysKey(ws, i));
  const listDays = view === "day" ? [anchor] : weekDays;
  return (
    <div className="cal-shell">
      <aside className="stack" aria-label={t("cal.filters")}>
        <MiniCal anchor={anchor} view={view} today={today} basePath={basePath} kinds={kinds} locale={locale} t={t} />
        {present.length > 0 && (
          <section className="panel"><div className="panel-head"><h2>{t("cal.filters")}</h2></div><div className="panel-body row wrap" style={{ gap: "var(--sp-2)" }}>
            {present.map((k) => <Link key={k} className="chip" href={toggle(k)} aria-current={active.includes(k) ? "true" : undefined}><span className="dot" data-color={KIND_COLOR[k]} />{t(`kind.${k}` as "kind.class")}</Link>)}
          </div></section>
        )}
      </aside>
      <div className="stack" style={{ minWidth: 0 }}>
        <div className="row wrap between">
          <div className="row">
            <Link className="btn sm" href={q(view, today)}>{t("common.today")}</Link>
            <Link className="icon-btn" href={q(view, prev)} aria-label={t("common.prev")}>‹</Link>
            <Link className="icon-btn" href={q(view, nextK)} aria-label={t("common.next")}>›</Link>
            <strong className="cap">{title}</strong>
          </div>
          <div className="seg" role="group" aria-label={t("cal.views")}>
            {(["day", "week", "month", "list"] as const).map((v) => <Link key={v} href={q(v, anchor)} aria-current={view === v ? "true" : undefined}>{t(`cal.${v}` as "cal.day")}</Link>)}
          </div>
        </div>
        {view === "week" && <HourGrid days={weekDays} byDay={byDay} today={today} tz={tz} t={t} locale={locale} q={q} />}
        {view === "day" && (
          <div className="dash">
            <HourGrid days={[anchor]} byDay={byDay} today={today} tz={tz} t={t} locale={locale} q={q} />
            <div className="stack">{(byDay.get(anchor) ?? []).length === 0 ? <div className="empty"><Icon name="calendar" /><p>{t("cal.nothingDay")}</p></div> : (byDay.get(anchor) ?? []).map((it) => <EventRow key={it.eventId + it.dateKey} it={it} tz={tz} t={t} locale={locale} showOrg={showOrg} />)}</div>
          </div>
        )}
        {view === "list" && (
          <div>
            {listDays.map((k) => (
              <section key={k} aria-label={fmtDay(k, locale)}>
                <div className={`day-head${k === today ? " today" : ""}`}>{fmtDay(k, locale)}{k === today && ` · ${t("common.today")}`}</div>
                {(byDay.get(k) ?? []).map((it) => <EventRow key={it.eventId + it.dateKey} it={it} tz={tz} t={t} locale={locale} showOrg={showOrg} />)}
                {!byDay.get(k) && <div className="small muted" style={{ padding: "0 var(--sp-2) var(--sp-2)" }}>—</div>}
              </section>
            ))}
          </div>
        )}
        {view === "month" && (
          <div className="month" role="group" aria-label={title}>
            {Array.from({ length: 7 }, (_, i) => <div key={i} className="dow">{new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "pt-PT", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i)))}</div>)}
            {monthGrid(anchor).cells.map((c) => (
              <div key={c.key} className={`cell${c.inMonth ? "" : " out"}${c.key === today ? " today" : ""}`}>
                <Link href={q("day", c.key)} className="n" style={{ textDecoration: "none", color: "inherit" }}>{Number(c.key.slice(8))}</Link>
                {(byDay.get(c.key) ?? []).slice(0, 3).map((it) => <span key={it.eventId + it.dateKey} className="chip" data-color={KIND_COLOR[it.kind]} title={it.title}>{it.title}</span>)}
                {(byDay.get(c.key)?.length ?? 0) > 3 && <span className="muted">+{byDay.get(c.key)!.length - 3}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function rangeFor(view: CalView, anchor: string, tz: string): [Date, Date] {
  if (view === "week" || view === "list") return dayRange(weekStartKey(anchor), 7, tz);
  if (view === "day") return dayRange(anchor, 1, tz);
  const g = monthGrid(anchor);
  return dayRange(g.start, 42, tz);
}
