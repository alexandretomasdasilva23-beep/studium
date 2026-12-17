import Link from "next/link";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { requireSubject } from "@/server/authz";
import { listModules, listDocuments } from "@/server/services/learning";
import { listDecks } from "@/server/services/study";
import { ModulesPanel } from "@/components/SubjectDetail";
import { PageHead, Empty } from "@/components/Shell";
import { createDocumentAction } from "@/server/actions/personal";

export default async function SubjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const user = await requireUser(); const { t } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const access = await guarded(() => requireSubject(db, actor, id));
  const [modules, docs, decks] = await Promise.all([listModules(db, actor, id), listDocuments(db, actor, { subjectId: id }), listDecks(db, actor)]);
  const mine = decks.filter((d) => d.subjectId === id);
  const s = access.subject;
  return (
    <>
      <PageHead crumbs={[{ href: "/app/disciplinas", label: t("subjects.title") }, { label: s.name }]} title={<span className="row"><span className="dot" data-color={s.color} />{s.name}</span>} sub={s.description || undefined}
        actions={<><form action={createDocumentAction}><input type="hidden" name="subjectId" value={s.id} /><button className="btn" type="submit">{t("studio.new")}</button></form>{mine[0] && <Link className="btn primary" href={`/app/estudar/${mine[0].id}/rever`}>{t("subjects.studyThis")}</Link>}</>} />
      <div className="cols">
        <ModulesPanel access={access} modules={modules} t={t} />
        <div className="stack">
          <section className="card"><h2>{t("subjects.notes")}</h2>
            {docs.length === 0 ? <p className="muted small">{t("home.noRecent")}</p> : <ul className="list">{docs.map((d) => <li key={d.id}><Link className="list-item" href={`/app/estudio/${d.id}`}><span className="trunc">{d.title || t("studio.untitled")}</span></Link></li>)}</ul>}
          </section>
          <section className="card"><h2>{t("subjects.decks")}</h2>
            {mine.length === 0 ? <p className="muted small">{t("study.noDecks")}</p> : <ul className="list">{mine.map((d) => <li key={d.id}><Link className="list-item" href={`/app/estudar/${d.id}`}><span className="trunc grow">{d.title}</span><span className="badge">{t("study.due", { n: d.due })}</span></Link></li>)}</ul>}
          </section>
        </div>
      </div>
    </>
  );
}
