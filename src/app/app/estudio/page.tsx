import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listDocuments, listPersonalSubjects } from "@/server/services/learning";
import { PageHead, Empty } from "@/components/Shell";
import { createDocumentAction, favoriteDocumentAction, trashDocumentAction } from "@/server/actions/personal";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Estúdio" };
export default async function Studio({ searchParams }: { searchParams: Promise<{ vista?: string; disciplina?: string }> }) {
  const sp = await searchParams; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const trash = sp.vista === "lixeira";
  const [docs, subjects] = await Promise.all([listDocuments(db, actor, { trash, subjectId: sp.disciplina }), listPersonalSubjects(db, actor)]);
  return (
    <>
      <PageHead title={t("studio.title")} sub={t("studio.private")} actions={<form action={createDocumentAction}><button className="btn primary" type="submit" data-testid="new-note">{t("studio.new")}</button></form>} />
      <nav className="tabs" aria-label={t("studio.title")}>
        <Link href="/app/estudio" aria-current={!trash ? "page" : undefined}>{t("common.all")}</Link>
        <Link href="/app/estudio?vista=lixeira" aria-current={trash ? "page" : undefined}>{t("studio.trash")}</Link>
        {subjects.map((s) => <Link key={s.id} href={`/app/estudio?disciplina=${s.id}`} aria-current={sp.disciplina === s.id ? "page" : undefined}>{s.name}</Link>)}
      </nav>
      {docs.length === 0 ? <Empty title={trash ? t("common.none") : t("studio.empty")} action={!trash ? <form action={createDocumentAction}><button className="btn primary" type="submit">{t("studio.new")}</button></form> : undefined} /> : (
        <ul className="list card" style={{ padding: "var(--sp-2) var(--sp-4)" }}>
          {docs.map((d) => (
            <li key={d.id} className="row" style={{ padding: "var(--sp-2) 0" }}>
              <Link href={`/app/estudio/${d.id}`} className="list-item grow" style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
                <span className="row"><strong className="trunc">{d.favorite && "★ "}{d.title || t("studio.untitled")}</strong>{d.subjectName && <span className="badge">{d.subjectName}</span>}</span>
                <span className="small muted wrap-anywhere" style={{ maxWidth: "100%" }}>{d.excerpt.replace(/\s+/g, " ").slice(0, 120)}</span>
              </Link>
              <span className="small muted hide-sm">{fmtDateTime(d.updatedAt, user.timezone, locale)}</span>
              {trash ? <form action={trashDocumentAction}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="trash" value="0" /><button className="btn sm" type="submit">{t("common.restore")}</button></form>
                : <form action={favoriteDocumentAction}><input type="hidden" name="id" value={d.id} /><button className="btn sm ghost" type="submit" aria-label={t("studio.favorites")}>{d.favorite ? "★" : "☆"}</button></form>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
