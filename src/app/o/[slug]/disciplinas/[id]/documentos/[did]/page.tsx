import Link from "next/link";
import { notFound } from "next/navigation";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { getDoc } from "@/server/services/collab";
import { saveDocAction, docOptionsAction } from "@/server/actions/collab";
import { ActionForm } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { renderMarkdown } from "@/lib/markdown";
import { fmtDateTime } from "@/lib/format";

export default async function Doc({ params }: { params: Promise<{ slug: string; id: string; did: string }> }) {
  const { slug, id, did } = await params;
  const { t, locale, user, db, actor, access, base } = await subjectPage(slug, id);
  const { doc, canEdit } = await guarded(() => getDoc(db, actor, did));
  if (doc.subjectId !== id) notFound();
  return (
    <>
      <PageHead as="h2" crumbs={[{ href: base, label: access.subject.name }, { href: `${base}/documentos`, label: t("collab.docs") }, { label: doc.title }]} title={doc.title} sub={`${t("collab.revision")} ${doc.revision} · ${doc.updatedByName} · ${fmtDateTime(doc.updatedAt, user.timezone, locale)}`} />
      <div className="alert info">{t("collab.docNote")}</div>
      {canEdit ? (
        <section className="card"><ActionForm action={saveDocAction} submit={t("common.save")} resetOnOk={false}>
          <input type="hidden" name="id" value={doc.id} /><input type="hidden" name="revision" value={doc.revision} />
          <div className="field"><label htmlFor="db">{t("collab.content")}</label><textarea id="db" name="body" className="input mono" rows={18} defaultValue={doc.body} maxLength={200000} /></div>
        </ActionForm></section>
      ) : <section className="card"><div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.body) }} /></section>}
      {access.canManage && <section className="card row wrap">
        <form action={docOptionsAction}><input type="hidden" name="id" value={doc.id} /><input type="hidden" name="subjectId" value={id} /><input type="hidden" name="intent" value="edit" /><input type="hidden" name="studentEdit" value={doc.studentEdit ? "0" : "1"} /><button className="btn">{doc.studentEdit ? t("collab.stopStudentsEdit") : t("collab.studentsCanEdit")}</button></form>
        <form action={docOptionsAction}><input type="hidden" name="id" value={doc.id} /><input type="hidden" name="subjectId" value={id} /><input type="hidden" name="intent" value="delete" /><button className="btn">{t("common.delete")}</button></form>
      </section>}
      <Link className="btn" href={`${base}/documentos`}>{t("common.back")}</Link>
    </>
  );
}
