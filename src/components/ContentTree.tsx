import Link from "next/link";
import type { TFn } from "@/i18n";
import type { Locale } from "@/i18n";
import type { ContentTree as Tree, TreeNode, LessonNode } from "@/server/services/content";
import { ActionForm } from "./client";
import { Empty } from "./Shell";
import { Icon } from "./icons";
import { renderMarkdown } from "@/lib/markdown";
import { fmtDateTime } from "@/lib/format";
import * as A from "@/server/actions/content";

export type Options = { file: { id: string; name: string }[]; board: { id: string; name: string }[]; assignment: { id: string; name: string }[]; quiz: { id: string; name: string }[] };
type Ctx = { enrolled: number; t: TFn; locale: Locale; tz: string; base: string; subjectId: string; staff: boolean; opts: Options; flat: { id: string; label: string }[]; templates: { id: string; name: string }[] };

const ICON: Record<string, string> = { text: "file", link: "link", file: "folder", board: "presentation", assignment: "clipboard", quiz: "award" };
const KINDS = ["unit", "chapter", "topic", "week"] as const;

function Hidden({ n, v }: { n: string; v: string }) { return <input type="hidden" name={n} value={v} />; }
function Tiny({ action, fields, label, icon, danger }: { action: (f: FormData) => Promise<void>; fields: Record<string, string>; label: string; icon: string; danger?: boolean }) {
  return <form action={action}>{Object.entries(fields).map(([k, v]) => <Hidden key={k} n={k} v={v} />)}<button className={`icon-btn${danger ? " danger" : ""}`} title={label} aria-label={label} type="submit"><Icon name={icon} /></button></form>;
}
function StatusBadge({ n, c }: { n: { status: string; publishAt: Date | null; archived: boolean }; c: Ctx }) {
  if (n.archived) return <span className="badge">{c.t("ct.status.archived")}</span>;
  if (n.status === "scheduled" && n.publishAt) return <span className="badge accent">{c.t("ct.scheduledFor", { when: fmtDateTime(n.publishAt, c.tz, c.locale) })}</span>;
  return <span className={`badge ${n.status === "published" ? "success" : "warn"}`}>{c.t(n.status === "published" ? "ct.status.published" : "ct.status.draft")}</span>;
}

/** Publicar / rascunho / agendar, para módulo ou lição. */
function VisibilityForms({ type, id, status, c }: { type: "module" | "lesson"; id: string; status: string; c: Ctx }) {
  const published = status === "published";
  return (
    <div className="row wrap" style={{ gap: "var(--sp-2)", alignItems: "flex-end" }}>
      <form action={A.quickVisibilityAction}><Hidden n="type" v={type} /><Hidden n="id" v={id} /><Hidden n="mode" v={published ? "draft" : "published"} />
        <button className="btn sm" type="submit">{c.t(published ? "ct.unpublish" : "ct.publish")}</button></form>
      <ActionForm action={A.setVisibilityAction} className="row wrap" submit={c.t("ct.schedule")} submitClass="btn sm" resetOnOk={false}>
        <Hidden n="type" v={type} /><Hidden n="id" v={id} /><Hidden n="mode" v="scheduled" />
        <div className="field"><label className="small" htmlFor={`d-${id}`}>{c.t("ct.scheduleAt")}</label>
          <div className="row" style={{ gap: 6 }}><input id={`d-${id}`} name="date" type="date" className="input" required /><input name="time" type="time" className="input" defaultValue="08:00" aria-label={c.t("ct.scheduleAt")} /></div></div>
      </ActionForm>
    </div>
  );
}

function LessonFields({ l, c, uid }: { l?: LessonNode; c: Ctx; uid?: string }) {
  const id = l?.id ?? `new-${uid ?? "x"}`;
  return (
    <>
      <div className="grid-2">
        <div className="field"><label htmlFor={`lt-${id}`}>{c.t("common.title")}</label><input id={`lt-${id}`} name="title" className="input" required maxLength={160} defaultValue={l?.title} /></div>
        <div className="field"><label htmlFor={`lk-${id}`}>{c.t("ct.kind")}</label>
          <select id={`lk-${id}`} name="kind" className="input" defaultValue={l?.kind ?? "text"}>{(["text", "link", "file", "board", "assignment", "quiz"] as const).map((k) => <option key={k} value={k}>{c.t(`ct.lk.${k}`)}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor={`lb-${id}`}>{c.t("subjects.body")}</label><textarea id={`lb-${id}`} name="body" className="input" rows={4} maxLength={50000} defaultValue={l?.body} /><span className="small muted">{c.t("ct.mdHint")}</span></div>
      <div className="grid-2">
        <div className="field"><label htmlFor={`lu-${id}`}>{c.t("subjects.url")}</label><input id={`lu-${id}`} name="url" type="url" className="input" defaultValue={l?.url ?? ""} /></div>
        <div className="field"><label htmlFor={`lr-${id}`}>{c.t("ct.resource")}</label>
          <select id={`lr-${id}`} name="refId" className="input" defaultValue={l?.refId ?? ""}>
            <option value="">—</option>
            {(["file", "board", "assignment", "quiz"] as const).map((k) => <optgroup key={k} label={c.t(`ct.lk.${k}`)}>{c.opts[k].length === 0 ? <option disabled>{c.t("ct.noResources")}</option> : c.opts[k].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>)}
          </select></div>
      </div>
      <div className="grid-3">
        <div className="field"><label htmlFor={`le-${id}`}>{c.t("ct.minutes")}</label><input id={`le-${id}`} name="estMinutes" type="number" min={1} max={6000} className="input" defaultValue={l?.estMinutes ?? ""} /></div>
        <div className="field"><label htmlFor={`lq-${id}`}>{c.t("ct.required")}</label><select id={`lq-${id}`} name="required" className="input" defaultValue={l && !l.required ? "0" : "1"}><option value="1">{c.t("ct.required")}</option><option value="0">{c.t("ct.optional")}</option></select></div>
        <div className="field"><label htmlFor={`lc-${id}`}>{c.t("ct.completion")}</label><select id={`lc-${id}`} name="completion" className="input" defaultValue={l?.completion ?? "manual"}><option value="manual">{c.t("ct.c.manual")}</option><option value="none">{c.t("ct.c.none")}</option></select></div>
      </div>
    </>
  );
}

function refHref(l: LessonNode, c: Ctx): string | null {
  if (!l.refId) return null;
  return { file: `${c.base}/ficheiros/${l.refId}`, assignment: `${c.base}/trabalhos/${l.refId}`, quiz: `${c.base}/testes/${l.refId}`, board: `/app/quadros/${l.refId}` }[l.kind as string] ?? null;
}

function Lesson({ l, i, total, c }: { l: LessonNode; i: number; total: number; c: Ctx }) {
  const href = refHref(l, c);
  return (
    <li className="lesson-row ct-lesson" data-testid="lesson" style={{ display: "block", borderTop: "1px solid var(--border)", opacity: l.archived ? 0.6 : 1 }}>
      <div className="ct-head">
        <Icon name={ICON[l.kind] ?? "file"} />
        <div className="grow wrap-anywhere"><strong>{l.title}</strong>
          <div className="small muted">{c.t(`ct.lk.${l.kind}`)}{l.estMinutes ? ` · ${l.estMinutes} min` : ""}{!l.required ? ` · ${c.t("ct.optional")}` : ""}{c.staff && l.completion === "manual" ? ` · ${c.t("ct.doneCount", { n: l.doneCount, m: c.enrolled })}` : ""}</div></div>
        {c.staff && <StatusBadge n={l} c={c} />}
        {!c.staff && l.completion === "manual" && (
          <form action={A.setLessonDoneAction}><Hidden n="id" v={l.id} /><Hidden n="done" v={l.done ? "0" : "1"} />
            <button className={`btn sm${l.done ? " success" : ""}`} type="submit" aria-pressed={l.done}><Icon name="check" />{c.t(l.done ? "ct.done" : "ct.markDone")}</button></form>
        )}
      </div>
      <div style={{ padding: "var(--sp-2) 0 0 30px" }}>
        {l.kind === "link" && l.url && <p className="small"><a href={l.url} target="_blank" rel="noopener noreferrer nofollow">{l.url}</a></p>}
        {l.refId && (href && l.refTitle ? <p className="small"><Link href={href} className="btn sm">{c.t("ct.openResource")}: {l.refTitle}</Link></p> : <p className="small muted">{c.t("ct.refHidden")}</p>)}
        {l.body && <div className="prose small" dangerouslySetInnerHTML={{ __html: renderMarkdown(l.body) }} />}
      </div>
      {c.staff && (
        <details style={{ paddingLeft: 30 }}>
          <summary className="small" style={{ cursor: "pointer" }}>{c.t("ct.manage")}</summary>
          <div className="stack" style={{ padding: "var(--sp-2) 0" }}>
            <div className="row wrap" style={{ gap: 4 }}>
              {i > 0 && <Tiny action={A.moveItemAction} fields={{ type: "lesson", id: l.id, dir: "up" }} label={c.t("ct.up")} icon="arrow" />}
              {i < total - 1 && <Tiny action={A.moveItemAction} fields={{ type: "lesson", id: l.id, dir: "down" }} label={c.t("ct.down")} icon="chevron" />}
              <Tiny action={A.archiveAction} fields={{ type: "lesson", id: l.id, archive: l.archived ? "0" : "1" }} label={c.t(l.archived ? "ct.restore" : "ct.archive")} icon="layers" />
            </div>
            <VisibilityForms type="lesson" id={l.id} status={l.status} c={c} />
            <ActionForm action={A.updateLessonAction} submit={c.t("common.save")} resetOnOk={false}><Hidden n="id" v={l.id} /><LessonFields l={l} c={c} /></ActionForm>
          </div>
        </details>
      )}
    </li>
  );
}

function Node({ n, i, total, c, num }: { n: TreeNode; i: number; total: number; c: Ctx; num: string }) {
  return (
    <details className="module ct-node" open={c.staff || n.depth === 0} data-testid="module" id={`m-${n.id}`} style={{ opacity: n.archived ? 0.6 : 1 }}>
      <summary>
        <Icon name="chevron" className="icon chev" />
        <span className="ico-tile"><b>{num}</b></span>
        <span className="grow wrap-anywhere ct-title"><span style={{ fontWeight: 650 }}>{n.title}</span> <span className="small muted">· {c.t(`ct.k.${n.kind}`)}{n.estMinutes ? ` · ${n.estMinutes} min` : ""} · {c.t("ct.lessonsCount", { n: n.lessons.length })}</span></span>
        {c.staff && <StatusBadge n={n} c={c} />}
      </summary>
      <div style={{ paddingLeft: n.depth > 0 ? "var(--sp-4)" : 0 }}>
        {(n.description || n.objectives) && (
          <div className="small" style={{ padding: "var(--sp-2) var(--sp-5)" }}>
            {n.description && <p>{n.description}</p>}
            {n.objectives && <p><strong>{c.t("ct.objectives")}:</strong> {n.objectives}</p>}
          </div>
        )}
        {n.lessons.length > 0 && <ul style={{ listStyle: "none", margin: 0, padding: "0 var(--sp-5)" }}>{n.lessons.map((l, li) => <Lesson key={l.id} l={l} i={li} total={n.lessons.length} c={c} />)}</ul>}
        {n.children.map((k, ki) => <Node key={k.id} n={k} i={ki} total={n.children.length} c={c} num={`${num}.${ki + 1}`} />)}
        {c.staff && <NodeTools n={n} i={i} total={total} c={c} />}
      </div>
    </details>
  );
}

function NodeTools({ n, i, total, c }: { n: TreeNode; i: number; total: number; c: Ctx }) {
  const targets = c.flat.filter((x) => x.id !== n.id);
  return (
    <details style={{ padding: "var(--sp-3) var(--sp-5)", borderTop: "1px solid var(--border)" }}>
      <summary className="btn sm"><Icon name="settings" />{c.t("ct.manage")}</summary>
      <div className="stack" style={{ marginTop: "var(--sp-3)" }}>
        <div className="row wrap" style={{ gap: 4 }}>
          {i > 0 && <Tiny action={A.moveItemAction} fields={{ type: "module", id: n.id, dir: "up" }} label={c.t("ct.up")} icon="arrow" />}
          {i < total - 1 && <Tiny action={A.moveItemAction} fields={{ type: "module", id: n.id, dir: "down" }} label={c.t("ct.down")} icon="chevron" />}
          <Tiny action={A.duplicateNodeAction} fields={{ id: n.id }} label={c.t("ct.duplicate")} icon="layers" />
          <Tiny action={A.archiveAction} fields={{ type: "module", id: n.id, archive: n.archived ? "0" : "1" }} label={c.t(n.archived ? "ct.restore" : "ct.archive")} icon="folder" />
        </div>
        <VisibilityForms type="module" id={n.id} status={n.status} c={c} />
        <details><summary className="btn sm"><Icon name="plus" />{c.t("ct.addLesson")}</summary>
          <ActionForm action={A.addLessonAction} submit={c.t("common.create")}><Hidden n="moduleId" v={n.id} /><LessonFields c={c} uid={n.id} /></ActionForm></details>
        <details><summary className="btn sm"><Icon name="plus" />{c.t("ct.newChild")}</summary>
          <ActionForm action={A.createNodeAction} submit={c.t("common.create")}><Hidden n="subjectId" v={c.subjectId} /><Hidden n="parentId" v={n.id} /><NodeFields c={c} uid={n.id} /></ActionForm></details>
        <details><summary className="btn sm"><Icon name="edit" />{c.t("ct.edit")}</summary>
          <ActionForm action={A.updateNodeAction} submit={c.t("common.save")} resetOnOk={false}><Hidden n="id" v={n.id} /><NodeFields c={c} n={n} uid={n.id} /></ActionForm></details>
        <details><summary className="btn sm"><Icon name="arrow" />{c.t("ct.moveTo")}</summary>
          <ActionForm action={A.moveNodeToAction} submit={c.t("ct.move")} className="row wrap"><Hidden n="id" v={n.id} />
            <div className="field grow"><label className="sr-only" htmlFor={`mv-${n.id}`}>{c.t("ct.moveTo")}</label>
              <select id={`mv-${n.id}`} name="parentId" className="input" defaultValue={n.parentId ?? ""}><option value="">{c.t("ct.root")}</option>{targets.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
          </ActionForm></details>
        <details><summary className="btn sm"><Icon name="star" />{c.t("ct.saveTemplate")}</summary>
          <ActionForm action={A.saveTemplateAction} submit={c.t("ct.saveTemplate")} className="row wrap"><Hidden n="id" v={n.id} />
            <div className="field grow"><label className="sr-only" htmlFor={`tp-${n.id}`}>{c.t("ct.templateName")}</label><input id={`tp-${n.id}`} name="name" className="input" required maxLength={120} placeholder={c.t("ct.templateName")} defaultValue={n.title} /></div>
          </ActionForm></details>
      </div>
    </details>
  );
}

function NodeFields({ c, n, uid }: { c: Ctx; n?: TreeNode; uid?: string }) {
  const id = n?.id ?? `new-${uid ?? "root"}`;
  return (
    <>
      <div className="grid-2">
        <div className="field"><label htmlFor={`nt-${id}`}>{c.t("common.title")}</label><input id={`nt-${id}`} name="title" className="input" required maxLength={160} defaultValue={n?.title} /></div>
        <div className="field"><label htmlFor={`nk-${id}`}>{c.t("ct.kind")}</label><select id={`nk-${id}`} name="kind" className="input" defaultValue={n?.kind ?? "unit"}>{KINDS.map((k) => <option key={k} value={k}>{c.t(`ct.k.${k}`)}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor={`nd-${id}`}>{c.t("ct.description")}</label><textarea id={`nd-${id}`} name="description" className="input" rows={2} maxLength={2000} defaultValue={n?.description} /></div>
      <div className="grid-2">
        <div className="field"><label htmlFor={`no-${id}`}>{c.t("ct.objectives")}</label><textarea id={`no-${id}`} name="objectives" className="input" rows={2} maxLength={2000} defaultValue={n?.objectives} /></div>
        <div className="field"><label htmlFor={`ne-${id}`}>{c.t("ct.minutes")}</label><input id={`ne-${id}`} name="estMinutes" type="number" min={1} max={6000} className="input" defaultValue={n?.estMinutes ?? ""} /></div>
      </div>
    </>
  );
}

export function flatten(nodes: TreeNode[], prefix = ""): { id: string; label: string }[] {
  return nodes.flatMap((n) => [{ id: n.id, label: `${prefix}${n.title}` }, ...flatten(n.children, `${prefix}— `)]);
}

export function ContentTreeView({ tree, c, preview, archivedOn }: { tree: Tree; c: Omit<Ctx, "flat" | "staff" | "enrolled">; preview: boolean; archivedOn: boolean }) {
  const staff = tree.staff;
  const ctx: Ctx = { ...c, staff, enrolled: tree.enrolled, flat: flatten(tree.nodes) };
  const { t } = c;
  const pct = tree.progress.total ? Math.round((tree.progress.done / tree.progress.total) * 100) : 0;
  return (
    <div className="stack" style={{ gap: "var(--sp-4)" }}>
      <div className="row between wrap" style={{ gap: "var(--sp-3)" }}>
        <h2 className="section-title" style={{ margin: 0 }}>{t("ct.tree")}</h2>
        <div className="row wrap" style={{ gap: "var(--sp-2)" }}>
          {staff && <Link className="btn sm" href={`${c.base}/conteudos?${archivedOn ? "" : "arq=1"}`}><Icon name="folder" />{t(archivedOn ? "ct.hideArchived" : "ct.showArchived")}</Link>}
          {staff && <Link className="btn sm" href={`${c.base}/conteudos?vista=aluno`}><Icon name="eye" />{t("ct.preview")}</Link>}
          {preview && <Link className="btn sm primary" href={`${c.base}/conteudos`}>{t("ct.exitPreview")}</Link>}
        </div>
      </div>
      {preview && <div className="alert info" role="status">{t("ct.previewNote")}</div>}
      {!staff && tree.progress.total > 0 && (
        <div className="panel"><div className="panel-body stack" style={{ gap: 6 }}>
          <strong>{t("ct.progress")}</strong>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("ct.progress")} style={{ height: 8, background: "var(--sunken)", borderRadius: 99, overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: "var(--accent)" }} /></div>
          <span className="small muted">{t("ct.progressOf", { done: tree.progress.done, total: tree.progress.total })} · {t("ct.progressNote")}</span>
        </div></div>
      )}
      {tree.nodes.length === 0 ? <Empty title={staff ? t("ct.empty.staff") : t("ct.empty.student")} /> : (
        <div className="panel">{tree.nodes.map((n, i) => <Node key={n.id} n={n} i={i} total={tree.nodes.length} c={ctx} num={String(i + 1)} />)}</div>
      )}
      {staff && (
        <div className="grid-2" style={{ alignItems: "start" }}>
          <div className="panel"><div className="panel-body">
            <h3 className="section-title">{t("ct.newUnit")}</h3>
            <ActionForm action={A.createNodeAction} submit={t("common.create")}><Hidden n="subjectId" v={c.subjectId} /><NodeFields c={ctx} /></ActionForm>
          </div></div>
          <div className="panel"><div className="panel-body stack">
            <h3 className="section-title">{t("ct.templates")}</h3>
            <p className="small muted">{t("ct.templateNote")}</p>
            {c.templates.length === 0 ? <p className="small muted">{t("ct.noTemplates")}</p> : c.templates.map((tp) => (
              <div key={tp.id} className="row between wrap" style={{ gap: 8 }}>
                <strong className="wrap-anywhere">{tp.name}</strong>
                <div className="row" style={{ gap: 6 }}>
                  <ActionForm action={A.applyTemplateAction} submit={t("ct.applyTemplate")} submitClass="btn sm" className="row"><Hidden n="subjectId" v={c.subjectId} /><Hidden n="templateId" v={tp.id} /></ActionForm>
                  <Tiny action={A.deleteTemplateAction} fields={{ id: tp.id }} label={t("common.delete")} icon="x" danger />
                </div>
              </div>
            ))}
          </div></div>
        </div>
      )}
    </div>
  );
}
