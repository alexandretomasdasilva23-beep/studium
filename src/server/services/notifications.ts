import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import type { Actor } from "../authz";
import { NotFoundError } from "../errors";

export type Notification = { id: string; kind: string; title: string; body: string; href: string | null; createdAt: Date; readAt: Date | null; orgId: string | null };

/** Idempotente: a mesma dedupeKey nunca gera duas notificações para o mesmo utilizador. */
export async function notify(db: Db, userId: string, orgId: string | null, kind: string, title: string, href: string | null, dedupeKey: string, body = "") {
  await db.query("insert into notifications(user_id, org_id, kind, title, body, href, dedupe_key) values ($1,$2,$3,$4,$5,$6,$7) on conflict (user_id, dedupe_key) do nothing", [userId, orgId, kind, title.slice(0, 200), body.slice(0, 500), href, dedupeKey]);
}

export async function groupStudentIds(db: Db, classGroupId: string): Promise<string[]> {
  return (await q<{ userId: string }>(db, "select user_id from class_group_members where class_group_id=$1 and role='student'", [classGroupId])).map((r) => r.userId);
}

/**
 * Lembretes programados (lazy + idempotentes): prazos/testes a fechar nas próximas 48h sem entrega.
 * Executado quando o utilizador abre a caixa de notificações/painel; um worker/cron pode chamar o mesmo método.
 */
export async function syncReminders(db: Db, actor: Actor) {
  const due = await q<{ id: string; title: string; slug: string; subjectId: string }>(db, `
    select a.id, a.title, o.slug, a.subject_id from assignments a
    join subjects s on s.id=a.subject_id join organizations o on o.id=a.org_id
    join class_group_members m on m.class_group_id=s.class_group_id and m.user_id=$1 and m.role='student'
    where a.status='published' and (a.opens_at is null or a.opens_at<=now()) and a.due_at > now() and a.due_at <= now() + interval '48 hours'
      and not exists (select 1 from submissions x where x.assignment_id=a.id and x.student_id=$1)`, [actor.id]);
  for (const a of due) await notify(db, actor.id, null, "due_soon", a.title, `/o/${a.slug}/disciplinas/${a.subjectId}/trabalhos/${a.id}`, `due:${a.id}`);
  const quizzes = await q<{ id: string; title: string; slug: string; subjectId: string }>(db, `
    select z.id, z.title, o.slug, z.subject_id from quizzes z
    join subjects s on s.id=z.subject_id join organizations o on o.id=z.org_id
    join class_group_members m on m.class_group_id=s.class_group_id and m.user_id=$1 and m.role='student'
    where z.status='published' and z.closes_at > now() and z.closes_at <= now() + interval '48 hours' and (z.opens_at is null or z.opens_at<=now())
      and not exists (select 1 from quiz_attempts x where x.quiz_id=z.id and x.student_id=$1 and x.submitted_at is not null)`, [actor.id]);
  for (const z of quizzes) await notify(db, actor.id, null, "quiz_closing", z.title, `/o/${z.slug}/disciplinas/${z.subjectId}/testes/${z.id}`, `quizclose:${z.id}`);
}

export async function listNotifications(db: Db, actor: Actor, limit = 50): Promise<Notification[]> {
  await syncReminders(db, actor);
  return q<Notification>(db, "select id, org_id, kind, title, body, href, created_at, read_at from notifications where user_id=$1 order by created_at desc limit $2", [actor.id, limit]);
}
export async function unreadCount(db: Db, actor: Actor): Promise<number> {
  return (await q1<{ n: number }>(db, "select count(*)::int n from notifications where user_id=$1 and read_at is null", [actor.id]))?.n ?? 0;
}
export async function markRead(db: Db, actor: Actor, id: string | "all") {
  if (id === "all") { await db.query("update notifications set read_at=now() where user_id=$1 and read_at is null", [actor.id]); return; }
  if (!isUuid(id)) throw new NotFoundError();
  await db.query("update notifications set read_at=now() where id=$1 and user_id=$2 and read_at is null", [id, actor.id]);
}
