import { subjectPage } from "@/server/pageCtx";
import { q } from "@/server/db/util";
import { getContentTree, listTemplates } from "@/server/services/content";
import { ContentTreeView } from "@/components/ContentTree";

export const metadata = { title: "Conteúdos" };
export default async function Content({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ vista?: string; arq?: string }> }) {
  const { slug, id } = await params; const sp = await searchParams;
  const { t, locale, user, db, actor, access, base } = await subjectPage(slug, id);
  const preview = sp.vista === "aluno" && access.canManage;
  const tree = await getContentTree(db, actor, id, { preview, archived: sp.arq === "1" });
  const staff = tree.staff;
  // Opções de recursos da própria sala (só para quem gere): nunca de outras salas.
  const [file, board, assignment, quiz] = staff ? await Promise.all([
    q<{ id: string; name: string }>(db, "select id, name from files where subject_id=$1 and deleted_at is null order by name", [id]),
    q<{ id: string; name: string }>(db, "select id, name from boards where subject_id=$1 and deleted_at is null and archived_at is null order by name", [id]),
    q<{ id: string; name: string }>(db, "select id, title as name from assignments where subject_id=$1 order by created_at desc", [id]),
    q<{ id: string; name: string }>(db, "select id, title as name from quizzes where subject_id=$1 order by created_at desc", [id]),
  ]) : [[], [], [], []];
  const templates = staff ? (await listTemplates(db, actor)).map((x) => ({ id: x.id, name: x.name })) : [];
  return (
    <div className="fade-in">
      <ContentTreeView tree={tree} preview={preview} archivedOn={sp.arq === "1"} c={{ t, locale, tz: user.timezone, base, subjectId: id, opts: { file, board, assignment, quiz }, templates }} />
    </div>
  );
}
