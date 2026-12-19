import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, requireOrgRole, MANAGER_ROLES, type Actor, type SubjectRow } from "../authz";
import { NotFoundError, ValidationError } from "../errors";
import { hashToken } from "../auth/password";
import { rateLimit } from "./security";
import { listMyOrgs } from "./orgs";
import { forgetRequestCache } from "../reqMemo";

/* ───────── Disciplinas pessoais a partir do catálogo ───────── */
export async function addCatalogSubjects(db: Db, actor: Actor, ids: string[], locale: string): Promise<{ added: number; skipped: number; reactivated: number }> {
  const uniq = [...new Set(ids)].slice(0, 40);
  if (uniq.length === 0) throw new ValidationError("invalid_input", "ids");
  const defs = await q<{ id: string; namePt: string; nameEn: string; color: string }>(db, "select id, name_pt, name_en, color from subject_definitions where id = any($1::text[]) and status='active'", [uniq]);
  if (defs.length === 0) throw new ValidationError("invalid_input", "ids");
  let added = 0, skipped = 0, reactivated = 0;
  await db.tx(async (t) => {
    for (const d of defs) {
      const ex = await q1<{ id: string; archivedAt: Date | null }>(t, "select id, archived_at from subjects where scope='personal' and user_id=$1 and definition_id=$2 order by archived_at nulls first limit 1", [actor.id, d.id]);
      if (ex && !ex.archivedAt) { skipped++; continue; }
      if (ex) { await t.query("update subjects set archived_at=null where id=$1", [ex.id]); reactivated++; continue; }
      await t.query("insert into subjects(scope, user_id, name, color, definition_id) values ('personal',$1,$2,$3,$4)", [actor.id, locale === "en" ? d.nameEn : d.namePt, d.color, d.id]);
      added++;
    }
  });
  return { added, skipped, reactivated };
}

export async function archivePersonalSubject(db: Db, actor: Actor, id: string, archive: boolean) {
  if (!isUuid(id)) throw new NotFoundError();
  const r = await q1(db, "update subjects set archived_at=$3 where id=$1 and scope='personal' and user_id=$2 returning id", [id, actor.id, archive ? new Date() : null]);
  if (!r) throw new NotFoundError();
}

/* ───────── Oferta de disciplinas da escola ───────── */
export type SchoolSubject = { id: string; definitionId: string | null; name: string; code: string; level: string };
export async function listSchoolSubjects(db: Db, actor: Actor, orgId: string): Promise<SchoolSubject[]> {
  await requireOrgRole(db, actor, orgId, [...MANAGER_ROLES, "teacher"]);
  return q<SchoolSubject>(db, "select id, definition_id, name, code, level from school_subjects where org_id=$1 order by name", [orgId]);
}

export async function addSchoolSubjects(db: Db, actor: Actor, orgId: string, input: { definitionIds?: string[]; custom?: { name: string; code?: string }; level?: string; locale: string }) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  let created = 0, skipped = 0;
  await db.tx(async (t) => {
    const ids = [...new Set(input.definitionIds ?? [])].slice(0, 60);
    const defs = ids.length ? await q<{ id: string; namePt: string; nameEn: string }>(t, "select id, name_pt, name_en from subject_definitions where id = any($1::text[]) and status='active'", [ids]) : [];
    for (const d of defs) {
      const r = await t.query("insert into school_subjects(org_id, definition_id, name, level) values ($1,$2,$3,$4) on conflict do nothing returning id", [orgId, d.id, input.locale === "en" ? d.nameEn : d.namePt, input.level ?? ""]);
      r.length ? created++ : skipped++;
    }
    if (input.custom) {
      const c = z.object({ name: z.string().trim().min(1).max(120), code: z.string().trim().max(20).default("") }).safeParse(input.custom);
      if (!c.success) throw new ValidationError("invalid_input", "name");
      // Disciplina local: nunca altera o catálogo partilhado.
      const dup = await q1(t, "select 1 from school_subjects where org_id=$1 and definition_id is null and lower(name)=lower($2)", [orgId, c.data.name]);
      if (dup) skipped++; else { await t.query("insert into school_subjects(org_id, name, code, level) values ($1,$2,$3,$4)", [orgId, c.data.name, c.data.code, input.level ?? ""]); created++; }
    }
    if (created + skipped === 0) throw new ValidationError("invalid_input", "ids");
    await audit(t, orgId, actor.id, "school_subjects.added", "organization", orgId, { created, skipped });
  });
  return { created, skipped };
}

/** Cria, numa só operação, as salas (disciplina × turma) escolhidas, com professor atribuído; ignora as que já existem. */
export async function provisionRooms(db: Db, actor: Actor, orgId: string, classGroupId: string, items: { schoolSubjectId: string; teacherId?: string | null }[]) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  if (!isUuid(classGroupId) || items.length === 0 || items.length > 40) throw new ValidationError("invalid_input", "items");
  const g = await q1(db, "select 1 from class_groups where id=$1 and org_id=$2", [classGroupId, orgId]);
  if (!g) throw new NotFoundError();
  let created = 0, skipped = 0;
  await db.tx(async (t) => {
    for (const it of items) {
      if (!isUuid(it.schoolSubjectId)) throw new NotFoundError();
      const ss = await q1<{ id: string; definitionId: string | null; name: string; color: string | null }>(t,
        "select s.id, s.definition_id, s.name, d.color from school_subjects s left join subject_definitions d on d.id=s.definition_id where s.id=$1 and s.org_id=$2", [it.schoolSubjectId, orgId]);
      if (!ss) throw new NotFoundError();
      let teacherId: string | null = null;
      if (it.teacherId) {
        const tm = await q1<{ role: string }>(t, "select role from memberships where org_id=$1 and user_id=$2 and status='active'", [orgId, it.teacherId]);
        if (!tm || !["teacher", "coordinator", "org_admin"].includes(tm.role)) throw new ValidationError("role_mismatch", "teacherId");
        teacherId = it.teacherId;
      }
      const ex = await q1(t, "select 1 from subjects where class_group_id=$1 and school_subject_id=$2 and archived_at is null", [classGroupId, ss.id]);
      if (ex) { skipped++; continue; }
      await t.query("insert into subjects(scope, org_id, class_group_id, teacher_id, name, color, definition_id, school_subject_id) values ('org',$1,$2,$3,$4,$5,$6,$7)", [orgId, classGroupId, teacherId, ss.name, ss.color ?? "blue", ss.definitionId, ss.id]);
      if (teacherId) await t.query("insert into class_group_members(class_group_id, org_id, user_id, role) values ($1,$2,$3,'teacher') on conflict do nothing", [classGroupId, orgId, teacherId]);
      created++;
    }
    await audit(t, orgId, actor.id, "rooms.provisioned", "class_group", classGroupId, { created, skipped });
  });
  return { created, skipped };
}

/* ───────── Códigos de adesão a turmas ───────── */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O/1/I
const normCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
const codeHash = (n: string) => hashToken(`join:${n}`);
const fmt = (n: string) => `${n.slice(0, 5)}-${n.slice(5)}`;
const VALID = "revoked_at is null and expires_at > now() and uses < max_uses";

async function requireClassStaff(db: Db, actor: Actor, orgId: string, classGroupId: string) {
  const m = await requireOrgRole(db, actor, orgId, [...MANAGER_ROLES, "teacher"]);
  const g = await q1(db, "select 1 from class_groups where id=$1 and org_id=$2", [classGroupId, orgId]);
  if (!g) throw new NotFoundError();
  if (m.role === "teacher") {
    const t = await q1(db, "select 1 from class_group_members where class_group_id=$1 and user_id=$2 and role='teacher'", [classGroupId, actor.id]);
    if (!t) throw new NotFoundError();
  }
}

/** Devolve o código em claro UMA vez; só o hash fica guardado. Gerar um novo não revoga os anteriores (ver revokeJoinCode). */
export async function createJoinCode(db: Db, actor: Actor, orgId: string, classGroupId: string, opts: { days?: number; maxUses?: number } = {}): Promise<{ code: string; expiresAt: Date }> {
  if (!isUuid(classGroupId)) throw new NotFoundError();
  await requireClassStaff(db, actor, orgId, classGroupId);
  const days = Math.min(Math.max(opts.days ?? 14, 1), 90), maxUses = Math.min(Math.max(opts.maxUses ?? 100, 1), 1000);
  await rateLimit(db, `joincode-create:${actor.id}`, 20, 3600);
  for (let i = 0; i < 5; i++) {
    const n = Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    const exp = new Date(Date.now() + days * 86400_000);
    const r = await db.query("insert into join_codes(org_id, class_group_id, code_hash, hint, expires_at, max_uses, created_by) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing returning id", [orgId, classGroupId, codeHash(n), n.slice(-2), exp, maxUses, actor.id]);
    if (r.length) { await audit(db, orgId, actor.id, "join_code.created", "class_group", classGroupId, { days, maxUses }); return { code: fmt(n), expiresAt: exp }; }
  }
  throw new Error("code_generation_failed");
}

export type JoinCodeInfo = { id: string; classGroupId: string; hint: string; expiresAt: Date; maxUses: number; uses: number; active: boolean };
export async function listJoinCodes(db: Db, actor: Actor, orgId: string, classGroupId: string): Promise<JoinCodeInfo[]> {
  if (!isUuid(classGroupId)) throw new NotFoundError();
  await requireClassStaff(db, actor, orgId, classGroupId);
  return q<JoinCodeInfo>(db, `select id, class_group_id, hint, expires_at, max_uses, uses, (${VALID}) as active from join_codes where org_id=$1 and class_group_id=$2 order by created_at desc limit 20`, [orgId, classGroupId]);
}
export async function revokeJoinCode(db: Db, actor: Actor, orgId: string, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const c = await q1<{ classGroupId: string }>(db, "select class_group_id from join_codes where id=$1 and org_id=$2", [id, orgId]);
  if (!c) throw new NotFoundError();
  await requireClassStaff(db, actor, orgId, c.classGroupId);
  await db.query("update join_codes set revoked_at=now() where id=$1 and revoked_at is null", [id]);
  await audit(db, orgId, actor.id, "join_code.revoked", "class_group", c.classGroupId);
}

type Found = { id: string; orgId: string; classGroupId: string; orgName: string; orgSlug: string; className: string };
async function findCode(db: Db, raw: string): Promise<Found | null> {
  const n = normCode(raw);
  if (n.length !== 10) return null;
  return q1<Found>(db, `select c.id, c.org_id, c.class_group_id, o.name as org_name, o.slug as org_slug, g.name as class_name
    from join_codes c join organizations o on o.id=c.org_id join class_groups g on g.id=c.class_group_id
    where c.code_hash=$1 and c.${VALID.replace(/ and /g, " and c.")} and o.status in ('active','trial')`, [codeHash(n)]);
}

/** Pré-visualização mínima (escola e turma). Mensagem de erro única para inválido/expirado/revogado/esgotado. */
export async function previewJoinCode(db: Db, actor: Actor, raw: string) {
  await rateLimit(db, `join:${actor.id}`, 10, 900);
  const f = await findCode(db, raw);
  if (!f) throw new ValidationError("invalid_code", "code");
  const already = await q1(db, "select 1 from class_group_members where class_group_id=$1 and user_id=$2", [f.classGroupId, actor.id]);
  return { orgName: f.orgName, className: f.className, alreadyMember: !!already };
}

/** Adesão como ALUNO. Nunca eleva papéis nem altera quem já é professor/gestor; nunca dá acesso a outras turmas. */
export async function redeemJoinCode(db: Db, actor: Actor, raw: string): Promise<{ orgSlug: string; className: string }> {
  await rateLimit(db, `join:${actor.id}`, 10, 900);
  const f = await findCode(db, raw);
  if (!f) throw new ValidationError("invalid_code", "code");
  return db.tx(async (t) => {
    const mem = await q1<{ role: string; status: string }>(t, "select role, status from memberships where org_id=$1 and user_id=$2", [f.orgId, actor.id]);
    if (mem && (mem.status !== "active" || mem.role === "guardian")) throw new ValidationError("invalid_code", "code");
    const inClass = await q1(t, "select 1 from class_group_members where class_group_id=$1 and user_id=$2", [f.classGroupId, actor.id]);
    if (inClass) return { orgSlug: f.orgSlug, className: f.className }; // idempotente: não gasta utilizações
    if (mem && mem.role !== "student") return { orgSlug: f.orgSlug, className: f.className }; // staff: sem alterações de papel
    const used = await q1(t, `update join_codes set uses=uses+1 where id=$1 and ${VALID} returning id`, [f.id]);
    if (!used) throw new ValidationError("invalid_code", "code");
    if (!mem) await t.query("insert into memberships(org_id, user_id, role) values ($1,$2,'student')", [f.orgId, actor.id]);
    await t.query("insert into class_group_members(class_group_id, org_id, user_id, role) values ($1,$2,$3,'student') on conflict do nothing", [f.classGroupId, f.orgId, actor.id]);
    await audit(t, f.orgId, actor.id, "join_code.redeemed", "class_group", f.classGroupId);
    return { orgSlug: f.orgSlug, className: f.className };
  }).finally(forgetRequestCache);
}

/* ───────── Minhas turmas (salas de todas as escolas) ───────── */
export type RoomCard = SubjectRow & { orgName: string; orgSlug: string; groupName: string; teacherName: string | null; role: string };
export async function myRooms(db: Db, actor: Actor): Promise<RoomCard[]> {
  const orgs = await listMyOrgs(db, actor);
  const out: RoomCard[] = [];
  for (const o of orgs) {
    if (o.role === "guardian") continue;
    const manager = MANAGER_ROLES.includes(o.role);
    const rows = await q<RoomCard>(db, `select s.*, g.name as group_name, u.name as teacher_name from subjects s
      join class_groups g on g.id=s.class_group_id left join users u on u.id=s.teacher_id
      where s.scope='org' and s.org_id=$1 and s.archived_at is null
        and ($2::boolean or s.teacher_id=$3
          or exists (select 1 from class_group_members x where x.class_group_id=s.class_group_id and x.user_id=$3 and (x.role='student' or (x.role='teacher' and s.teacher_id is null))))
      order by g.name, s.name`, [o.id, manager, actor.id]);
    for (const r of rows) out.push({ ...r, orgName: o.name, orgSlug: o.slug, role: o.role });
  }
  return out;
}

/** Todos os códigos recentes da escola numa só consulta (gestores): evita N consultas por turma na página de Gestão. */
export async function listOrgJoinCodes(db: Db, actor: Actor, orgId: string): Promise<Map<string, JoinCodeInfo[]>> {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  const rows = await q<JoinCodeInfo>(db, `select id, class_group_id, hint, expires_at, max_uses, uses, (${VALID}) as active from join_codes where org_id=$1 order by created_at desc limit 200`, [orgId]);
  const m = new Map<string, JoinCodeInfo[]>(); for (const r of rows) { const l = m.get(r.classGroupId) ?? []; if (l.length < 5) l.push(r); m.set(r.classGroupId, l); }
  return m;
}
