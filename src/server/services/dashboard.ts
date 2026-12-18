import type { Db } from "../db/client";
import { q, q1 } from "../db/util";
import type { Actor } from "../authz";
import { agenda } from "./calendar";
import { dayRange, todayKey, addDaysKey } from "@/lib/format";

export async function personalDashboard(db: Db, actor: Actor, tz: string) {
  const today = todayKey(tz);
  const [from, to] = dayRange(today, 7, tz);
  const items = await agenda(db, actor, new Date(Math.min(from.getTime(), Date.now() - 6 * 3600_000)), to);
  const upcoming = items.filter((i) => i.endsAt >= new Date());
  const [dayStart, dayEnd] = dayRange(today, 1, tz);
  const due = await q1<{ n: number }>(db, "select count(*)::int n from card_state cs join cards c on c.id=cs.card_id join decks d on d.id=c.deck_id where cs.user_id=$1 and cs.due_at<=now() and d.deleted_at is null", [actor.id]);
  const recent = await q<{ id: string; title: string; updatedAt: Date; subjectName: string | null }>(db, "select d.id, d.title, d.updated_at, s.name as subject_name from documents d left join subjects s on s.id=d.subject_id where d.user_id=$1 and d.deleted_at is null order by d.updated_at desc limit 5", [actor.id]);
  const minutes = await q1<{ n: number }>(db, "select coalesce(sum(actual_minutes),0)::int n from study_sessions where user_id=$1 and completed_at >= $2 and completed_at < $3", [actor.id, dayStart, dayEnd]);
  return { today, upcoming, todayItems: upcoming.filter((i) => i.startsAt < dayEnd), dueCards: due?.n ?? 0, recent, minutesToday: minutes?.n ?? 0, weekEnd: addDaysKey(today, 7) };
}

/** Passos de arranque calculados a partir de dados reais (nada é marcado à mão). */
export async function onboardingProgress(db: Db, actor: Actor) {
  const r = await q1<{ subject: boolean; note: boolean; deck: boolean; task: boolean; focus: boolean }>(db, `select
    exists (select 1 from subjects where user_id=$1 and scope='personal' and archived_at is null) as subject,
    exists (select 1 from documents where user_id=$1) as note,
    exists (select 1 from decks where user_id=$1 and deleted_at is null) as deck,
    exists (select 1 from tasks where user_id=$1) as task,
    exists (select 1 from study_sessions where user_id=$1 and completed_at is not null) as focus`, [actor.id]);
  const s = r ?? { subject: false, note: false, deck: false, task: false, focus: false };
  const steps = [
    { id: "subject", done: s.subject, href: "/app/disciplinas" }, { id: "note", done: s.note, href: "/app/estudio" },
    { id: "deck", done: s.deck, href: "/app/estudar" }, { id: "task", done: s.task, href: "/app/tarefas" }, { id: "focus", done: s.focus, href: "/app/estudar/foco" },
  ];
  return { steps, done: steps.filter((x) => x.done).length, total: steps.length };
}
