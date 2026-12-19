import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, requireOrgRole, requireSubject, MANAGER_ROLES, getMembership, type Actor, type SubjectRow } from "../authz";
import { NotFoundError, ValidationError } from "../errors";

const COLORS = ["teal", "blue", "violet", "rose", "amber", "green", "slate"] as const;
const bad = (p: { error: z.ZodError }, def = "") => new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? def));

// ---------- Disciplinas ----------
export async function createPersonalSubject(db: Db, actor: Actor, input: unknown): Promise<SubjectRow> {
  const p = z.object({ name: z.string().trim().min(1).max(120), description: z.string().trim().max(2000).default(""), color: z.enum(COLORS).default("teal") }).safeParse(input);
  if (!p.success) throw bad(p, "name");
  return (await q1<SubjectRow>(db, "insert into subjects(scope, user_id, name, description, color) values ('personal',$1,$2,$3,$4) returning *", [actor.id, p.data.name, p.data.description, p.data.color]))!;
}

export async function createOrgSubject(db: Db, actor: Actor, orgId: string, input: unknown): Promise<SubjectRow> {
  const p = z.object({ name: z.string().trim().min(1).max(120), description: z.string().trim().max(2000).default(""), color: z.enum(COLORS).default("blue"), classGroupId: z.string().uuid(), teacherId: z.string().uuid().nullish() }).safeParse(input);
  if (!p.success) throw bad(p, "name");
  const m = await requireOrgRole(db, actor, orgId, [...MANAGER_ROLES, "teacher"]);
  const g = await q1(db, "select 1 from class_groups where id=$1 and org_id=$2", [p.data.classGroupId, orgId]);
  if (!g) throw new NotFoundError();
  let teacherId = p.data.teacherId ?? null;
  if (m.role === "teacher") {
    // Professor só cria disciplinas em turmas onde leciona, e fica como titular.
    const t = await q1(db, "select 1 from class_group_members where class_group_id=$1 and user_id=$2 and role='teacher'", [p.data.classGroupId, actor.id]);
    if (!t) throw new NotFoundError();
    teacherId = actor.id;
  } else if (teacherId) {
    const tm = await q1<{ role: string }>(db, "select role from memberships where org_id=$1 and user_id=$2 and status='active'", [orgId, teacherId]);
    if (!tm || !["teacher", "coordinator", "org_admin"].includes(tm.role)) throw new ValidationError("role_mismatch", "teacherId");
  }
  const s = await q1<SubjectRow>(db, "insert into subjects(scope, org_id, class_group_id, teacher_id, name, description, color) values ('org',$1,$2,$3,$4,$5,$6) returning *", [orgId, p.data.classGroupId, teacherId, p.data.name, p.data.description, p.data.color]);
  await audit(db, orgId, actor.id, "subject.created", "subject", s!.id);
  return s!;
}

export type SubjectListItem = SubjectRow & { groupName: string | null };

export async function listPersonalSubjects(db: Db, actor: Actor): Promise<SubjectListItem[]> {
  return q<SubjectListItem>(db, "select s.*, null::text as group_name from subjects s where scope='personal' and user_id=$1 and archived_at is null order by name", [actor.id]);
}

/** Disciplinas de turma visíveis ao utilizador numa organização. */
export async function listOrgSubjects(db: Db, actor: Actor, orgId: string): Promise<SubjectListItem[]> {
  const m = await getMembership(db, actor, orgId);
  if (!m) throw new NotFoundError();
  const manager = MANAGER_ROLES.includes(m.role);
  return q<SubjectListItem>(db, `
    select s.*, g.name as group_name from subjects s join class_groups g on g.id=s.class_group_id
    where s.scope='org' and s.org_id=$1 and s.archived_at is null
      and ($2::boolean or s.teacher_id=$3
        or exists (select 1 from class_group_members x where x.class_group_id=s.class_group_id and x.user_id=$3 and (x.role='student' or (x.role='teacher' and s.teacher_id is null))))
    order by g.name, s.name`, [orgId, manager, actor.id]);
}

// ---------- Módulos e lições ----------
export type LessonRow = { id: string; moduleId: string; subjectId: string; title: string; kind: "text" | "link"; body: string; url: string | null; position: number; status: "draft" | "published"; availableFrom: Date | null };
export type ModuleRow = { id: string; subjectId: string; title: string; position: number; status: "draft" | "published"; lessons: LessonRow[] };

export async function listModules(db: Db, actor: Actor, subjectId: string): Promise<ModuleRow[]> {
  const a = await requireSubject(db, actor, subjectId, "view");
  // Estudantes só veem conteúdo publicado e já disponível; o rascunho nunca sai do servidor.
  const staff = a.subject.scope === "personal" || a.canManage;
  const mods = await q<Omit<ModuleRow, "lessons">>(db, `select id, subject_id, title, position, status from modules where subject_id=$1 and ($2::boolean or status='published') order by position, created_at`, [subjectId, staff]);
  const lessons = await q<LessonRow>(db, `select id, module_id, subject_id, title, kind, body, url, position, status, available_from from lessons
    where subject_id=$1 and ($2::boolean or (status='published' and (available_from is null or available_from <= now()))) order by position, created_at`, [subjectId, staff]);
  return mods.map((m) => ({ ...m, lessons: lessons.filter((l) => l.moduleId === m.id) }));
}

export async function createModule(db: Db, actor: Actor, subjectId: string, titleRaw: string) {
  const a = await requireSubject(db, actor, subjectId, "manage");
  const t = z.string().trim().min(1).max(160).safeParse(titleRaw);
  if (!t.success) throw new ValidationError("invalid_input", "title");
  const pos = await q1<{ n: number }>(db, "select coalesce(max(position)+1,0)::int n from modules where subject_id=$1", [subjectId]);
  const status = a.subject.scope === "personal" ? "published" : "draft";
  const m = await q1<{ id: string }>(db, "insert into modules(subject_id, title, position, status) values ($1,$2,$3,$4) returning id", [subjectId, t.data, pos!.n, status]);
  if (a.subject.orgId) await audit(db, a.subject.orgId, actor.id, "module.created", "module", m!.id);
  return m!.id;
}

export async function createLesson(db: Db, actor: Actor, moduleId: string, input: unknown) {
  if (!isUuid(moduleId)) throw new NotFoundError();
  const mod = await q1<{ subjectId: string }>(db, "select subject_id from modules where id=$1", [moduleId]);
  if (!mod) throw new NotFoundError();
  const a = await requireSubject(db, actor, mod.subjectId, "manage");
  const p = z.object({
    title: z.string().trim().min(1).max(160),
    kind: z.enum(["text", "link"]).default("text"),
    body: z.string().max(50000).default(""),
    url: z.string().trim().url().refine((u) => /^https?:\/\//i.test(u)).nullish(),
  }).safeParse(input);
  if (!p.success) throw bad(p, "title");
  if (p.data.kind === "link" && !p.data.url) throw new ValidationError("invalid_input", "url");
  const pos = await q1<{ n: number }>(db, "select coalesce(max(position)+1,0)::int n from lessons where module_id=$1", [moduleId]);
  const status = a.subject.scope === "personal" ? "published" : "draft";
  const l = await q1<{ id: string }>(db, "insert into lessons(module_id, subject_id, title, kind, body, url, position, status) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
    [moduleId, mod.subjectId, p.data.title, p.data.kind, p.data.body, p.data.kind === "link" ? p.data.url : null, pos!.n, status]);
  return l!.id;
}

export async function setPublication(db: Db, actor: Actor, kind: "module" | "lesson", id: string, publish: boolean) {
  if (!isUuid(id)) throw new NotFoundError();
  const table = kind === "module" ? "modules" : "lessons";
  const row = await q1<{ subjectId: string }>(db, `select subject_id from ${table} where id=$1`, [id]);
  if (!row) throw new NotFoundError();
  const a = await requireSubject(db, actor, row.subjectId, "manage");
  await db.query(`update ${table} set status=$2 where id=$1`, [id, publish ? "published" : "draft"]);
  if (a.subject.orgId) await audit(db, a.subject.orgId, actor.id, `${kind}.${publish ? "published" : "unpublished"}`, kind, id);
}

// ---------- Estúdio: notas pessoais ----------
export type DocumentRow = { id: string; userId: string; subjectId: string | null; title: string; content: string; tags: string[]; favorite: boolean; revision: number; createdAt: Date; updatedAt: Date; deletedAt: Date | null };

async function ownDoc(db: Db, actor: Actor, id: string): Promise<DocumentRow> {
  if (!isUuid(id)) throw new NotFoundError();
  // Privacidade: só o dono. Nem professores, nem administradores da escola, nem da plataforma.
  const d = await q1<DocumentRow>(db, "select * from documents where id=$1 and user_id=$2", [id, actor.id]);
  if (!d) throw new NotFoundError();
  return d;
}

async function checkSubjectLink(db: Db, actor: Actor, subjectId: string | null | undefined) {
  if (!subjectId) return null;
  await requireSubject(db, actor, subjectId, "view"); // só pode ligar a disciplinas a que tem acesso
  return subjectId;
}

export async function createDocument(db: Db, actor: Actor, input: { title?: string; content?: string; subjectId?: string | null }): Promise<DocumentRow> {
  const p = z.object({ title: z.string().trim().max(200).default(""), content: z.string().max(500000).default("") }).safeParse(input);
  if (!p.success) throw bad(p, "title");
  const subjectId = await checkSubjectLink(db, actor, input.subjectId);
  return (await q1<DocumentRow>(db, "insert into documents(user_id, subject_id, title, content) values ($1,$2,$3,$4) returning *", [actor.id, subjectId, p.data.title, p.data.content]))!;
}

export async function getDocument(db: Db, actor: Actor, id: string) {
  const d = await ownDoc(db, actor, id);
  return d;
}

/** Guarda com controlo otimista de revisão (evita sobrescrever alterações de outro separador) e histórico. */
export async function saveDocument(db: Db, actor: Actor, id: string, input: { title: string; content: string; baseRevision: number; subjectId?: string | null }): Promise<{ revision: number; updatedAt: Date } | { conflict: true; revision: number }> {
  const d = await ownDoc(db, actor, id);
  const p = z.object({ title: z.string().trim().max(200), content: z.string().max(500000) }).safeParse(input);
  if (!p.success) throw bad(p, "content");
  if (d.deletedAt) throw new NotFoundError();
  if (input.baseRevision !== d.revision) return { conflict: true, revision: d.revision };
  if (p.data.title === d.title && p.data.content === d.content && input.subjectId === undefined) return { revision: d.revision, updatedAt: d.updatedAt };
  const subjectId = input.subjectId === undefined ? d.subjectId : await checkSubjectLink(db, actor, input.subjectId);
  return db.tx(async (t) => {
    const last = await q1<{ createdAt: Date }>(t, "select created_at from document_versions where document_id=$1 order by created_at desc limit 1", [id]);
    if (!last || Date.now() - last.createdAt.getTime() > 5 * 60_000) {
      await t.query("insert into document_versions(document_id, title, content) values ($1,$2,$3)", [id, d.title, d.content]);
      await t.query("delete from document_versions where document_id=$1 and id not in (select id from document_versions where document_id=$1 order by created_at desc limit 30)", [id]);
    }
    const r = await q1<{ revision: number; updatedAt: Date }>(t, "update documents set title=$2, content=$3, subject_id=$4, revision=revision+1, updated_at=now() where id=$1 and revision=$5 returning revision, updated_at", [id, p.data.title, p.data.content, subjectId, input.baseRevision]);
    if (!r) return { conflict: true as const, revision: d.revision };
    return r;
  });
}

export async function listDocuments(db: Db, actor: Actor, opts: { subjectId?: string; trash?: boolean } = {}) {
  return q<Omit<DocumentRow, "content"> & { excerpt: string; subjectName: string | null }>(db,
    `select d.id, d.user_id, d.subject_id, d.title, left(d.content, 160) as excerpt, d.tags, d.favorite, d.revision, d.created_at, d.updated_at, d.deleted_at, s.name as subject_name
     from documents d left join subjects s on s.id=d.subject_id
     where d.user_id=$1 and (($2::boolean and d.deleted_at is not null) or (not $2::boolean and d.deleted_at is null)) and ($3::uuid is null or d.subject_id=$3)
     order by d.favorite desc, d.updated_at desc limit 200`, [actor.id, !!opts.trash, opts.subjectId && isUuid(opts.subjectId) ? opts.subjectId : null]);
}

export async function trashDocument(db: Db, actor: Actor, id: string, trash: boolean) {
  await ownDoc(db, actor, id);
  await db.query("update documents set deleted_at = case when $2 then now() else null end where id=$1 and user_id=$3", [id, trash, actor.id]);
}
export async function toggleFavorite(db: Db, actor: Actor, id: string) {
  await ownDoc(db, actor, id);
  await db.query("update documents set favorite = not favorite where id=$1 and user_id=$2", [id, actor.id]);
}
export async function listVersions(db: Db, actor: Actor, id: string) {
  await ownDoc(db, actor, id);
  return q<{ id: string; title: string; createdAt: Date; size: number }>(db, "select id, title, created_at, char_length(content) as size from document_versions where document_id=$1 order by created_at desc limit 30", [id]);
}
export async function restoreVersion(db: Db, actor: Actor, id: string, versionId: string) {
  const d = await ownDoc(db, actor, id);
  if (!isUuid(versionId)) throw new NotFoundError();
  const v = await q1<{ title: string; content: string }>(db, "select title, content from document_versions where id=$1 and document_id=$2", [versionId, id]);
  if (!v) throw new NotFoundError();
  return saveDocument(db, actor, id, { title: v.title, content: v.content, baseRevision: d.revision });
}

// ---------- Pesquisa universal (respeita autorização) ----------
export type SearchHit = { type: "document" | "subject" | "deck" | "card"; id: string; title: string; snippet: string; href: string };
export async function searchPersonal(db: Db, actor: Actor, queryRaw: string): Promise<SearchHit[]> {
  const term = queryRaw.trim().slice(0, 100);
  if (term.length < 2) return [];
  const like = `%${term.replace(/[%_\\]/g, "\\$&")}%`;
  const docs = await q<{ id: string; title: string; snippet: string }>(db, "select id, title, left(content,140) as snippet from documents where user_id=$1 and deleted_at is null and (title ilike $2 or content ilike $2) order by updated_at desc limit 15", [actor.id, like]);
  const subs = await q<{ id: string; title: string; snippet: string }>(db, "select id, name as title, left(description,140) as snippet from subjects where scope='personal' and user_id=$1 and name ilike $2 limit 10", [actor.id, like]);
  const decks = await q<{ id: string; title: string }>(db, "select id, title from decks where user_id=$1 and deleted_at is null and title ilike $2 limit 10", [actor.id, like]);
  const cards = await q<{ id: string; deckId: string; title: string }>(db, "select c.id, c.deck_id, c.front as title from cards c join decks d on d.id=c.deck_id where c.user_id=$1 and d.deleted_at is null and (c.front ilike $2 or c.back ilike $2) limit 10", [actor.id, like]);
  return [
    ...subs.map((s) => ({ type: "subject" as const, id: s.id, title: s.title, snippet: s.snippet, href: `/app/disciplinas/${s.id}` })),
    ...docs.map((d) => ({ type: "document" as const, id: d.id, title: d.title || "—", snippet: d.snippet, href: `/app/estudio/${d.id}` })),
    ...decks.map((d) => ({ type: "deck" as const, id: d.id, title: d.title, snippet: "", href: `/app/estudar/${d.id}` })),
    ...cards.map((c) => ({ type: "card" as const, id: c.id, title: c.title, snippet: "", href: `/app/estudar/${c.deckId}` })),
  ];
}
