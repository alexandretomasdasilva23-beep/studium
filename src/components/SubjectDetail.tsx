import Link from "next/link";
import type { SubjectAccess } from "@/server/authz";
import type { ModuleRow } from "@/server/services/learning";
import type { TFn } from "@/i18n";
import { ActionForm } from "./client";
import { Empty } from "./Shell";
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
      <div className="card-head"><h2 id="h-mod">{t("subjects.modules")}</h2>{!staff && <span className="small muted">{t("subjects.studentView")}</span>}{staff && !personal && <span className="small muted">{t("subjects.draftHint")}</span>}</div>
      {modules.length === 0 && <Empty title={t("subjects.noModules")} />}
      {modules.map((m) => (
        <div className="card" key={m.id} data-testid="module">
          <div className="card-head">
            <h3 className="wrap-anywhere">{m.title} {!personal && <span className={`badge ${m.status === "published" ? "success" : "warn"}`}>{m.status === "published" ? t("common.published") : t("common.draft")}</span>}</h3>
            {staff && !personal && <PubButton kind="module" id={m.id} publish={m.status !== "published"} t={t} />}
          </div>
          <ul className="list">
            {m.lessons.map((l) => (
              <li key={l.id} style={{ padding: "var(--sp-3) 0" }}>
                <div className="row between wrap">
                  <strong className="wrap-anywhere">{l.title}</strong>
                  <div className="row">{!personal && <span className={`badge ${l.status === "published" ? "success" : "warn"}`}>{l.status === "published" ? t("common.published") : t("common.draft")}</span>}{staff && !personal && <PubButton kind="lesson" id={l.id} publish={l.status !== "published"} t={t} />}</div>
                </div>
                {l.kind === "link" && l.url && <p className="small"><a href={l.url} target="_blank" rel="noopener noreferrer nofollow">{l.url}</a></p>}
                {l.body && <div className="prose small" dangerouslySetInnerHTML={{ __html: renderMarkdown(l.body) }} />}
              </li>
            ))}
          </ul>
          {staff && (
            <details style={{ marginTop: "var(--sp-3)" }}>
              <summary className="btn sm">{t("subjects.newLesson")}</summary>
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
      ))}
      {staff && (
        <div className="card flat">
          <ActionForm action={createModuleAction} submit={t("subjects.newModule")} className="row wrap">
            <input type="hidden" name="subjectId" value={access.subject.id} />
            <div className="field grow"><label className="sr-only" htmlFor="mt">{t("common.title")}</label><input id="mt" name="title" className="input" placeholder={t("subjects.newModule")} required maxLength={160} /></div>
          </ActionForm>
        </div>
      )}
    </section>
  );
}
