/**
 * Autorização server-side. TODAS as leituras/escritas de recursos passam por aqui.
 * Regra de ouro: sem membership ativa → NotFound (não revelar existência).
 * O administrador da plataforma NÃO tem acesso a conteúdo de escolas nem a notas pessoais por defeito.
 */
import { memo } from "./reqMemo";
import type { Db } from "./db/client";
import { q, q1, isUuid } from "./db/util";
import { ForbiddenError, NotFoundError } from "./errors";

export type Actor = { id: string; isPlatformAdmin: boolean };
export type OrgRole = "student" | "teacher" | "coordinator" | "org_admin" | "guardian" | "moderator";
export const MANAGER_ROLES: OrgRole[] = ["org_admin", "coordinator"];

export type Membership = { id: string; orgId: string; userId: string; role: OrgRole; status: "active" | "suspended" };

export async function getMembership(db: Db, actor: Actor, orgId: string): Promise<Membership | null> {
  if (!isUuid(orgId)) return null;
  const m = await memo(db, `mem:${orgId}:${actor.id}`, () => q1<Membership>(db, "select id, org_id, user_id, role, status from memberships where org_id=$1 and user_id=$2", [orgId, actor.id]));
  return m && m.status === "active" ? m : null;
}

export async function requireMember(db: Db, actor: Actor, orgId: string): Promise<Membership> {
  const m = await getMembership(db, actor, orgId);
  if (!m) throw new NotFoundError();
  return m;
}

export async function requireOrgRole(db: Db, actor: Actor, orgId: string, roles: OrgRole[]): Promise<Membership> {
  const m = await requireMember(db, actor, orgId);
  if (!roles.includes(m.role)) throw new ForbiddenError();
  return m;
}

export type SubjectRow = {
  id: string; scope: "personal" | "org"; userId: string | null; orgId: string | null; classGroupId: string | null;
  teacherId: string | null; name: string; description: string; color: string; archivedAt: Date | null; createdAt: Date;
};
export type SubjectAccess = { subject: SubjectRow; canView: boolean; canManage: boolean; isStaff: boolean };

/** Resolve o acesso de `actor` a uma disciplina; null = não existe ou sem acesso. */
export async function subjectAccess(db: Db, actor: Actor, subjectId: string): Promise<SubjectAccess | null> {
  if (!isUuid(subjectId)) return null;
  const s = await memo(db, `subj:${subjectId}`, () => q1<SubjectRow>(db, "select * from subjects where id=$1", [subjectId]));
  if (!s) return null;
  if (s.scope === "personal") {
    return s.userId === actor.id ? { subject: s, canView: true, canManage: true, isStaff: true } : null;
  }
  const m = await getMembership(db, actor, s.orgId!);
  if (!m) return null;
  const manager = MANAGER_ROLES.includes(m.role);
  const cgm = await q1<{ role: string }>(db, "select role from class_group_members where class_group_id=$1 and user_id=$2", [s.classGroupId, actor.id]);
  // Sala com titular atribuído: só o titular (e gestores) a gerem. Salas antigas sem titular mantêm a regra da turma.
  const teaches = s.teacherId ? s.teacherId === actor.id : cgm?.role === "teacher";
  const canManage = manager || (m.role === "teacher" && teaches);
  const canView = canManage || (m.role === "student" && cgm?.role === "student");
  return canView ? { subject: s, canView, canManage, isStaff: canManage } : null;
}

export async function requireSubject(db: Db, actor: Actor, subjectId: string, need: "view" | "manage" = "view"): Promise<SubjectAccess> {
  const a = await subjectAccess(db, actor, subjectId);
  if (!a) throw new NotFoundError();
  if (need === "manage" && !a.canManage) throw new ForbiddenError();
  return a;
}

/** IDs de turmas onde o utilizador participa numa organização. */
export async function myGroupIds(db: Db, actor: Actor, orgId: string): Promise<string[]> {
  const rows = await q<{ classGroupId: string }>(db, "select class_group_id from class_group_members where org_id=$1 and user_id=$2", [orgId, actor.id]);
  return rows.map((r) => r.classGroupId);
}

export async function audit(db: Db, orgId: string | null, actorId: string | null, action: string, targetType?: string, targetId?: string, meta: Record<string, unknown> = {}) {
  // Nunca registar conteúdos, palavras-passe ou tokens em meta.
  await db.query("insert into audit_events(org_id, actor_id, action, target_type, target_id, meta) values ($1,$2,$3,$4,$5,$6)", [orgId, actorId, action, targetType ?? null, targetId ?? null, JSON.stringify(meta)]);
}
