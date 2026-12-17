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

export default async function OrgSubject({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  const access = await guarded(() => requireSubject(db, actor, id));
  if (access.subject.orgId !== org.id) notFound(); // o URL tem de coincidir com o tenant do recurso
  const [modules, events, teacher, group] = await Promise.all([
    listModules(db, actor, id),
    agenda(db, actor, new Date(), new Date(Date.now() + 60 * 86400_000), org.id),
    access.subject.teacherId ? q1<{ name: string }>(db, "select name from users where id=$1", [access.subject.teacherId]) : null,
    q1<{ name: string }>(db, "select name from class_groups where id=$1", [access.subject.classGroupId]),
  ]);
  const s = access.subject;
  const mine = events.filter((e) => e.subjectId === s.id).slice(0, 5);
  return (
    <>
      <PageHead crumbs={[{ href: `/o/${org.slug}/disciplinas`, label: t("nav.subjects") }, { label: s.name }]} title={<span className="row"><span className="dot" data-color={s.color} />{s.name}</span>} sub={s.description || undefined} />
      <div className="row wrap">{group && <span className="badge">{t("subjects.class")}: {group.name}</span>}{teacher && <span className="badge">{t("subjects.teacher")}: {teacher.name}</span>}<span className="badge accent">{t("subjects.official")}</span></div>
      <div className="cols">
        <ModulesPanel access={access} modules={modules} t={t} />
        <section className="card"><h2>{t("subjects.nextEvents")}</h2>
          {mine.length === 0 ? <p className="small muted">{t("agenda.empty")}</p> : mine.map((it) => <EventRow key={it.eventId + it.dateKey} it={it} tz={user.timezone} t={t} locale={locale} />)}
        </section>
      </div>
    </>
  );
}
