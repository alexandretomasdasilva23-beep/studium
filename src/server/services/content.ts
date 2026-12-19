import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, requireSubject, type Actor } from "../authz";
import { NotFoundError, ValidationError, ForbiddenError } from "../errors";

/**
 * V5 · Conteúdos da sala: árvore de unidades/temas com lições e recursos.
 * Regras: o rascunho, o agendado por abrir e o arquivado NUNCA saem do servidor para um aluno;
 * a pré-visualização usa exatamente o mesmo filtro (sem utilizador artificial); o progresso
 * é sempre uma ação explícita do aluno.
 */
export const MAX_DEPTH = 4;
export const NODE_KINDS = ["unit", "chapter", "topic", "week"] as const;
export const LESSON_KINDS = ["text", "link", "file", "board", "assignment", "quiz"] as const;
type Mode = "draft" | "published" | "scheduled";
const bad = (p: { error: z.ZodError }, def = "") => new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? def));

export type LessonNode = {
  id: string; moduleId: string; title: string; kind: (typeof LESSON_KINDS)[number]; body: string; url: string | null; refId: string | null;
  refTitle: string | null; position: number; status: Mode; publishAt: Date | null; archived: boolean; estMinutes: number | null;
  required: boolean; completion: "manual" | "none"; done: boolean; doneCount: number; visible: boolean;
};
export type TreeNode = {
  id: string; parentId: string | null; title: string; kind: (typeof NODE_KINDS)[number]; description: string; objectives: string; estMinutes: number | null;
  position: number; status: Mode; publishAt: Date | null; archived: boolean; visible: boolean; depth: number;
  lessons: LessonNode[]; children: TreeNode[];
};
export type ContentTree = { nodes: TreeNode[]; staff: boolean; preview: boolean; enrolled: number; progress: { done: number; total: number } };

type ModRow = Omit<TreeNode, "lessons" | "children" | "archived" | "visible" | "depth"> & { archivedAt: Date | null; visibleNow: boolean };
type LesRow = Omit<LessonNode, "archived" | "done" | "doneCount" | "visible" | "refTitle"> & { archivedAt: Date | null; visibleNow: boolean };

const VIS_MOD = `(status='published' or (status='scheduled' and publish_at <= now()))`;
const VIS_LES = `((status='published' and (available_from is null or available_from <= now())) or (status='scheduled' and publish_at <= now()))`;

/** Título do recurso ligado, só se o aluno o puder ver (nunca revela rascunhos). */
async function refTitles(db: Db, subjectId: string, staff: boolean, rows: LesRow[]) {
  const out = new Map<string, string | null>();
  const ids = (k: string) => [...new Set(rows.filter((l) => l.kind === k && l.refId).map((l) => l.refId!))];
  const run = async (kind: string, sql: string) => {
    const list = ids(kind); if (!list.length) return;
    for (const r of await q<{ id: string; t: string }>(db, sql, [subjectId, list, staff])) out.set(r.id, r.t);
  };
  await run("file", "select id, name as t from files where subject_id=$1 and id = any($2::uuid[]) and deleted_at is null");
  await run("assignment", "select id, title as t from assignments where subject_id=$1 and id = any($2::uuid[]) and ($3::boolean or status='published')");
  await run("quiz", "select id, title as t from quizzes where subject_id=$1 and id = any($2::uuid[]) and ($3::boolean or status='published')");
  await run("board", `select id, name as t from boards where subject_id=$1 and id = any($2::uuid[]) and deleted_at is null and archived_at is null
    and ($3::boolean or coalesce(settings->>'studentAccess','none') in ('viewer','commenter','editor'))`);
  return out;
}

export async function getContentTree(db: Db, actor: Actor, subjectId: string, opts: { preview?: boolean; archived?: boolean } = {}): Promise<ContentTree> {
  const a = await requireSubject(db, actor, subjectId, "view");
  const isStaff = a.subject.scope === "personal" || a.canManage;
  const staff = isStaff && !opts.preview;
  const mods = await q<ModRow>(db, `select id, parent_id, title, kind, description, objectives, est_minutes, position, status, publish_at, archived_at,
      ${VIS_MOD} as visible_now from modules where subject_id=$1 order by position, created_at`, [subjectId]);
  const les = await q<LesRow>(db, `select id, module_id, title, kind, body, url, ref_id, position, status, publish_at, archived_at, est_minutes, required, completion,
      ${VIS_LES} as visible_now from lessons where subject_id=$1 order by position, created_at`, [subjectId]);
  const titles = await refTitles(db, subjectId, staff, les);
  const mine = new Set((await q<{ lessonId: string }>(db, "select lesson_id from lesson_progress where user_id=$1 and lesson_id = any($2::uuid[])", [actor.id, les.map((l) => l.id)])).map((r) => r.lessonId));
  const counts = new Map<string, number>();
  let enrolled = 0;
  if (staff && a.subject.classGroupId) {
    enrolled = (await q1<{ n: number }>(db, "select count(*)::int n from class_group_members where class_group_id=$1 and role='student'", [a.subject.classGroupId]))?.n ?? 0;
    for (const r of await q<{ lessonId: string; n: number }>(db, `select p.lesson_id, count(*)::int n from lesson_progress p
        join class_group_members m on m.user_id=p.user_id and m.class_group_id=$2 and m.role='student'
        where p.lesson_id = any($1::uuid[]) group by p.lesson_id`, [les.map((l) => l.id), a.subject.classGroupId])) counts.set(r.lessonId, r.n);
  }
  const showArchived = staff && !!opts.archived;
  const byParent = new Map<string | null, ModRow[]>();
  for (const m of mods) { const k = m.parentId; (byParent.get(k) ?? byParent.set(k, []).get(k)!).push(m); }
  let done = 0, total = 0;
  const build = (m: ModRow, depth: number, parentOk: boolean): TreeNode | null => {
    const archived = m.archivedAt !== null;
    const visible = m.visibleNow && !archived && parentOk;
    if (!staff && !visible) return null;
    if (archived && !showArchived) return null;
    const lessons: LessonNode[] = [];
    for (const l of les.filter((x) => x.moduleId === m.id)) {
      const lArchived = l.archivedAt !== null;
      const lVisible = l.visibleNow && !lArchived && visible;
      if (!staff && !lVisible) continue;
      if (lArchived && !showArchived) continue;
      const isDone = mine.has(l.id);
      if (!staff && lVisible && l.required && l.completion === "manual") { total++; if (isDone) done++; }
      lessons.push({ id: l.id, moduleId: l.moduleId, title: l.title, kind: l.kind, body: l.body, url: l.url, refId: l.refId, refTitle: l.refId ? titles.get(l.refId) ?? null : null,
        position: l.position, status: l.status, publishAt: l.publishAt, archived: lArchived, estMinutes: l.estMinutes, required: l.required, completion: l.completion,
        done: isDone, doneCount: counts.get(l.id) ?? 0, visible: lVisible });
    }
    const children = (byParent.get(m.id) ?? []).map((c) => build(c, depth + 1, visible)).filter((x): x is TreeNode => x !== null);
    return { id: m.id, parentId: m.parentId, title: m.title, kind: m.kind, description: m.description, objectives: m.objectives, estMinutes: m.estMinutes, position: m.position,
      status: m.status, publishAt: m.publishAt, archived, visible, depth, lessons, children };
  };
  const nodes = (byParent.get(null) ?? []).map((m) => build(m, 0, true)).filter((x): x is TreeNode => x !== null);
  return { nodes, staff, preview: !!opts.preview && isStaff, enrolled, progress: { done, total } };
}

// ---------- ajudas ----------
async function nodeRow(db: Db, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const m = await q1<{ id: string; subjectId: string; parentId: string | null; position: number; archivedAt: Date | null }>(db, "select id, subject_id, parent_id, position, archived_at from modules where id=$1", [id]);
  if (!m) throw new NotFoundError();
  return m;
}
async function lessonRow(db: Db, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const l = await q1<{ id: string; subjectId: string; moduleId: string; position: number }>(db, "select id, subject_id, module_id, position from lessons where id=$1", [id]);
  if (!l) throw new NotFoundError();
  return l;
}
async function depthOf(db: Db, id: string | null): Promise<number> {
  let d = 0, cur = id;
  while (cur && d < 20) { const r = await q1<{ parentId: string | null }>(db, "select parent_id from modules where id=$1", [cur]); if (!r) break; d++; cur = r.parentId; }
  return d;
}
async function subtreeHeight(db: Db, id: string): Promise<number> {
  const kids = await q<{ id: string }>(db, "select id from modules where parent_id=$1", [id]);
  let h = 1; for (const k of kids) h = Math.max(h, 1 + (await subtreeHeight(db, k.id))); return h;
}
async function isDescendant(db: Db, id: string, maybeAncestor: string): Promise<boolean> {
  let cur: string | null = id, n = 0;
  while (cur && n++ < 20) { if (cur === maybeAncestor) return true; cur = (await q1<{ parentId: string | null }>(db, "select parent_id from modules where id=$1", [cur]))?.parentId ?? null; }
  return false;
}
async function log(db: Db, a: Awaited<ReturnType<typeof requireSubject>>, actor: Actor, action: string, type: string, id: string) { if (a.subject.orgId) await audit(db, a.subject.orgId, actor.id, action, type, id); }
const nextPos = async (db: Db, table: "modules" | "lessons", col: string, id: string | null) =>
  (await q1<{ n: number }>(db, `select coalesce(max(position)+1,0)::int n from ${table} where ${col} ${id ? "= $1" : "is null"}`, id ? [id] : []))!.n;

const NodeInput = z.object({
  title: z.string().trim().min(1).max(160), kind: z.enum(NODE_KINDS).default("unit"),
  description: z.string().trim().max(2000).default(""), objectives: z.string().trim().max(2000).default(""),
  estMinutes: z.coerce.number().int().min(1).max(6000).nullish().transform((v) => v ?? null),
});

export async function createNode(db: Db, actor: Actor, subjectId: string, parentId: string | null, input: unknown) {
  const a = await requireSubject(db, actor, subjectId, "manage");
  const p = NodeInput.safeParse(input); if (!p.success) throw bad(p, "title");
  if (parentId) {
    const par = await nodeRow(db, parentId);
    if (par.subjectId !== subjectId) throw new NotFoundError();
    if ((await depthOf(db, parentId)) >= MAX_DEPTH) throw new ValidationError("invalid_input", "depth");
  }
  const status: Mode = a.subject.scope === "personal" ? "published" : "draft";
  const n = await q1<{ id: string }>(db, `insert into modules(subject_id, parent_id, title, kind, description, objectives, est_minutes, position, status)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`, [subjectId, parentId, p.data.title, p.data.kind, p.data.description, p.data.objectives, p.data.estMinutes, await nextPos(db, "modules", "parent_id", parentId), status]);
  await log(db, a, actor, "module.created", "module", n!.id);
  return n!.id;
}

export async function updateNode(db: Db, actor: Actor, id: string, input: unknown) {
  const m = await nodeRow(db, id); const a = await requireSubject(db, actor, m.subjectId, "manage");
  const p = NodeInput.safeParse(input); if (!p.success) throw bad(p, "title");
  await db.query("update modules set title=$2, kind=$3, description=$4, objectives=$5, est_minutes=$6 where id=$1", [id, p.data.title, p.data.kind, p.data.description, p.data.objectives, p.data.estMinutes]);
  await log(db, a, actor, "module.updated", "module", id);
}

const LessonInput = z.object({
  title: z.string().trim().min(1).max(160), kind: z.enum(LESSON_KINDS).default("text"),
  body: z.string().max(50000).default(""),
  url: z.string().trim().url().refine((u) => /^https?:\/\//i.test(u)).nullish().transform((v) => v ?? null),
  refId: z.string().uuid().nullish().transform((v) => v ?? null),
  estMinutes: z.coerce.number().int().min(1).max(6000).nullish().transform((v) => v ?? null),
  required: z.boolean().default(true), completion: z.enum(["manual", "none"]).default("manual"),
});

/** Um recurso ligado tem de pertencer à MESMA sala (impede ligar conteúdo de outra turma/escola). */
async function checkRef(db: Db, subjectId: string, kind: string, refId: string | null) {
  if (kind === "link") return;
  if (kind === "text") return;
  if (!refId) throw new ValidationError("invalid_input", "ref");
  const sql: Record<string, string> = {
    file: "select 1 x from files where id=$1 and subject_id=$2 and deleted_at is null",
    assignment: "select 1 x from assignments where id=$1 and subject_id=$2",
    quiz: "select 1 x from quizzes where id=$1 and subject_id=$2",
    board: "select 1 x from boards where id=$1 and subject_id=$2 and deleted_at is null",
  };
  if (!(await q1(db, sql[kind]!, [refId, subjectId]))) throw new ValidationError("invalid_input", "ref");
}

export async function addLesson(db: Db, actor: Actor, moduleId: string, input: unknown) {
  const m = await nodeRow(db, moduleId); const a = await requireSubject(db, actor, m.subjectId, "manage");
  const p = LessonInput.safeParse(input); if (!p.success) throw bad(p, "title");
  if (p.data.kind === "link" && !p.data.url) throw new ValidationError("invalid_input", "url");
  await checkRef(db, m.subjectId, p.data.kind, p.data.refId);
  const status: Mode = a.subject.scope === "personal" ? "published" : "draft";
  const l = await q1<{ id: string }>(db, `insert into lessons(module_id, subject_id, title, kind, body, url, ref_id, est_minutes, required, completion, position, status)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`, [moduleId, m.subjectId, p.data.title, p.data.kind, p.data.body, p.data.kind === "link" ? p.data.url : null,
    ["file", "board", "assignment", "quiz"].includes(p.data.kind) ? p.data.refId : null, p.data.estMinutes, p.data.required, p.data.completion, await nextPos(db, "lessons", "module_id", moduleId), status]);
  await log(db, a, actor, "lesson.created", "lesson", l!.id);
  return l!.id;
}

export async function updateLesson(db: Db, actor: Actor, id: string, input: unknown) {
  const l = await lessonRow(db, id); const a = await requireSubject(db, actor, l.subjectId, "manage");
  const p = LessonInput.safeParse(input); if (!p.success) throw bad(p, "title");
  if (p.data.kind === "link" && !p.data.url) throw new ValidationError("invalid_input", "url");
  await checkRef(db, l.subjectId, p.data.kind, p.data.refId);
  await db.query(`update lessons set title=$2, kind=$3, body=$4, url=$5, ref_id=$6, est_minutes=$7, required=$8, completion=$9 where id=$1`,
    [id, p.data.title, p.data.kind, p.data.body, p.data.kind === "link" ? p.data.url : null, ["file", "board", "assignment", "quiz"].includes(p.data.kind) ? p.data.refId : null, p.data.estMinutes, p.data.required, p.data.completion]);
  await log(db, a, actor, "lesson.updated", "lesson", id);
}

/** Rascunho / publicado / agendado. Agendar exige uma data futura; a abertura é calculada pelo servidor (sem job). */
export async function setVisibility(db: Db, actor: Actor, type: "module" | "lesson", id: string, mode: Mode, publishAt?: Date | null) {
  const row = type === "module" ? await nodeRow(db, id) : await lessonRow(db, id);
  const a = await requireSubject(db, actor, row.subjectId, "manage");
  if (!["draft", "published", "scheduled"].includes(mode)) throw new ValidationError("invalid_input", "mode");
  if (mode === "scheduled" && (!publishAt || Number.isNaN(publishAt.getTime()) || publishAt.getTime() <= Date.now())) throw new ValidationError("invalid_input", "publishAt");
  const t = type === "module" ? "modules" : "lessons";
  await db.query(`update ${t} set status=$2, publish_at=$3 where id=$1`, [id, mode, mode === "scheduled" ? publishAt : null]);
  await log(db, a, actor, `${type}.${mode}`, type, id);
}

export async function setArchived(db: Db, actor: Actor, type: "module" | "lesson", id: string, archived: boolean) {
  const row = type === "module" ? await nodeRow(db, id) : await lessonRow(db, id);
  const a = await requireSubject(db, actor, row.subjectId, "manage");
  await db.query(`update ${type === "module" ? "modules" : "lessons"} set archived_at=${archived ? "now()" : "null"} where id=$1`, [id]);
  await log(db, a, actor, `${type}.${archived ? "archived" : "restored"}`, type, id); // o progresso dos alunos fica intacto
}

/** Reordenar com botões (acessível por teclado): troca com o vizinho e normaliza posições. */
export async function moveItem(db: Db, actor: Actor, type: "module" | "lesson", id: string, dir: "up" | "down") {
  const row = type === "module" ? await nodeRow(db, id) : await lessonRow(db, id);
  const a = await requireSubject(db, actor, row.subjectId, "manage");
  const t = type === "module" ? "modules" : "lessons";
  const scope = type === "module" ? ((row as { parentId: string | null }).parentId ? "parent_id=$2" : "parent_id is null") : "module_id=$2";
  const sid = type === "module" ? row.subjectId : null;
  const args = type === "module" ? ((row as { parentId: string | null }).parentId ? [row.subjectId, (row as { parentId: string }).parentId] : [row.subjectId]) : [row.subjectId, (row as { moduleId: string }).moduleId];
  void sid;
  const sibs = await q<{ id: string }>(db, `select id from ${t} where subject_id=$1 and ${scope} order by position, created_at, id`, args);
  const i = sibs.findIndex((s) => s.id === id); const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= sibs.length) return;
  const ids = sibs.map((s) => s.id); [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  for (let k = 0; k < ids.length; k++) await db.query(`update ${t} set position=$2 where id=$1`, [ids[k], k]);
  await log(db, a, actor, `${type}.moved`, type, id);
}

/** Mover um tema para outro pai da MESMA sala (nunca cria ciclos, limita a profundidade, não toca em resultados). */
export async function moveNodeTo(db: Db, actor: Actor, id: string, newParentId: string | null) {
  const m = await nodeRow(db, id); const a = await requireSubject(db, actor, m.subjectId, "manage");
  if (newParentId) {
    const par = await nodeRow(db, newParentId);
    if (par.subjectId !== m.subjectId) throw new NotFoundError();
    if (await isDescendant(db, newParentId, id)) throw new ValidationError("invalid_input", "cycle");
    if ((await depthOf(db, newParentId)) + (await subtreeHeight(db, id)) > MAX_DEPTH) throw new ValidationError("invalid_input", "depth");
  }
  await db.query("update modules set parent_id=$2, position=$3 where id=$1", [id, newParentId, await nextPos(db, "modules", "parent_id", newParentId)]);
  await log(db, a, actor, "module.reparented", "module", id);
}

/** Cópia profunda em rascunho: estrutura, texto e ligações da mesma sala. Sem progresso, notas ou comentários. */
export async function duplicateNode(db: Db, actor: Actor, id: string): Promise<string> {
  const m = await nodeRow(db, id); const a = await requireSubject(db, actor, m.subjectId, "manage");
  if (m.parentId && (await depthOf(db, m.parentId)) + (await subtreeHeight(db, id)) > MAX_DEPTH) throw new ValidationError("invalid_input", "depth");
  const copy = async (srcId: string, parentId: string | null, top: boolean): Promise<string> => {
    const s = (await q1<{ title: string; kind: string; description: string; objectives: string; estMinutes: number | null }>(db, "select title, kind, description, objectives, est_minutes from modules where id=$1", [srcId]))!;
    const n = await q1<{ id: string }>(db, `insert into modules(subject_id, parent_id, title, kind, description, objectives, est_minutes, position, status)
      values ($1,$2,$3,$4,$5,$6,$7,$8,'draft') returning id`, [m.subjectId, parentId, top ? `${s.title} (cópia)`.slice(0, 160) : s.title, s.kind, s.description, s.objectives, s.estMinutes, await nextPos(db, "modules", "parent_id", parentId)]);
    for (const l of await q<{ title: string; kind: string; body: string; url: string | null; refId: string | null; estMinutes: number | null; required: boolean; completion: string; position: number }>(db,
      "select title, kind, body, url, ref_id, est_minutes, required, completion, position from lessons where module_id=$1 and archived_at is null order by position", [srcId]))
      await db.query(`insert into lessons(module_id, subject_id, title, kind, body, url, ref_id, est_minutes, required, completion, position, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'draft')`,
        [n!.id, m.subjectId, l.title, l.kind, l.body, l.url, l.refId, l.estMinutes, l.required, l.completion, l.position]);
    for (const c of await q<{ id: string }>(db, "select id from modules where parent_id=$1 and archived_at is null order by position", [srcId])) await copy(c.id, n!.id, false);
    return n!.id;
  };
  const nid = await copy(id, m.parentId, true);
  await log(db, a, actor, "module.duplicated", "module", nid);
  return nid;
}

// ---------- progresso do aluno ----------
export async function setLessonDone(db: Db, actor: Actor, lessonId: string, done: boolean) {
  const l = await lessonRow(db, lessonId);
  const a = await requireSubject(db, actor, l.subjectId, "view");
  if (a.canManage && a.subject.scope === "org") throw new ForbiddenError(); // docentes não "concluem" lições da sala
  const vis = await q1<{ ok: boolean }>(db, `select (l.archived_at is null and m.archived_at is null and l.completion='manual' and ((l.status='published' and (l.available_from is null or l.available_from<=now())) or (l.status='scheduled' and l.publish_at<=now()))) as ok
    from lessons l join modules m on m.id=l.module_id where l.id=$1`, [lessonId]);
  if (!vis?.ok && a.subject.scope === "org") throw new NotFoundError();
  if (done) await db.query("insert into lesson_progress(lesson_id, user_id) values ($1,$2) on conflict do nothing", [lessonId, actor.id]);
  else await db.query("delete from lesson_progress where lesson_id=$1 and user_id=$2", [lessonId, actor.id]);
}

// ---------- modelos ----------
type TplNode = { title: string; kind: string; description: string; objectives: string; estMinutes: number | null; lessons: { title: string; kind: "text" | "link"; body: string; url: string | null; estMinutes: number | null; required: boolean; completion: string }[]; children: TplNode[] };

export async function saveTemplate(db: Db, actor: Actor, nodeId: string, nameRaw: string): Promise<{ id: string; skipped: number }> {
  const m = await nodeRow(db, nodeId); const a = await requireSubject(db, actor, m.subjectId, "manage");
  const name = z.string().trim().min(1).max(120).safeParse(nameRaw); if (!name.success) throw new ValidationError("invalid_input", "name");
  let skipped = 0;
  const walk = async (id: string): Promise<TplNode> => {
    const s = (await q1<{ title: string; kind: string; description: string; objectives: string; estMinutes: number | null }>(db, "select title, kind, description, objectives, est_minutes from modules where id=$1", [id]))!;
    const ls = await q<{ title: string; kind: string; body: string; url: string | null; estMinutes: number | null; required: boolean; completion: string }>(db, "select title, kind, body, url, est_minutes, required, completion from lessons where module_id=$1 and archived_at is null order by position", [id]);
    const keep = ls.filter((l) => l.kind === "text" || l.kind === "link"); skipped += ls.length - keep.length;
    const kids = await q<{ id: string }>(db, "select id from modules where parent_id=$1 and archived_at is null order by position", [id]);
    return { ...s, lessons: keep as TplNode["lessons"], children: await Promise.all(kids.map((k) => walk(k.id))) };
  };
  const tree = await walk(nodeId);
  const t = await q1<{ id: string }>(db, "insert into content_templates(owner_id, org_id, name, tree) values ($1,$2,$3,$4::jsonb) returning id", [actor.id, a.subject.orgId, name.data, JSON.stringify(tree)]);
  await log(db, a, actor, "template.saved", "template", t!.id);
  return { id: t!.id, skipped };
}

export async function listTemplates(db: Db, actor: Actor) {
  return q<{ id: string; name: string; createdAt: Date }>(db, "select id, name, created_at from content_templates where owner_id=$1 order by created_at desc", [actor.id]); // só do próprio autor
}

export async function deleteTemplate(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  await db.query("delete from content_templates where id=$1 and owner_id=$2", [id, actor.id]);
}

/** Aplica um modelo como cópia independente em rascunho. Valida de novo o conteúdo guardado. */
export async function applyTemplate(db: Db, actor: Actor, subjectId: string, templateId: string, parentId: string | null = null): Promise<string> {
  const a = await requireSubject(db, actor, subjectId, "manage");
  if (!isUuid(templateId)) throw new NotFoundError();
  const tpl = await q1<{ tree: TplNode }>(db, "select tree from content_templates where id=$1 and owner_id=$2", [templateId, actor.id]);
  if (!tpl) throw new NotFoundError();
  const height = (n: TplNode): number => 1 + Math.max(0, ...n.children.map(height));
  if ((parentId ? await depthOf(db, parentId) : 0) + height(tpl.tree) > MAX_DEPTH) throw new ValidationError("invalid_input", "depth");
  if (parentId && (await nodeRow(db, parentId)).subjectId !== subjectId) throw new NotFoundError();
  const status: Mode = a.subject.scope === "personal" ? "published" : "draft";
  const put = async (n: TplNode, parent: string | null): Promise<string> => {
    const p = NodeInput.safeParse({ title: n.title, kind: n.kind, description: n.description, objectives: n.objectives, estMinutes: n.estMinutes });
    if (!p.success) throw bad(p, "title");
    const row = await q1<{ id: string }>(db, `insert into modules(subject_id, parent_id, title, kind, description, objectives, est_minutes, position, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [subjectId, parent, p.data.title, p.data.kind, p.data.description, p.data.objectives, p.data.estMinutes, await nextPos(db, "modules", "parent_id", parent), status]);
    let pos = 0;
    for (const l of n.lessons) {
      const lp = LessonInput.safeParse({ ...l, kind: l.kind === "link" ? "link" : "text", completion: l.completion === "none" ? "none" : "manual" });
      if (!lp.success || (lp.data.kind === "link" && !lp.data.url)) continue;
      await db.query(`insert into lessons(module_id, subject_id, title, kind, body, url, est_minutes, required, completion, position, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [row!.id, subjectId, lp.data.title, lp.data.kind, lp.data.body, lp.data.kind === "link" ? lp.data.url : null, lp.data.estMinutes, lp.data.required, lp.data.completion, pos++, status]);
    }
    for (const c of n.children) await put(c, row!.id);
    return row!.id;
  };
  const id = await put(tpl.tree, parentId);
  await log(db, a, actor, "template.applied", "module", id);
  return id;
}
