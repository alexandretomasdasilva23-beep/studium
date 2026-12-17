import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { requireSubject } from "@/server/authz";
import { getOrgBySlug } from "@/server/services/orgs";
import { listModules } from "@/server/services/learning";
import { agenda } from "@/server/services/calendar";
import { q1 } from "@/server/db/util";
import { ModulesPanel } from "@/components/SubjectDetail";
import { EventRow } from "@/components/AgendaView";
import { PageHead } from "@/components/Shell";
import { AssessmentsPanel } from "@/components/AssessmentsPanel";
import { listAssignments } from "@/server/services/assignments";
import { listQuizzes } from "@/server/services/quizzes";
import { myGrades } from "@/server/services/gradebook";

export default async function OrgSubject({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  const access = await guarded(() => requireSubject(db, actor, id));
  if (access.subject.orgId !== org.id) notFound(); // o URL tem de coincidir com o tenant do recurso
  const [modules, events, teacher, group, assignments, quizzes, grades] = await Promise.all([
    listModules(db, actor, id),
    agenda(db, actor, new Date(), new Date(Date.now() + 60 * 86400_000), org.id),
    access.subject.teacherId ? q1<{ name: string }>(db, "select name from users where id=$1", [access.subject.teacherId]) : null,
    q1<{ name: string }>(db, "select name from class_groups where id=$1", [access.subject.classGroupId]),
    listAssignments(db, actor, id), listQuizzes(db, actor, id),
    access.canManage ? null : myGrades(db, actor, id),
  ]);
  const s = access.subject; const base0 = `/o/${org.slug}/disciplinas/${id}`;
  const mine = events.filter((e) => e.subjectId === s.id).slice(0, 5);
  return (
    <>
      <PageHead crumbs={[{ href: `/o/${org.slug}/disciplinas`, label: t("nav.subjects") }, { label: s.name }]} title={<span className="row"><span className="dot" data-color={s.color} />{s.name}</span>} sub={s.description || undefined} />
      <div className="row wrap">{group && <span className="badge">{t("subjects.class")}: {group.name}</span>}{teacher && <span className="badge">{t("subjects.teacher")}: {teacher.name}</span>}<span className="badge accent">{t("subjects.official")}</span></div>
      <nav className="row wrap" aria-label={t("collab.title")}>
        <Link className="btn sm" href={`${base0}/mensagens`}>{t("collab.messages")}</Link><Link className="btn sm" href={`${base0}/ficheiros`}>{t("collab.files")}</Link><Link className="btn sm" href={`${base0}/documentos`}>{t("collab.docs")}</Link><Link className="btn sm" href={`${base0}/aulas`}>{t("collab.lessons")}</Link>
      </nav>
      <div className="cols">
        <div className="stack"><AssessmentsPanel access={access} assignments={assignments} quizzes={quizzes} base={`/o/${org.slug}/disciplinas/${id}`} t={t} locale={locale} tz={user.timezone} /><ModulesPanel access={access} modules={modules} t={t} /></div>
        <div className="stack">
        {grades && grades.rows[0] && <section className="card"><h2>{t("lms.myGrades")}</h2>{grades.items.length === 0 || grades.rows[0].final === null ? <p className="small muted">{t("lms.noGrades")}</p> : <><ul className="list">{grades.items.map((it, i) => <li key={it.id} className="list-item"><span className="grow trunc">{it.title}</span><strong>{grades.rows[0]!.cells[i] ?? "—"}</strong></li>)}</ul><p className="stat" style={{ marginTop: "var(--sp-3)" }}><b>{grades.rows[0].final}</b><span>{t("lms.average")}</span></p><p className="hint">{t("lms.avgNote")}</p></>}</section>}
        <section className="card"><h2>{t("subjects.nextEvents")}</h2>
          {mine.length === 0 ? <p className="small muted">{t("agenda.empty")}</p> : mine.map((it) => <EventRow key={it.eventId + it.dateKey} it={it} tz={user.timezone} t={t} locale={locale} />)}
        </section>
        </div>
      </div>
    </>
  );
}
