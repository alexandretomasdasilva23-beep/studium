import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { listFiles } from "@/server/services/collab";
import { uploadFileAction, deleteFileAction } from "@/server/actions/collab";
import { ActionForm } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Ficheiros" };
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} kB`);
export default async function Ficheiros({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, locale, user, db, actor, access, base } = await subjectPage(slug, id);
  const { files, canUpload } = await guarded(() => listFiles(db, actor, id));
  return (
    <>
      <div className="seg" role="group" aria-label={t("sj.filesAndDocs")}><Link href={`${base}/ficheiros`} aria-current={"true"}>{t("sj.filesTab")}</Link><Link href={`${base}/documentos`} aria-current={undefined}>{t("sj.docsTab")}</Link></div>
      <PageHead as="h2" crumbs={[{ href: base, label: access.subject.name }, { label: t("collab.files") }]} title={t("collab.files")} sub={t("collab.filesNote")} />
      <section className="card">
        {files.length === 0 ? <p className="muted">{t("collab.noFiles")}</p> : <ul className="list">{files.map((f) => (
          <li key={f.id} className="list-item"><span className="grow wrap-anywhere"><a href={`${base}/ficheiros/${f.id}`} download>{f.name}</a>{f.mime === "application/pdf" && <> · <Link href={`${base}/ficheiros/${f.id}/ver`}>{t("pdf.open")}</Link></>}<div className="small muted">{size(f.sizeBytes)} · {f.uploaderName} · {fmtDateTime(f.createdAt, user.timezone, locale)}</div></span>
            {canUpload && <form action={deleteFileAction}><input type="hidden" name="id" value={f.id} /><button className="btn sm" aria-label={`${t("common.delete")} ${f.name}`}>{t("common.delete")}</button></form>}</li>))}</ul>}
      </section>
      {canUpload && <section className="card"><h2>{t("collab.upload")}</h2>
        <ActionForm action={uploadFileAction} submit={t("collab.upload")}>
          <input type="hidden" name="subjectId" value={id} />
          <div className="field"><label htmlFor="up">{t("collab.file")}</label><input id="up" name="file" type="file" className="input" required /><span className="hint">{t("collab.fileHelp")}</span></div>
        </ActionForm></section>}
    </>
  );
}
