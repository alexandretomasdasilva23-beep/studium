import type { Db } from "../db/client";
import { q } from "../db/util";
import { requireSubject, type Actor } from "../authz";
import { ForbiddenError, NotFoundError } from "../errors";
import { isStudent } from "./assignments";

export const DEFAULT_SCALE = 20; // escala portuguesa 0–20; configurável por organização (5, 10, 20 ou 100)
export const SCALES = [5, 10, 20, 100] as const;
export type Item = { kind: "assignment" | "quiz"; id: string; title: string; weight: number };
export type Gradebook = { scale: number; items: Item[]; rows: { studentId: string; name: string; cells: (number | null)[]; final: number | null }[] };

const norm = (points: number, max: number, scale: number) => (max > 0 ? Math.round((points / max) * scale * 100) / 100 : 0);

/** Só entram notas DEVOLVIDAS (released). Média ponderada sobre os itens com nota; itens sem nota não contam como zero. */
export async function build(db: Db, subjectId: string, groupId: string, onlyStudent?: string): Promise<Gradebook> {
  const scale = (await q<{ gradeScale: number }>(db, "select o.grade_scale from subjects s join organizations o on o.id=s.org_id where s.id=$1", [subjectId]))[0]?.gradeScale ?? DEFAULT_SCALE;
  const as = await q<{ id: string; title: string; weight: number; maxPoints: number }>(db, "select id, title, weight::float8, max_points::float8 from assignments where subject_id=$1 and status='published' order by due_at", [subjectId]);
  const qz = await q<{ id: string; title: string; weight: number; max: number }>(db, "select z.id, z.title, z.weight::float8, coalesce((select sum(points) from quiz_questions where quiz_id=z.id),0)::float8 as max from quizzes z where z.subject_id=$1 and z.status='published' order by coalesce(z.opens_at, z.created_at)", [subjectId]);
  const items: Item[] = [...as.map((a) => ({ kind: "assignment" as const, id: a.id, title: a.title, weight: a.weight })), ...qz.map((z) => ({ kind: "quiz" as const, id: z.id, title: z.title, weight: z.weight }))];
  const students = await q<{ userId: string; name: string }>(db, "select m.user_id, u.name from class_group_members m join users u on u.id=m.user_id where m.class_group_id=$1 and m.role='student' and ($2::uuid is null or m.user_id=$2) order by u.name", [groupId, onlyStudent ?? null]);
  const sg = await q<{ assignmentId: string; studentId: string; gradePoints: number }>(db, "select assignment_id, student_id, grade_points::float8 from submissions where released_at is not null and grade_points is not null and assignment_id = any($1::uuid[])", [as.map((a) => a.id)]);
  const qa = await q<{ quizId: string; studentId: string; autoScore: number | null; manualScores: Record<string, number> }>(db, "select quiz_id, student_id, auto_score::float8, manual_scores from quiz_attempts where released_at is not null and quiz_id = any($1::uuid[])", [qz.map((z) => z.id)]);
  const rows = students.map((s) => {
    const cells = items.map((it) => {
      if (it.kind === "assignment") { const g = sg.find((x) => x.assignmentId === it.id && x.studentId === s.userId); return g ? norm(g.gradePoints, as.find((a) => a.id === it.id)!.maxPoints, scale) : null; }
      const max = qz.find((z) => z.id === it.id)!.max;
      const best = qa.filter((x) => x.quizId === it.id && x.studentId === s.userId).map((x) => (x.autoScore ?? 0) + Object.values(x.manualScores ?? {}).reduce((a, b) => a + b, 0));
      return best.length ? norm(Math.max(...best), max, scale) : null; // melhor tentativa devolvida
    });
    let w = 0, sum = 0; cells.forEach((c, i) => { if (c !== null && items[i]!.weight > 0) { w += items[i]!.weight; sum += c * items[i]!.weight; } });
    return { studentId: s.userId, name: s.name, cells, final: w > 0 ? Math.round((sum / w) * 100) / 100 : null };
  });
  return { scale, items, rows };
}

export async function gradebook(db: Db, actor: Actor, subjectId: string): Promise<Gradebook> {
  const a = await requireSubject(db, actor, subjectId, "manage");
  if (a.subject.scope !== "org") throw new NotFoundError();
  return build(db, subjectId, a.subject.classGroupId!);
}
export async function myGrades(db: Db, actor: Actor, subjectId: string): Promise<Gradebook> {
  const a = await requireSubject(db, actor, subjectId, "view");
  if (a.subject.scope !== "org") throw new NotFoundError();
  if (!isStudent(a)) throw new ForbiddenError();
  return build(db, subjectId, a.subject.classGroupId!, actor.id);
}

/** CSV com neutralização de injeção de fórmulas (=,+,-,@). */
export function gradebookCsv(g: Gradebook): string {
  const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);
  const esc = (s: string) => `"${safe(s).replace(/"/g, '""')}"`;
  const head = ["Aluno", ...g.items.map((i) => `${i.title} (peso ${i.weight}, escala 0–${g.scale})`), "Média final"];
  return [head.map(esc).join(","), ...g.rows.map((r) => [esc(r.name), ...r.cells.map((c) => (c === null ? "" : String(c))), r.final === null ? "" : String(r.final)].join(","))].join("\n");
}
