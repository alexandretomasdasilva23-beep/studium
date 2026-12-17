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
