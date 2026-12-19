import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, subjectAccess, getMembership, requireSubject, type Actor } from "../authz";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { rateLimit } from "./security";
import { createDeck, addCard } from "./study";
import { createTask } from "./tasks";
import {
  ObjectSchema, SettingsSchema, SyncSchema, LIMITS, can, defaultSettings, SHARE_ROLES,
  type BoardObject, type BoardRole, type BoardSettings, type ServerObject, type SyncResponse,
} from "@/lib/board/types";
import { buildTemplate, TEMPLATE_IDS, type TemplateId } from "@/lib/board/templates";

export type BoardRow = {
  id: string; ownerId: string; orgId: string | null; subjectId: string | null; kind: string; name: string; settings: Record<string, unknown>;
  revision: number; archivedAt: Date | null; deletedAt: Date | null; createdAt: Date; updatedAt: Date;
};
export type BoardAccess = { board: BoardRow; role: BoardRole };

const parseSettings = (raw: unknown): BoardSettings => { const p = SettingsSchema.safeParse(raw ?? {}); return p.success ? p.data : defaultSettings(); };
const asNum = (v: unknown) => Number(v);

/**
 * Papel efetivo do utilizador num quadro (SEMPRE validado no servidor).
 * Administradores da escola/plataforma NÃO têm acesso a quadros pessoais: só o dono ou membros explícitos.
 */
export async function boardAccess(db: Db, actor: Actor, id: string): Promise<BoardAccess | null> {
  if (!isUuid(id)) return null;
  const b = await q1<BoardRow>(db, "select * from boards where id=$1 and deleted_at is null", [id]);
  if (!b) return null;
  b.revision = asNum(b.revision);
  if (b.ownerId === actor.id) return { board: b, role: "owner" };
  const m = await q1<{ role: BoardRole }>(db, "select role from board_members where board_id=$1 and user_id=$2 and (expires_at is null or expires_at > now())", [id, actor.id]);
  if (m) return { board: b, role: m.role };
  if (b.subjectId && b.orgId) {
    const sa = await subjectAccess(db, actor, b.subjectId);
    if (sa?.canManage && sa.subject.orgId === b.orgId) return { board: b, role: "manager" };
    if (sa?.canView) {
      const sa2 = parseSettings(b.settings).studentAccess;
      const mem = await getMembership(db, actor, b.orgId);
      if (sa2 !== "none" && mem?.status === "active" && mem.role !== "guardian") return { board: b, role: sa2 };
    }
  }
  return null;
}
export async function requireBoard(db: Db, actor: Actor, id: string, need: "read" | "comment" | "edit" | "manage" | "own" = "read"): Promise<BoardAccess> {
  const a = await boardAccess(db, actor, id);
  if (!a) throw new NotFoundError();
  if (!can[need](a.role)) throw new ForbiddenError();
  return a;
}

const Name = z.string().trim().min(1).max(120);

/* ───────── Ciclo de vida ───────── */
export async function createBoard(db: Db, actor: Actor, input: { name: string; subjectId?: string | null; template?: string; locale?: "pt-PT" | "en" }): Promise<string> {
  const name = Name.safeParse(input.name); if (!name.success) throw new ValidationError("invalid_input", "name");
  await rateLimit(db, `board:create:${actor.id}`, 60, 3600);
  const tpl = (TEMPLATE_IDS as readonly string[]).includes(input.template ?? "blank") ? ((input.template ?? "blank") as TemplateId) : "blank";
  let orgId: string | null = null, kind = "personal";
  if (input.subjectId) {
    const sa = await requireSubject(db, actor, input.subjectId, "view");
    if (sa.subject.scope === "org") { if (!sa.canManage) throw new ForbiddenError(); orgId = sa.subject.orgId; kind = "subject"; } else kind = "subject";
  }
  const built = buildTemplate(tpl, input.locale ?? "pt-PT");
  const settings = SettingsSchema.parse({ ...defaultSettings(), ...built.settings });
  return db.tx(async (tx) => {
    const id = (await q1<{ id: string }>(tx, "insert into boards(owner_id, org_id, subject_id, kind, name, settings, revision) values ($1,$2,$3,$4,$5,$6,$7) returning id", [actor.id, orgId, input.subjectId || null, kind, name.data, JSON.stringify(settings), built.objects.length ? 1 : 0]))!.id;
    for (const o of built.objects) await tx.query("insert into board_objects(board_id,id,type,data,rev,updated_by) values ($1,$2,$3,$4,1,$5)", [id, o.id, o.type, JSON.stringify(o), actor.id]);
    return id;
  });
}

export type BoardListItem = { id: string; name: string; kind: string; role: BoardRole; ownerName: string; subjectName: string | null; updatedAt: Date; favorite: boolean; archived: boolean; objectCount: number; shared: boolean };
export type BoardFilter = "all" | "mine" | "shared" | "recent" | "favorites" | "archived" | "trash";
export async function listBoards(db: Db, actor: Actor, filter: BoardFilter = "all", search = ""): Promise<BoardListItem[]> {
  const rows = await q<BoardRow & { ownerName: string; subjectName: string | null; favorite: boolean; memberRole: BoardRole | null; objectCount: number; memberCount: number }>(db, `
    select b.*, u.name owner_name, s.name subject_name,
      exists(select 1 from board_favorites f where f.board_id=b.id and f.user_id=$1) favorite,
      (select m.role from board_members m where m.board_id=b.id and m.user_id=$1 and (m.expires_at is null or m.expires_at>now())) member_role,
      (select count(*)::int from board_objects o where o.board_id=b.id and not o.deleted) object_count,
      (select count(*)::int from board_members m where m.board_id=b.id) member_count
    from boards b join users u on u.id=b.owner_id left join subjects s on s.id=b.subject_id
    where ${filter === "trash" ? "b.deleted_at is not null and b.owner_id=$1" : "b.deleted_at is null"}
      and ( b.owner_id=$1 or exists(select 1 from board_members m where m.board_id=b.id and m.user_id=$1 and (m.expires_at is null or m.expires_at>now()))
            or (b.subject_id is not null and b.org_id is not null and exists(select 1 from memberships mm where mm.org_id=b.org_id and mm.user_id=$1 and mm.status='active')) )
    order by b.updated_at desc limit 300`, [actor.id]);
  const out: BoardListItem[] = [];
  const fold = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), needle = fold(search.trim());
  for (const r of rows) {
    let role: BoardRole | null = r.ownerId === actor.id ? "owner" : r.memberRole;
    if (!role && r.subjectId && r.orgId) role = (await boardAccess(db, actor, r.id))?.role ?? null; // aplica as regras de disciplina
    if (!role) continue;
    const archived = !!r.archivedAt;
    if (filter === "archived" ? !archived : filter !== "trash" && archived) continue;
    if (filter === "mine" && role !== "owner") continue;
    if (filter === "shared" && role === "owner") continue;
    if (filter === "favorites" && !r.favorite) continue;
    if (needle && !fold(`${r.name} ${r.subjectName ?? ""}`).includes(needle)) continue;
    out.push({ id: r.id, name: r.name, kind: r.kind, role, ownerName: r.ownerName, subjectName: r.subjectName, updatedAt: r.updatedAt, favorite: r.favorite, archived, objectCount: r.objectCount, shared: r.memberCount > 0 || r.kind === "subject" });
  }
  return filter === "recent" ? out.slice(0, 12) : out;
}

export async function renameBoard(db: Db, actor: Actor, id: string, name: string) {
  const n = Name.safeParse(name); if (!n.success) throw new ValidationError("invalid_input", "name");
  await requireBoard(db, actor, id, "manage");
  await db.query("update boards set name=$2, updated_at=now() where id=$1", [id, n.data]);
}
export async function setBoardSettings(db: Db, actor: Actor, id: string, patch: unknown) {
  const a = await requireBoard(db, actor, id, "edit");
  const merged = SettingsSchema.safeParse({ ...parseSettings(a.board.settings), ...(patch as object) });
  if (!merged.success) throw new ValidationError("invalid_input", "settings");
  // O acesso dos alunos só o gere quem gere o quadro.
  if (merged.data.studentAccess !== parseSettings(a.board.settings).studentAccess && !can.manage(a.role)) throw new ForbiddenError();
  await db.query("update boards set settings=$2, updated_at=now() where id=$1", [id, JSON.stringify(merged.data)]);
  return merged.data;
}
export async function setFavorite(db: Db, actor: Actor, id: string, on: boolean) {
  await requireBoard(db, actor, id, "read");
  if (on) await db.query("insert into board_favorites(user_id, board_id) values ($1,$2) on conflict do nothing", [actor.id, id]);
  else await db.query("delete from board_favorites where user_id=$1 and board_id=$2", [actor.id, id]);
}
export async function archiveBoard(db: Db, actor: Actor, id: string, on: boolean) {
  await requireBoard(db, actor, id, "manage");
  await db.query("update boards set archived_at=$2 where id=$1", [id, on ? new Date() : null]);
}
export async function trashBoard(db: Db, actor: Actor, id: string, on: boolean) {
  if (on) { await requireBoard(db, actor, id, "own"); await db.query("update boards set deleted_at=now() where id=$1", [id]); return; }
  const b = await q1<{ id: string }>(db, "select id from boards where id=$1 and owner_id=$2 and deleted_at is not null", [isUuid(id) ? id : "00000000-0000-0000-0000-000000000000", actor.id]);
  if (!b) throw new NotFoundError();
  await db.query("update boards set deleted_at=null where id=$1", [id]);
}
export async function deleteBoardForever(db: Db, actor: Actor, id: string) {
  const b = isUuid(id) ? await q1<{ id: string }>(db, "select id from boards where id=$1 and owner_id=$2 and deleted_at is not null", [id, actor.id]) : null;
  if (!b) throw new NotFoundError();
  await db.query("delete from boards where id=$1", [id]);
}
export async function duplicateBoard(db: Db, actor: Actor, id: string, name?: string): Promise<string> {
  const a = await requireBoard(db, actor, id, "read");
  const objs = await q<{ id: string; type: string; data: BoardObject }>(db, "select id, type, data from board_objects where board_id=$1 and not deleted", [id]);
  return db.tx(async (tx) => {
    const nid = (await q1<{ id: string }>(tx, "insert into boards(owner_id, kind, name, settings, revision) values ($1,'personal',$2,$3,$4) returning id", [actor.id, (name ?? `${a.board.name} (cópia)`).slice(0, 120), JSON.stringify(parseSettings(a.board.settings)), objs.length ? 1 : 0]))!.id;
    for (const o of objs) await tx.query("insert into board_objects(board_id,id,type,data,rev,updated_by) values ($1,$2,$3,$4,1,$5)", [nid, o.id, o.type, JSON.stringify(o.data), actor.id]);
    return nid;
  });
}

/* ───────── Leitura e sincronização ───────── */
export async function loadBoard(db: Db, actor: Actor, id: string) {
  const a = await requireBoard(db, actor, id, "read");
  const rows = await q<{ id: string; data: BoardObject; rev: number }>(db, "select id, data, rev from board_objects where board_id=$1 and not deleted", [id]);
  const view = await q1<{ view: unknown }>(db, "select view from board_views where user_id=$1 and board_id=$2", [actor.id, id]);
  const fav = await q1<{ x: number }>(db, "select 1 x from board_favorites where user_id=$1 and board_id=$2", [actor.id, id]);
  return { board: { id, name: a.board.name, subjectId: a.board.subjectId, kind: a.board.kind, archived: !!a.board.archivedAt }, role: a.role, settings: parseSettings(a.board.settings), revision: a.board.revision,
    objects: rows.map((r) => ({ obj: r.data, rev: asNum(r.rev) })), view: (view?.view as { x: number; y: number; k: number } | undefined) ?? null, favorite: !!fav };
}

export async function saveView(db: Db, actor: Actor, id: string, view: { x: number; y: number; k: number }) {
  await requireBoard(db, actor, id, "read");
  const v = z.object({ x: z.number().finite(), y: z.number().finite(), k: z.number().min(0.02).max(40) }).safeParse(view); if (!v.success) return;
  await db.query("insert into board_views(user_id, board_id, view) values ($1,$2,$3) on conflict (user_id, board_id) do update set view=excluded.view, updated_at=now()", [actor.id, id, JSON.stringify(v.data)]);
}

/**
 * Sincronização por objeto. Regras:
 *  - só editores+ escrevem; leitores recebem apenas as alterações (pull);
 *  - cada objeto é validado (esquema + limites) e rejeitado individualmente se inválido;
 *  - conflito: se outro utilizador alterou o objeto depois da revisão `base` do cliente, a escrita NÃO é aplicada
 *    e o id volta em `conflicts` (o cliente adota a versão do servidor);
 *  - objetos bloqueados só podem ser desbloqueados (ou alterados por quem gere o quadro).
 */
export async function syncBoard(db: Db, actor: Actor, id: string, raw: unknown): Promise<SyncResponse> {
  const req = SyncSchema.safeParse(raw); if (!req.success) throw new ValidationError("invalid_input", "sync");
  const { since, upserts, removes } = req.data;
  const writing = upserts.length + removes.length > 0;
  const acc = await requireBoard(db, actor, id, writing ? "edit" : "read");
  if (writing) await rateLimit(db, `board:sync:${actor.id}`, 1200, 600);
  const conflicts: string[] = [], rejected: { id: string; reason: string }[] = [];
  let revision = acc.board.revision;
  if (writing) {
    revision = await db.tx(async (tx) => {
      const b = (await q1<{ revision: number }>(tx, "select revision from boards where id=$1 for update", [id]))!;
      const rev = asNum(b.revision) + 1; let changed = false;
      let live = asNum((await q1<{ c: number }>(tx, "select count(*)::int c from board_objects where board_id=$1 and not deleted", [id]))!.c);
      for (const u of upserts) {
        const p = ObjectSchema.safeParse(u.obj);
        const oid = (u.obj as { id?: string } | null)?.id ?? "?";
        if (!p.success) { rejected.push({ id: String(oid), reason: "invalid" }); continue; }
        const o = p.data;
        const ex = await q1<{ rev: number; updatedBy: string | null; deleted: boolean; data: BoardObject }>(tx, "select rev, updated_by, deleted, data from board_objects where board_id=$1 and id=$2", [id, o.id]);
        if (ex && asNum(ex.rev) > u.base && ex.updatedBy !== actor.id) { conflicts.push(o.id); continue; }
        if (ex && !ex.deleted && ex.data.locked && o.locked && !can.manage(acc.role)) { rejected.push({ id: o.id, reason: "locked" }); continue; }
        if ((!ex || ex.deleted) && live >= LIMITS.objects) { rejected.push({ id: o.id, reason: "limit" }); continue; }
        if (!ex || ex.deleted) live++;
        await tx.query(`insert into board_objects(board_id,id,type,data,rev,deleted,updated_by,updated_at) values ($1,$2,$3,$4,$5,false,$6,now())
          on conflict (board_id,id) do update set type=excluded.type, data=excluded.data, rev=excluded.rev, deleted=false, updated_by=excluded.updated_by, updated_at=now()`, [id, o.id, o.type, JSON.stringify(o), rev, actor.id]);
        changed = true;
      }
      for (const r of removes) {
        const ex = await q1<{ rev: number; updatedBy: string | null; deleted: boolean; data: BoardObject }>(tx, "select rev, updated_by, deleted, data from board_objects where board_id=$1 and id=$2", [id, r.id]);
        if (!ex || ex.deleted) continue;
        if (asNum(ex.rev) > r.base && ex.updatedBy !== actor.id) { conflicts.push(r.id); continue; }
        if (ex.data.locked && !can.manage(acc.role)) { rejected.push({ id: r.id, reason: "locked" }); continue; }
        await tx.query("update board_objects set deleted=true, rev=$3, updated_by=$4, updated_at=now() where board_id=$1 and id=$2", [id, r.id, rev, actor.id]);
        changed = true;
      }
      if (!changed) return asNum(b.revision);
      await tx.query("update boards set revision=$2, updated_at=now() where id=$1", [id, rev]);
      return rev;
    });
    await autoVersion(db, id, revision, actor.id);
  }
  const rows = await q<{ id: string; data: BoardObject; rev: number; deleted: boolean }>(db, "select id, data, rev, deleted from board_objects where board_id=$1 and rev > $2 limit 5000", [id, since]);
  const changed: ServerObject[] = rows.map((r) => (r.deleted ? { obj: { id: r.id }, rev: asNum(r.rev), deleted: true as const } : { obj: r.data, rev: asNum(r.rev), deleted: false as const }));
  const fresh = await q1<{ name: string; settings: unknown }>(db, "select name, settings from boards where id=$1", [id]);
  return { revision, changed, conflicts, rejected, role: acc.role, name: fresh?.name ?? acc.board.name, settings: parseSettings(fresh?.settings) };
}

/* ───────── Versões ───────── */
const KEEP_VERSIONS = 40;
async function snapshot(db: Db, id: string): Promise<BoardObject[]> {
  return (await q<{ data: BoardObject }>(db, "select data from board_objects where board_id=$1 and not deleted", [id])).map((r) => r.data);
}
async function autoVersion(db: Db, id: string, revision: number, actorId: string) {
  const last = await q1<{ createdAt: Date }>(db, "select created_at from board_versions where board_id=$1 order by created_at desc limit 1", [id]);
  if (last && Date.now() - last.createdAt.getTime() < 10 * 60_000) return;
  await saveVersion(db, id, revision, "", actorId);
}
async function saveVersion(db: Db, id: string, revision: number, label: string, actorId: string) {
  await db.query("insert into board_versions(board_id, revision, label, snapshot, created_by) values ($1,$2,$3,$4,$5)", [id, revision, label.slice(0, 80), JSON.stringify(await snapshot(db, id)), actorId]);
  await db.query("delete from board_versions where board_id=$1 and id not in (select id from board_versions where board_id=$1 order by created_at desc limit $2)", [id, KEEP_VERSIONS]);
}
export async function createVersion(db: Db, actor: Actor, id: string, label: string) {
  const a = await requireBoard(db, actor, id, "edit");
  await saveVersion(db, id, a.board.revision, label || "Manual", actor.id);
}
export async function listVersions(db: Db, actor: Actor, id: string) {
  await requireBoard(db, actor, id, "edit");
  return q<{ id: string; revision: number; label: string; createdAt: Date; authorName: string | null; objects: number }>(db,
    `select v.id, v.revision, v.label, v.created_at, u.name author_name, jsonb_array_length(v.snapshot)::int objects
     from board_versions v left join users u on u.id=v.created_by where v.board_id=$1 order by v.created_at desc`, [id]);
}
/** Restaurar NUNCA apaga o histórico: guarda o estado atual como versão e aplica o antigo como nova revisão. */
export async function restoreVersion(db: Db, actor: Actor, id: string, versionId: string) {
  const a = await requireBoard(db, actor, id, "manage");
  const v = isUuid(versionId) ? await q1<{ snapshot: unknown }>(db, "select snapshot from board_versions where id=$1 and board_id=$2", [versionId, id]) : null;
  if (!v) throw new NotFoundError();
  const snap = z.array(ObjectSchema).max(LIMITS.objects).safeParse(v.snapshot); if (!snap.success) throw new ValidationError("invalid_input", "version");
  await saveVersion(db, id, a.board.revision, "Antes de restaurar", actor.id);
  await replaceObjects(db, id, snap.data, actor.id);
  await audit(db, a.board.orgId, actor.id, "board.restore", "board", id);
}
async function replaceObjects(db: Db, id: string, objs: BoardObject[], actorId: string) {
  await db.tx(async (tx) => {
    const b = (await q1<{ revision: number }>(tx, "select revision from boards where id=$1 for update", [id]))!, rev = asNum(b.revision) + 1;
    await tx.query("update board_objects set deleted=true, rev=$2, updated_by=$3, updated_at=now() where board_id=$1 and not deleted", [id, rev, actorId]);
    for (const o of objs) await tx.query(`insert into board_objects(board_id,id,type,data,rev,deleted,updated_by) values ($1,$2,$3,$4,$5,false,$6)
      on conflict (board_id,id) do update set type=excluded.type, data=excluded.data, rev=excluded.rev, deleted=false, updated_by=excluded.updated_by, updated_at=now()`, [id, o.id, o.type, JSON.stringify(o), rev, actorId]);
    await tx.query("update boards set revision=$2, updated_at=now() where id=$1", [id, rev]);
  });
}

/* ───────── Exportar / importar (JSON versionado) ───────── */
export const BACKUP_FORMAT = "studium.board" as const;
export async function exportBoardJson(db: Db, actor: Actor, id: string) {
  const a = await requireBoard(db, actor, id, "read");
  return { format: BACKUP_FORMAT, version: 1, name: a.board.name, exportedAt: new Date().toISOString(), settings: parseSettings(a.board.settings), objects: await snapshot(db, id) };
}
export async function importBoardJson(db: Db, actor: Actor, raw: string): Promise<string> {
  if (raw.length > LIMITS.bodyBytes) throw new ValidationError("invalid_input", "file");
  let parsed: unknown; try { parsed = JSON.parse(raw); } catch { throw new ValidationError("invalid_input", "file"); }
  const p = z.object({ format: z.literal(BACKUP_FORMAT), version: z.literal(1), name: Name, settings: z.unknown().optional(), objects: z.array(z.unknown()).max(LIMITS.objects) }).safeParse(parsed);
  if (!p.success) throw new ValidationError("invalid_input", "file");
  const objs: BoardObject[] = []; // objetos inválidos são ignorados (nunca confiar no ficheiro)
  for (const o of p.data.objects) { const r = ObjectSchema.safeParse(o); if (r.success) objs.push(r.data); }
  const id = await createBoard(db, actor, { name: p.data.name });
  await replaceObjects(db, id, objs, actor.id);
  await db.query("update boards set settings=$2 where id=$1", [id, JSON.stringify(parseSettings(p.data.settings))]);
  return id;
}

/* ───────── Partilha (papéis por quadro; sem ligações públicas) ───────── */
export async function listMembers(db: Db, actor: Actor, id: string) {
  const a = await requireBoard(db, actor, id, "read");
  const rows = await q<{ userId: string; role: BoardRole; displayName: string; email: string; expiresAt: Date | null }>(db,
    "select m.user_id, m.role, u.name display_name, u.email, m.expires_at from board_members m join users u on u.id=m.user_id where m.board_id=$1 order by u.name", [id]);
  const owner = await q1<{ displayName: string; email: string }>(db, "select name display_name, email from users where id=$1", [a.board.ownerId]);
  const manage = can.manage(a.role);
  return { owner: { name: owner?.displayName ?? "", email: manage ? owner?.email ?? "" : "" }, members: rows.map((r) => ({ ...r, email: manage ? r.email : "" })), canManage: manage, studentAccess: parseSettings(a.board.settings).studentAccess, hasSubject: !!a.board.subjectId && !!a.board.orgId };
}
export async function addMember(db: Db, actor: Actor, id: string, email: string, role: string, days?: number) {
  const a = await requireBoard(db, actor, id, "manage");
  const r = z.enum(SHARE_ROLES).safeParse(role), e = z.string().trim().toLowerCase().email().max(200).safeParse(email);
  if (!r.success || !e.success) throw new ValidationError("invalid_input", "email");
  if (r.data === "manager" && !can.own(a.role)) throw new ForbiddenError();
  await rateLimit(db, `board:share:${actor.id}`, 30, 3600);
  const u = await q1<{ id: string }>(db, "select id from users where lower(email)=$1 and disabled_at is null", [e.data]);
  if (!u || u.id === a.board.ownerId) throw new ValidationError("share_unknown", "email");
  const exp = days && days > 0 ? new Date(Date.now() + Math.min(days, 365) * 86_400_000) : null;
  await db.query(`insert into board_members(board_id,user_id,role,invited_by,expires_at) values ($1,$2,$3,$4,$5)
    on conflict (board_id,user_id) do update set role=excluded.role, expires_at=excluded.expires_at`, [id, u.id, r.data, actor.id, exp]);
  await db.query("insert into notifications(user_id, kind, title, body, href, dedupe_key) values ($1,'board_share','Quadro partilhado',$2,$3,$4) on conflict do nothing", [u.id, a.board.name.slice(0, 120), `/app/quadros/${id}`, `board:${id}:${u.id}`]).catch(() => {});
  await audit(db, a.board.orgId, actor.id, "board.share", "board", id, { role: r.data });
}
export async function setMemberRole(db: Db, actor: Actor, id: string, userId: string, role: string) {
  const a = await requireBoard(db, actor, id, "manage");
  const r = z.enum(SHARE_ROLES).safeParse(role); if (!r.success || !isUuid(userId)) throw new ValidationError("invalid_input", "role");
  const cur = await q1<{ role: BoardRole }>(db, "select role from board_members where board_id=$1 and user_id=$2", [id, userId]); if (!cur) throw new NotFoundError();
  if ((r.data === "manager" || cur.role === "manager") && !can.own(a.role)) throw new ForbiddenError();
  await db.query("update board_members set role=$3 where board_id=$1 and user_id=$2", [id, userId, r.data]);
}
export async function removeMember(db: Db, actor: Actor, id: string, userId: string) {
  if (actor.id === userId) { await requireBoard(db, actor, id, "read"); await db.query("delete from board_members where board_id=$1 and user_id=$2", [id, userId]); return; } // sair do quadro
  const a = await requireBoard(db, actor, id, "manage");
  const cur = isUuid(userId) ? await q1<{ role: BoardRole }>(db, "select role from board_members where board_id=$1 and user_id=$2", [id, userId]) : null; if (!cur) throw new NotFoundError();
  if (cur.role === "manager" && !can.own(a.role)) throw new ForbiddenError();
  await db.query("delete from board_members where board_id=$1 and user_id=$2", [id, userId]);
}
/** Quadros de disciplina de escola: o acesso dos alunos é uma definição do quadro (nenhum/ver/comentar/editar). */
export async function setStudentAccess(db: Db, actor: Actor, id: string, level: string) {
  const a = await requireBoard(db, actor, id, "manage");
  if (!a.board.subjectId || !a.board.orgId) throw new ValidationError("invalid_input", "access");
  const l = SettingsSchema.shape.studentAccess.safeParse(level); if (!l.success) throw new ValidationError("invalid_input", "access");
  await setBoardSettings(db, actor, id, { studentAccess: l.data });
}

/* ───────── Comentários ───────── */
export async function listComments(db: Db, actor: Actor, id: string) {
  await requireBoard(db, actor, id, "read");
  return q<{ id: string; authorId: string; authorName: string; objectId: string | null; x: number; y: number; parentId: string | null; body: string; resolvedAt: Date | null; createdAt: Date }>(db,
    "select c.id, c.author_id, u.name author_name, c.object_id, c.x, c.y, c.parent_id, c.body, c.resolved_at, c.created_at from board_comments c join users u on u.id=c.author_id where c.board_id=$1 order by c.created_at", [id]);
}
export async function addComment(db: Db, actor: Actor, id: string, input: { body: string; x?: number; y?: number; objectId?: string | null; parentId?: string | null }) {
  await requireBoard(db, actor, id, "comment");
  const b = z.string().trim().min(1).max(2000).safeParse(input.body); if (!b.success) throw new ValidationError("invalid_input", "body");
  await rateLimit(db, `board:comment:${actor.id}`, 60, 600);
  if (input.parentId) { const p = isUuid(input.parentId) ? await q1<{ id: string }>(db, "select id from board_comments where id=$1 and board_id=$2 and parent_id is null", [input.parentId, id]) : null; if (!p) throw new NotFoundError(); }
  const x = Number.isFinite(input.x) ? Math.max(-LIMITS.world, Math.min(LIMITS.world, input.x!)) : 0, y = Number.isFinite(input.y) ? Math.max(-LIMITS.world, Math.min(LIMITS.world, input.y!)) : 0;
  await db.query("insert into board_comments(board_id, author_id, object_id, x, y, parent_id, body) values ($1,$2,$3,$4,$5,$6,$7)", [id, actor.id, input.objectId?.slice(0, 40) || null, x, y, input.parentId || null, b.data]);
}
export async function resolveComment(db: Db, actor: Actor, id: string, commentId: string, on: boolean) {
  const a = await requireBoard(db, actor, id, "comment");
  const c = isUuid(commentId) ? await q1<{ authorId: string }>(db, "select author_id from board_comments where id=$1 and board_id=$2", [commentId, id]) : null; if (!c) throw new NotFoundError();
  if (c.authorId !== actor.id && !can.edit(a.role)) throw new ForbiddenError();
  await db.query("update board_comments set resolved_at=$2 where id=$1", [commentId, on ? new Date() : null]);
}
export async function deleteComment(db: Db, actor: Actor, id: string, commentId: string) {
  const a = await requireBoard(db, actor, id, "comment");
  const c = isUuid(commentId) ? await q1<{ authorId: string }>(db, "select author_id from board_comments where id=$1 and board_id=$2", [commentId, id]) : null; if (!c) throw new NotFoundError();
  if (c.authorId !== actor.id && !can.manage(a.role)) throw new ForbiddenError();
  await db.query("delete from board_comments where id=$1", [commentId]);
}

/* ───────── Integração com o resto do Studium (sempre para a conta de quem converte) ───────── */
async function stickyText(db: Db, id: string, objId: string): Promise<string> {
  const o = await q1<{ data: BoardObject }>(db, "select data from board_objects where board_id=$1 and id=$2 and not deleted", [id, objId]);
  if (!o || !("text" in o.data) || !o.data.text.trim()) throw new ValidationError("invalid_input", "text");
  return o.data.text.trim();
}
export async function stickyToFlashcard(db: Db, actor: Actor, id: string, objId: string): Promise<{ deckId: string }> {
  const a = await requireBoard(db, actor, id, "read");
  const text = await stickyText(db, id, objId);
  const title = `Quadro — ${a.board.name}`.slice(0, 160);
  const deck = await q1<{ id: string }>(db, "select id from decks where user_id=$1 and title=$2 and deleted_at is null limit 1", [actor.id, title]);
  const deckId = deck?.id ?? await createDeck(db, actor, { title });
  const [front, ...rest] = text.split("\n");
  await addCard(db, actor, deckId, { front: front!.slice(0, 500), back: rest.join("\n").trim().slice(0, 2000) || "—" });
  return { deckId };
}
export async function stickyToTask(db: Db, actor: Actor, id: string, objId: string) {
  await requireBoard(db, actor, id, "read");
  const text = await stickyText(db, id, objId);
  return createTask(db, actor, { title: text.split("\n")[0]!.slice(0, 200), notes: text.slice(0, 2000) });
}

/** Objetos para miniaturas (só de quadros já autorizados pela listagem). Limita o trabalho por quadro. */
export async function boardThumbs(db: Db, ids: string[]): Promise<Map<string, BoardObject[]>> {
  const out = new Map<string, BoardObject[]>(); const list = ids.filter(isUuid).slice(0, 60); if (!list.length) return out;
  const rows = await q<{ boardId: string; data: BoardObject }>(db, "select board_id, data from board_objects where board_id = any($1::uuid[]) and not deleted order by board_id, rev desc limit 12000", [list]);
  for (const r of rows) { const a = out.get(r.boardId) ?? []; if (a.length < 250) a.push(r.data); out.set(r.boardId, a); }
  return out;
}
