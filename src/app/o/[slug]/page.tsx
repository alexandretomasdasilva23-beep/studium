import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug, listClassGroups, listAudit } from "@/server/services/orgs";
import { listOrgSubjects } from "@/server/services/learning";
import { agenda } from "@/server/services/calendar";
import { q, q1 } from "@/server/db/util";
import { KIND_COLOR } from "@/components/AgendaView";
import { PageHead, Empty } from "@/components/Shell";
import { Icon } from "@/components/icons";
import { dayRange, fmtDay, fmtTime, fmtDateTime, todayKey } from "@/lib/format";
import { relDay } from "@/lib/rel";

export const metadata = { title: "Início" };
export default async function OrgHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  if (org.role === "guardian") redirect(`/o/${org.slug}/familia`);
  const b = `/o/${org.slug}`;
  const today = todayKey(user.timezone); const [from, dayEnd] = dayRange(today, 1, user.timezone); const [, weekEnd] = dayRange(today, 7, user.timezone);
  const manager = ["org_admin", "coordinator"].includes(org.role); const teacher = org.role === "teacher"; const student = org.role === "student";
  const [items, subjects, groups] = await Promise.all([agenda(db, actor, from, weekEnd, org.id), listOrgSubjects(db, actor, org.id), listClassGroups(db, actor, org.id)]);
  const todayItems = items.filter((i) => i.startsAt < dayEnd);
  const later = items.filter((i) => i.startsAt >= dayEnd).slice(0, 6);
  const todo = student ? await q<{ id: string; title: string; dueAt: Date; subjectId: string; subjectName: string }>(db, `select a.id, a.title, a.due_at, a.subject_id, s.name as subject_name from assignments a join subjects s on s.id=a.subject_id join class_group_members m on m.class_group_id=s.class_group_id and m.user_id=$1 and m.role='student' where a.org_id=$2 and a.status='published' and (a.opens_at is null or a.opens_at<=now()) and not exists (select 1 from submissions x where x.assignment_id=a.id and x.student_id=$1) and (a.allow_late or a.due_at>now()) order by a.due_at limit 6`, [actor.id, org.id]) : [];
  const grade = (teacher || manager) ? await q<{ id: string; title: string; subjectId: string; subjectName: string; toGrade: number; dueAt: Date }>(db, `select a.id, a.title, a.subject_id, s.name as subject_name, a.due_at, count(*) filter (where x.released_at is null)::int as to_grade from assignments a join subjects s on s.id=a.subject_id join submissions x on x.assignment_id=a.id where a.org_id=$1 and a.status='published' and ($3::boolean or s.teacher_id=$2 or a.created_by=$2) group by a.id, s.name having count(*) filter (where x.released_at is null) > 0 order by a.due_at limit 6`, [org.id, actor.id, manager]) : [];
  const counts = manager ? await q1<{ students: number; teachers: number; groups: number; subjects: number }>(db, `select
    (select count(*)::int from memberships where org_id=$1 and role='student' and status='active') as students,
    (select count(*)::int from memberships where org_id=$1 and role in ('teacher','coordinator','org_admin') and status='active') as teachers,
    (select count(*)::int from class_groups where org_id=$1) as groups,
    (select count(*)::int from subjects where org_id=$1 and scope='org' and archived_at is null) as subjects`, [org.id]) : null;
  const audit = manager ? (await listAudit(db, actor, org.id)).slice(0, 5) : [];
  const toGradeTotal = grade.reduce((n, g) => n + g.toGrade, 0);
  const classesToday = todayItems.filter((i) => i.kind === "class").length;
  const nextDue = todo[0];
  return (
    <>
      <PageHead title={org.name} sub={`${t(`role.${org.role}`)} · ${fmtDay(today, locale)}`}
        actions={manager ? <Link className="btn primary" href={`${b}/gestao`}><Icon name="school" />{t("oh.goManage")}</Link> : <Link className="btn" href={`${b}/agenda`}><Icon name="calendar" />{t("nav.agenda")}</Link>} />
      <div className="stat-strip">
        {student && <><div className={todo.length ? "tone-warn" : ""}><b>{todo.length}</b><span>{t("oh.toSubmit")}</span></div><div><b>{classesToday}</b><span>{t("oh.classesToday")}</span></div><div><b>{subjects.length}</b><span>{t("oh.subjects")}</span></div><div><b className="txt">{nextDue ? relDay(nextDue.dueAt, user.timezone, t).text : "—"}</b><span>{t("oh.nextDeadline")}</span></div></>}
        {teacher && <><div className={toGradeTotal ? "tone-warn" : ""}><b>{toGradeTotal}</b><span>{t("oh.toGradeTotal")}</span></div><div><b>{classesToday}</b><span>{t("oh.classesToday")}</span></div><div><b>{subjects.length}</b><span>{t("oh.myClassesN")}</span></div><div><b>{groups.length}</b><span>{t("oh.classes")}</span></div></>}
        {manager && counts && <><div><b>{counts.students}</b><span>{t("oh.students")}</span></div><div><b>{counts.teachers}</b><span>{t("oh.teachers")}</span></div><div><b>{counts.groups}</b><span>{t("oh.classes")}</span></div><div><b>{counts.subjects}</b><span>{t("oh.subjects")}</span></div></>}
      </div>
      <div className="dash">
        <div className="stack">
          <section className="panel" aria-labelledby="h-today">
            <div className="panel-head"><h2 id="h-today">{teacher ? t("org.todayClasses") : t("home.today")}</h2></div>
            <div className="panel-body">
              {todayItems.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t("home.nothingToday")}</p> : (
                <ol className="timeline">{todayItems.map((it) => (
                  <li key={it.eventId + it.dateKey} className="tl-item" data-testid="event" style={{ ["--c" as string]: `var(--c-${KIND_COLOR[it.kind]})` }}>
                    <span className="tl-time">{fmtTime(it.startsAt, user.timezone, locale)}</span><span className="tl-dot" aria-hidden="true" />
                    <div className="tl-body"><strong className="wrap-anywhere">{it.title}</strong><span className="small muted">{fmtTime(it.startsAt, user.timezone, locale)}–{fmtTime(it.endsAt, user.timezone, locale)} · {t(`kind.${it.kind}`)}{it.groupName ? ` · ${it.groupName}` : ""}</span></div>
                  </li>))}</ol>
              )}
            </div>
          </section>

          {student && (
            <section className="panel" aria-labelledby="h-todo">
              <div className="panel-head"><h2 id="h-todo">{t("lms.todo")}</h2></div>
              {todo.length === 0 ? <div className="panel-body"><p className="muted" style={{ margin: 0 }}>{t("lms.nothingDue")}</p></div> : todo.map((a) => { const r = relDay(a.dueAt, user.timezone, t); return (
                <Link key={a.id} className="data-row" href={`${b}/disciplinas/${a.subjectId}/trabalhos/${a.id}`}>
                  <div style={{ minWidth: 0 }}><div className="t wrap-anywhere">{a.title}</div><div className="m">{a.subjectName} · {fmtDateTime(a.dueAt, user.timezone, locale)}</div></div>
                  <span className={`due-when${r.urgent ? " urgent" : ""}`}>{r.text}</span>
                </Link>); })}
            </section>
          )}

          {(teacher || manager) && (
            <section className="panel" aria-labelledby="h-grade">
              <div className="panel-head"><h2 id="h-grade">{t("oh.toGradeTitle")}</h2></div>
              {grade.length === 0 ? <div className="panel-body"><p className="muted" style={{ margin: 0 }}>{t("oh.noToGrade")}</p></div> : grade.map((g) => (
                <Link key={g.id} className="data-row" href={`${b}/disciplinas/${g.subjectId}/trabalhos/${g.id}`}>
                  <div style={{ minWidth: 0 }}><div className="t wrap-anywhere">{g.title}</div><div className="m">{g.subjectName}</div></div><span className="badge warn">{g.toGrade}</span>
                </Link>))}
            </section>
          )}

          {manager && (
            <section className="panel" aria-labelledby="h-act">
              <div className="panel-head"><h2 id="h-act">{t("oh.recentActivity")}</h2><Link className="btn sm ghost" href={`${b}/gestao/auditoria`}>{t("oh.audit")}<Icon name="arrow" /></Link></div>
              {audit.length === 0 ? <div className="panel-body"><p className="muted small" style={{ margin: 0 }}>—</p></div> : audit.map((a) => <div key={a.id} className="data-row"><span><span className="t">{a.action}</span><span className="m" style={{ display: "block" }}>{a.actorName ?? "—"}</span></span><span className="m">{fmtDateTime(a.createdAt, user.timezone, locale)}</span></div>)}
            </section>
          )}
        </div>

        <div className="stack">
          <section aria-labelledby="h-subj">
            <h2 id="h-subj" className="section-title">{student ? t("nav.subjects") : manager ? t("oh.classOverview") : t("org.myClasses")}</h2>
            {manager ? (
              groups.length === 0 ? <Empty title={t("oh.noClasses")} /> : <div className="panel">{groups.map((g) => <Link key={g.id} className="data-row" href={`${b}/gestao/turmas`}><span className="row"><span className="ico-tile"><Icon name="users" /></span><span className="t">{g.name}</span></span><span className="muted small">{g.schoolYear}</span></Link>)}</div>
            ) : subjects.length === 0 ? <Empty title={t("subjects.empty")} /> : (
              <div className="panel">{subjects.slice(0, 8).map((s) => (
                <Link key={s.id} className="data-row" href={`${b}/disciplinas/${s.id}`}><span className="row"><span className="dot" data-color={s.color} /><span className="t trunc">{s.name}</span></span><span className="muted small">{s.groupName}</span></Link>))}</div>
            )}
          </section>
          <section className="panel" aria-labelledby="h-up">
            <div className="panel-head"><h2 id="h-up">{t("oh.upcomingWeek")}</h2></div>
            <div className="panel-body">{later.length === 0 ? <p className="small muted" style={{ margin: 0 }}>{t("oh.noUpcoming")}</p> : later.map((it) => (
              <div key={it.eventId + it.dateKey} className="due"><span className="ico-tile" style={{ ["--c" as string]: `var(--c-${KIND_COLOR[it.kind]})` }}><Icon name={it.kind === "exam" ? "target" : "calendar"} /></span><div style={{ minWidth: 0 }}><div className="due-title trunc">{it.title}</div><div className="due-when">{fmtDateTime(it.startsAt, user.timezone, locale)}</div></div></div>))}</div>
          </section>
        </div>
      </div>
    </>
  );
}
