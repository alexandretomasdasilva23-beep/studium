import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listDocuments, listPersonalSubjects } from "@/server/services/learning";
import { listMyOrgs } from "@/server/services/orgs";
import { PageHead, Empty } from "@/components/Shell";
import { createDocumentAction, createFromTemplateAction, favoriteDocumentAction, trashDocumentAction } from "@/server/actions/personal";
import { NOTE_TEMPLATES, TEACHER_TEMPLATES } from "@/lib/templates";
import { fmtDateTime } from "@/lib/format";
import { Icon } from "@/components/icons";

/** Texto simples para pré-visualização (sem sintaxe Markdown). */
const plain = (s: string) => s.replace(/[#>*_`]|==|- \[[ x]\]|^- /gm, " ").replace(/\s+/g, " ").trim().slice(0, 140);

export const metadata = { title: "Estúdio" };
export default async function Studio({ searchParams }: { searchParams: Promise<{ vista?: string; disciplina?: string }> }) {
  const sp = await searchParams; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const trash = sp.vista === "lixeira";
  const [docs, subjects, myOrgs] = await Promise.all([listDocuments(db, actor, { trash, subjectId: sp.disciplina }), listPersonalSubjects(db, actor), listMyOrgs(db, actor)]);
  const isTeacher = myOrgs.some((o) => ["teacher", "coordinator", "org_admin"].includes(o.role));
  return (
    <>
      <PageHead title={t("studio.title")} sub={t("studio.libPrivate")} actions={<form action={createDocumentAction}><button className="btn primary" type="submit" data-testid="new-note">{t("studio.new")}</button></form>} />
      {!trash && (
        <details className="panel" data-testid="templates">
          <summary className="panel-head" style={{ cursor: "pointer" }}><h2>{t("studio.fromTemplate")}</h2><Icon name="plus" /></summary>
          <div className="panel-body stack">
            <p className="small muted" style={{ margin: 0 }}>{t("studio.templateHelp")}</p>
            <div className="subject-grid">
              {(isTeacher ? [...NOTE_TEMPLATES, ...TEACHER_TEMPLATES] : NOTE_TEMPLATES).map((tp) => (
                <form key={tp.id} action={createFromTemplateAction} className="subject-card" style={{ gap: "var(--sp-2)" }}>
                  <input type="hidden" name="template" value={tp.id} />{sp.disciplina && <input type="hidden" name="subjectId" value={sp.disciplina} />}
                  <strong>{tp.name[locale === "en" ? "en" : "pt"]}</strong><span className="small muted">{tp.hint[locale === "en" ? "en" : "pt"]}</span>
                  <button className="btn sm" type="submit" data-testid={`tpl-${tp.id}`}>{t("studio.useTemplate")}</button>
                </form>
              ))}
            </div>
          </div>
        </details>
      )}
      <div className="workspace">
        <nav className="panel tree" aria-label={t("st.folders")} style={{ padding: "var(--sp-2)" }}>
          <Link href="/app/estudio" aria-current={!trash && !sp.disciplina ? "page" : undefined}><Icon name="file" />{t("common.all")}</Link>
          {subjects.map((s) => <Link key={s.id} href={`/app/estudio?disciplina=${s.id}`} aria-current={sp.disciplina === s.id ? "page" : undefined}><span className="dot" data-color={s.color} /><span className="trunc">{s.name}</span></Link>)}
          <div className="menu-sep" />
          <Link href="/app/estudio?vista=lixeira" aria-current={trash ? "page" : undefined}><Icon name="x" />{t("studio.trash")}</Link>
        </nav>
        <div style={{ minWidth: 0 }}>
          {docs.length === 0 ? <Empty title={trash ? t("common.none") : t("studio.empty")} action={!trash ? <form action={createDocumentAction}><button className="btn primary" type="submit">{t("studio.new")}</button></form> : undefined} /> : (
            <div className="panel">
              {docs.map((d) => (
                <div key={d.id} className="data-row">
                  <Link href={`/app/estudio/${d.id}`} style={{ minWidth: 0, textDecoration: "none", color: "inherit" }}>
                    <span className="row"><span className="ico-tile"><Icon name="file" /></span><span style={{ minWidth: 0 }}><span className="row"><strong className="trunc">{d.title || t("studio.untitled")}</strong>{d.subjectName && <span className="badge">{d.subjectName}</span>}</span><span className="m trunc" style={{ display: "block" }}>{plain(d.excerpt)}</span></span></span>
                  </Link>
                  <span className="row">
                    <span className="small muted hide-sm">{fmtDateTime(d.updatedAt, user.timezone, locale)}</span>
                    {trash ? <form action={trashDocumentAction}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="trash" value="0" /><button className="btn sm" type="submit">{t("common.restore")}</button></form>
                      : <form action={favoriteDocumentAction}><input type="hidden" name="id" value={d.id} /><button className="icon-btn" type="submit" aria-label={t("studio.favorites")} style={{ color: d.favorite ? "var(--warn)" : undefined }}><Icon name="star" /></button></form>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
