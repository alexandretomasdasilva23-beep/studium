/** Planeador de exame: distribui um total de horas pelos dias até à véspera, com revisão final mais leve. Função pura. */
export type PlanDay = { date: string; minutes: number; kind: "study" | "light" | "rest" };

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400_000);

export function planExam(opts: { today: Date; examDate: Date; totalMinutes: number; restWeekdays?: number[] }): { days: PlanDay[]; feasible: boolean; perDay: number } {
  const rest = new Set(opts.restWeekdays ?? []);
  const start = new Date(Date.UTC(opts.today.getUTCFullYear(), opts.today.getUTCMonth(), opts.today.getUTCDate()));
  const exam = new Date(Date.UTC(opts.examDate.getUTCFullYear(), opts.examDate.getUTCMonth(), opts.examDate.getUTCDate()));
  const total = Math.max(0, Math.round(opts.totalMinutes));
  const days: PlanDay[] = [];
  for (let d = start; d < exam; d = addDays(d, 1)) days.push({ date: dayKey(d), minutes: 0, kind: rest.has(d.getUTCDay()) ? "rest" : "study" });
  if (days.length === 0) return { days, feasible: false, perDay: 0 };
  if (days.length > 1) days[days.length - 1]!.kind = "light"; // véspera: revisão leve (peso 0,5), nunca descanso total
  const w = (x: PlanDay) => (x.kind === "rest" ? 0 : x.kind === "light" ? 0.5 : 1);
  const weight = days.reduce((s, x) => s + w(x), 0);
  if (weight === 0) return { days, feasible: false, perDay: 0 };
  const unit = total / weight;
  let given = 0;
  for (const x of days) { x.minutes = Math.round(unit * w(x) / 5) * 5; given += x.minutes; }
  const last = [...days].reverse().find((x) => x.kind !== "rest")!; last.minutes = Math.max(0, last.minutes + (total - given)); // acerta arredondamentos
  return { days, feasible: unit <= 240, perDay: Math.round(unit) }; // >4 h/dia → pouco realista
}
