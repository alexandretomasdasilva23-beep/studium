import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug, listClassGroups } from "@/server/services/orgs";
import { listOrgSubjects } from "@/server/services/learning";
import { agenda } from "@/server/services/calendar";
import { q1 } from "@/server/db/util";
import { EventRow } from "@/components/AgendaView";
import { PageHead, Empty } from "@/components/Shell";
import { q } from "@/server/db/util";
import { dayRange, fmtDateTime, fmtDay, todayKey, addDaysKey } from "@/lib/format";

export default async function OrgHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  if (org.role === "guardian") redirect(`/o/${org.slug}/familia`);
  const today = todayKey(user.timezone); const [from] = dayRange(today, 1, user.timezone); const [, to] = dayRange(today, 7, user.timezone);
  const [items, subjects, groups] = await Promise.all([agenda(db, actor, from, to, org.id), listOrgSubjects(db, actor, org.id), listClassGroups(db, actor, org.id)]);
  const manager = ["org_admin", "coordinator"].includes(org.role);
  const counts = manager ? await q1<{ students: number; teachers: number; groups: number; subjects: number }>(db, `select
    (select count(*)::int from memberships where org_id=$1 and role='student' and status='active') as students,
    (select count(*)::int from memberships where org_id=$1 and role in ('teacher','coordinator','org_admin') and status='active') as teachers,
    (select count(*)::int from class_groups where org_id=$1) as groups,
    (select count(*)::int from subjects where org_id=$1 and scope='org' and archived_at is null) as subjects`, [org.id]) : null;
  const [, dayEnd] = dayRange(today, 1, user.timezone);
  const todo = org.role === "student" ? await q<{ id: string; title: string; dueAt: Date; subjectId: string }>(db, `select a.id, a.title, a.due_at, a.subject_id from assignments a join subjects s on s.id=a.subject_id join class_group_members m on m.class_group_id=s.class_group_id and m.user_id=$1 and m.role='student' where a.org_id=$2 and a.status='published' and (a.opens_at is null or a.opens_at<=now()) and not exists (select 1 from submissions x where x.assignment_id=a.id and x.student_id=$1) and (a.allow_late or a.due_at>now()) order by a.due_at limit 6`, [actor.id, org.id]) : [];
  const todayItems = items.filter((i) => i.startsAt < dayEnd && i.endsAt >= new Date(0));
  return (
    <>
      <PageHead title={org.name} sub={`${t(`role.${org.role}`)} · ${fmtDay(today, locale)}`} actions={manager ? <Link className="btn primary" href={`/o/${org.slug}/gestao`}>{t("nav.management")}</Link> : undefined} />
      {counts && (
        <div className="grid-3">
          {([["students", counts.students, "role.student"], ["teachers", counts.teachers, "role.teacher"], ["groups", counts.groups, "org.classes"]] as const).map(([k, n, l]) => <div className="card stat" key={k}><b>{n}</b><span>{t(l)}</span></div>)}
        </div>
      )}
      <div className="cols">
        <div className="stack">
          <section className="card"><h2>{org.role === "teacher" ? t("org.todayClasses") : t("home.today")}</h2>
            {todayItems.length === 0 ? <p className="muted">{t("home.nothingToday")}</p> : todayItems.map((it) => <EventRow key={it.eventId + it.dateKey} it={it} tz={user.timezone} t={t} locale={locale} />)}
          </section>
          <section className="card"><h2>{t("home.upcoming")}</h2>
            {items.filter((i) => i.startsAt >= dayEnd).slice(0, 6).map((it) => <div key={it.eventId + it.dateKey}><div className="day-head">{fmtDay(addDaysKey(today, Math.max(1, Math.round((it.startsAt.getTime() - dayEnd.getTime()) / 86400_000) + 1)), locale)}</div><EventRow it={it} tz={user.timezone} t={t} locale={locale} /></div>)}
            {items.filter((i) => i.startsAt >= dayEnd).length === 0 && <p className="muted">{t("agenda.empty")}</p>}
          </section>
          {org.role === "student" && <section className="card"><h2>{t("lms.todo")}</h2>{todo.length === 0 ? <p className="muted">{t("lms.nothingDue")}</p> : <ul className="list">{todo.map((a) => <li key={a.id}><Link className="list-item" href={`/o/${org.slug}/disciplinas/${a.subjectId}/trabalhos/${a.id}`}><span className="grow trunc">{a.title}</span><span className={`badge ${a.dueAt < new Date() ? "danger" : ""}`}>{fmtDateTime(a.dueAt, user.timezone, locale)}</span></Link></li>)}</ul>}</section>}
          {org.role === "teacher" && <section className="card"><h2>{t("org.toReview")}</h2><p className="muted small">{t("lms.assignments")} → {t("nav.subjects")}</p></section>}
        </div>
        <div className="stack">
          <section className="card"><h2>{org.role === "student" ? t("nav.subjects") : t("org.myClasses")}</h2>
            {subjects.length === 0 ? <Empty title={t("subjects.empty")} /> : <ul className="list">{subjects.slice(0, 8).map((s) => <li key={s.id}><Link className="list-item" href={`/o/${org.slug}/disciplinas/${s.id}`}><span className="dot" data-color={s.color} /><span className="trunc grow">{s.name}</span><span className="badge">{s.groupName}</span></Link></li>)}</ul>}
          </section>
          {manager && <section className="card"><h2>{t("org.settings")}</h2><p className="small muted">{t("org.policyNote")}</p></section>}
          {!manager && groups.length > 0 && <section className="card"><h2>{t("org.classes")}</h2><div className="row wrap">{groups.map((g) => <span key={g.id} className="badge">{g.name}</span>)}</div></section>}
        </div>
      </div>
    </>
  );
}
