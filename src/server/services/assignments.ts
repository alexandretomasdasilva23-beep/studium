import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, requireSubject, type Actor, type SubjectAccess } from "../authz";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { groupStudentIds, notify } from "./notifications";

export type RubricItem = { id: string; name: string; max: number };
export type Assignment = { id: string; subjectId: string; orgId: string; title: string; instructions: string; opensAt: Date | null; dueAt: Date; allowLate: boolean; maxPoints: number; weight: number; rubric: RubricItem[]; status: "draft" | "published"; createdAt: Date };
export type SubmissionStatus = "assigned" | "overdue" | "submitted" | "late" | "returned";

const COLS = "id, subject_id, org_id, title, instructions, opens_at, due_at, allow_late, max_points::float8, weight::float8, rubric, status, created_at";
const bad = (e: z.ZodError) => new ValidationError("invalid_input", String(e.issues[0]?.path[0] ?? ""));

/** Aluno = pode ver a disciplina mas não a gere. */
export const isStudent = (a: SubjectAccess) => a.canView && !a.canManage;

async function orgSubject(db: Db, actor: Actor, subjectId: string, need: "view" | "manage") {
  const a = await requireSubject(db, actor, subjectId, need);
  if (a.subject.scope !== "org") throw new NotFoundError(); // trabalhos só existem em turmas
  return a;
}
async function loadAssignment(db: Db, id: string): Promise<Assignment> {
  if (!isUuid(id)) throw new NotFoundError();
  const a = await q1<Assignment>(db, `select ${COLS} from assignments where id=$1`, [id]);
  if (!a) throw new NotFoundError();
  return a;
}
/** Carrega e autoriza. Alunos só acedem a trabalhos publicados e já abertos (404 caso contrário). */
export async function getAssignment(db: Db, actor: Actor, id: string, now = new Date()) {
  const a = await loadAssignment(db, id);
  const access = await orgSubject(db, actor, a.subjectId, "view");
  if (isStudent(access) && (a.status !== "published" || (a.opensAt && a.opensAt > now))) throw new NotFoundError();
  return { assignment: a, access };
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(160), instructions: z.string().max(20000).default(""),
  opensAt: z.date().nullish(), dueAt: z.date(), allowLate: z.boolean().default(true),
  maxPoints: z.number().positive().max(1000).default(20), weight: z.number().min(0).max(100).default(1),
  rubric: z.array(z.object({ name: z.string().trim().min(1).max(100), max: z.number().positive().max(1000) })).max(12).default([]),
});

export async function createAssignment(db: Db, actor: Actor, subjectId: string, input: z.input<typeof createSchema>): Promise<string> {
  const access = await orgSubject(db, actor, subjectId, "manage");
  const p = createSchema.safeParse(input);
  if (!p.success) throw bad(p.error);
  const d = p.data;
  if (d.opensAt && d.opensAt >= d.dueAt) throw new ValidationError("end_before_start", "dueAt");
  const rubric = d.rubric.map((r, i) => ({ id: `r${i + 1}`, name: r.name, max: r.max }));
  if (rubric.length && Math.abs(rubric.reduce((s, r) => s + r.max, 0) - d.maxPoints) > 0.001) throw new ValidationError("rubric_sum", "rubric");
  const r = await q1<{ id: string }>(db, `insert into assignments(subject_id, org_id, title, instructions, opens_at, due_at, allow_late, max_points, weight, rubric, created_by)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`, [subjectId, access.subject.orgId, d.title, d.instructions, d.opensAt ?? null, d.dueAt, d.allowLate, d.maxPoints, d.weight, JSON.stringify(rubric), actor.id]);
  await audit(db, access.subject.orgId, actor.id, "assignment.created", "assignment", r!.id);
  return r!.id;
}

/** Publicar cria UM evento de calendário ligado (sem duplicar); despublicar remove-o. */
export async function setAssignmentPublished(db: Db, actor: Actor, id: string, publish: boolean) {
  const a = await loadAssignment(db, id);
  const access = await orgSubject(db, actor, a.subjectId, "manage");
  await db.tx(async (t) => {
    await t.query("update assignments set status=$2 where id=$1", [id, publish ? "published" : "draft"]);
    await t.query("delete from events where assignment_id=$1", [id]);
    if (publish) {
      const start = new Date(a.dueAt.getTime() - 15 * 60_000);
      await t.query(`insert into events(scope, org_id, class_group_id, subject_id, kind, title, description, starts_at, ends_at, timezone, created_by, assignment_id)
        values ('org',$1,$2,$3,'assignment',$4,'',$5,$6,'Europe/Lisbon',$7,$8)`, [a.orgId, access.subject.classGroupId, a.subjectId, a.title, start, a.dueAt, actor.id, id]);
    }
    await audit(t, a.orgId, actor.id, publish ? "assignment.published" : "assignment.unpublished", "assignment", id);
  });
  if (publish) {
    const slug = (await q1<{ slug: string }>(db, "select slug from organizations where id=$1", [a.orgId]))!.slug;
    for (const sid of await groupStudentIds(db, access.subject.classGroupId!)) await notify(db, sid, a.orgId, "assignment", a.title, `/o/${slug}/disciplinas/${a.subjectId}/trabalhos/${id}`, `assign:${id}`);
  }
}

export type SubmissionRow = { id: string; assignmentId: string; studentId: string; submittedAt: Date; isLate: boolean; versionCount: number; gradePoints: number | null; rubricScores: Record<string, number>; feedback: string; gradedAt: Date | null; releasedAt: Date | null };
const SCOLS = "id, assignment_id, student_id, submitted_at, is_late, version_count, grade_points::float8, rubric_scores, feedback, graded_at, released_at";

export function statusFor(a: Assignment, s: Pick<SubmissionRow, "isLate" | "releasedAt"> | null, now = new Date()): SubmissionStatus {
  if (!s) return now > a.dueAt ? "overdue" : "assigned";
  if (s.releasedAt) return "returned";
  return s.isLate ? "late" : "submitted";
}

/** Vista do aluno: nota e feedback só existem no resultado depois da devolução. */
export type StudentSubmissionView = { id: string; submittedAt: Date; isLate: boolean; versionCount: number; body: string; link: string | null; returned: boolean; gradePoints: number | null; feedback: string | null; rubricScores: Record<string, number> | null; locked: boolean };
export async function mySubmission(db: Db, actor: Actor, assignmentId: string): Promise<StudentSubmissionView | null> {
  const { assignment, access } = await getAssignment(db, actor, assignmentId);
  if (!isStudent(access)) return null;
  const s = await q1<SubmissionRow>(db, `select ${SCOLS} from submissions where assignment_id=$1 and student_id=$2`, [assignmentId, actor.id]);
  if (!s) return null;
  const v = await q1<{ body: string; link: string | null }>(db, "select body, link from submission_versions where submission_id=$1 order by created_at desc limit 1", [s.id]);
  const returned = !!s.releasedAt;
  return { id: s.id, submittedAt: s.submittedAt, isLate: s.isLate, versionCount: s.versionCount, body: v?.body ?? "", link: v?.link ?? null, returned, gradePoints: returned ? s.gradePoints : null, feedback: returned ? s.feedback : null, rubricScores: returned ? s.rubricScores : null, locked: returned || (assignment.dueAt < new Date() && !assignment.allowLate) };
}

const submitSchema = z.object({ body: z.string().max(100000).default(""), link: z.string().trim().url().refine((u) => /^https?:\/\//i.test(u)).nullish() });

export async function submit(db: Db, actor: Actor, assignmentId: string, input: { body?: string; link?: string | null }, now = new Date()) {
  const { assignment: a, access } = await getAssignment(db, actor, assignmentId, now);
  if (!isStudent(access)) throw new ForbiddenError();
  const p = submitSchema.safeParse(input);
  if (!p.success) throw bad(p.error);
  const { body, link } = p.data;
  if (!body.trim() && !link) throw new ValidationError("empty_submission", "body");
  const late = now > a.dueAt;
  if (late && !a.allowLate) throw new ValidationError("deadline_passed", "body");
  const out = await db.tx(async (t) => {
    const existing = await q1<{ id: string; releasedAt: Date | null }>(t, "select id, released_at from submissions where assignment_id=$1 and student_id=$2 for update", [assignmentId, actor.id]);
    if (existing?.releasedAt) throw new ValidationError("submission_locked", "body"); // devolvido: só o professor pode reabrir
    let sid: string;
    if (!existing) {
      sid = (await q1<{ id: string }>(t, "insert into submissions(assignment_id, org_id, student_id, is_late, submitted_at) values ($1,$2,$3,$4,$5) on conflict (assignment_id, student_id) do update set submitted_at=excluded.submitted_at returning id", [assignmentId, a.orgId, actor.id, late, now]))!.id;
    } else {
      sid = existing.id;
      const last = await q1<{ body: string; link: string | null }>(t, "select body, link from submission_versions where submission_id=$1 order by created_at desc limit 1", [sid]);
      if (last && last.body === body && (last.link ?? null) === (link ?? null)) return { sid, created: false }; // reenvio duplicado: sem nova versão
      await t.query("update submissions set submitted_at=$2, is_late=$3, version_count=version_count+1 where id=$1", [sid, now, late]);
    }
    await t.query("insert into submission_versions(submission_id, body, link, created_at) values ($1,$2,$3,$4)", [sid, body, link ?? null, now]);
    return { sid, created: true };
  });
  if (out.created) {
    const subj = access.subject;
    if (subj.teacherId) {
      const slug = (await q1<{ slug: string }>(db, "select slug from organizations where id=$1", [a.orgId]))!.slug;
      await notify(db, subj.teacherId, a.orgId, "submission", a.title, `/o/${slug}/disciplinas/${a.subjectId}/trabalhos/${a.id}`, `sub:${a.id}:${actor.id}`);
    }
  }
  return out.sid;
}

export type SubmissionListItem = { studentId: string; studentName: string; submissionId: string | null; status: SubmissionStatus; submittedAt: Date | null; versionCount: number; gradePoints: number | null; released: boolean };
export async function listSubmissions(db: Db, actor: Actor, assignmentId: string, now = new Date()): Promise<SubmissionListItem[]> {
  const { assignment: a, access } = await getAssignment(db, actor, assignmentId, now);
  if (!access.canManage) throw new ForbiddenError();
  const rows = await q<{ studentId: string; studentName: string } & Partial<SubmissionRow> & { sid: string | null }>(db, `
    select m.user_id as student_id, u.name as student_name, s.id as sid, s.submitted_at, s.is_late, s.version_count, s.grade_points::float8, s.released_at
    from class_group_members m join users u on u.id=m.user_id left join submissions s on s.assignment_id=$1 and s.student_id=m.user_id
    where m.class_group_id=$2 and m.role='student' order by u.name`, [assignmentId, access.subject.classGroupId]);
  return rows.map((r) => ({ studentId: r.studentId, studentName: r.studentName, submissionId: r.sid, status: statusFor(a, r.sid ? { isLate: !!r.isLate, releasedAt: r.releasedAt ?? null } : null, now), submittedAt: r.submittedAt ?? null, versionCount: r.versionCount ?? 0, gradePoints: r.gradePoints ?? null, released: !!r.releasedAt }));
}

export async function getSubmissionForGrading(db: Db, actor: Actor, submissionId: string) {
  if (!isUuid(submissionId)) throw new NotFoundError();
  const s = await q1<SubmissionRow & { studentName: string }>(db, `select ${SCOLS.split(", ").map((c) => "s." + c).join(", ")}, u.name as student_name from submissions s join users u on u.id=s.student_id where s.id=$1`, [submissionId]);
  if (!s) throw new NotFoundError();
  const a = await loadAssignment(db, s.assignmentId);
  const access = await orgSubject(db, actor, a.subjectId, "manage");
  const versions = await q<{ id: string; body: string; link: string | null; createdAt: Date }>(db, "select id, body, link, created_at from submission_versions where submission_id=$1 order by created_at desc", [submissionId]);
  return { submission: s, assignment: a, versions, access };
}

const gradeSchema = z.object({ points: z.number().min(0).nullish(), rubricScores: z.record(z.string(), z.number().min(0)).default({}), feedback: z.string().max(20000).default(""), release: z.boolean().default(false) });

export async function gradeSubmission(db: Db, actor: Actor, submissionId: string, input: z.input<typeof gradeSchema>) {
  const { submission: s, assignment: a } = await getSubmissionForGrading(db, actor, submissionId);
  const p = gradeSchema.safeParse(input);
  if (!p.success) throw bad(p.error);
  let points = p.data.points ?? null;
  const rubric = a.rubric;
  if (rubric.length && Object.keys(p.data.rubricScores).length) {
    for (const [k, v] of Object.entries(p.data.rubricScores)) { const r = rubric.find((x) => x.id === k); if (!r || v > r.max) throw new ValidationError("score_out_of_range", "rubric"); }
    points = Object.values(p.data.rubricScores).reduce((x, y) => x + y, 0);
  }
  if (points !== null && points > a.maxPoints) throw new ValidationError("score_out_of_range", "points");
  if (p.data.release && points === null) throw new ValidationError("grade_required", "points");
  await db.query("update submissions set grade_points=$2, rubric_scores=$3, feedback=$4, graded_by=$5, graded_at=now(), released_at = case when $6 then coalesce(released_at, now()) else released_at end where id=$1",
    [submissionId, points, JSON.stringify(p.data.rubricScores), p.data.feedback, actor.id, p.data.release]);
  await audit(db, a.orgId, actor.id, p.data.release ? "submission.graded_released" : "submission.graded", "submission", submissionId);
  if (p.data.release) {
    const slug = (await q1<{ slug: string }>(db, "select slug from organizations where id=$1", [a.orgId]))!.slug;
    await notify(db, s.studentId, a.orgId, "grade", a.title, `/o/${slug}/disciplinas/${a.subjectId}/trabalhos/${a.id}`, `grade:${submissionId}`);
  }
}

/** O professor pode retirar a devolução (ex.: corrigir) — o aluno deixa de ver nota/feedback e pode reentregar. */
export async function reopenSubmission(db: Db, actor: Actor, submissionId: string) {
  const { assignment: a } = await getSubmissionForGrading(db, actor, submissionId);
  await db.query("update submissions set released_at=null where id=$1", [submissionId]);
  await db.query("delete from notifications where dedupe_key=$1", [`grade:${submissionId}`]);
  await audit(db, a.orgId, actor.id, "submission.reopened", "submission", submissionId);
}

export async function listAssignments(db: Db, actor: Actor, subjectId: string, now = new Date()) {
  const access = await orgSubject(db, actor, subjectId, "view");
  const staff = access.canManage;
  const rows = await q<Assignment & { mine: boolean | null; isLate: boolean | null; releasedAt: Date | null; gradePoints: number | null; submitted: number }>(db, `
    select ${COLS.split(", ").map((c) => "a." + c).join(", ")}, (s.id is not null) as mine, s.is_late, s.released_at, case when s.released_at is not null then s.grade_points::float8 end as grade_points,
      (select count(*)::int from submissions x where x.assignment_id=a.id) as submitted
    from assignments a left join submissions s on s.assignment_id=a.id and s.student_id=$2
    where a.subject_id=$1 and ($3::boolean or (a.status='published' and (a.opens_at is null or a.opens_at<=$4)))
    order by a.due_at`, [subjectId, actor.id, staff, now]);
  return rows.map((r) => ({ ...r, submitted: staff ? r.submitted : 0, myStatus: staff ? null : statusFor(r, r.mine ? { isLate: !!r.isLate, releasedAt: r.releasedAt } : null, now) }));
}
