import Link from "next/link";
import type { AgendaItem } from "@/server/services/calendar";
import type { TFn, Locale } from "@/i18n";
import { addDaysKey, dayRange, fmtDay, fmtMonth, fmtTime, todayKey, weekStartKey } from "@/lib/format";
import { utcToWall, wallDateKey } from "@/lib/tz";
import { eventOpAction } from "@/server/actions/personal";

const KIND_COLOR: Record<string, string> = { class: "blue", exam: "rose", assignment: "amber", study: "teal", meeting: "violet", school: "slate", personal: "green" };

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

export function AgendaView({ items, view, anchor, basePath, tz, t, locale, showOrg }: { items: AgendaItem[]; view: "week" | "month"; anchor: string; basePath: string; tz: string; t: TFn; locale: Locale; showOrg?: boolean }) {
  const today = todayKey(tz);
  const byDay = new Map<string, AgendaItem[]>();
  for (const it of items) { const k = wallDateKey(utcToWall(it.startsAt, tz)); (byDay.get(k) ?? byDay.set(k, []).get(k)!).push(it); }
  const prev = view === "week" ? addDaysKey(anchor, -7) : addDaysKey(anchor.slice(0, 7) + "-01", -1);
  const nextK = view === "week" ? addDaysKey(anchor, 7) : addDaysKey(anchor.slice(0, 7) + "-28", 7);
  const q = (v: string, a: string) => `${basePath}?vista=${v}&data=${a}`;
  const title = view === "week" ? `${fmtDay(weekStartKey(anchor), locale)} – ${fmtDay(addDaysKey(weekStartKey(anchor), 6), locale)}` : fmtMonth(anchor, locale);
  return (
    <div className="stack">
      <div className="row wrap between">
        <div className="row">
          <Link className="btn sm" href={q(view, prev)} aria-label={t("common.prev")}>‹</Link>
          <Link className="btn sm" href={q(view, today)}>{t("common.today")}</Link>
          <Link className="btn sm" href={q(view, nextK)} aria-label={t("common.next")}>›</Link>
          <strong>{title.charAt(0).toUpperCase() + title.slice(1)}</strong>
        </div>
        <div className="row">
          <Link className="btn sm" aria-current={view === "week" ? "true" : undefined} href={q("semana", anchor)}>{t("common.week")}</Link>
          <Link className="btn sm" aria-current={view === "month" ? "true" : undefined} href={q("mes", anchor)}>{t("common.month")}</Link>
        </div>
      </div>
      {view === "week" ? (
        <div>
          {Array.from({ length: 7 }, (_, i) => addDaysKey(weekStartKey(anchor), i)).map((k) => (
            <section key={k} aria-label={fmtDay(k, locale)}>
              <div className={`day-head${k === today ? " today" : ""}`}>{fmtDay(k, locale)}{k === today && ` · ${t("common.today")}`}</div>
              {(byDay.get(k) ?? []).map((it) => <EventRow key={it.eventId + it.dateKey} it={it} tz={tz} t={t} locale={locale} showOrg={showOrg} />)}
              {!byDay.get(k) && <div className="small muted" style={{ padding: "0 var(--sp-2) var(--sp-2)" }}>—</div>}
            </section>
          ))}
        </div>
      ) : (
        <div className="month" role="grid" aria-label={title}>
          {Array.from({ length: 7 }, (_, i) => <div key={i} className="dow" role="columnheader">{new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "pt-PT", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i)))}</div>)}
          {monthGrid(anchor).cells.map((c) => (
            <div key={c.key} role="gridcell" className={`cell${c.inMonth ? "" : " out"}${c.key === today ? " today" : ""}`}>
              <Link href={q("semana", c.key)} className="n" style={{ textDecoration: "none", color: "inherit" }}>{Number(c.key.slice(8))}</Link>
              {(byDay.get(c.key) ?? []).slice(0, 3).map((it) => <span key={it.eventId + it.dateKey} className="chip" data-color={KIND_COLOR[it.kind]} title={it.title}>{it.title}</span>)}
              {(byDay.get(c.key)?.length ?? 0) > 3 && <span className="muted">+{byDay.get(c.key)!.length - 3}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function rangeFor(view: "week" | "month", anchor: string, tz: string): [Date, Date] {
  if (view === "week") return dayRange(weekStartKey(anchor), 7, tz);
  const g = monthGrid(anchor);
  return dayRange(g.start, 42, tz);
}
