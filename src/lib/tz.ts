/** Utilitários de fuso horário IANA sem dependências (Intl). */

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Offset (ms) do fuso `tz` no instante `utcMs` (positivo a leste de UTC). */
export function tzOffsetMs(utcMs: number, tz: string): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23",
    year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  });
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(utcMs))) if (part.type !== "literal") p[part.type] = Number(part.value);
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Converte hora de parede (no fuso tz) para instante UTC. Horas inexistentes (salto DST) avançam. */
export function wallToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess - tzOffsetMs(guess, tz);
  t = guess - tzOffsetMs(t, tz);
  return new Date(t);
}

export type Wall = { y: number; mo: number; d: number; h: number; mi: number };
export function utcToWall(date: Date, tz: string): Wall {
  const ms = date.getTime() + tzOffsetMs(date.getTime(), tz);
  const x = new Date(ms);
  return { y: x.getUTCFullYear(), mo: x.getUTCMonth() + 1, d: x.getUTCDate(), h: x.getUTCHours(), mi: x.getUTCMinutes() };
}

export function pad(n: number) { return String(n).padStart(2, "0"); }
export function wallDateKey(w: Pick<Wall, "y" | "mo" | "d">) { return `${w.y}-${pad(w.mo)}-${pad(w.d)}`; }

/** Interpreta "YYYY-MM-DD" + "HH:mm" no fuso indicado. Devolve null se inválido. */
export function parseLocal(date: string, time: string, tz: string): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dm || !tm) return null;
  const [y, mo, d] = [Number(dm[1]), Number(dm[2]), Number(dm[3])];
  const [h, mi] = [Number(tm[1]), Number(tm[2])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCMonth() !== mo - 1) return null;
  return wallToUtc(y, mo, d, h, mi, tz);
}
