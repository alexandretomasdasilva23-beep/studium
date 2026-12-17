import { notFound } from "next/navigation";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { fileForDownload, listAnnotations } from "@/server/services/collab";
import { PdfViewer } from "@/components/PdfViewer";
import { PageHead } from "@/components/Shell";

export const metadata = { title: "Ver PDF" };
export default async function ViewPdf({ params }: { params: Promise<{ slug: string; id: string; fid: string }> }) {
  const { slug, id, fid } = await params;
  const { t, db, actor, access, base } = await subjectPage(slug, id);
  const f = await guarded(() => fileForDownload(db, actor, fid));
  if (f.subjectId !== id || f.mime !== "application/pdf") notFound();
  const anns = await guarded(() => listAnnotations(db, actor, fid));
  return (
    <>
      <PageHead as="h2" crumbs={[{ href: base, label: access.subject.name }, { href: `${base}/ficheiros`, label: t("collab.files") }, { label: f.name }]} title={f.name} sub={t("pdf.private")} />
      <PdfViewer fileId={fid} src={`${base}/ficheiros/${fid}`} initial={anns} labels={{ loading: t("common.loading"), error: t("pdf.error"), page: t("pdf.page"), of: t("pdf.of"), prev: t("slides.prev"), next: t("slides.next"), hint: t("pdf.hint"), remove: t("common.delete"), color: t("pdf.color"), colors: { yellow: t("pdf.yellow"), green: t("pdf.green"), blue: t("pdf.blue"), pink: t("pdf.pink") } }} />
    </>
  );
}
