import { subjectPage } from "@/server/pageCtx";
import { listModules } from "@/server/services/learning";
import { ModulesPanel } from "@/components/SubjectDetail";

export const metadata = { title: "Conteúdos" };
export default async function Content({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, db, actor, access } = await subjectPage(slug, id);
  const modules = await listModules(db, actor, id);
  return <div className="fade-in"><ModulesPanel access={access} modules={modules} t={t} /></div>;
}
