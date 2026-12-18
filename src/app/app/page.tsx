import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { personalDashboard, onboardingProgress } from "@/server/services/dashboard";
import { listTasks } from "@/server/services/tasks";
import { toggleTaskAction } from "@/server/actions/v3";
import { listPersonalSubjects } from "@/server/services/learning";
import { listMyOrgs } from "@/server/services/orgs";
import { studyMinutesByDay } from "@/server/services/study";
import { KIND_COLOR } from "@/components/AgendaView";
import { PageHead } from "@/components/Shell";
import { Icon } from "@/components/icons";
import { fmtDay, fmtTime, addDaysKey } from "@/lib/format";
import { utcToWall, wallDateKey } from "@/lib/tz";

export const metadata = { title: "Início" };
export default async function Home() {
  const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const [d, subjects, orgs, minutes, onb] = await Promise.all([personalDashboard(db, actor, user.timezone), listPersonalSubjects(db, actor), listMyOrgs(db, actor), studyMinutesByDay(db, actor, 7, user.timezone), onboardingProgress(db, actor)]);
  const todayTasks = await listTasks(db, actor, "today", d.today, addDaysKey(d.today, 7));
  const byDay = new Map<string, typeof d.upcoming>();
  for (const it of d.upcoming) { const k = wallDateKey(utcToWall(it.startsAt, user.timezone)); byDay.set(k, [...(byDay.get(k) ?? []), it]); }
  const week = Array.from({ length: 7 }, (_, i) => addDaysKey(d.today, i));
  const days7 = Array.from({ length: 7 }, (_, i) => addDaysKey(d.today, i - 6));
  const mMap = new Map(minutes.map((m) => [m.day, m.minutes])); const maxM = Math.max(30, ...days7.map((k) => mMap.get(k) ?? 0));
  const total7 = days7.reduce((n, k) => n + (mMap.get(k) ?? 0), 0);
  const nextExam = d.upcoming.find((i) => i.kind === "exam");
  const empty = subjects.length === 0 && d.recent.length === 0 && d.upcoming.length === 0 && d.dueCards === 0;
  const dow = (k: string) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "pt-PT", { weekday: "short", timeZone: "UTC" }).format(new Date(k + "T12:00:00Z"));
  const dnum = (k: string) => Number(k.slice(8));
  return (
    <>
      <PageHead title={t("home.greeting", { name: user.name.split(" ")[0]! })} sub={`${fmtDay(d.today, locale)} · ${t("dash.subtitle")}`}
        actions={<><Link className="btn" href="/app/agenda"><Icon name="calendar" />{t("nav.agenda")}</Link><Link className="btn primary" href="/app/estudio"><Icon name="plus" />{t("dash.newNote")}</Link></>} />
      {onb.done < onb.total && (
        <section className="panel" aria-labelledby="h-onb" data-testid="onboarding">
          <div className="panel-head"><div><h2 id="h-onb">{t("onb.title")}</h2><p className="small muted" style={{ margin: 0 }}>{t("onb.sub")}</p></div><span className="badge">{t("onb.progress", { done: onb.done, total: onb.total })}</span></div>
          <ol className="list" style={{ margin: 0 }}>
            {onb.steps.map((st) => (
              <li key={st.id} className="list-item">
                <span className="row"><Icon name={st.done ? "check" : "target"} /><Link href={st.href} style={{ textDecoration: st.done ? "line-through" : "none", color: st.done ? "var(--text-3)" : undefined }}>{t(`onb.${st.id}` as "onb.subject")}</Link></span>
                {st.id === "note" && !st.done && <Link className="btn sm ghost" href="/app/estudio">{t("onb.templates")}</Link>}
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="stat-strip">
        <Link href="/app/estudar/rever" className={d.dueCards ? "tone-accent" : ""}><b data-testid="due-count">{d.dueCards}</b><span>{t("dash.cardsDue")}</span></Link>
        <Link href="/app/estudar/foco"><b>{d.minutesToday}</b><span>{t("dash.minToday")}</span></Link>
        <Link href="/app/agenda"><b>{d.todayItems.length}</b><span>{t("dash.eventsToday")}</span></Link>
        <Link href="/app/disciplinas"><b>{subjects.length}</b><span>{t("dash.subjectsN")}</span></Link>
      </div>
      <div className="dash">
        <div className="stack">
          <section className="panel" aria-labelledby="h-today">
            <div className="panel-head"><h2 id="h-today">{t("dash.todayTitle")}</h2>{d.todayItems[0] && <span className="small muted">{t("home.nextClass")}: <strong>{d.todayItems[0].title}</strong></span>}</div>
            <div className="panel-body">
              {d.todayItems.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t("dash.noEventsToday")}</p> : (
                <ol className="timeline">
                  {d.todayItems.map((it) => {
                    const now = it.startsAt.getTime() <= Date.now() && it.endsAt.getTime() >= Date.now();
                    return (
                      <li key={it.eventId + it.dateKey} className={`tl-item${now ? " now" : ""}`} data-testid="event" data-color={KIND_COLOR[it.kind]} style={{ ["--c" as string]: `var(--c-${KIND_COLOR[it.kind]})` }}>
                        <span className="tl-time">{fmtTime(it.startsAt, user.timezone, locale)}</span><span className="tl-dot" aria-hidden="true" />
                        <div className="tl-body"><strong className="wrap-anywhere">{it.title}</strong><span className="small muted">{fmtTime(it.startsAt, user.timezone, locale)}–{fmtTime(it.endsAt, user.timezone, locale)} · {t(`kind.${it.kind}`)}{it.subjectName ? ` · ${it.subjectName}` : ""}</span></div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>

          <section className="panel" aria-labelledby="h-tasks" data-testid="dash-tasks">
            <div className="panel-head"><h2 id="h-tasks">{t("dash.tasksToday")}</h2><Link className="btn sm ghost" href="/app/tarefas">{t("dash.seeTasks")}<Icon name="arrow" /></Link></div>
            <div className="panel-body">
              {todayTasks.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t("tasks.emptyToday")} <Link href="/app/tarefas">{t("dash.addTask")}</Link></p> : (
                <ul className="list" style={{ margin: 0 }}>{todayTasks.slice(0, 5).map((k) => (
                  <li key={k.id} className="list-item"><form action={toggleTaskAction} className="row"><input type="hidden" name="id" value={k.id} /><input type="hidden" name="done" value="1" />
                    <button className="icon-btn" type="submit" aria-label={`${t("tasks.complete")}: ${k.title}`}><Icon name="target" /></button><span className="wrap-anywhere">{k.title}</span></form></li>
                ))}</ul>
              )}
            </div>
          </section>

          <section className="panel" aria-labelledby="h-week">
            <div className="panel-head"><h2 id="h-week">{t("dash.weekTitle")}</h2><Link className="btn sm ghost" href="/app/agenda">{t("dash.viewAll")}<Icon name="arrow" /></Link></div>
            <div className="panel-body"><div className="week-strip">
              {week.map((k) => { const its = byDay.get(k) ?? []; return (
                <Link key={k} href={`/app/agenda?vista=semana&data=${k}`} className={`week-day${k === d.today ? " today" : ""}`} aria-label={fmtDay(k, locale)}>
                  <span className="dn">{dow(k)}</span><span className="dd">{dnum(k)}</span>
                  {its.slice(0, 2).map((it) => <span key={it.eventId + it.dateKey} className="ev" style={{ ["--c" as string]: `var(--c-${KIND_COLOR[it.kind]})` }}>{it.title}</span>)}
                  {its.length > 2 && <span className="muted">+{its.length - 2}</span>}
                </Link>
              ); })}
            </div></div>
          </section>

          <section aria-labelledby="h-subj">
            <div className="row between" style={{ marginBottom: "var(--sp-3)" }}><h2 id="h-subj" className="section-title" style={{ margin: 0 }}>{t("home.subjects")}</h2><Link className="btn sm ghost" href="/app/disciplinas">{t("dash.viewAll")}<Icon name="arrow" /></Link></div>
            {subjects.length === 0 ? <div className="empty"><Icon name="book" /><h3>{t("home.firstSubject")}</h3><p>{t("home.firstSubjectHelp")}</p><Link className="btn primary" href="/app/disciplinas">{t("subjects.new")}</Link></div> : (
              <div className="subject-grid">{subjects.slice(0, 6).map((s) => (
                <Link key={s.id} href={`/app/disciplinas/${s.id}`} className="subject-card" data-color={s.color}><div className="row"><span className="ico-tile"><Icon name="book" /></span><h3 className="trunc grow">{s.name}</h3></div>{s.description && <p className="meta trunc" style={{ margin: 0 }}>{s.description}</p>}</Link>
              ))}</div>
            )}
          </section>

          <section className="panel" aria-labelledby="h-recent">
            <div className="panel-head"><h2 id="h-recent">{t("dash.notesRecent")}</h2><Link className="btn sm ghost" href="/app/estudio">{t("nav.studio")}<Icon name="arrow" /></Link></div>
            {d.recent.length === 0 ? <div className="panel-body"><p className="muted" style={{ margin: 0 }}>{t("home.firstNote")}</p></div> : d.recent.map((n) => (
              <Link key={n.id} className="data-row" href={`/app/estudio/${n.id}`}><div className="row"><span className="ico-tile"><Icon name="file" /></span><span className="t trunc">{n.title || t("studio.untitled")}</span></div>{n.subjectName && <span className="badge">{n.subjectName}</span>}</Link>
            ))}
          </section>
        </div>

        <div className="stack">
          {!empty && <section className="cta-card" aria-labelledby="h-due">
            <h2 id="h-due" style={{ fontSize: "var(--fs-md)" }}>{t("dash.cardsDue")}</h2>
            <div className="stat" style={{ margin: "var(--sp-2) 0 var(--sp-3)" }}><b style={{ fontSize: "2.5rem" }}>{d.dueCards}</b><span>{d.dueCards ? t("study.due", { n: d.dueCards }) : t("dash.nothingDue")}</span></div>
            <div className="row wrap">{d.dueCards > 0 && <Link className="btn" href="/app/estudar/rever">{t("dash.reviewNow")}</Link>}<Link className="btn ghost" href="/app/estudar/foco"><Icon name="timer" />{t("dash.focusCta")}</Link></div>
          </section>}

          <section className="panel" aria-labelledby="h-min">
            <div className="panel-head"><h2 id="h-min">{t("dash.weekMin")}</h2><strong>{total7}</strong></div>
            <div className="panel-body">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6, alignItems: "end", height: 84 }} role="img" aria-label={`${t("dash.weekMin")}: ${total7}`}>
                {days7.map((k) => { const m = mMap.get(k) ?? 0; return <div key={k} title={`${fmtDay(k, locale)}: ${m} min`} style={{ height: `${Math.max(4, (m / maxM) * 100)}%`, background: m ? "var(--accent)" : "var(--sunken)", borderRadius: 4 }} />; })}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6, marginTop: 4 }}>{days7.map((k) => <span key={k} className="hint" style={{ textAlign: "center" }}>{dow(k).slice(0, 1).toUpperCase()}</span>)}</div>
            </div>
          </section>

          <section className="panel" aria-labelledby="h-plan">
            <div className="panel-head"><h2 id="h-plan">{t("dash.studyPlan")}</h2></div>
            <div className="panel-body">
              {nextExam ? <p style={{ margin: "0 0 var(--sp-3)" }}>{t("dash.nextExam")}: <strong>{nextExam.title}</strong><br /><span className="muted small">{fmtDay(wallDateKey(utcToWall(nextExam.startsAt, user.timezone)), locale)}</span></p> : null}
              <Link className="btn sm" href="/app/estudar/planeador"><Icon name="target" />{t("dash.planCta")}</Link>
            </div>
          </section>

          <section className="panel" aria-labelledby="h-org">
            <div className="panel-head"><h2 id="h-org">{t("dash.spaces")}</h2></div>
            {orgs.length === 0 ? <div className="panel-body"><p className="small muted" style={{ margin: 0 }}>{t("dash.joinOrg")}</p></div> : orgs.map((o) => (
              <Link key={o.id} className="data-row" href={`/o/${o.slug}`}><span className="row"><span className="ico-tile"><Icon name="school" /></span><span className="t trunc">{o.name}</span></span><span className="badge">{t(`role.${o.role}` as "role.student")}</span></Link>
            ))}
            <div className="panel-body"><Link className="btn sm" href="/app/organizacoes/nova"><Icon name="plus" />{t("nav.newOrg")}</Link></div>
          </section>
        </div>
      </div>
    </>
  );
}
