import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { listDocs } from "@/server/services/collab";
import { createDocAction } from "@/server/actions/collab";
import { ActionForm } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Documentos" };
export default async function Documentos({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, locale, user, db, actor, access, base } = await subjectPage(slug, id);
  const docs = await guarded(() => listDocs(db, actor, id));
  return (
    <>
      <div className="seg" role="group" aria-label={t("sj.filesAndDocs")}><Link href={`${base}/ficheiros`} aria-current={undefined}>{t("sj.filesTab")}</Link><Link href={`${base}/documentos`} aria-current={"true"}>{t("sj.docsTab")}</Link></div>
      <PageHead as="h2" crumbs={[{ href: base, label: access.subject.name }, { label: t("collab.docs") }]} title={t("collab.docs")} sub={t("collab.docsNote")} />
      <section className="card">{docs.length === 0 ? <p className="muted">{t("collab.noDocs")}</p> : <ul className="list">{docs.map((d) => (
        <li key={d.id} className="list-item"><span className="grow wrap-anywhere"><Link href={`${base}/documentos/${d.id}`}>{d.title}</Link><div className="small muted">{d.updatedByName} · {fmtDateTime(d.updatedAt, user.timezone, locale)}</div></span>{d.studentEdit && <span className="badge accent">{t("collab.studentsEdit")}</span>}</li>))}</ul>}</section>
      {access.canManage && <section className="card"><h2>{t("collab.newDoc")}</h2>
        <ActionForm action={createDocAction} submit={t("common.create")}>
          <input type="hidden" name="subjectId" value={id} />
          <div className="field"><label htmlFor="dt">{t("common.title")}</label><input id="dt" name="title" className="input" required maxLength={160} /></div>
          <label className="row"><input type="checkbox" name="studentEdit" /> {t("collab.studentsCanEdit")}</label>
        </ActionForm></section>}
    </>
  );
}
