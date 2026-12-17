import { utcToWall, wallToUtc, wallDateKey } from "./tz";

export type EventLike = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  recurWeekly: boolean;
  recurUntil: string | null; // YYYY-MM-DD (inclusive, em hora local do evento)
  exceptions: string[]; // YYYY-MM-DD
  cancelledAt: Date | null;
};

export type Occurrence = { eventId: string; startsAt: Date; endsAt: Date; dateKey: string };

const MAX_OCCURRENCES = 800;

/**
 * Expande um evento (único ou semanal) para o intervalo [from, to).
 * Recorrência semanal mantém a HORA DE PAREDE no fuso do evento (as 09:00 locais continuam 09:00 após mudança de hora).
 */
export function expand(ev: EventLike, from: Date, to: Date): Occurrence[] {
  if (ev.cancelledAt) return [];
  const dur = ev.endsAt.getTime() - ev.startsAt.getTime();
  if (!ev.recurWeekly) {
    const overlaps = ev.startsAt < to && ev.endsAt >= from;
    return overlaps ? [{ eventId: ev.id, startsAt: ev.startsAt, endsAt: ev.endsAt, dateKey: wallDateKey(utcToWall(ev.startsAt, ev.timezone)) }] : [];
  }
  const first = utcToWall(ev.startsAt, ev.timezone);
  const base = Date.UTC(first.y, first.mo - 1, first.d);
  const out: Occurrence[] = [];
  const skip = new Set(ev.exceptions);
  // salta diretamente para a primeira semana relevante
  const fromWall = utcToWall(from, ev.timezone);
  const fromBase = Date.UTC(fromWall.y, fromWall.mo - 1, fromWall.d);
  let k = Math.max(0, Math.floor((fromBase - base) / (7 * 86_400_000)) - 1);
  for (; out.length < MAX_OCCURRENCES; k++) {
    const day = new Date(base + k * 7 * 86_400_000);
    const key = wallDateKey({ y: day.getUTCFullYear(), mo: day.getUTCMonth() + 1, d: day.getUTCDate() });
    if (ev.recurUntil && key > ev.recurUntil) break;
    const start = wallToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), first.h, first.mi, ev.timezone);
    if (start >= to) break;
    const end = new Date(start.getTime() + dur);
    if (end >= from && !skip.has(key)) out.push({ eventId: ev.id, startsAt: start, endsAt: end, dateKey: key });
  }
  return out;
}
