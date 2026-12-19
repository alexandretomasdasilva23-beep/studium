import { notFound } from "next/navigation";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { loadBoard } from "@/server/services/boards";
import { isUuid } from "@/server/db/util";
import { subjectAccess } from "@/server/authz";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import Editor from "@/components/board/Editor";

export const metadata = { title: "Quadro" };
export const dynamic = "force-dynamic";
export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!isUuid(id)) notFound();
  const user = await requireUser(); const { locale } = await getT(); const db = await getDb();
  let data; try { data = await loadBoard(db, actorOf(user), id); } catch (e) { if (e instanceof NotFoundError || e instanceof ForbiddenError) notFound(); throw e; }
  const school = data.board.subjectId ? (await subjectAccess(db, actorOf(user), data.board.subjectId))?.subject.scope === "org" : false;
  return <Editor boardId={id} locale={locale} userId={user.id} initial={{ name: data.board.name, role: data.role, settings: data.settings, revision: data.revision, objects: data.objects, view: data.view, favorite: data.favorite, archived: data.board.archived, schoolSubject: school }} />;
}
