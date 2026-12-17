import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, requireOrgRole, MANAGER_ROLES, type Actor } from "../authz";
import { NotFoundError, ValidationError } from "../errors";
import { build, type Gradebook } from "./gradebook";

export async function linkGuardian(db: Db, actor: Actor, orgId: string, guardianId: string, studentId: string) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  if (!isUuid(guardianId) || !isUuid(studentId)) throw new ValidationError("invalid_input", "guardian");
  const g = await q1(db, "select 1 from memberships where org_id=$1 and user_id=$2 and role='guardian' and status='active'", [orgId, guardianId]);
  const s = await q1(db, "select 1 from memberships where org_id=$1 and user_id=$2 and role='student' and status='active'", [orgId, studentId]);
  if (!g || !s) throw new ValidationError("role_mismatch", "guardian");
  await db.query("insert into guardian_links(org_id, guardian_id, student_id, created_by) values ($1,$2,$3,$4) on conflict do nothing", [orgId, guardianId, studentId, actor.id]);
  await audit(db, orgId, actor.id, "guardian.linked", "user", studentId, { guardianId });
}
export async function unlinkGuardian(db: Db, actor: Actor, orgId: string, guardianId: string, studentId: string) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  await db.query("delete from guardian_links where org_id=$1 and guardian_id=$2 and student_id=$3", [orgId, guardianId, studentId]);
  await audit(db, orgId, actor.id, "guardian.unlinked", "user", studentId, { guardianId });
}
export async function listLinks(db: Db, actor: Actor, orgId: string) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  return q<{ guardianId: string; guardianName: string; studentId: string; studentName: string }>(db, `select l.guardian_id, g.name guardian_name, l.student_id, s.name student_name from guardian_links l
    join users g on g.id=l.guardian_id join users s on s.id=l.student_id where l.org_id=$1 order by g.name, s.name`, [orgId]);
}

/** Educandos ligados ao encarregado autenticado (e só esses; membros suspensos não contam). */
export async function myChildren(db: Db, actor: Actor, orgId: string) {
  return q<{ studentId: string; name: string }>(db, `select l.student_id, u.name from guardian_links l
    join memberships mg on mg.org_id=l.org_id and mg.user_id=l.guardian_id and mg.status='active' and mg.role='guardian'
    join memberships ms on ms.org_id=l.org_id and ms.user_id=l.student_id and ms.status='active'
    join users u on u.id=l.student_id where l.org_id=$1 and l.guardian_id=$2 order by u.name`, [orgId, actor.id]);
}
export type ChildSubject = { subjectId: string; subjectName: string; grades: Gradebook; upcoming: { title: string; dueAt: Date; submitted: boolean }[] };
/** Vista do encarregado: só notas DEVOLVIDAS, prazos e estado de entrega. Nunca notas pessoais, mensagens ou conteúdo das entregas. */
export async function childOverview(db: Db, actor: Actor, orgId: string, studentId: string): Promise<{ name: string; subjects: ChildSubject[] }> {
  const child = (await myChildren(db, actor, orgId)).find((c) => c.studentId === studentId);
  if (!child) throw new NotFoundError();
  const subjects = await q<{ id: string; name: string; classGroupId: string }>(db, `select s.id, s.name, s.class_group_id from subjects s join class_group_members m on m.class_group_id=s.class_group_id and m.user_id=$2 and m.role='student'
    where s.org_id=$1 and s.scope='org' and s.archived_at is null order by s.name`, [orgId, studentId]);
  const out: ChildSubject[] = [];
  for (const s of subjects) {
    const grades = await build(db, s.id, s.classGroupId, studentId);
    const upcoming = await q<{ title: string; dueAt: Date; submitted: boolean }>(db, `select a.title, a.due_at, exists(select 1 from submissions x where x.assignment_id=a.id and x.student_id=$2) submitted
      from assignments a where a.subject_id=$1 and a.status='published' and a.due_at > now() - interval '1 day' order by a.due_at limit 10`, [s.id, studentId]);
    out.push({ subjectId: s.id, subjectName: s.name, grades, upcoming });
  }
  return { name: child.name, subjects: out };
}
