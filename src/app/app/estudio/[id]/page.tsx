import Link from "next/link";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getDocument, listVersions, listPersonalSubjects } from "@/server/services/learning";
import { listDecks } from "@/server/services/study";
import { NoteEditor } from "@/components/NoteEditor";
import { PageHead } from "@/components/Shell";
import { fmtDateTime } from "@/lib/format";
import { restoreVersionAction, trashDocumentAction, setDocumentSubjectAction } from "@/server/actions/personal";

export const metadata = { title: "Nota" };
export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const doc = await guarded(() => getDocument(db, actor, id));
  const [versions, decks, subjects] = await Promise.all([listVersions(db, actor, id), listDecks(db, actor), listPersonalSubjects(db, actor)]);
  const related = decks.filter((d) => doc.subjectId && d.subjectId === doc.subjectId);
  const labels = {
    saved: t("common.saved"), saving: t("common.saving"), offline: t("common.offline"), error: t("err.generic"), conflict: t("studio.conflict"), conflictLong: t("err.conflict"), reload: t("studio.reload"),
    edit: t("studio.edit"), preview: t("studio.preview"), highlight: t("studio.highlight"), makeCard: t("studio.makeCard"), cloze: t("studio.cloze"), selectFirst: t("studio.selectFirst"),
    cardFront: t("studio.cardFront"), cardBack: t("studio.cardBack"), cardDeck: t("studio.cardDeck"), newDeck: t("studio.newDeck"), cardCreated: t("studio.cardCreated"), create: t("common.create"), cancel: t("common.cancel"),
    mdHelp: t("studio.mdHelp"), clozeHelp: t("studio.clozeHelp"), title: t("common.title"), untitled: t("studio.untitled"), body: t("subjects.body"), words: t("studio.words", { n: "{n}" }),
  };
  return (
    <>
      <PageHead crumbs={[{ href: "/app/estudio", label: t("studio.title") }, { label: doc.title || t("studio.untitled") }]} title={doc.title || t("studio.untitled")} sub={t("studio.private")}
        actions={<>
          <Link className="btn" href={`/app/estudio/${id}/apresentar`}>{t("slides.title")}</Link>
          {related[0] && <Link className="btn" href={`/app/estudar/${related[0].id}/rever`}>{t("studio.studyThis")}</Link>}
          <form action={trashDocumentAction}><input type="hidden" name="id" value={doc.id} /><input type="hidden" name="trash" value="1" /><button className="btn danger" type="submit">{t("studio.moveTrash")}</button></form>
        </>} />
      <div className="cols">
        <NoteEditor doc={{ id: doc.id, title: doc.title, content: doc.content, revision: doc.revision }} decks={decks.map((d) => ({ id: d.id, title: d.title }))} labels={labels} />
        <aside className="stack">
          <section className="card"><h2>{t("common.subject")}</h2>
            <form action={setDocumentSubjectAction} className="row"><input type="hidden" name="id" value={doc.id} />
              <select name="subjectId" className="input" defaultValue={doc.subjectId ?? ""} aria-label={t("common.subject")}><option value="">{t("common.noSubject")}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <button className="btn sm" type="submit">{t("common.save")}</button></form>
          </section>
          <section className="card"><h2>{t("studio.versions")}</h2>
            {versions.length === 0 ? <p className="small muted">{t("studio.noVersions")}</p> : <ul className="list">{versions.slice(0, 8).map((v) => (
              <li key={v.id} className="row" style={{ padding: "var(--sp-2) 0" }}><span className="small grow">{fmtDateTime(v.createdAt, user.timezone, locale)}</span>
                <form action={restoreVersionAction}><input type="hidden" name="id" value={doc.id} /><input type="hidden" name="versionId" value={v.id} /><button className="btn sm" type="submit">{t("studio.restoreVersion")}</button></form></li>))}</ul>}
          </section>
        </aside>
      </div>
    </>
  );
}
