import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getDocument } from "@/server/services/learning";
import { renderMarkdown } from "@/lib/markdown";
import { splitSlides } from "@/lib/slides";
import { Slides } from "@/components/Slides";
import { PageHead } from "@/components/Shell";

export const metadata = { title: "Apresentação" };
export default async function Present({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const user = await requireUser(); const { t } = await getT(); const db = await getDb();
  const doc = await guarded(() => getDocument(db, actorOf(user), id));
  const slides = splitSlides(doc.content).map(renderMarkdown);
  return (
    <>
      <PageHead crumbs={[{ href: `/app/estudio/${id}`, label: doc.title || t("studio.untitled") }, { label: t("slides.title") }]} title={doc.title || t("studio.untitled")} sub={t("slides.help")} />
      {slides.length === 0 ? <div className="card"><p className="muted">{t("slides.empty")}</p></div> : <Slides slides={slides} labels={{ prev: t("slides.prev"), next: t("slides.next"), full: t("slides.full"), slide: t("slides.slide") }} />}
    </>
  );
}
