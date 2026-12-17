import { intlLocale, type Locale } from "@/i18n";
import { utcToWall, wallToUtc, wallDateKey, pad } from "./tz";

export const fmtTime = (d: Date, tz: string, l: Locale) => new Intl.DateTimeFormat(intlLocale(l), { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(d);
export const fmtDay = (key: string, l: Locale) => { const [y, m, d] = key.split("-").map(Number); return new Intl.DateTimeFormat(intlLocale(l), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y!, m! - 1, d!))); };
export const fmtDateTime = (d: Date, tz: string, l: Locale) => new Intl.DateTimeFormat(intlLocale(l), { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(d);
export const fmtMonth = (key: string, l: Locale) => { const [y, m] = key.split("-").map(Number); return new Intl.DateTimeFormat(intlLocale(l), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y!, m! - 1, 1))); };

export const todayKey = (tz: string, now = new Date()) => wallDateKey(utcToWall(now, tz));
export function addDaysKey(key: string, n: number) { const [y, m, d] = key.split("-").map(Number); const x = new Date(Date.UTC(y!, m! - 1, d! + n)); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; }
export function weekStartKey(key: string) { const [y, m, d] = key.split("-").map(Number); const dow = (new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay() + 6) % 7; return addDaysKey(key, -dow); }
export function dayRange(startKey: string, days: number, tz: string): [Date, Date] {
  const [y, m, d] = startKey.split("-").map(Number); const e = addDaysKey(startKey, days).split("-").map(Number);
  return [wallToUtc(y!, m!, d!, 0, 0, tz), wallToUtc(e[0]!, e[1]!, e[2]!, 0, 0, tz)];
}
export const isDateKey = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
