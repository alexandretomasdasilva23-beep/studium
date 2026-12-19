import { memo, forgetRequestCache } from "../reqMemo";
import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, getMembership, requireMember, requireOrgRole, MANAGER_ROLES, type Actor, type OrgRole } from "../authz";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { hashToken, newToken } from "../auth/password";
import { slugify } from "@/lib/slug";

const ROLES = ["student", "teacher", "coordinator", "org_admin", "guardian", "moderator"] as const;
export type Org = { id: string; name: string; slug: string; status: string; settings: Record<string, boolean>; gradeScale: number };
export type MyOrg = Org & { role: OrgRole };

export async function listMyOrgs(db: Db, actor: Actor): Promise<MyOrg[]> {
  return memo(db, `orgs:${actor.id}`, () => q<MyOrg>(db, `select o.id, o.name, o.slug, o.status, o.settings, o.grade_scale, m.role from memberships m join organizations o on o.id=m.org_id where m.user_id=$1 and m.status='active' order by o.name`, [actor.id]));
}

export async function getOrgBySlug(db: Db, actor: Actor, slug: string): Promise<MyOrg> {
  const o = (await listMyOrgs(db, actor)).find((x) => x.slug === slug);
  if (!o) throw new NotFoundError();
  return o;
}

export async function createOrganization(db: Db, actor: Actor, nameRaw: string): Promise<Org> {
  const name = z.string().trim().min(2).max(120).safeParse(nameRaw);
  if (!name.success) throw new ValidationError("invalid_input", "name");
  forgetRequestCache();
  return db.tx(async (t) => {
    let slug = slugify(name.data);
    for (let i = 0; i < 20; i++) {
      const candidate = i === 0 ? slug : `${slug.slice(0, 44)}-${i + 1}`;
      if (!(await q1(t, "select 1 from organizations where slug=$1", [candidate]))) { slug = candidate; break; }
    }
    const org = await q1<Org>(t, "insert into organizations(name, slug, status, created_by) values ($1,$2,'trial',$3) returning id, name, slug, status, settings, grade_scale", [name.data, slug, actor.id]);
    await t.query("insert into memberships(org_id, user_id, role) values ($1,$2,'org_admin')", [org!.id, actor.id]);
    await audit(t, org!.id, actor.id, "org.created", "organization", org!.id);
    return org!;
  }).finally(forgetRequestCache);
}

// ---------- Turmas ----------
export type ClassGroup = { id: string; name: string; schoolYear: string; memberCount: number };

export async function listClassGroups(db: Db, actor: Actor, orgId: string): Promise<ClassGroup[]> {
  const m = await getMembership(db, actor, orgId);
  if (!m) throw new NotFoundError();
  const manager = MANAGER_ROLES.includes(m.role);
  return q<ClassGroup>(db, `
    select g.id, g.name, g.school_year,
      (select count(*)::int from class_group_members x where x.class_group_id=g.id) as member_count
    from class_groups g
    where g.org_id=$1 and ($2::boolean or exists (select 1 from class_group_members x where x.class_group_id=g.id and x.user_id=$3))
    order by g.school_year desc, g.name`, [orgId, manager, actor.id]);
}

export async function createClassGroup(db: Db, actor: Actor, orgId: string, input: { name: string; schoolYear?: string }): Promise<ClassGroup> {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  const p = z.object({ name: z.string().trim().min(1).max(120), schoolYear: z.string().trim().max(20).default("") }).safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", "name");
  const dup = await q1(db, "select 1 from class_groups where org_id=$1 and name=$2 and school_year=$3", [orgId, p.data.name, p.data.schoolYear]);
  if (dup) throw new ValidationError("duplicate", "name");
  const g = await q1<ClassGroup>(db, "insert into class_groups(org_id, name, school_year) values ($1,$2,$3) returning id, name, school_year, 0 as member_count", [orgId, p.data.name, p.data.schoolYear]);
  await audit(db, orgId, actor.id, "class_group.created", "class_group", g!.id);
  return g!;
}

export type Member = { userId: string; name: string; email: string; role: OrgRole; status: string };
export async function listMembers(db: Db, actor: Actor, orgId: string): Promise<Member[]> {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  return q<Member>(db, "select u.id as user_id, u.name, u.email, m.role, m.status from memberships m join users u on u.id=m.user_id where m.org_id=$1 order by m.role, u.name", [orgId]);
}

export async function changeMemberRole(db: Db, actor: Actor, orgId: string, userId: string, role: string) {
  const me = await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  if (!ROLES.includes(role as OrgRole) || !isUuid(userId)) throw new ValidationError("invalid_input", "role");
  const target = await q1<{ role: OrgRole }>(db, "select role from memberships where org_id=$1 and user_id=$2", [orgId, userId]);
  if (!target) throw new NotFoundError();
  // Só org_admin atribui/retira org_admin (impede escalada por coordenadores).
  if ((role === "org_admin" || target.role === "org_admin") && me.role !== "org_admin") throw new ForbiddenError();
  if (target.role === "org_admin" && role !== "org_admin") {
    const admins = await q1<{ n: number }>(db, "select count(*)::int n from memberships where org_id=$1 and role='org_admin' and status='active'", [orgId]);
    if ((admins?.n ?? 0) <= 1) throw new ValidationError("last_admin", "role");
  }
  await db.query("update memberships set role=$3 where org_id=$1 and user_id=$2", [orgId, userId, role]);
  forgetRequestCache();
  await audit(db, orgId, actor.id, "member.role_changed", "user", userId, { from: target.role, to: role });
}

export async function assignToClassGroup(db: Db, actor: Actor, orgId: string, classGroupId: string, userId: string, role: "student" | "teacher") {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  if (!isUuid(classGroupId) || !isUuid(userId)) throw new NotFoundError();
  const g = await q1(db, "select 1 from class_groups where id=$1 and org_id=$2", [classGroupId, orgId]);
  const mem = await q1<{ role: OrgRole }>(db, "select role from memberships where org_id=$1 and user_id=$2 and status='active'", [orgId, userId]);
  if (!g || !mem) throw new NotFoundError();
  if (role === "teacher" && !["teacher", "coordinator", "org_admin"].includes(mem.role)) throw new ValidationError("role_mismatch", "role");
  if (role === "student" && mem.role !== "student") throw new ValidationError("role_mismatch", "role");
  await db.query("insert into class_group_members(class_group_id, org_id, user_id, role) values ($1,$2,$3,$4) on conflict (class_group_id, user_id) do update set role=$4", [classGroupId, orgId, userId, role]);
  await audit(db, orgId, actor.id, "class_group.member_added", "class_group", classGroupId, { userId, role });
}

export async function listGroupMembers(db: Db, actor: Actor, orgId: string, classGroupId: string) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  return q<{ userId: string; name: string; role: string }>(db, "select u.id as user_id, u.name, x.role from class_group_members x join users u on u.id=x.user_id where x.class_group_id=$1 and x.org_id=$2 order by x.role, u.name", [classGroupId, orgId]);
}

// ---------- Convites ----------
const INVITE_DAYS = 7;
export type Invitation = { id: string; email: string; role: OrgRole; classGroupId: string | null; expiresAt: Date; acceptedAt: Date | null; revokedAt: Date | null; createdAt: Date };

/** Cria convite de utilização única. O token só existe no link devolvido (guardamos apenas o hash). */
export async function createInvitation(db: Db, actor: Actor, orgId: string, input: { email: string; role: string; classGroupId?: string | null }): Promise<{ invitation: Invitation; token: string }> {
  const me = await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  const p = z.object({ email: z.string().trim().toLowerCase().email().max(254), role: z.enum(ROLES), classGroupId: z.string().uuid().nullish() }).safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? "email"));
  if (p.data.role === "org_admin" && me.role !== "org_admin") throw new ForbiddenError();
  if (p.data.classGroupId) {
    const g = await q1(db, "select 1 from class_groups where id=$1 and org_id=$2", [p.data.classGroupId, orgId]);
    if (!g) throw new NotFoundError();
  }
  const token = newToken();
  const inv = await q1<Invitation>(db, `insert into invitations(org_id, email, role, class_group_id, token_hash, expires_at, created_by)
    values ($1,$2,$3,$4,$5, now() + ($6 || ' days')::interval, $7)
    returning id, email, role, class_group_id, expires_at, accepted_at, revoked_at, created_at`,
    [orgId, p.data.email, p.data.role, p.data.classGroupId ?? null, hashToken(token), String(INVITE_DAYS), actor.id]);
  const org = await q1<{ name: string }>(db, "select name from organizations where id=$1", [orgId]);
  await db.query("insert into email_outbox(to_email, subject, body) values ($1,$2,$3)", [p.data.email, `Convite para ${org?.name}`, `Aceite o convite em /convite/${token}`]);
  await audit(db, orgId, actor.id, "invitation.created", "invitation", inv!.id, { role: p.data.role });
  return { invitation: inv!, token };
}

export async function listInvitations(db: Db, actor: Actor, orgId: string): Promise<Invitation[]> {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  return q<Invitation>(db, "select id, email, role, class_group_id, expires_at, accepted_at, revoked_at, created_at from invitations where org_id=$1 order by created_at desc limit 100", [orgId]);
}

export async function revokeInvitation(db: Db, actor: Actor, orgId: string, id: string) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  if (!isUuid(id)) throw new NotFoundError();
  await db.query("update invitations set revoked_at=now() where id=$1 and org_id=$2 and accepted_at is null", [id, orgId]);
  await audit(db, orgId, actor.id, "invitation.revoked", "invitation", id);
}

export async function previewInvitation(db: Db, token: string): Promise<{ orgName: string; role: OrgRole; email: string } | null> {
  const r = await q1<{ orgName: string; role: OrgRole; email: string }>(db,
    `select o.name as org_name, i.role, i.email from invitations i join organizations o on o.id=i.org_id
     where i.token_hash=$1 and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()`, [hashToken(token)]);
  return r;
}

/**
 * Aceita convite. Condições: não usado, não revogado, não expirado e o email da conta tem de coincidir
 * com o do convite (impede que um link reencaminhado conceda acesso a terceiros). Uso único, atómico.
 */
export async function acceptInvitation(db: Db, actor: Actor, userEmail: string, token: string): Promise<{ orgSlug: string }> {
  return db.tx(async (t) => {
    const inv = await q1<{ id: string; orgId: string; email: string; role: OrgRole; classGroupId: string | null }>(t,
      `update invitations set accepted_at=now(), accepted_by=$2
       where token_hash=$1 and accepted_at is null and revoked_at is null and expires_at > now() and lower(email)=lower($3)
       returning id, org_id, email, role, class_group_id`, [hashToken(token), actor.id, userEmail]);
    if (!inv) throw new NotFoundError("invite_invalid");
    const existing = await q1<{ role: OrgRole }>(t, "select role from memberships where org_id=$1 and user_id=$2", [inv.orgId, actor.id]);
    if (!existing) {
      await t.query("insert into memberships(org_id, user_id, role) values ($1,$2,$3)", [inv.orgId, actor.id, inv.role]);
    } else {
      await t.query("update memberships set status='active' where org_id=$1 and user_id=$2", [inv.orgId, actor.id]);
      // Convite nunca rebaixa nem eleva silenciosamente um membro existente.
    }
    const effective = existing?.role ?? inv.role;
    if (inv.classGroupId && (effective === "student" || effective === "teacher")) {
      await t.query("insert into class_group_members(class_group_id, org_id, user_id, role) values ($1,$2,$3,$4) on conflict do nothing", [inv.classGroupId, inv.orgId, actor.id, effective]);
    }
    await audit(t, inv.orgId, actor.id, "invitation.accepted", "invitation", inv.id);
    const org = await q1<{ slug: string }>(t, "select slug from organizations where id=$1", [inv.orgId]);
    return { orgSlug: org!.slug };
  }).finally(forgetRequestCache);
}

export async function listAudit(db: Db, actor: Actor, orgId: string) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  return q<{ id: string; action: string; targetType: string | null; createdAt: Date; actorName: string | null }>(db,
    "select a.id, a.action, a.target_type, a.created_at, u.name as actor_name from audit_events a left join users u on u.id=a.actor_id where a.org_id=$1 order by a.created_at desc limit 50", [orgId]);
}

/** Importação controlada (CSV: email,papel,turma). Máx. 200 linhas; erros por linha; tokens devolvidos uma única vez. */
export async function importInvitations(db: Db, actor: Actor, orgId: string, csv: string) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  const { parseCsv } = await import("./study");
  if (csv.length > 100_000) throw new ValidationError("too_large", "csv");
  const rows = parseCsv(csv).filter((r, i) => !(i === 0 && /^email$/i.test((r[0] ?? "").trim())));
  if (rows.length > 200) throw new ValidationError("too_many_rows", "csv");
  const groups = await q<{ id: string; name: string }>(db, "select id, name from class_groups where org_id=$1", [orgId]);
  const created: { email: string; token: string }[] = []; const errors: { line: number; code: string }[] = [];
  for (const [i, r] of rows.entries()) {
    const gname = (r[2] ?? "").trim();
    const g = gname ? groups.find((x) => x.name === gname) : null;
    if (gname && !g) { errors.push({ line: i + 1, code: "unknown_class" }); continue; }
    try { const c = await createInvitation(db, actor, orgId, { email: (r[0] ?? "").trim(), role: (r[1] ?? "student").trim() || "student", classGroupId: g?.id }); created.push({ email: c.invitation.email, token: c.token }); }
    catch (e) { errors.push({ line: i + 1, code: e instanceof ValidationError ? e.code : "error" }); }
  }
  await audit(db, orgId, actor.id, "invitation.imported", "organization", orgId, { count: created.length });
  return { created, errors };
}

/** Escala de notas da escola (afeta como as notas são normalizadas e apresentadas na pauta). Só org_admin. */
export async function setGradeScale(db: Db, actor: Actor, orgId: string, scale: number) {
  await requireOrgRole(db, actor, orgId, ["org_admin"]);
  if (![5, 10, 20, 100].includes(scale)) throw new ValidationError("invalid_input", "scale");
  await db.query("update organizations set grade_scale=$2 where id=$1", [orgId, scale]);
  await audit(db, orgId, actor.id, "org.grade_scale", "organization", orgId, { scale });
}

/* ───────── Períodos de avaliação ───────── */
export type GradingPeriod = { id: string; name: string; startsOn: string; endsOn: string };
export async function listPeriods(db: Db, actor: Actor, orgId: string): Promise<GradingPeriod[]> {
  await requireMember(db, actor, orgId);
  return q<GradingPeriod>(db, "select id, name, to_char(starts_on,'YYYY-MM-DD') starts_on, to_char(ends_on,'YYYY-MM-DD') ends_on from grading_periods where org_id=$1 order by starts_on", [orgId]);
}
export async function createPeriod(db: Db, actor: Actor, orgId: string, i: { name: string; startsOn: string; endsOn: string }) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  const name = i.name.trim();
  if (!name || name.length > 60 || !ok(i.startsOn) || !ok(i.endsOn)) throw new ValidationError("invalid_input", "name");
  if (i.endsOn < i.startsOn) throw new ValidationError("end_before_start", "endsOn");
  const overlap = await q1(db, "select 1 from grading_periods where org_id=$1 and starts_on <= $3::date and ends_on >= $2::date", [orgId, i.startsOn, i.endsOn]);
  if (overlap) throw new ValidationError("period_overlap", "startsOn");
  await db.query("insert into grading_periods(org_id, name, starts_on, ends_on) values ($1,$2,$3,$4)", [orgId, name, i.startsOn, i.endsOn]);
  await audit(db, orgId, actor.id, "org.period_created", "organization", orgId, { name });
}
export async function deletePeriod(db: Db, actor: Actor, orgId: string, id: string) {
  await requireOrgRole(db, actor, orgId, MANAGER_ROLES);
  if (!isUuid(id)) throw new NotFoundError();
  await db.query("delete from grading_periods where id=$1 and org_id=$2", [id, orgId]);
}
