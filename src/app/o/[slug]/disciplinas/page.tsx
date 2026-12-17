import Link from "next/link";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug, listClassGroups, listMembers } from "@/server/services/orgs";
import { listOrgSubjects } from "@/server/services/learning";
import { ActionForm } from "@/components/client";
import { PageHead, Empty } from "@/components/Shell";
import { createOrgSubjectAction } from "@/server/actions/org";

export const metadata = { title: "Disciplinas" };
export default async function OrgSubjects({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const user = await requireUser(); const { t } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  const [subjects, groups] = await Promise.all([listOrgSubjects(db, actor, org.id), listClassGroups(db, actor, org.id)]);
  const manager = ["org_admin", "coordinator"].includes(org.role);
  const canCreate = manager || org.role === "teacher";
  const teachers = manager ? (await listMembers(db, actor, org.id)).filter((m) => ["teacher", "coordinator", "org_admin"].includes(m.role)) : [];
  // professores só podem escolher turmas onde lecionam (o servidor valida de qualquer forma)
  return (
    <>
      <PageHead title={t("nav.subjects")} />
      <div className="cols">
        <div>
          {subjects.length === 0 ? <Empty title={t("subjects.empty")} /> : (
            <div className="grid-2">{subjects.map((s) => (
              <Link key={s.id} href={`/o/${org.slug}/disciplinas/${s.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
                <div className="row"><span className="dot" data-color={s.color} /><h3 className="trunc">{s.name}</h3></div>
                <div className="row wrap" style={{ marginTop: "var(--sp-2)" }}><span className="badge">{s.groupName}</span></div>
              </Link>))}</div>
          )}
        </div>
        {canCreate && groups.length > 0 && (
          <section className="card"><h2>{t("org.createCourse")}</h2>
            <ActionForm action={createOrgSubjectAction} submit={t("common.create")}>
              <input type="hidden" name="orgId" value={org.id} /><input type="hidden" name="slug" value={org.slug} />
              <div className="field"><label htmlFor="osn">{t("common.name")}</label><input id="osn" name="name" className="input" required maxLength={120} /></div>
              <div className="field"><label htmlFor="osg">{t("subjects.class")}</label><select id="osg" name="classGroupId" className="input" required>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
              {manager && <div className="field"><label htmlFor="ost">{t("org.teacherOf")}</label><select id="ost" name="teacherId" className="input"><option value="">—</option>{teachers.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}</select></div>}
              <div className="field"><label htmlFor="osd">{t("common.description")} ({t("common.optional")})</label><textarea id="osd" name="description" className="input" rows={2} maxLength={2000} /></div>
            </ActionForm></section>
        )}
      </div>
    </>
  );
}
