import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { requireSubject, type Actor } from "../authz";
import { NotFoundError, ValidationError } from "../errors";

export type Task = { id: string; title: string; notes: string; dueOn: string | null; priority: 1 | 2 | 3; estMinutes: number | null; status: "todo" | "done"; doneAt: Date | null; subjectId: string | null; subjectName: string | null };
export type TaskFilter = "today" | "week" | "all" | "done";

const Input = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().trim().max(2000).default(""),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().transform((v) => v || null),
  priority: z.coerce.number().int().min(1).max(3).default(2),
  estMinutes: z.coerce.number().int().min(5).max(600).nullish().transform((v) => v ?? null),
  subjectId: z.string().nullish().transform((v) => v || null),
});

const COLS = `t.id, t.title, t.notes, to_char(t.due_on,'YYYY-MM-DD') due_on, t.priority, t.est_minutes, t.status, t.done_at, t.subject_id, s.name subject_name`;

/** Tarefas são sempre do próprio utilizador (nunca visíveis a escola, professores ou admins). */
export async function createTask(db: Db, actor: Actor, input: unknown): Promise<string> {
  const p = Input.safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? "title"));
  if (p.data.subjectId) { if (!isUuid(p.data.subjectId)) throw new NotFoundError(); await requireSubject(db, actor, p.data.subjectId, "view"); }
  return (await q1<{ id: string }>(db, "insert into tasks(user_id, subject_id, title, notes, due_on, priority, est_minutes) values ($1,$2,$3,$4,$5,$6,$7) returning id",
    [actor.id, p.data.subjectId, p.data.title, p.data.notes, p.data.dueOn, p.data.priority, p.data.estMinutes]))!.id;
}

export async function listTasks(db: Db, actor: Actor, filter: TaskFilter, today: string, weekEnd: string): Promise<Task[]> {
  const params: unknown[] = [actor.id];
  let where = "t.status='todo'";
  if (filter === "done") where = "t.status='done'";
  else if (filter === "today") { params.push(today); where = "t.status='todo' and t.due_on <= $2::date"; }
  else if (filter === "week") { params.push(weekEnd); where = "t.status='todo' and t.due_on is not null and t.due_on <= $2::date"; }
  return q<Task>(db, `select ${COLS} from tasks t left join subjects s on s.id=t.subject_id where t.user_id=$1 and ${where}
    order by ${filter === "done" ? "t.done_at desc" : "t.due_on asc nulls last, t.priority asc, t.created_at"} limit 300`, params);
}

async function own(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const t = await q1<{ id: string }>(db, "select id from tasks where id=$1 and user_id=$2", [id, actor.id]);
  if (!t) throw new NotFoundError();
}
export async function setTaskDone(db: Db, actor: Actor, id: string, done: boolean) {
  await own(db, actor, id);
  await db.query("update tasks set status=$2, done_at=case when $2='done' then now() else null end where id=$1", [id, done ? "done" : "todo"]);
}
export async function rescheduleTask(db: Db, actor: Actor, id: string, dueOn: string | null) {
  await own(db, actor, id);
  if (dueOn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) throw new ValidationError("invalid_input", "dueOn");
  await db.query("update tasks set due_on=$2 where id=$1", [id, dueOn]);
}
export async function deleteTask(db: Db, actor: Actor, id: string) { await own(db, actor, id); await db.query("delete from tasks where id=$1", [id]); }

export async function taskCounts(db: Db, actor: Actor, today: string) {
  const r = await q1<{ open: number; overdue: number; dueToday: number; doneWeek: number }>(db,
    `select count(*) filter (where status='todo')::int open, count(*) filter (where status='todo' and due_on < $2::date)::int overdue,
            count(*) filter (where status='todo' and due_on = $2::date)::int due_today,
            count(*) filter (where status='done' and done_at > now() - interval '7 days')::int done_week from tasks where user_id=$1`, [actor.id, today]);
  return r ?? { open: 0, overdue: 0, dueToday: 0, doneWeek: 0 };
}
