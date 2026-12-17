import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { personalDashboard } from "@/server/services/dashboard";
import { listPersonalSubjects } from "@/server/services/learning";
import { listMyOrgs } from "@/server/services/orgs";
import { EventRow } from "@/components/AgendaView";
import { Empty, PageHead } from "@/components/Shell";
import { fmtDay } from "@/lib/format";
import { utcToWall, wallDateKey } from "@/lib/tz";

export const metadata = { title: "Início" };
export default async function Home() {
  const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const [d, subjects, orgs] = await Promise.all([personalDashboard(db, actor, user.timezone), listPersonalSubjects(db, actor), listMyOrgs(db, actor)]);
  const next = d.upcoming[0];
  const groups = new Map<string, typeof d.upcoming>();
  for (const it of d.upcoming.slice(0, 12)) { const k = wallDateKey(utcToWall(it.startsAt, user.timezone)); groups.set(k, [...(groups.get(k) ?? []), it]); }
  return (
    <>
      <PageHead title={t("home.greeting", { name: user.name.split(" ")[0]! })} sub={fmtDay(d.today, locale)} />
      <div className="cols">
        <div className="stack">
          <section className="card" aria-labelledby="h-next">
            <h2 id="h-next">{t("home.today")}</h2>
            {next && <p className="small muted">{t("home.nextClass")}: <strong>{next.title}</strong></p>}
            {groups.size === 0 ? <p className="muted">{t("home.nothingToday")}</p> : [...groups.entries()].map(([k, its]) => (
              <div key={k}><div className={`day-head${k === d.today ? " today" : ""}`}>{k === d.today ? t("common.today") : fmtDay(k, locale)}</div>{its.map((it) => <EventRow key={it.eventId + it.dateKey} it={it} tz={user.timezone} t={t} locale={locale} showOrg />)}</div>
            ))}
            <Link className="btn sm" href="/app/agenda">{t("nav.agenda")}</Link>
          </section>
          <section className="card" aria-labelledby="h-recent">
            <div className="card-head"><h2 id="h-recent">{t("home.recentNotes")}</h2><Link className="btn sm" href="/app/estudio">{t("nav.studio")}</Link></div>
            {d.recent.length === 0 ? <Empty title={t("home.firstNote")} action={<Link className="btn primary" href="/app/estudio">{t("studio.new")}</Link>} /> : (
              <ul className="list">{d.recent.map((n) => <li key={n.id}><Link className="list-item" href={`/app/estudio/${n.id}`}><span className="grow trunc">{n.title || t("studio.untitled")}</span>{n.subjectName && <span className="badge">{n.subjectName}</span>}</Link></li>)}</ul>
            )}
          </section>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="h-due">
            <h2 id="h-due">{t("home.dueCards")}</h2>
            <div className="stat"><b data-testid="due-count">{d.dueCards}</b><span>{d.dueCards ? t("study.due", { n: d.dueCards }) : t("home.noDue")}</span></div>
            {d.dueCards > 0 && <p><Link className="btn primary" style={{ marginTop: "var(--sp-3)" }} href="/app/estudar/rever">{t("home.startReview")}</Link></p>}
            <div className="stat" style={{ marginTop: "var(--sp-4)" }}><b>{d.minutesToday}</b><span>{t("home.studyToday")} ({t("common.minutes")})</span></div>
            <p style={{ marginTop: "var(--sp-3)" }}><Link className="btn sm" href="/app/estudar/foco">{t("focus.title")}</Link></p>
          </section>
          <section className="card" aria-labelledby="h-subj">
            <h2 id="h-subj">{t("home.subjects")}</h2>
            {subjects.length === 0 ? <Empty title={t("home.firstSubject")} body={t("home.firstSubjectHelp")} action={<Link className="btn primary" href="/app/disciplinas">{t("subjects.new")}</Link>} /> : (
              <ul className="list">{subjects.slice(0, 6).map((s) => <li key={s.id}><Link className="list-item" href={`/app/disciplinas/${s.id}`}><span className="dot" data-color={s.color} /><span className="trunc">{s.name}</span></Link></li>)}</ul>
            )}
          </section>
          <section className="card" aria-labelledby="h-org">
            <h2 id="h-org">{t("home.orgSpaces")}</h2>
            {orgs.length === 0 ? <p className="small muted">{t("home.joinOrg")}</p> : <ul className="list">{orgs.map((o) => <li key={o.id}><Link className="list-item" href={`/o/${o.slug}`}><span className="trunc grow">{o.name}</span><span className="badge">{t(`role.${o.role}`)}</span></Link></li>)}</ul>}
            <p><Link className="btn sm" href="/app/organizacoes/nova">{t("nav.newOrg")}</Link></p>
          </section>
        </div>
      </div>
    </>
  );
}
