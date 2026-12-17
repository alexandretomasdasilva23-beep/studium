import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, requireSubject, type Actor, type SubjectAccess } from "../authz";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { groupStudentIds, notify } from "./notifications";

export type RubricItem = { id: string; name: string; max: number };
export type Assignment = { id: string; subjectId: string; orgId: string; title: string; instructions: string; opensAt: Date | null; dueAt: Date; allowLate: boolean; maxPoints: number; weight: number; rubric: RubricItem[]; groupMode: boolean; status: "draft" | "published"; createdAt: Date };
export type SubmissionStatus = "assigned" | "overdue" | "submitted" | "late" | "returned";

const COLS = "id, subject_id, org_id, title, instructions, opens_at, due_at, allow_late, max_points::float8, weight::float8, rubric, group_mode, status, created_at";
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
  groupMode: z.boolean().default(false),
});

export async function createAssignment(db: Db, actor: Actor, subjectId: string, input: z.input<typeof createSchema>): Promise<string> {
  const access = await orgSubject(db, actor, subjectId, "manage");
  const p = createSchema.safeParse(input);
  if (!p.success) throw bad(p.error);
  const d = p.data;
  if (d.opensAt && d.opensAt >= d.dueAt) throw new ValidationError("end_before_start", "dueAt");
  const rubric = d.rubric.map((r, i) => ({ id: `r${i + 1}`, name: r.name, max: r.max }));
  if (rubric.length && Math.abs(rubric.reduce((s, r) => s + r.max, 0) - d.maxPoints) > 0.001) throw new ValidationError("rubric_sum", "rubric");
  const r = await q1<{ id: string }>(db, `insert into assignments(subject_id, org_id, title, instructions, opens_at, due_at, allow_late, max_points, weight, rubric, created_by, group_mode)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`, [subjectId, access.subject.orgId, d.title, d.instructions, d.opensAt ?? null, d.dueAt, d.allowLate, d.maxPoints, d.weight, JSON.stringify(rubric), actor.id, d.groupMode]);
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


/** Colegas de grupo (incluindo o próprio). Vazio se o aluno não estiver em nenhum grupo deste trabalho. */
async function groupMates(db: Db, assignmentId: string, studentId: string): Promise<string[]> {
  return (await q<{ studentId: string }>(db, "select m2.student_id from assignment_group_members m1 join assignment_group_members m2 on m2.group_id=m1.group_id where m1.assignment_id=$1 and m1.student_id=$2", [assignmentId, studentId])).map((r) => r.studentId);
}
async function submitFor(t: Db, a: Assignment, uid: string, body: string, link: string | null, late: boolean, now: Date) {
  const existing = await q1<{ id: string; releasedAt: Date | null }>(t, "select id, released_at from submissions where assignment_id=$1 and student_id=$2 for update", [a.id, uid]);
  if (existing?.releasedAt) throw new ValidationError("submission_locked", "body"); // devolvido: só o professor pode reabrir
  let sid: string;
  if (!existing) {
    sid = (await q1<{ id: string }>(t, "insert into submissions(assignment_id, org_id, student_id, is_late, submitted_at) values ($1,$2,$3,$4,$5) on conflict (assignment_id, student_id) do update set submitted_at=excluded.submitted_at returning id", [a.id, a.orgId, uid, late, now]))!.id;
  } else {
    sid = existing.id;
    const last = await q1<{ body: string; link: string | null }>(t, "select body, link from submission_versions where submission_id=$1 order by created_at desc limit 1", [sid]);
    if (last && last.body === body && (last.link ?? null) === link) return { sid, created: false }; // reenvio duplicado: sem nova versão
    await t.query("update submissions set submitted_at=$2, is_late=$3, version_count=version_count+1 where id=$1", [sid, now, late]);
  }
  await t.query("insert into submission_versions(submission_id, body, link, created_at) values ($1,$2,$3,$4)", [sid, body, link, now]);
  return { sid, created: true };
}

/** Define os grupos (linhas "Nome do grupo: Aluno A; Aluno B"). Só antes de existirem entregas. */
export async function setGroups(db: Db, actor: Actor, assignmentId: string, text: string) {
  const a = await loadAssignment(db, assignmentId);
  const access = await orgSubject(db, actor, a.subjectId, "manage");
  if (!a.groupMode) throw new ValidationError("not_group_mode", "groups");
  if ((await q1<{ n: number }>(db, "select count(*)::int n from submissions where assignment_id=$1", [assignmentId]))!.n > 0) throw new ValidationError("groups_locked", "groups");
  const students = await q<{ userId: string; name: string }>(db, "select m.user_id, u.name from class_group_members m join users u on u.id=m.user_id where m.class_group_id=$1 and m.role='student'", [access.subject.classGroupId]);
  const byName = new Map<string, string[]>();
  for (const s of students) { const k = s.name.trim().toLowerCase(); byName.set(k, [...(byName.get(k) ?? []), s.userId]); }
  const parsed: { name: string; ids: string[] }[] = []; const seen = new Set<string>();
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const i = line.indexOf(":"); if (i < 1) throw new ValidationError("invalid_group", "groups");
    const name = line.slice(0, i).trim().slice(0, 80); const ids: string[] = [];
    for (const n of line.slice(i + 1).split(";").map((x) => x.trim().toLowerCase()).filter(Boolean)) {
      const m = byName.get(n);
      if (!m) throw new ValidationError("unknown_student", "groups");
      if (m.length > 1) throw new ValidationError("ambiguous_student", "groups");
      if (seen.has(m[0]!)) throw new ValidationError("student_in_two_groups", "groups");
      seen.add(m[0]!); ids.push(m[0]!);
    }
    if (!name || ids.length === 0) throw new ValidationError("invalid_group", "groups");
    parsed.push({ name, ids });
  }
  if (parsed.length > 60) throw new ValidationError("invalid_group", "groups");
  await db.tx(async (t) => {
    await t.query("delete from assignment_groups where assignment_id=$1", [assignmentId]);
    for (const g of parsed) {
      const gid = (await q1<{ id: string }>(t, "insert into assignment_groups(assignment_id, name) values ($1,$2) returning id", [assignmentId, g.name]))!.id;
      for (const sid of g.ids) await t.query("insert into assignment_group_members(group_id, assignment_id, student_id) values ($1,$2,$3)", [gid, assignmentId, sid]);
    }
    await audit(t, a.orgId, actor.id, "assignment.groups_set", "assignment", assignmentId);
  });
}
export async function listGroups(db: Db, actor: Actor, assignmentId: string) {
  const { assignment: a, access } = await getAssignment(db, actor, assignmentId);
  const rows = await q<{ id: string; name: string; members: string[]; mine: boolean }>(db, `select g.id, g.name, array_agg(u.name order by u.name) members, bool_or(m.student_id=$2) mine
    from assignment_groups g join assignment_group_members m on m.group_id=g.id join users u on u.id=m.student_id where g.assignment_id=$1 group by g.id, g.name order by g.name`, [assignmentId, actor.id]);
  return a.groupMode ? (access.canManage ? rows : rows.filter((r) => r.mine)) : []; // aluno só vê o seu grupo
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
  const targets = a.groupMode ? await groupMates(db, assignmentId, actor.id) : [actor.id];
  if (a.groupMode && targets.length === 0) throw new ValidationError("no_group", "body");
  const out = await db.tx(async (t) => {
    let mine = { sid: "", created: false };
    for (const uid of targets) {
      const r = await submitFor(t, a, uid, body, link ?? null, late, now);
      if (uid === actor.id) mine = r;
    }
    return mine;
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

async function siblingSubmissions(db: Db, assignmentId: string, studentId: string, exceptId: string) {
  return q<{ id: string; studentId: string }>(db, `select s.id, s.student_id from assignment_group_members m1 join assignment_group_members m2 on m2.group_id=m1.group_id
    join submissions s on s.assignment_id=m1.assignment_id and s.student_id=m2.student_id where m1.assignment_id=$1 and m1.student_id=$2 and s.id<>$3`, [assignmentId, studentId, exceptId]);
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
  const sibs = a.groupMode ? await siblingSubmissions(db, a.id, s.studentId, submissionId) : [];
  for (const sib of sibs) await db.query("update submissions set grade_points=$2, rubric_scores=$3, feedback=$4, graded_by=$5, graded_at=now(), released_at = case when $6 then coalesce(released_at, now()) else released_at end where id=$1",
    [sib.id, points, JSON.stringify(p.data.rubricScores), p.data.feedback, actor.id, p.data.release]); // a nota do grupo vale para todos os membros
  await audit(db, a.orgId, actor.id, p.data.release ? "submission.graded_released" : "submission.graded", "submission", submissionId);
  if (p.data.release) {
    const slug = (await q1<{ slug: string }>(db, "select slug from organizations where id=$1", [a.orgId]))!.slug;
    await notify(db, s.studentId, a.orgId, "grade", a.title, `/o/${slug}/disciplinas/${a.subjectId}/trabalhos/${a.id}`, `grade:${submissionId}`);
    for (const sib of sibs) await notify(db, sib.studentId, a.orgId, "grade", a.title, `/o/${slug}/disciplinas/${a.subjectId}/trabalhos/${a.id}`, `grade:${sib.id}`);
  }
}

/** O professor pode retirar a devolução (ex.: corrigir) — o aluno deixa de ver nota/feedback e pode reentregar. */
export async function reopenSubmission(db: Db, actor: Actor, submissionId: string) {
  const { assignment: a } = await getSubmissionForGrading(db, actor, submissionId);
  const { submission: s0 } = await getSubmissionForGrading(db, actor, submissionId);
  const ids = [submissionId, ...(a.groupMode ? (await siblingSubmissions(db, a.id, s0.studentId, submissionId)).map((x) => x.id) : [])];
  for (const id of ids) {
    await db.query("update submissions set released_at=null where id=$1", [id]);
    await db.query("delete from notifications where dedupe_key=$1", [`grade:${id}`]);
  }
  await audit(db, a.orgId, actor.id, "submission.reopened", "submission", submissionId);
}

export async function listAssignments(db: Db, actor: Actor, subjectId: string, now = new Date()) {
  const access = await orgSubject(db, actor, subjectId, "view");
  const staff = access.canManage;
  const rows = await q<Assignment & { mine: boolean | null; isLate: boolean | null; releasedAt: Date | null; gradePoints: number | null; submitted: number; toGrade: number }>(db, `
    select ${COLS.split(", ").map((c) => "a." + c).join(", ")}, (s.id is not null) as mine, s.is_late, s.released_at, case when s.released_at is not null then s.grade_points::float8 end as grade_points,
      (select count(*)::int from submissions x where x.assignment_id=a.id) as submitted,
      (select count(*)::int from submissions x where x.assignment_id=a.id and x.released_at is null) as to_grade
    from assignments a left join submissions s on s.assignment_id=a.id and s.student_id=$2
    where a.subject_id=$1 and ($3::boolean or (a.status='published' and (a.opens_at is null or a.opens_at<=$4)))
    order by a.due_at`, [subjectId, actor.id, staff, now]);
  return rows.map((r) => ({ ...r, submitted: staff ? r.submitted : 0, toGrade: staff ? r.toGrade : 0, myStatus: staff ? null : statusFor(r, r.mine ? { isLate: !!r.isLate, releasedAt: r.releasedAt } : null, now) }));
}


/* ───────── Anexos de entregas ───────── */
export type SubmissionFile = { id: string; name: string; sizeBytes: number; createdAt: Date };
const MAX_FILES = 5;
/** Anexa um ficheiro à entrega do aluno (e à dos colegas de grupo). Exige entrega existente e não devolvida. */
export async function attachFile(db: Db, actor: Actor, assignmentId: string, f: { name: string; mime: string; sizeBytes: number; sha256: string; storageKey: string }, now = new Date()) {
  const { assignment: a, access } = await getAssignment(db, actor, assignmentId, now);
  if (!isStudent(access)) throw new ForbiddenError();
  if (now > a.dueAt && !a.allowLate) throw new ValidationError("deadline_passed", "file");
  const targets = a.groupMode ? await groupMates(db, assignmentId, actor.id) : [actor.id];
  if (targets.length === 0) throw new ValidationError("no_group", "file");
  await db.tx(async (t) => {
    for (const uid of targets) {
      const s = await q1<{ id: string; releasedAt: Date | null }>(t, "select id, released_at from submissions where assignment_id=$1 and student_id=$2 for update", [assignmentId, uid]);
      if (!s) throw new ValidationError("submit_first", "file");
      if (s.releasedAt) throw new ValidationError("submission_locked", "file");
      if ((await q1<{ n: number }>(t, "select count(*)::int n from submission_files where submission_id=$1", [s.id]))!.n >= MAX_FILES) throw new ValidationError("too_many_files", "file");
      await t.query("insert into submission_files(submission_id, org_id, name, mime, size_bytes, sha256, storage_key) values ($1,$2,$3,$4,$5,$6,$7)", [s.id, a.orgId, f.name, f.mime, f.sizeBytes, f.sha256, f.storageKey]);
    }
  });
}
/** Aluno vê os seus anexos; docente da disciplina vê os de qualquer entrega. */
export async function listSubmissionFiles(db: Db, actor: Actor, submissionId: string): Promise<SubmissionFile[]> {
  await submissionAccess(db, actor, submissionId);
  return q<SubmissionFile>(db, "select id, name, size_bytes, created_at from submission_files where submission_id=$1 order by created_at", [submissionId]);
}
async function submissionAccess(db: Db, actor: Actor, submissionId: string) {
  if (!isUuid(submissionId)) throw new NotFoundError();
  const s = await q1<{ assignmentId: string; studentId: string }>(db, "select assignment_id, student_id from submissions where id=$1", [submissionId]);
  if (!s) throw new NotFoundError();
  const a = await loadAssignment(db, s.assignmentId);
  const access = await orgSubject(db, actor, a.subjectId, "view");
  if (!access.canManage && s.studentId !== actor.id) throw new NotFoundError(); // colegas não veem anexos uns dos outros
  return { a, access };
}
export async function submissionFileForDownload(db: Db, actor: Actor, fileId: string) {
  if (!isUuid(fileId)) throw new NotFoundError();
  const f = await q1<{ submissionId: string; name: string; mime: string; storageKey: string }>(db, "select submission_id, name, mime, storage_key from submission_files where id=$1", [fileId]);
  if (!f) throw new NotFoundError();
  await submissionAccess(db, actor, f.submissionId);
  return f;
}
export async function removeSubmissionFile(db: Db, actor: Actor, fileId: string) {
  const f = await submissionFileForDownload(db, actor, fileId);
  const s = await q1<{ releasedAt: Date | null; studentId: string }>(db, "select released_at, student_id from submissions where id=$1", [f.submissionId]);
  if (s?.studentId !== actor.id) throw new ForbiddenError(); // só o próprio aluno remove
  if (s.releasedAt) throw new ValidationError("submission_locked", "file");
  await db.query("delete from submission_files where id=$1", [fileId]);
}
