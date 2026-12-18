import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, getMembership, requireOrgRole, requireSubject, MANAGER_ROLES, type Actor } from "../authz";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { expand, type Occurrence } from "@/lib/recurrence";
import { isValidTimeZone, parseLocal } from "@/lib/tz";

export const EVENT_KINDS = ["class", "exam", "assignment", "study", "meeting", "school", "personal"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

type EventRow = {
  id: string; scope: "personal" | "org"; userId: string | null; orgId: string | null; classGroupId: string | null; subjectId: string | null;
  kind: EventKind; title: string; description: string; startsAt: Date; endsAt: Date; timezone: string;
  recurWeekly: boolean; recurUntil: string | null; exceptions: string[]; createdBy: string; cancelledAt: Date | null;
};
export type AgendaItem = Occurrence & { title: string; kind: EventKind; scope: "personal" | "org"; orgId: string | null; orgName: string | null; subjectId: string | null; subjectName: string | null; groupName: string | null; description: string; timezone: string; cancelled: boolean; canEdit: boolean };

const EV_COLS = `e.id, e.scope, e.user_id, e.org_id, e.class_group_id, e.subject_id, e.kind, e.title, e.description, e.starts_at, e.ends_at, e.timezone,
  e.recur_weekly, to_char(e.recur_until,'YYYY-MM-DD') as recur_until, (select coalesce(array_agg(to_char(x,'YYYY-MM-DD')),'{}') from unnest(e.exceptions) x) as exceptions, e.created_by, e.cancelled_at`;

const createSchema = z.object({
  title: z.string().trim().min(1).max(160),
  kind: z.enum(EVENT_KINDS),
  description: z.string().trim().max(2000).default(""),
  date: z.string(), startTime: z.string(), endTime: z.string(),
  timezone: z.string().refine(isValidTimeZone),
  weeklyUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  subjectId: z.string().uuid().nullish(),
  classGroupId: z.string().uuid().nullish(),
});

function times(p: z.infer<typeof createSchema>) {
  const s = parseLocal(p.date, p.startTime, p.timezone), e = parseLocal(p.date, p.endTime, p.timezone);
  if (!s) throw new ValidationError("invalid_date", "date");
  if (!e || e < s) throw new ValidationError("end_before_start", "endTime");
  return { s, e };
}

export async function createPersonalEvent(db: Db, actor: Actor, input: unknown): Promise<string> {
  const p = createSchema.safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? ""));
  if (p.data.kind === "school") throw new ValidationError("invalid_input", "kind");
  const { s, e } = times(p.data);
  if (p.data.subjectId) await requireSubject(db, actor, p.data.subjectId, "view");
  return (await q1<{ id: string }>(db, `insert into events(scope, user_id, subject_id, kind, title, description, starts_at, ends_at, timezone, recur_weekly, recur_until, created_by)
    values ('personal',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$1) returning id`,
    [actor.id, p.data.subjectId ?? null, p.data.kind, p.data.title, p.data.description, s, e, p.data.timezone, !!p.data.weeklyUntil, p.data.weeklyUntil ?? null]))!.id;
}

/** Evento de organização: gestores (toda a escola/turmas) ou professor da turma (apenas as suas turmas). */
export async function createOrgEvent(db: Db, actor: Actor, orgId: string, input: unknown): Promise<string> {
  const p = createSchema.safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? ""));
  const m = await requireOrgRole(db, actor, orgId, [...MANAGER_ROLES, "teacher"]);
  const { s, e } = times(p.data);
  let groupId = p.data.classGroupId ?? null;
  if (p.data.subjectId) {
    const a = await requireSubject(db, actor, p.data.subjectId, "manage");
    if (a.subject.orgId !== orgId) throw new NotFoundError();
    groupId = a.subject.classGroupId; // o evento herda a turma da disciplina
  }
  if (groupId) {
    const g = await q1(db, "select 1 from class_groups where id=$1 and org_id=$2", [groupId, orgId]);
    if (!g) throw new NotFoundError();
    if (m.role === "teacher") {
      const t = await q1(db, "select 1 from class_group_members where class_group_id=$1 and user_id=$2 and role='teacher'", [groupId, actor.id]);
      if (!t) throw new ForbiddenError();
    }
  } else if (m.role === "teacher") {
    throw new ForbiddenError(); // eventos de toda a escola só para gestores
  }
  const id = (await q1<{ id: string }>(db, `insert into events(scope, org_id, class_group_id, subject_id, kind, title, description, starts_at, ends_at, timezone, recur_weekly, recur_until, created_by)
    values ('org',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
    [orgId, groupId, p.data.subjectId ?? null, p.data.kind, p.data.title, p.data.description, s, e, p.data.timezone, !!p.data.weeklyUntil, p.data.weeklyUntil ?? null, actor.id]))!.id;
  await audit(db, orgId, actor.id, "event.created", "event", id);
  return id;
}

async function loadEvent(db: Db, actor: Actor, id: string): Promise<EventRow> {
  if (!isUuid(id)) throw new NotFoundError();
  const e = await q1<EventRow>(db, `select ${EV_COLS} from events e where e.id=$1`, [id]);
  if (!e) throw new NotFoundError();
  if (e.scope === "personal") { if (e.userId !== actor.id) throw new NotFoundError(); return e; }
  const m = await getMembership(db, actor, e.orgId!);
  if (!m) throw new NotFoundError();
  return e;
}

export async function cancelEvent(db: Db, actor: Actor, id: string) {
  const e = await loadEvent(db, actor, id);
  await assertCanEdit(db, actor, e);
  await db.query("update events set cancelled_at=now() where id=$1", [id]);
  if (e.orgId) await audit(db, e.orgId, actor.id, "event.cancelled", "event", id);
}
export async function deleteEvent(db: Db, actor: Actor, id: string) {
  const e = await loadEvent(db, actor, id);
  await assertCanEdit(db, actor, e);
  await db.query("delete from events where id=$1", [id]);
  if (e.orgId) await audit(db, e.orgId, actor.id, "event.deleted", "event", id);
}
/** Cancela uma única ocorrência de um evento recorrente. */
export async function skipOccurrence(db: Db, actor: Actor, id: string, dateKey: string) {
  const e = await loadEvent(db, actor, id);
  await assertCanEdit(db, actor, e);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new ValidationError("invalid_date", "date");
  await db.query("update events set exceptions = array_append(exceptions, $2::date) where id=$1 and not ($2::date = any(exceptions))", [id, dateKey]);
}

async function assertCanEdit(db: Db, actor: Actor, e: EventRow) {
  if (e.scope === "personal") return;
  const m = await getMembership(db, actor, e.orgId!);
  if (!m) throw new NotFoundError();
  if (MANAGER_ROLES.includes(m.role)) return;
  if (m.role === "teacher" && e.classGroupId) {
    const t = await q1(db, "select 1 from class_group_members where class_group_id=$1 and user_id=$2 and role='teacher'", [e.classGroupId, actor.id]);
    if (t) return;
  }
  throw new ForbiddenError();
}

/**
 * Agenda do utilizador no intervalo [from,to).
 * `orgId` undefined → vista combinada (pessoal + todas as organizações); string → só essa organização; null → só pessoal.
 * Eventos de organização: visíveis a membros da turma, gestores, ou a todos os membros se não tiverem turma.
 */
export async function agenda(db: Db, actor: Actor, from: Date, to: Date, orgId?: string | null, only?: "personal" | "org"): Promise<AgendaItem[]> {
  const rows = await q<EventRow & { orgName: string | null; subjectName: string | null; groupName: string | null; canEdit: boolean }>(db, `
    select ${EV_COLS}, o.name as org_name, s.name as subject_name, g.name as group_name,
      (e.scope='personal' or m.role in ('org_admin','coordinator') or (m.role='teacher' and exists (select 1 from class_group_members t where t.class_group_id=e.class_group_id and t.user_id=$1 and t.role='teacher'))) as can_edit
    from events e
    left join organizations o on o.id=e.org_id
    left join memberships m on m.org_id=e.org_id and m.user_id=$1 and m.status='active'
    left join subjects s on s.id=e.subject_id
    left join class_groups g on g.id=e.class_group_id
    where (
      (e.scope='personal' and e.user_id=$1 and $2::text <> 'org')
      or (e.scope='org' and m.id is not null and $2::text <> 'personal' and ($3::uuid is null or e.org_id=$3) and (
          e.class_group_id is null
          or m.role in ('org_admin','coordinator')
          or exists (select 1 from class_group_members x where x.class_group_id=e.class_group_id and x.user_id=$1)))
    )
    and e.starts_at < $5 and (e.recur_weekly or e.ends_at >= $4)
    and (not e.recur_weekly or e.starts_at <= $5)
    order by e.starts_at`,
    [actor.id, orgId === null ? "personal" : orgId ? "org" : (only ?? "all"), orgId || null, from, to]);
  const out: AgendaItem[] = [];
  for (const r of rows) {
    for (const occ of expand({ ...r, exceptions: r.exceptions ?? [] }, from, to)) {
      out.push({ ...occ, title: r.title, kind: r.kind, scope: r.scope, orgId: r.orgId, orgName: r.orgName, subjectId: r.subjectId, subjectName: r.subjectName, groupName: r.groupName, description: r.description, timezone: r.timezone, cancelled: false, canEdit: r.canEdit });
    }
  }
  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** Exportação ICS (RFC 5545) das ocorrências no intervalo — sem dados de outros utilizadores. */
export function toIcs(items: AgendaItem[], prodId = "-//Studium//PT"): string {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:${prodId}`, "CALSCALE:GREGORIAN"];
  for (const i of items) {
    lines.push("BEGIN:VEVENT", `UID:${i.eventId}-${i.dateKey}@studium`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(i.startsAt)}`, `DTEND:${fmt(i.endsAt)}`, `SUMMARY:${esc(i.title)}`);
    if (i.description) lines.push(`DESCRIPTION:${esc(i.description)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
