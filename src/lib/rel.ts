import type { TFn } from "@/i18n";
import { todayKey } from "./format";
import { utcToWall, wallDateKey } from "./tz";

/** Diferença em dias de calendário (no fuso do utilizador) entre hoje e `d`. */
export function dayDiff(d: Date, tz: string): number {
  const a = Date.parse(todayKey(tz) + "T00:00:00Z"); const b = Date.parse(wallDateKey(utcToWall(d, tz)) + "T00:00:00Z");
  return Math.round((b - a) / 86400_000);
}
export function relDay(d: Date, tz: string, t: TFn): { text: string; urgent: boolean } {
  const n = dayDiff(d, tz);
  if (n === 0) return { text: t("sj.today"), urgent: true };
  if (n === 1) return { text: t("sj.tomorrow"), urgent: true };
  if (n > 1) return { text: t("sj.inDays", { n }), urgent: n <= 2 };
  return { text: t("sj.daysAgo", { n: -n }), urgent: true };
}
