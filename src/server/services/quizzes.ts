import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { audit, requireSubject, type Actor } from "../authz";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { groupStudentIds, notify } from "./notifications";
import { isStudent } from "./assignments";

export type Quiz = { id: string; subjectId: string; orgId: string; title: string; instructions: string; opensAt: Date | null; closesAt: Date | null; durationMin: number | null; maxAttempts: number; shuffle: boolean; weight: number; status: "draft" | "published" };
export type QuestionStaff = { id: string; position: number; kind: "mcq" | "tf" | "open"; prompt: string; options: string[]; correct: number | boolean | null; points: number };
export type QuestionStudent = Omit<QuestionStaff, "correct">;
const QCOLS = "id, subject_id, org_id, title, instructions, opens_at, closes_at, duration_min, max_attempts, shuffle, weight::float8, status";
const GRACE_MS = 30_000; // tolerância de rede na submissão
const bad = (e: z.ZodError) => new ValidationError("invalid_input", String(e.issues[0]?.path[0] ?? ""));

async function loadQuiz(db: Db, id: string): Promise<Quiz> {
  if (!isUuid(id)) throw new NotFoundError();
  const z_ = await q1<Quiz>(db, `select ${QCOLS} from quizzes where id=$1`, [id]);
  if (!z_) throw new NotFoundError();
  return z_;
}
async function authz(db: Db, actor: Actor, quizId: string, need: "view" | "manage", now = new Date()) {
  const quiz = await loadQuiz(db, quizId);
  const access = await requireSubject(db, actor, quiz.subjectId, need);
  if (access.subject.scope !== "org") throw new NotFoundError();
  if (isStudent(access) && (quiz.status !== "published" || (quiz.opensAt && quiz.opensAt > now))) throw new NotFoundError();
  return { quiz, access };
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(160), instructions: z.string().max(20000).default(""),
  opensAt: z.date().nullish(), closesAt: z.date().nullish(), durationMin: z.number().int().min(1).max(600).nullish(),
  maxAttempts: z.number().int().min(1).max(10).default(1), shuffle: z.boolean().default(false), weight: z.number().min(0).max(100).default(1),
});
export async function createQuiz(db: Db, actor: Actor, subjectId: string, input: z.input<typeof createSchema>) {
  const access = await requireSubject(db, actor, subjectId, "manage");
  if (access.subject.scope !== "org") throw new NotFoundError();
  const p = createSchema.safeParse(input);
  if (!p.success) throw bad(p.error);
  const d = p.data;
  if (d.opensAt && d.closesAt && d.closesAt <= d.opensAt) throw new ValidationError("end_before_start", "closesAt");
  const r = await q1<{ id: string }>(db, `insert into quizzes(subject_id, org_id, title, instructions, opens_at, closes_at, duration_min, max_attempts, shuffle, weight, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [subjectId, access.subject.orgId, d.title, d.instructions, d.opensAt ?? null, d.closesAt ?? null, d.durationMin ?? null, d.maxAttempts, d.shuffle, d.weight, actor.id]);
  await audit(db, access.subject.orgId, actor.id, "quiz.created", "quiz", r!.id);
  return r!.id;
}

const questionSchema = z.object({ kind: z.enum(["mcq", "tf", "open"]), prompt: z.string().trim().min(1).max(4000), options: z.array(z.string().trim().min(1).max(500)).max(8).default([]), correct: z.union([z.number().int().min(0), z.boolean()]).nullish(), points: z.number().min(0).max(100).default(1) });
export async function addQuestion(db: Db, actor: Actor, quizId: string, input: z.input<typeof questionSchema>) {
  const { quiz } = await authz(db, actor, quizId, "manage");
  const att = await q1<{ n: number }>(db, "select count(*)::int n from quiz_attempts where quiz_id=$1", [quizId]);
  if ((att?.n ?? 0) > 0) throw new ValidationError("quiz_has_attempts", "prompt"); // não alterar perguntas com tentativas
  const p = questionSchema.safeParse(input);
  if (!p.success) throw bad(p.error);
  const d = p.data;
  let correct: number | boolean | null = null;
  if (d.kind === "mcq") {
    if (d.options.length < 2 || typeof d.correct !== "number" || d.correct >= d.options.length) throw new ValidationError("invalid_question", "correct");
    correct = d.correct;
  } else if (d.kind === "tf") {
    if (typeof d.correct !== "boolean") throw new ValidationError("invalid_question", "correct");
    correct = d.correct;
  }
  const pos = await q1<{ n: number }>(db, "select coalesce(max(position)+1,0)::int n from quiz_questions where quiz_id=$1", [quizId]);
  const r = await q1<{ id: string }>(db, "insert into quiz_questions(quiz_id, position, kind, prompt, options, correct, points) values ($1,$2,$3,$4,$5,$6,$7) returning id",
    [quizId, pos!.n, d.kind, d.prompt, JSON.stringify(d.kind === "mcq" ? d.options : []), correct === null ? null : JSON.stringify(correct), d.points]);
  void quiz;
  return r!.id;
}
export async function deleteQuestion(db: Db, actor: Actor, questionId: string) {
  if (!isUuid(questionId)) throw new NotFoundError();
  const qq = await q1<{ quizId: string }>(db, "select quiz_id from quiz_questions where id=$1", [questionId]);
  if (!qq) throw new NotFoundError();
  await authz(db, actor, qq.quizId, "manage");
  const att = await q1<{ n: number }>(db, "select count(*)::int n from quiz_attempts where quiz_id=$1", [qq.quizId]);
  if ((att?.n ?? 0) > 0) throw new ValidationError("quiz_has_attempts", "prompt");
  await db.query("delete from quiz_questions where id=$1", [questionId]);
}

export async function setQuizPublished(db: Db, actor: Actor, quizId: string, publish: boolean) {
  const { quiz, access } = await authz(db, actor, quizId, "manage");
  if (publish) { const n = await q1<{ n: number }>(db, "select count(*)::int n from quiz_questions where quiz_id=$1", [quizId]); if (!n?.n) throw new ValidationError("quiz_empty", "questions"); }
  await db.tx(async (t) => {
    await t.query("update quizzes set status=$2 where id=$1", [quizId, publish ? "published" : "draft"]);
    await t.query("delete from events where quiz_id=$1", [quizId]);
    if (publish && quiz.opensAt) {
      const end = quiz.closesAt ?? new Date(quiz.opensAt.getTime() + (quiz.durationMin ?? 60) * 60_000);
      await t.query(`insert into events(scope, org_id, class_group_id, subject_id, kind, title, starts_at, ends_at, timezone, created_by, quiz_id) values ('org',$1,$2,$3,'exam',$4,$5,$6,'Europe/Lisbon',$7,$8)`,
        [quiz.orgId, access.subject.classGroupId, quiz.subjectId, quiz.title, quiz.opensAt, end, actor.id, quizId]);
    }
    await audit(t, quiz.orgId, actor.id, publish ? "quiz.published" : "quiz.unpublished", "quiz", quizId);
  });
  if (publish) {
    const slug = (await q1<{ slug: string }>(db, "select slug from organizations where id=$1", [quiz.orgId]))!.slug;
    for (const sid of await groupStudentIds(db, access.subject.classGroupId!)) await notify(db, sid, quiz.orgId, "quiz", quiz.title, `/o/${slug}/disciplinas/${quiz.subjectId}/testes/${quizId}`, `quiz:${quizId}`);
  }
}

export async function setAccommodation(db: Db, actor: Actor, quizId: string, studentId: string, extraMinutes: number) {
  const { quiz, access } = await authz(db, actor, quizId, "manage");
  if (!isUuid(studentId)) throw new NotFoundError();
  const m = await q1(db, "select 1 from class_group_members where class_group_id=$1 and user_id=$2 and role='student'", [access.subject.classGroupId, studentId]);
  if (!m) throw new NotFoundError();
  if (!Number.isInteger(extraMinutes) || extraMinutes < 0 || extraMinutes > 600) throw new ValidationError("invalid_input", "extra");
  await db.query("insert into quiz_accommodations(quiz_id, student_id, extra_minutes) values ($1,$2,$3) on conflict (quiz_id, student_id) do update set extra_minutes=$3", [quizId, studentId, extraMinutes]);
  await audit(db, quiz.orgId, actor.id, "quiz.accommodation", "quiz", quizId, { studentId, extraMinutes });
}

export async function getQuizStaff(db: Db, actor: Actor, quizId: string) {
  const { quiz, access } = await authz(db, actor, quizId, "manage");
  const questions = await q<QuestionStaff>(db, "select id, position, kind, prompt, options, correct, points::float8 from quiz_questions where quiz_id=$1 order by position", [quizId]);
  const attempts = await q<{ id: string; studentId: string; studentName: string; attemptNo: number; submittedAt: Date | null; autoScore: number | null; manualScores: Record<string, number>; releasedAt: Date | null; answers: Record<string, unknown> }>(db,
    `select a.id, a.student_id, u.name as student_name, a.attempt_no, a.submitted_at, a.auto_score::float8, a.manual_scores, a.released_at, a.answers from quiz_attempts a join users u on u.id=a.student_id where a.quiz_id=$1 order by u.name, a.attempt_no`, [quizId]);
  const students = await q<{ userId: string; name: string; extra: number | null }>(db, `select m.user_id, u.name, ac.extra_minutes as extra from class_group_members m join users u on u.id=m.user_id left join quiz_accommodations ac on ac.quiz_id=$1 and ac.student_id=m.user_id where m.class_group_id=$2 and m.role='student' order by u.name`, [quizId, access.subject.classGroupId]);
  return { quiz, questions, attempts: attempts.map((a) => ({ ...a, total: totalScore(a, questions) })), students, maxScore: questions.reduce((s, x) => s + x.points, 0) };
}

type AttemptRow = { id: string; quizId: string; studentId: string; attemptNo: number; startedAt: Date; deadlineAt: Date | null; submittedAt: Date | null; answers: Record<string, unknown>; autoScore: number | null; manualScores: Record<string, number>; feedback: string; releasedAt: Date | null };
const ACOLS = "id, quiz_id, student_id, attempt_no, started_at, deadline_at, submitted_at, answers, auto_score::float8, manual_scores, feedback, released_at";
const totalScore = (a: { autoScore: number | null; manualScores: Record<string, number> }, _qs: unknown[]) => (a.autoScore ?? 0) + Object.values(a.manualScores ?? {}).reduce((x, y) => x + y, 0);

function autoScore(questions: (QuestionStaff)[], answers: Record<string, unknown>) {
  let s = 0;
  for (const qn of questions) { if (qn.kind === "open") continue; if (answers[qn.id] !== undefined && answers[qn.id] === qn.correct) s += qn.points; }
  return s;
}

/** Vista do aluno. Perguntas só são devolvidas durante uma tentativa em curso; respostas certas só após libertação. */
export async function studentQuizView(db: Db, actor: Actor, quizId: string, now = new Date()) {
  const { quiz, access } = await authz(db, actor, quizId, "view", now);
  if (!isStudent(access)) throw new ForbiddenError();
  await finalizeExpired(db, actor, quizId, now);
  const attempts = await q<AttemptRow>(db, `select ${ACOLS} from quiz_attempts where quiz_id=$1 and student_id=$2 order by attempt_no`, [quizId, actor.id]);
  const open = attempts.find((a) => !a.submittedAt) ?? null;
  const qs = await q<QuestionStaff>(db, "select id, position, kind, prompt, options, correct, points::float8 from quiz_questions where quiz_id=$1 order by position", [quizId]);
  const strip = (x: QuestionStaff): QuestionStudent => ({ id: x.id, position: x.position, kind: x.kind, prompt: x.prompt, options: x.options, points: x.points });
  const results = attempts.filter((a) => a.submittedAt).map((a) => a.releasedAt ? {
    id: a.id, attemptNo: a.attemptNo, released: true as const, total: totalScore(a, qs), max: qs.reduce((s, x) => s + x.points, 0), feedback: a.feedback,
    review: qs.map((x) => ({ ...strip(x), correct: x.correct, answer: a.answers[x.id] ?? null, earned: x.kind === "open" ? (a.manualScores[x.id] ?? null) : (a.answers[x.id] === x.correct ? x.points : 0) })),
  } : { id: a.id, attemptNo: a.attemptNo, released: false as const });
  const canStart = !open && attempts.length < quiz.maxAttempts && (!quiz.closesAt || quiz.closesAt > now);
  return { quiz, open: open ? { id: open.id, deadlineAt: open.deadlineAt, answers: open.answers, questions: order(qs.map(strip), quiz.shuffle, open.id) } : null, results, canStart, attemptsUsed: attempts.length };
}
function order<T extends { id: string }>(qs: T[], shuffle: boolean, seed: string): T[] {
  if (!shuffle) return qs;
  const h = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
  return [...qs].sort((a, b) => h(seed + a.id) - h(seed + b.id)); // ordem estável por tentativa
}

export async function startAttempt(db: Db, actor: Actor, quizId: string, now = new Date()) {
  const { quiz, access } = await authz(db, actor, quizId, "view", now);
  if (!isStudent(access)) throw new ForbiddenError();
  if (quiz.closesAt && quiz.closesAt <= now) throw new ValidationError("quiz_closed", "quiz");
  await finalizeExpired(db, actor, quizId, now);
  return db.tx(async (t) => {
    const all = await q<{ id: string; submittedAt: Date | null; attemptNo: number }>(t, "select id, submitted_at, attempt_no from quiz_attempts where quiz_id=$1 and student_id=$2 order by attempt_no for update", [quizId, actor.id]);
    const open = all.find((a) => !a.submittedAt);
    if (open) return open.id; // retomar (clique duplo/refresh não cria nova tentativa)
    if (all.length >= quiz.maxAttempts) throw new ValidationError("no_attempts_left", "quiz");
    const extra = (await q1<{ extra: number }>(t, "select extra_minutes as extra from quiz_accommodations where quiz_id=$1 and student_id=$2", [quizId, actor.id]))?.extra ?? 0;
    let deadline: Date | null = quiz.durationMin ? new Date(now.getTime() + (quiz.durationMin + extra) * 60_000) : null;
    if (quiz.closesAt && (!deadline || quiz.closesAt < deadline)) deadline = quiz.closesAt;
    const r = await q1<{ id: string }>(t, "insert into quiz_attempts(quiz_id, org_id, student_id, attempt_no, started_at, deadline_at) values ($1,$2,$3,$4,$5,$6) returning id", [quizId, quiz.orgId, actor.id, all.length + 1, now, deadline]);
    return r!.id;
  });
}

async function ownAttempt(db: Db, actor: Actor, attemptId: string) {
  if (!isUuid(attemptId)) throw new NotFoundError();
  const a = await q1<AttemptRow>(db, `select ${ACOLS} from quiz_attempts where id=$1 and student_id=$2`, [attemptId, actor.id]);
  if (!a) throw new NotFoundError();
  return a;
}
function cleanAnswers(questions: QuestionStaff[], answers: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const qn of questions) {
    const v = answers[qn.id]; if (v === undefined || v === null) continue;
    if (qn.kind === "mcq" && Number.isInteger(v) && (v as number) >= 0 && (v as number) < qn.options.length) out[qn.id] = v;
    else if (qn.kind === "tf" && typeof v === "boolean") out[qn.id] = v;
    else if (qn.kind === "open" && typeof v === "string") out[qn.id] = v.slice(0, 10000);
  }
  return out;
}

/** Autosave. Rejeita depois do prazo (+tolerância) ou depois de submetida. */
export async function saveAnswers(db: Db, actor: Actor, attemptId: string, answers: Record<string, unknown>, now = new Date()) {
  const a = await ownAttempt(db, actor, attemptId);
  if (a.submittedAt) throw new ValidationError("attempt_submitted", "answers");
  if (a.deadlineAt && now.getTime() > a.deadlineAt.getTime() + GRACE_MS) throw new ValidationError("attempt_expired", "answers");
  const qs = await q<QuestionStaff>(db, "select id, position, kind, prompt, options, correct, points::float8 from quiz_questions where quiz_id=$1", [a.quizId]);
  await db.query("update quiz_attempts set answers=$2 where id=$1 and submitted_at is null", [attemptId, JSON.stringify(cleanAnswers(qs, answers))]);
}

/** Submissão idempotente: repetir devolve o resultado já gravado, nunca duplica nem repontua. */
export async function submitAttempt(db: Db, actor: Actor, attemptId: string, answers?: Record<string, unknown>, now = new Date()) {
  const a = await ownAttempt(db, actor, attemptId);
  if (a.submittedAt) return { alreadySubmitted: true };
  const qs = await q<QuestionStaff>(db, "select id, position, kind, prompt, options, correct, points::float8 from quiz_questions where quiz_id=$1", [a.quizId]);
  const expired = !!a.deadlineAt && now.getTime() > a.deadlineAt.getTime() + GRACE_MS;
  const final = answers && !expired ? cleanAnswers(qs, answers) : a.answers; // depois do prazo conta só o que estava guardado
  const r = await q1<{ id: string }>(db, "update quiz_attempts set submitted_at=$2, answers=$3, auto_score=$4 where id=$1 and submitted_at is null returning id", [attemptId, now, JSON.stringify(final), autoScore(qs, final)]);
  return { alreadySubmitted: !r };
}
async function finalizeExpired(db: Db, actor: Actor, quizId: string, now: Date) {
  const rows = await q<{ id: string }>(db, "select id from quiz_attempts where quiz_id=$1 and student_id=$2 and submitted_at is null and deadline_at is not null and deadline_at + interval '30 seconds' < $3", [quizId, actor.id, now]);
  for (const r of rows) await submitAttempt(db, actor, r.id, undefined, now);
}

export async function gradeAttempt(db: Db, actor: Actor, attemptId: string, input: { manualScores?: Record<string, number>; feedback?: string; release?: boolean }) {
  if (!isUuid(attemptId)) throw new NotFoundError();
  const a = await q1<AttemptRow>(db, `select ${ACOLS} from quiz_attempts where id=$1`, [attemptId]);
  if (!a) throw new NotFoundError();
  const { quiz } = await authz(db, actor, a.quizId, "manage");
  if (!a.submittedAt) throw new ValidationError("attempt_not_submitted", "attempt");
  const qs = await q<QuestionStaff>(db, "select id, position, kind, prompt, options, correct, points::float8 from quiz_questions where quiz_id=$1", [a.quizId]);
  const manual: Record<string, number> = {};
  for (const [k, v] of Object.entries(input.manualScores ?? {})) {
    const qn = qs.find((x) => x.id === k);
    if (!qn || qn.kind !== "open" || typeof v !== "number" || v < 0 || v > qn.points) throw new ValidationError("score_out_of_range", "manual");
    manual[k] = v;
  }
  await db.query("update quiz_attempts set manual_scores=$2, feedback=$3, released_at = case when $4 then coalesce(released_at, now()) else released_at end where id=$1", [attemptId, JSON.stringify(manual), (input.feedback ?? "").slice(0, 20000), !!input.release]);
  await audit(db, quiz.orgId, actor.id, input.release ? "attempt.released" : "attempt.graded", "attempt", attemptId);
  if (input.release) {
    const slug = (await q1<{ slug: string }>(db, "select slug from organizations where id=$1", [quiz.orgId]))!.slug;
    await notify(db, a.studentId, quiz.orgId, "grade", quiz.title, `/o/${slug}/disciplinas/${quiz.subjectId}/testes/${quiz.id}`, `qgrade:${attemptId}`);
  }
}

export async function listQuizzes(db: Db, actor: Actor, subjectId: string, now = new Date()) {
  const access = await requireSubject(db, actor, subjectId, "view");
  if (access.subject.scope !== "org") throw new NotFoundError();
  return q<Quiz & { questionCount: number }>(db, `select ${QCOLS}, (select count(*)::int from quiz_questions x where x.quiz_id=quizzes.id) as question_count from quizzes where subject_id=$1 and ($2::boolean or (status='published' and (opens_at is null or opens_at<=$3))) order by coalesce(opens_at, created_at)`, [subjectId, access.canManage, now]);
}


/* ───────── Banco de perguntas (por disciplina; só docentes) ───────── */
async function bankAccess(db: Db, actor: Actor, subjectId: string) {
  if (!isUuid(subjectId)) throw new NotFoundError();
  const a = await requireSubject(db, actor, subjectId, "manage");
  if (a.subject.scope !== "org") throw new NotFoundError();
  return a;
}
export type BankQuestion = { id: string; kind: "mcq" | "tf" | "open"; prompt: string; options: string[]; correct: number | boolean | null; points: number; tag: string };
export async function listBank(db: Db, actor: Actor, subjectId: string, tag?: string): Promise<BankQuestion[]> {
  await bankAccess(db, actor, subjectId);
  return q<BankQuestion>(db, "select id, kind, prompt, options, correct, points::float8, tag from question_bank where subject_id=$1 and ($2::text is null or tag=$2) order by created_at desc limit 500", [subjectId, tag || null]);
}
/** Guarda no banco uma pergunta de um teste do próprio docente/disciplina. */
export async function saveToBank(db: Db, actor: Actor, questionId: string, tag = ""): Promise<string> {
  if (!isUuid(questionId)) throw new NotFoundError();
  const r = await q1<{ quizId: string; kind: string; prompt: string; options: unknown; correct: unknown; points: number }>(db, "select quiz_id, kind, prompt, options, correct, points::float8 from quiz_questions where id=$1", [questionId]);
  if (!r) throw new NotFoundError();
  const { quiz } = await authz(db, actor, r.quizId, "manage");
  const b = await q1<{ id: string }>(db, "insert into question_bank(subject_id, org_id, kind, prompt, options, correct, points, tag, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
    [quiz.subjectId, quiz.orgId, r.kind, r.prompt, JSON.stringify(r.options), r.correct === null ? null : JSON.stringify(r.correct), r.points, tag.trim().slice(0, 40), actor.id]);
  return b!.id;
}
/** Copia perguntas do banco para um teste (mesma disciplina). Os testes mantêm cópias independentes. */
export async function importFromBank(db: Db, actor: Actor, quizId: string, bankIds: string[]): Promise<number> {
  const { quiz } = await authz(db, actor, quizId, "manage");
  const att = await q1<{ n: number }>(db, "select count(*)::int n from quiz_attempts where quiz_id=$1", [quizId]);
  if ((att?.n ?? 0) > 0) throw new ValidationError("quiz_has_attempts", "prompt");
  const ids = bankIds.filter(isUuid).slice(0, 100);
  const rows = await q<{ kind: string; prompt: string; options: unknown; correct: unknown; points: number }>(db, "select kind, prompt, options, correct, points::float8 from question_bank where subject_id=$1 and id = any($2::uuid[]) order by created_at", [quiz.subjectId, ids]);
  await db.tx(async (t) => {
    let pos = (await q1<{ n: number }>(t, "select coalesce(max(position)+1,0)::int n from quiz_questions where quiz_id=$1", [quizId]))!.n;
    for (const r of rows) await t.query("insert into quiz_questions(quiz_id, position, kind, prompt, options, correct, points) values ($1,$2,$3,$4,$5,$6,$7)", [quizId, pos++, r.kind, r.prompt, JSON.stringify(r.options), r.correct === null ? null : JSON.stringify(r.correct), r.points]);
  });
  return rows.length;
}
export async function deleteFromBank(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const r = await q1<{ subjectId: string }>(db, "select subject_id from question_bank where id=$1", [id]);
  if (!r) throw new NotFoundError();
  await bankAccess(db, actor, r.subjectId);
  await db.query("delete from question_bank where id=$1", [id]);
}
