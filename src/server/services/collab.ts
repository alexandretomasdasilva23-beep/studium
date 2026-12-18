import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, requireSubject, type Actor, type SubjectAccess } from "../authz";
import { ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "../errors";
import { groupStudentIds, notify } from "./notifications";

async function orgSubject(db: Db, actor: Actor, id: string, need: "view" | "manage") {
  if (!isUuid(id)) throw new NotFoundError();
  const a = await requireSubject(db, actor, id, need);
  if (a.subject.scope !== "org") throw new NotFoundError(); // colaboração só existe em turmas
  return a;
}
const slugOf = async (db: Db, orgId: string) => (await q1<{ slug: string }>(db, "select slug from organizations where id=$1", [orgId]))!.slug;
const bad = (e: z.ZodError) => new ValidationError("invalid_input", String(e.issues[0]?.path[0] ?? ""));

/* ───────── Mensagens e avisos ───────── */
export type Message = { id: string; authorId: string | null; authorName: string; kind: "message" | "announcement"; body: string; createdAt: Date; deleted: boolean; canDelete: boolean };

export async function listMessages(db: Db, actor: Actor, subjectId: string, limit = 100): Promise<{ messages: Message[]; locked: boolean; canPost: boolean; canModerate: boolean }> {
  const access = await orgSubject(db, actor, subjectId, "view");
  const rows = await q<Omit<Message, "canDelete" | "deleted"> & { deletedAt: Date | null }>(db, `
    select m.id, m.author_id, coalesce(u.name,'—') author_name, m.kind, m.body, m.created_at, m.deleted_at
    from messages m left join users u on u.id=m.author_id where m.subject_id=$1 order by m.created_at desc limit $2`, [subjectId, limit]);
  const locked = !!(await q1<{ chatLocked: boolean }>(db, "select chat_locked from subjects where id=$1", [subjectId]))?.chatLocked;
  const messages = rows.reverse().map((r) => ({ id: r.id, authorId: r.authorId, authorName: r.authorName, kind: r.kind, createdAt: r.createdAt,
    deleted: !!r.deletedAt, body: r.deletedAt ? "" : r.body, canDelete: !r.deletedAt && (access.canManage || r.authorId === actor.id) }));
  return { messages, locked, canPost: access.canManage || !locked, canModerate: access.canManage };
}

export async function postMessage(db: Db, actor: Actor, subjectId: string, bodyRaw: string, kind: "message" | "announcement" = "message"): Promise<string> {
  const access = await orgSubject(db, actor, subjectId, "view");
  const body = z.string().trim().min(1).max(4000).safeParse(bodyRaw);
  if (!body.success) throw bad(body.error);
  if (kind === "announcement" && !access.canManage) throw new ForbiddenError();
  const locked = (await q1<{ chatLocked: boolean }>(db, "select chat_locked from subjects where id=$1", [subjectId]))!.chatLocked;
  if (locked && !access.canManage) throw new ForbiddenError();
  const recent = (await q1<{ n: number }>(db, "select count(*)::int n from messages where author_id=$1 and created_at > now() - interval '1 minute'", [actor.id]))!.n;
  if (recent >= 20) throw new RateLimitError(60); // anti-spam
  const r = await q1<{ id: string }>(db, "insert into messages(subject_id, org_id, author_id, kind, body) values ($1,$2,$3,$4,$5) returning id", [subjectId, access.subject.orgId, actor.id, kind, body.data]);
  if (kind === "announcement") {
    const slug = await slugOf(db, access.subject.orgId!);
    for (const sid of await groupStudentIds(db, access.subject.classGroupId!)) await notify(db, sid, access.subject.orgId, "announcement", `${access.subject.name}: ${body.data.slice(0, 80)}`, `/o/${slug}/disciplinas/${subjectId}/mensagens`, `ann:${r!.id}`);
    await audit(db, access.subject.orgId, actor.id, "message.announcement", "message", r!.id);
  }
  return r!.id;
}

/** Autor apaga a própria mensagem; docente/gestão modera qualquer uma (apagamento lógico + auditoria). */
export async function deleteMessage(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const m = await q1<{ subjectId: string; orgId: string; authorId: string | null }>(db, "select subject_id, org_id, author_id from messages where id=$1 and deleted_at is null", [id]);
  if (!m) throw new NotFoundError();
  const access = await orgSubject(db, actor, m.subjectId, "view");
  if (!access.canManage && m.authorId !== actor.id) throw new ForbiddenError();
  await db.query("update messages set deleted_at=now(), deleted_by=$2 where id=$1", [id, actor.id]);
  if (m.authorId !== actor.id) await audit(db, m.orgId, actor.id, "message.moderated", "message", id);
}

export async function reportMessage(db: Db, actor: Actor, id: string, reason: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const m = await q1<{ subjectId: string; orgId: string }>(db, "select subject_id, org_id from messages where id=$1 and deleted_at is null", [id]);
  if (!m) throw new NotFoundError();
  await orgSubject(db, actor, m.subjectId, "view");
  await db.query("insert into message_reports(message_id, reporter_id, reason) values ($1,$2,$3) on conflict do nothing", [id, actor.id, reason.trim().slice(0, 300)]);
  await audit(db, m.orgId, actor.id, "message.reported", "message", id);
}
export async function listReports(db: Db, actor: Actor, subjectId: string) {
  await orgSubject(db, actor, subjectId, "manage");
  return q<{ messageId: string; body: string; authorName: string; reports: number }>(db, `
    select m.id message_id, m.body, coalesce(u.name,'—') author_name, count(r.*)::int reports from message_reports r
    join messages m on m.id=r.message_id left join users u on u.id=m.author_id where m.subject_id=$1 and m.deleted_at is null group by m.id, u.name order by max(r.created_at) desc`, [subjectId]);
}
export async function setChatLocked(db: Db, actor: Actor, subjectId: string, locked: boolean) {
  const access = await orgSubject(db, actor, subjectId, "manage");
  await db.query("update subjects set chat_locked=$2 where id=$1", [subjectId, locked]);
  await audit(db, access.subject.orgId, actor.id, locked ? "chat.locked" : "chat.unlocked", "subject", subjectId);
}

/* ───────── Ficheiros ───────── */
export type FileRow = { id: string; name: string; mime: string; sizeBytes: number; createdAt: Date; uploaderName: string };
export async function listFiles(db: Db, actor: Actor, subjectId: string): Promise<{ files: FileRow[]; canUpload: boolean }> {
  const access = await orgSubject(db, actor, subjectId, "view");
  const files = await q<FileRow>(db, "select f.id, f.name, f.mime, f.size_bytes, f.created_at, coalesce(u.name,'—') uploader_name from files f left join users u on u.id=f.uploader_id where f.subject_id=$1 and f.deleted_at is null order by f.created_at desc", [subjectId]);
  return { files, canUpload: access.canManage };
}
export async function addFile(db: Db, actor: Actor, subjectId: string, f: { name: string; mime: string; sizeBytes: number; sha256: string; storageKey: string }): Promise<string> {
  const access = await orgSubject(db, actor, subjectId, "manage");
  const r = await q1<{ id: string }>(db, "insert into files(subject_id, org_id, uploader_id, name, mime, size_bytes, sha256, storage_key) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id", [subjectId, access.subject.orgId, actor.id, f.name, f.mime, f.sizeBytes, f.sha256, f.storageKey]);
  await audit(db, access.subject.orgId, actor.id, "file.uploaded", "file", r!.id, { name: f.name });
  return r!.id;
}
/** Autoriza o download: o ficheiro só é acessível a quem vê a disciplina. */
export async function fileForDownload(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const f = await q1<{ subjectId: string; name: string; mime: string; storageKey: string }>(db, "select subject_id, name, mime, storage_key from files where id=$1 and deleted_at is null", [id]);
  if (!f) throw new NotFoundError();
  await orgSubject(db, actor, f.subjectId, "view");
  return f;
}
export async function deleteFile(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const f = await q1<{ subjectId: string; orgId: string }>(db, "select subject_id, org_id from files where id=$1 and deleted_at is null", [id]);
  if (!f) throw new NotFoundError();
  await orgSubject(db, actor, f.subjectId, "manage");
  await db.query("update files set deleted_at=now() where id=$1", [id]); // lixeira lógica; remoção física por rotina de retenção
  await audit(db, f.orgId, actor.id, "file.deleted", "file", id);
}

/* ───────── Documentos partilhados (edição por revisões, não em tempo real) ───────── */
export type SharedDoc = { id: string; subjectId: string; title: string; body: string; revision: number; studentEdit: boolean; updatedAt: Date; updatedByName: string };
const DOC_COLS = "d.id, d.subject_id, d.title, d.body, d.revision, d.student_edit, d.updated_at, coalesce(u.name,'—') updated_by_name";
export async function listDocs(db: Db, actor: Actor, subjectId: string) {
  await orgSubject(db, actor, subjectId, "view");
  return q<Omit<SharedDoc, "body">>(db, "select d.id, d.subject_id, d.title, d.revision, d.student_edit, d.updated_at, coalesce(u.name,'—') updated_by_name from shared_docs d left join users u on u.id=d.updated_by where d.subject_id=$1 and d.deleted_at is null order by d.updated_at desc", [subjectId]);
}
export async function createDoc(db: Db, actor: Actor, subjectId: string, title: string, studentEdit: boolean): Promise<string> {
  const access = await orgSubject(db, actor, subjectId, "manage");
  const t = z.string().trim().min(1).max(160).safeParse(title); if (!t.success) throw bad(t.error);
  const r = await q1<{ id: string }>(db, "insert into shared_docs(subject_id, org_id, title, student_edit, created_by, updated_by) values ($1,$2,$3,$4,$5,$5) returning id", [subjectId, access.subject.orgId, t.data, studentEdit, actor.id]);
  await audit(db, access.subject.orgId, actor.id, "doc.created", "shared_doc", r!.id);
  return r!.id;
}
export async function getDoc(db: Db, actor: Actor, id: string): Promise<{ doc: SharedDoc; access: SubjectAccess; canEdit: boolean }> {
  if (!isUuid(id)) throw new NotFoundError();
  const doc = await q1<SharedDoc>(db, `select ${DOC_COLS} from shared_docs d left join users u on u.id=d.updated_by where d.id=$1 and d.deleted_at is null`, [id]);
  if (!doc) throw new NotFoundError();
  const access = await orgSubject(db, actor, doc.subjectId, "view");
  return { doc, access, canEdit: access.canManage || doc.studentEdit };
}
/** Concorrência otimista: se a revisão base já não é a atual, devolve conflito sem sobrescrever. */
export async function saveDoc(db: Db, actor: Actor, id: string, baseRevision: number, body: string): Promise<{ ok: true; revision: number } | { ok: false; conflict: true; revision: number }> {
  const { doc, canEdit } = await getDoc(db, actor, id);
  if (!canEdit) throw new ForbiddenError();
  if (body.length > 200000) throw new ValidationError("invalid_input", "body");
  const r = await q1<{ revision: number }>(db, "update shared_docs set body=$3, revision=revision+1, updated_by=$4, updated_at=now() where id=$1 and revision=$2 returning revision", [id, baseRevision, body, actor.id]);
  if (!r) return { ok: false, conflict: true, revision: doc.revision };
  return { ok: true, revision: r.revision };
}
export async function setDocStudentEdit(db: Db, actor: Actor, id: string, on: boolean) {
  const { doc } = await getDoc(db, actor, id);
  await orgSubject(db, actor, doc.subjectId, "manage");
  await db.query("update shared_docs set student_edit=$2 where id=$1", [id, on]);
}
export async function deleteDoc(db: Db, actor: Actor, id: string) {
  const { doc } = await getDoc(db, actor, id);
  const a = await orgSubject(db, actor, doc.subjectId, "manage");
  await db.query("update shared_docs set deleted_at=now() where id=$1", [id]);
  await audit(db, a.subject.orgId, actor.id, "doc.deleted", "shared_doc", id);
}

/* ───────── Aulas em direto (agendamento; vídeo só via ligação externa) ───────── */
export type Lesson = { id: string; title: string; startsAt: Date; endsAt: Date; joinUrl: string | null; status: "scheduled" | "cancelled" };
export function safeHttpsUrl(u: string | null | undefined): string | null {
  if (!u || !u.trim()) return null;
  try { const x = new URL(u.trim()); return x.protocol === "https:" && x.username === "" && x.password === "" ? x.toString() : null; } catch { return null; }
}
export async function listLessons(db: Db, actor: Actor, subjectId: string): Promise<{ lessons: Lesson[]; canManage: boolean }> {
  const access = await orgSubject(db, actor, subjectId, "view");
  const lessons = await q<Lesson>(db, "select id, title, starts_at, ends_at, join_url, status from live_lessons where subject_id=$1 order by starts_at desc limit 100", [subjectId]);
  return { lessons, canManage: access.canManage };
}
export async function scheduleLesson(db: Db, actor: Actor, subjectId: string, i: { title: string; startsAt: Date; endsAt: Date; joinUrl?: string | null }): Promise<string> {
  const access = await orgSubject(db, actor, subjectId, "manage");
  const t = z.string().trim().min(1).max(160).safeParse(i.title); if (!t.success) throw bad(t.error);
  if (i.endsAt <= i.startsAt) throw new ValidationError("end_before_start", "ends");
  const url = safeHttpsUrl(i.joinUrl); if (i.joinUrl && i.joinUrl.trim() && !url) throw new ValidationError("invalid_url", "joinUrl");
  const id = await db.tx(async (tx) => {
    const r = await q1<{ id: string }>(tx, "insert into live_lessons(subject_id, org_id, title, starts_at, ends_at, join_url, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id", [subjectId, access.subject.orgId, t.data, i.startsAt, i.endsAt, url, actor.id]);
    await tx.query(`insert into events(scope, org_id, class_group_id, subject_id, kind, title, description, starts_at, ends_at, timezone, created_by, lesson_id)
      values ('org',$1,$2,$3,'lesson',$4,'',$5,$6,'Europe/Lisbon',$7,$8)`, [access.subject.orgId, access.subject.classGroupId, subjectId, t.data, i.startsAt, i.endsAt, actor.id, r!.id]);
    await audit(tx, access.subject.orgId, actor.id, "lesson.scheduled", "live_lesson", r!.id);
    return r!.id;
  });
  const slug = await slugOf(db, access.subject.orgId!);
  for (const sid of await groupStudentIds(db, access.subject.classGroupId!)) await notify(db, sid, access.subject.orgId, "lesson", t.data, `/o/${slug}/disciplinas/${subjectId}/aulas`, `lesson:${id}`);
  return id;
}
export async function cancelLesson(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const l = await q1<{ subjectId: string; orgId: string }>(db, "select subject_id, org_id from live_lessons where id=$1", [id]);
  if (!l) throw new NotFoundError();
  await orgSubject(db, actor, l.subjectId, "manage");
  await db.tx(async (tx) => {
    await tx.query("update live_lessons set status='cancelled' where id=$1", [id]);
    await tx.query("delete from events where lesson_id=$1", [id]);
    await audit(tx, l.orgId, actor.id, "lesson.cancelled", "live_lesson", id);
  });
}

/* ───────── Anotações privadas em PDFs ───────── */
export type Annotation = { id: string; page: number; x: number; y: number; w: number; h: number; color: string; note: string };
async function viewableFile(db: Db, actor: Actor, fileId: string) {
  const f = await fileForDownload(db, actor, fileId); // autoriza pela disciplina
  if (f.mime !== "application/pdf") throw new ValidationError("file_type", "file");
  return f;
}
export async function listAnnotations(db: Db, actor: Actor, fileId: string): Promise<Annotation[]> {
  await viewableFile(db, actor, fileId);
  return q<Annotation>(db, "select id, page, x::float8, y::float8, w::float8, h::float8, color, note from file_annotations where file_id=$1 and user_id=$2 order by page, created_at", [fileId, actor.id]); // só as próprias
}
export async function addAnnotation(db: Db, actor: Actor, fileId: string, a: { page: number; x: number; y: number; w: number; h: number; color?: string; note?: string }): Promise<string> {
  await viewableFile(db, actor, fileId);
  const p = z.object({ page: z.number().int().min(1).max(5000), x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().gt(0).max(1), h: z.number().gt(0).max(1), color: z.enum(["yellow", "green", "blue", "pink"]).default("yellow"), note: z.string().max(500).default("") }).safeParse(a);
  if (!p.success || p.data.x + p.data.w > 1.0001 || p.data.y + p.data.h > 1.0001) throw new ValidationError("invalid_input", "annotation");
  const n = (await q1<{ n: number }>(db, "select count(*)::int n from file_annotations where file_id=$1 and user_id=$2", [fileId, actor.id]))!.n;
  if (n >= 500) throw new ValidationError("too_many_annotations", "annotation");
  const d = p.data;
  const r = await q1<{ id: string }>(db, "insert into file_annotations(file_id, user_id, page, x, y, w, h, color, note) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id", [fileId, actor.id, d.page, d.x, d.y, d.w, d.h, d.color, d.note]);
  return r!.id;
}
export async function deleteAnnotation(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  await db.query("delete from file_annotations where id=$1 and user_id=$2", [id, actor.id]);
}

/** Canais (disciplinas) acessíveis ao utilizador na organização, com pré-visualização da última mensagem real. Sem contagem de não lidas: não existe estado de leitura. */
export async function channelPreviews(db: Db, actor: Actor, orgId: string) {
  const { listOrgSubjects } = await import("./learning");
  const subs = await listOrgSubjects(db, actor, orgId);
  const out: { id: string; name: string; color: string; last: { body: string; authorName: string; createdAt: Date } | null }[] = [];
  for (const s of subs) {
    const last = await q1<{ body: string; authorName: string; createdAt: Date }>(db, `select m.body, coalesce(u.name,'—') author_name, m.created_at from messages m left join users u on u.id=m.author_id where m.subject_id=$1 and m.deleted_at is null order by m.created_at desc limit 1`, [s.id]);
    out.push({ id: s.id, name: s.name, color: s.color, last });
  }
  return out;
}

/* ───────── Central de comunicação (V3) ───────── */
export type HubChannel = {
  subjectId: string; subjectName: string; color: string; groupName: string | null; orgId: string; orgName: string; orgSlug: string;
  unread: number; lastBody: string | null; lastAuthor: string | null; lastAt: Date | null; lastKind: string | null; announcements: number;
};

/** Marca o canal como lido até agora. Exige acesso de leitura à disciplina. */
export async function markChannelRead(db: Db, actor: Actor, subjectId: string) {
  await orgSubject(db, actor, subjectId, "view");
  await db.query(`insert into channel_reads(user_id, subject_id, last_read_at) values ($1,$2,now())
    on conflict (user_id, subject_id) do update set last_read_at=excluded.last_read_at`, [actor.id, subjectId]);
}

/**
 * Canais (disciplinas de turma) a que o utilizador tem acesso, de todas as escolas ou de uma só, com mensagens não lidas reais.
 * Só entram disciplinas visíveis pelo utilizador (turma/ensino/gestão); encarregados não têm canais.
 */
export async function commHub(db: Db, actor: Actor, orgId?: string): Promise<HubChannel[]> {
  const { listMyOrgs } = await import("./orgs");
  const { listOrgSubjects } = await import("./learning");
  const orgs = (await listMyOrgs(db, actor)).filter((o) => o.role !== "guardian" && (!orgId || o.id === orgId));
  const out: HubChannel[] = [];
  for (const o of orgs) {
    for (const s of await listOrgSubjects(db, actor, o.id)) {
      const r = await q1<{ unread: number; announcements: number; body: string | null; author: string | null; at: Date | null; kind: string | null }>(db, `
        select
          (select count(*)::int from messages m where m.subject_id=$1 and m.deleted_at is null and m.author_id is distinct from $2
             and m.created_at > coalesce((select last_read_at from channel_reads where user_id=$2 and subject_id=$1), (select created_at from memberships where org_id=$3 and user_id=$2))) as unread,
          (select count(*)::int from messages m where m.subject_id=$1 and m.deleted_at is null and m.kind='announcement' and m.created_at > now() - interval '14 days') as announcements,
          l.body, l.author, l.created_at as at, l.kind
        from (select 1) x left join lateral (select m.body, coalesce(u.name,'—') author, m.created_at, m.kind from messages m left join users u on u.id=m.author_id
          where m.subject_id=$1 and m.deleted_at is null order by m.created_at desc limit 1) l on true`, [s.id, actor.id, o.id]);
      out.push({ subjectId: s.id, subjectName: s.name, color: s.color, groupName: (s as { groupName?: string | null }).groupName ?? null, orgId: o.id, orgName: o.name, orgSlug: o.slug,
        unread: r?.unread ?? 0, lastBody: r?.body ?? null, lastAuthor: r?.author ?? null, lastAt: r?.at ?? null, lastKind: r?.kind ?? null, announcements: r?.announcements ?? 0 });
    }
  }
  return out.sort((a, b) => (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0) || (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0));
}
