import Link from "next/link";
import type { SubjectAccess } from "@/server/authz";
import type { ModuleRow } from "@/server/services/learning";
import type { TFn } from "@/i18n";
import { ActionForm } from "./client";
import { Empty } from "./Shell";
import { Icon } from "./icons";
import { renderMarkdown } from "@/lib/markdown";
import { createLessonAction, createModuleAction, setPublicationAction } from "@/server/actions/personal";

function PubButton({ kind, id, publish, t }: { kind: "module" | "lesson"; id: string; publish: boolean; t: TFn }) {
  return <form action={setPublicationAction}><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><input type="hidden" name="publish" value={publish ? "1" : "0"} /><button className="btn sm" type="submit">{publish ? t("subjects.publish") : t("subjects.unpublish")}</button></form>;
}

export function ModulesPanel({ access, modules, t }: { access: SubjectAccess; modules: ModuleRow[]; t: TFn }) {
  const staff = access.canManage;
  const personal = access.subject.scope === "personal";
  return (
    <section className="stack" aria-labelledby="h-mod">
      <div className="row between wrap"><h2 id="h-mod" className="section-title" style={{ margin: 0 }}>{t("subjects.modules")}</h2>{!staff && <span className="small muted">{t("subjects.studentView")}</span>}{staff && !personal && <span className="small muted">{t("subjects.draftHint")}</span>}</div>
      {modules.length === 0 && <Empty title={staff ? t("subjects.noModules") : t("sj.noModulesStudent")} />}
      {modules.length > 0 && (
        <div className="panel">
          {modules.map((m, mi) => (
            <details className="module" key={m.id} id={`m-${m.id}`} open={staff || mi === 0} data-testid="module">
              <summary>
                <Icon name="chevron" className="icon chev" />
                <span className="ico-tile"><b>{mi + 1}</b></span>
                <span className="grow wrap-anywhere" style={{ fontWeight: 650 }}>{m.title}</span>
                <span className="small muted">{m.lessons.length}</span>
                {!personal && <span className={`badge ${m.status === "published" ? "success" : "warn"}`}>{m.status === "published" ? t("common.published") : t("common.draft")}</span>}
              </summary>
              <div>
                {staff && !personal && <div className="lesson-row"><PubButton kind="module" id={m.id} publish={m.status !== "published"} t={t} /></div>}
                {m.lessons.map((l) => (
                  <details key={l.id} className="lesson-row" style={{ display: "block", borderTop: "1px solid var(--border)" }}>
                    <summary style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: "var(--sp-3)", listStyle: "none" }}>
                      <Icon name={l.kind === "link" ? "link" : "file"} />
                      <strong className="grow wrap-anywhere">{l.title}</strong>
                      {!personal && <span className={`badge ${l.status === "published" ? "success" : "warn"}`}>{l.status === "published" ? t("common.published") : t("common.draft")}</span>}
                    </summary>
                    <div style={{ padding: "var(--sp-2) 0 var(--sp-3) 30px" }}>
                      {staff && !personal && <div style={{ marginBottom: "var(--sp-2)" }}><PubButton kind="lesson" id={l.id} publish={l.status !== "published"} t={t} /></div>}
                      {l.kind === "link" && l.url && <p className="small"><a href={l.url} target="_blank" rel="noopener noreferrer nofollow">{l.url}</a></p>}
                      {l.body && <div className="prose small" dangerouslySetInnerHTML={{ __html: renderMarkdown(l.body) }} />}
                    </div>
                  </details>
                ))}
                {staff && (
                  <details style={{ padding: "var(--sp-3) var(--sp-5)", borderTop: "1px solid var(--border)" }}>
                    <summary className="btn sm"><Icon name="plus" />{t("subjects.newLesson")}</summary>
                    <ActionForm action={createLessonAction} submit={t("common.create")} className="stack">
                      <input type="hidden" name="moduleId" value={m.id} />
                      <div className="grid-2">
                        <div className="field"><label htmlFor={`lt-${m.id}`}>{t("common.title")}</label><input id={`lt-${m.id}`} name="title" className="input" required maxLength={160} /></div>
                        <div className="field"><label htmlFor={`lk-${m.id}`}>{t("common.kind")}</label><select id={`lk-${m.id}`} name="kind" className="input"><option value="text">{t("subjects.lessonText")}</option><option value="link">{t("subjects.lessonLink")}</option></select></div>
                      </div>
                      <div className="field"><label htmlFor={`lb-${m.id}`}>{t("subjects.body")}</label><textarea id={`lb-${m.id}`} name="body" className="input" rows={4} maxLength={50000} /></div>
                      <div className="field"><label htmlFor={`lu-${m.id}`}>{t("subjects.url")}</label><input id={`lu-${m.id}`} name="url" type="url" className="input" /></div>
                    </ActionForm>
                  </details>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
      {staff && (
        <div className="panel"><div className="panel-body">
          <ActionForm action={createModuleAction} submit={t("subjects.newModule")} className="row wrap">
            <input type="hidden" name="subjectId" value={access.subject.id} />
            <div className="field grow"><label className="sr-only" htmlFor="mt">{t("common.title")}</label><input id="mt" name="title" className="input" placeholder={t("subjects.newModule")} required maxLength={160} /></div>
          </ActionForm>
        </div></div>
      )}
    </section>
  );
}
