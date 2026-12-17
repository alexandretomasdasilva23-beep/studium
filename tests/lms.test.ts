import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { testDb, mkUser } from "./helpers";
import * as orgs from "@/server/services/orgs";
import * as learn from "@/server/services/learning";
import * as as from "@/server/services/assignments";
import * as qz from "@/server/services/quizzes";
import * as gb from "@/server/services/gradebook";
import * as nt from "@/server/services/notifications";
import * as co from "@/server/services/collab";
import * as cal from "@/server/services/calendar";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import type { Actor, SubjectRow } from "@/server/authz";

let db: Db;
let admin: Actor, teacher: Actor, teacher2: Actor, s1: Actor & { email: string }, s2: Actor & { email: string }, sOther: Actor & { email: string }, sB: Actor & { email: string }, adminB: Actor;
let org: orgs.Org, orgB: orgs.Org, gA: orgs.ClassGroup, gB: orgs.ClassGroup;
let subj: SubjectRow;
const H = 3600_000;
const future = (h: number) => new Date(Date.now() + h * H);

async function join(o: orgs.Org, adm: Actor, u: Actor & { email: string }, role: string, g?: string) {
  const { token } = await orgs.createInvitation(db, adm, o.id, { email: u.email, role, classGroupId: g });
  await orgs.acceptInvitation(db, u, u.email, token);
}
beforeAll(async () => {
  db = await testDb();
  admin = await mkUser(db, "Admin"); teacher = await mkUser(db, "Prof"); teacher2 = await mkUser(db, "Prof2");
  s1 = await mkUser(db, "Aluno1"); s2 = await mkUser(db, "Aluno2"); sOther = await mkUser(db, "AlunoB"); sB = await mkUser(db, "AlunoEscolaB"); adminB = await mkUser(db, "AdminB");
  org = await orgs.createOrganization(db, admin, "Escola LMS"); orgB = await orgs.createOrganization(db, adminB, "Escola Outra");
  gA = await orgs.createClassGroup(db, admin, org.id, { name: "A" }); gB = await orgs.createClassGroup(db, admin, org.id, { name: "B" });
  const gOB = await orgs.createClassGroup(db, adminB, orgB.id, { name: "A" });
  await join(org, admin, teacher as never, "teacher", gA.id); await join(org, admin, teacher2 as never, "teacher", gB.id);
  await join(org, admin, s1, "student", gA.id); await join(org, admin, s2, "student", gA.id); await join(org, admin, sOther, "student", gB.id);
  await join(orgB, adminB, sB, "student", gOB.id);
  subj = await learn.createOrgSubject(db, teacher, org.id, { name: "Mat", classGroupId: gA.id });
});

describe("trabalhos: visibilidade e estados", () => {
  let aid: string;
  it("rascunho invisível ao aluno; publicado cria evento único e notifica", async () => {
    aid = await as.createAssignment(db, teacher, subj.id, { title: "TPC 1", dueAt: future(48), maxPoints: 20, weight: 1 });
    await expect(as.getAssignment(db, s1, aid)).rejects.toBeInstanceOf(NotFoundError);
    expect(await as.listAssignments(db, s1, subj.id)).toHaveLength(0);
    await as.setAssignmentPublished(db, teacher, aid, true); await as.setAssignmentPublished(db, teacher, aid, true);
    expect((await db.query("select 1 from events where assignment_id=$1", [aid])).length).toBe(1);
    expect((await nt.listNotifications(db, s1)).map((n) => n.title)).toContain("TPC 1");
    expect((await nt.listNotifications(db, sOther)).map((n) => n.title)).not.toContain("TPC 1");
    const ev = await cal.agenda(db, s1, new Date(), future(72), org.id);
    expect(ev.filter((e) => e.title === "TPC 1")).toHaveLength(1);
  });
  it("despublicar remove o evento; trabalho ainda não aberto não é acessível", async () => {
    const id2 = await as.createAssignment(db, teacher, subj.id, { title: "Futuro", opensAt: future(5), dueAt: future(10) });
    await as.setAssignmentPublished(db, teacher, id2, true);
    await expect(as.getAssignment(db, s1, id2)).rejects.toBeInstanceOf(NotFoundError);
    await as.setAssignmentPublished(db, teacher, id2, false);
    expect((await db.query("select 1 from events where assignment_id=$1", [id2])).length).toBe(0);
  });
  it("outra turma, outra escola e outros professores não acedem", async () => {
    for (const who of [sOther, sB, teacher2, adminB]) await expect(as.getAssignment(db, who, aid)).rejects.toBeInstanceOf(NotFoundError);
    await expect(as.createAssignment(db, s1, subj.id, { title: "x", dueAt: future(2) })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as.createAssignment(db, teacher2, subj.id, { title: "x", dueAt: future(2) })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("entrega, reentrega com versões, duplicados ignorados; professor não entrega", async () => {
    await as.submit(db, s1, aid, { body: "versão 1" }); await as.submit(db, s1, aid, { body: "versão 1" }); await as.submit(db, s1, aid, { body: "versão 2" });
    const mine = await as.mySubmission(db, s1, aid);
    expect(mine).toMatchObject({ versionCount: 2, body: "versão 2", returned: false, gradePoints: null });
    await expect(as.submit(db, teacher, aid, { body: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as.submit(db, s2, aid, { body: "" })).rejects.toMatchObject({ code: "empty_submission" });
    await expect(as.submit(db, s2, aid, { link: "javascript:alert(1)" })).rejects.toThrow();
  });
  it("aluno não vê entregas de colegas nem a nota antes de devolver", async () => {
    await as.submit(db, s2, aid, { body: "do aluno 2" });
    await expect(as.listSubmissions(db, s1, aid)).rejects.toBeInstanceOf(ForbiddenError);
    const sub1 = (await as.listSubmissions(db, teacher, aid)).find((r) => r.studentId === s1.id)!;
    await as.gradeSubmission(db, teacher, sub1.submissionId!, { points: 17, feedback: "Bom trabalho" });
    expect(await as.mySubmission(db, s1, aid)).toMatchObject({ gradePoints: null, feedback: null });
    expect((await as.listAssignments(db, s1, subj.id))[0]!.gradePoints).toBeNull();
    await expect(as.getSubmissionForGrading(db, s1, sub1.submissionId!)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as.getSubmissionForGrading(db, teacher2, sub1.submissionId!)).rejects.toBeInstanceOf(NotFoundError);
    await expect(as.gradeSubmission(db, teacher2, sub1.submissionId!, { points: 1 })).rejects.toBeInstanceOf(NotFoundError);
    await expect(as.gradeSubmission(db, s1, sub1.submissionId!, { points: 20, release: true })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("validação da nota; devolução mostra nota+feedback, bloqueia reentrega; reabrir esconde de novo", async () => {
    const sub1 = (await as.listSubmissions(db, teacher, aid)).find((r) => r.studentId === s1.id)!.submissionId!;
    await expect(as.gradeSubmission(db, teacher, sub1, { points: 21 })).rejects.toMatchObject({ code: "score_out_of_range" });
    await expect(as.gradeSubmission(db, teacher, sub1, { points: -1 })).rejects.toThrow();
    await expect(as.gradeSubmission(db, teacher, sub1, { feedback: "x", release: true })).rejects.toMatchObject({ code: "grade_required" });
    await as.gradeSubmission(db, teacher, sub1, { points: 17, feedback: "Bom trabalho", release: true });
    expect(await as.mySubmission(db, s1, aid)).toMatchObject({ returned: true, gradePoints: 17, feedback: "Bom trabalho" });
    expect((await nt.listNotifications(db, s1)).some((n) => n.kind === "grade")).toBe(true);
    await expect(as.submit(db, s1, aid, { body: "tarde demais" })).rejects.toMatchObject({ code: "submission_locked" });
    await as.reopenSubmission(db, teacher, sub1);
    expect(await as.mySubmission(db, s1, aid)).toMatchObject({ returned: false, gradePoints: null, feedback: null });
    await as.submit(db, s1, aid, { body: "versão 3" });
  });
});

describe("prazos e atrasos", () => {
  it("política de atraso: permitido marca 'late'; proibido rejeita", async () => {
    const ok = await as.createAssignment(db, teacher, subj.id, { title: "Atraso ok", dueAt: future(1), allowLate: true });
    const no = await as.createAssignment(db, teacher, subj.id, { title: "Atraso não", dueAt: future(1), allowLate: false });
    await as.setAssignmentPublished(db, teacher, ok, true); await as.setAssignmentPublished(db, teacher, no, true);
    const later = new Date(Date.now() + 2 * H);
    await as.submit(db, s1, ok, { body: "atrasado" }, later);
    expect((await as.listSubmissions(db, teacher, ok, later)).find((r) => r.studentId === s1.id)!.status).toBe("late");
    expect((await as.listSubmissions(db, teacher, ok, later)).find((r) => r.studentId === s2.id)!.status).toBe("overdue");
    await expect(as.submit(db, s1, no, { body: "x" }, later)).rejects.toMatchObject({ code: "deadline_passed" });
    await as.submit(db, s1, no, { body: "a tempo" });
  });
  it("rubrica: soma tem de igualar a pontuação; notas por critério somam", async () => {
    await expect(as.createAssignment(db, teacher, subj.id, { title: "R", dueAt: future(5), maxPoints: 20, rubric: [{ name: "a", max: 5 }, { name: "b", max: 5 }] })).rejects.toMatchObject({ code: "rubric_sum" });
    const id = await as.createAssignment(db, teacher, subj.id, { title: "Rubrica", dueAt: future(5), maxPoints: 20, rubric: [{ name: "Conteúdo", max: 12 }, { name: "Forma", max: 8 }] });
    await as.setAssignmentPublished(db, teacher, id, true); await as.submit(db, s2, id, { body: "x" });
    const sid = (await as.listSubmissions(db, teacher, id)).find((r) => r.studentId === s2.id)!.submissionId!;
    await expect(as.gradeSubmission(db, teacher, sid, { rubricScores: { r1: 13 } })).rejects.toMatchObject({ code: "score_out_of_range" });
    await as.gradeSubmission(db, teacher, sid, { rubricScores: { r1: 10, r2: 6 }, release: true });
    expect((await as.mySubmission(db, s2, id))!.gradePoints).toBe(16);
  });
});

describe("testes (quizzes)", () => {
  let quiz: string; let qM: string, qT: string, qO: string;
  it("criar, perguntas validadas, só publica com perguntas", async () => {
    quiz = await qz.createQuiz(db, teacher, subj.id, { title: "Teste 1", durationMin: 30, maxAttempts: 2, closesAt: future(24), weight: 2 });
    await expect(qz.setQuizPublished(db, teacher, quiz, true)).rejects.toMatchObject({ code: "quiz_empty" });
    await expect(qz.addQuestion(db, teacher, quiz, { kind: "mcq", prompt: "?", options: ["a"], correct: 0 })).rejects.toMatchObject({ code: "invalid_question" });
    qM = await qz.addQuestion(db, teacher, quiz, { kind: "mcq", prompt: "2+2?", options: ["3", "4", "5"], correct: 1, points: 4 });
    qT = await qz.addQuestion(db, teacher, quiz, { kind: "tf", prompt: "0 é par", correct: true, points: 2 });
    qO = await qz.addQuestion(db, teacher, quiz, { kind: "open", prompt: "Explica", points: 4 });
    await expect(qz.addQuestion(db, s1, quiz, { kind: "tf", prompt: "x", correct: true })).rejects.toThrow();
    await qz.setQuizPublished(db, teacher, quiz, true);
  });
  it("respostas certas nunca são enviadas ao aluno durante a tentativa", async () => {
    const v = await qz.studentQuizView(db, s1, quiz);
    expect(v.open).toBeNull(); expect(v.canStart).toBe(true);
    const att = await qz.startAttempt(db, s1, quiz); expect(await qz.startAttempt(db, s1, quiz)).toBe(att); // retomar, não duplicar
    const v2 = await qz.studentQuizView(db, s1, quiz);
    expect(JSON.stringify(v2)).not.toContain('"correct"'); expect(v2.open!.questions).toHaveLength(3);
    await expect(qz.studentQuizView(db, teacher, quiz)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(qz.studentQuizView(db, sOther, quiz)).rejects.toBeInstanceOf(NotFoundError);
    await expect(qz.startAttempt(db, sB, quiz)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("autosave, outro aluno não mexe; submissão corrige objetivas; idempotente; trava depois de submetido", async () => {
    const att = await qz.startAttempt(db, s1, quiz);
    await qz.saveAnswers(db, s1, att, { [qM]: 1, [qT]: true, [qO]: "porque sim", lixo: 5 });
    await expect(qz.saveAnswers(db, s2, att, { [qM]: 0 })).rejects.toBeInstanceOf(NotFoundError);
    await expect(qz.submitAttempt(db, s2, att)).rejects.toBeInstanceOf(NotFoundError);
    expect(await qz.submitAttempt(db, s1, att, { [qM]: 1, [qT]: false, [qO]: "porque sim" })).toMatchObject({ alreadySubmitted: false });
    expect(await qz.submitAttempt(db, s1, att, { [qM]: 1, [qT]: true })).toMatchObject({ alreadySubmitted: true });
    await expect(qz.saveAnswers(db, s1, att, { [qM]: 0 })).rejects.toMatchObject({ code: "attempt_submitted" });
    const staff = await qz.getQuizStaff(db, teacher, quiz);
    expect(staff.attempts.find((a) => a.id === att)!.autoScore).toBe(4); // só mcq certa
    const view = await qz.studentQuizView(db, s1, quiz); expect(view.results[0]).toMatchObject({ released: false }); // sem nota antes da libertação
    expect(JSON.stringify(view.results)).not.toContain("correct");
    await expect(qz.addQuestion(db, teacher, quiz, { kind: "tf", prompt: "tarde", correct: true })).rejects.toMatchObject({ code: "quiz_has_attempts" });
  });
  it("correção manual de abertas, limites, libertação controlada e revisão", async () => {
    const att = (await qz.getQuizStaff(db, teacher, quiz)).attempts[0]!.id;
    await expect(qz.gradeAttempt(db, teacher, att, { manualScores: { [qO]: 5 } })).rejects.toMatchObject({ code: "score_out_of_range" });
    await expect(qz.gradeAttempt(db, teacher, att, { manualScores: { [qM]: 1 } })).rejects.toMatchObject({ code: "score_out_of_range" });
    await expect(qz.gradeAttempt(db, teacher2, att, { manualScores: { [qO]: 1 } })).rejects.toBeInstanceOf(NotFoundError);
    await qz.gradeAttempt(db, teacher, att, { manualScores: { [qO]: 3 }, feedback: "ok", release: true });
    const r = (await qz.studentQuizView(db, s1, quiz)).results[0] as { released: true; total: number; max: number; review: { correct: unknown }[] };
    expect(r).toMatchObject({ released: true, total: 7, max: 10 }); expect(r.review[0]!.correct).toBe(1);
  });
  it("tentativas máximas, prazo individual (tempo extra) e submissão após prazo", async () => {
    await qz.startAttempt(db, s2, quiz);
    await qz.setAccommodation(db, teacher, quiz, s1.id, 15);
    await expect(qz.setAccommodation(db, teacher, quiz, sOther.id, 15)).rejects.toBeInstanceOf(NotFoundError);
    await expect(qz.setAccommodation(db, s1, quiz, s1.id, 15)).rejects.toBeInstanceOf(ForbiddenError);
    const a2 = await qz.startAttempt(db, s1, quiz); // 2.ª tentativa com +15 min
    const row = (await db.query<{ started_at: Date; deadline_at: Date }>("select started_at, deadline_at from quiz_attempts where id=$1", [a2]))[0]!;
    expect(Math.round((row.deadline_at.getTime() - row.started_at.getTime()) / 60000)).toBe(45);
    await qz.submitAttempt(db, s1, a2, {});
    await expect(qz.startAttempt(db, s1, quiz)).rejects.toMatchObject({ code: "no_attempts_left" });
    const late = new Date(Date.now() + 2 * H);
    const a = (await db.query<{ id: string }>("select id from quiz_attempts where student_id=$1", [s2.id]))[0]!.id;
    await expect(qz.saveAnswers(db, s2, a, { [qM]: 1 }, late)).rejects.toMatchObject({ code: "attempt_expired" });
    await qz.submitAttempt(db, s2, a, { [qM]: 1 }, late); // respostas tardias ignoradas
    expect((await qz.getQuizStaff(db, teacher, quiz)).attempts.find((x) => x.id === a)!.autoScore).toBe(0);
  });
  it("teste fechado não abre; aluno de outra turma não vê na lista", async () => {
    const closed = await qz.createQuiz(db, teacher, subj.id, { title: "Fechado", opensAt: future(-3), closesAt: future(-1) });
    await qz.addQuestion(db, teacher, closed, { kind: "tf", prompt: "x", correct: true }); await qz.setQuizPublished(db, teacher, closed, true);
    await expect(qz.startAttempt(db, s1, closed)).rejects.toMatchObject({ code: "quiz_closed" });
    await expect(qz.listQuizzes(db, sOther, subj.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("pauta", () => {
  it("só notas devolvidas contam; média ponderada; aluno só vê a sua; professor alheio não vê", async () => {
    const g = await gb.gradebook(db, teacher, subj.id);
    const r1 = g.rows.find((r) => r.studentId === s1.id)!;
    expect(g.rows.map((r) => r.studentId).sort()).toEqual([s1.id, s2.id].sort());
    const iT = g.items.findIndex((i) => i.title === "Teste 1");
    expect(r1.cells[iT]).toBe(14); // 7/10 → 14/20
    const iA = g.items.findIndex((i) => i.title === "TPC 1"); expect(r1.cells[iA]).toBeNull(); // reaberto → não conta
    expect(r1.final).toBe(14);
    const mine = await gb.myGrades(db, s1, subj.id); expect(mine.rows).toHaveLength(1);
    await expect(gb.myGrades(db, teacher, subj.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(gb.gradebook(db, s1, subj.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(gb.gradebook(db, teacher2, subj.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(gb.gradebook(db, sB, subj.id)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("média pesa itens (TPC peso 1 nota 17 + teste peso 2 nota 14 → 15,00) e CSV neutraliza fórmulas", async () => {
    const sid = (await as.listSubmissions(db, teacher, (await as.listAssignments(db, teacher, subj.id)).find((a) => a.title === "TPC 1")!.id)).find((r) => r.studentId === s1.id)!.submissionId!;
    await as.gradeSubmission(db, teacher, sid, { points: 17, release: true });
    const g = await gb.gradebook(db, teacher, subj.id);
    expect(g.rows.find((r) => r.studentId === s1.id)!.final).toBe(Math.round(((17 * 1 + 14 * 2) / 3) * 100) / 100 * 1 || 0); // (17+28)/3 = 15
    await db.query("update users set name='=HYPERLINK(\"x\")' where id=$1", [s2.id]);
    expect(gb.gradebookCsv(await gb.gradebook(db, teacher, subj.id))).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe("notificações e importação", () => {
  it("lembrete de prazo é idempotente; marcar lida só do próprio utilizador", async () => {
    const id = await as.createAssignment(db, teacher, subj.id, { title: "Prazo curto", dueAt: future(10) });
    await as.setAssignmentPublished(db, teacher, id, true);
    await nt.listNotifications(db, s2); const n1 = (await nt.listNotifications(db, s2)).filter((n) => n.kind === "due_soon" && n.title === "Prazo curto");
    expect(n1).toHaveLength(1);
    await nt.markRead(db, s1, n1[0]!.id); expect((await nt.listNotifications(db, s2)).find((n) => n.id === n1[0]!.id)!.readAt).toBeNull();
    await nt.markRead(db, s2, "all"); expect(await nt.unreadCount(db, s2)).toBe(0);
  });
  it("importar convites em massa: valida linhas, só gestores, tokens devolvidos", async () => {
    const csv = "email,papel,turma\nnovo1@exemplo.test,student,A\nmau-email,student,A\nnovo2@exemplo.test,student,Inexistente\nnovo3@exemplo.test,teacher,";
    const r = await orgs.importInvitations(db, admin, org.id, csv);
    expect(r.created).toHaveLength(2); expect(r.errors.map((e) => e.code).sort()).toEqual(["invalid_input", "unknown_class"]);
    await expect(orgs.importInvitations(db, teacher, org.id, csv)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(orgs.importInvitations(db, adminB, org.id, csv)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("trabalhos de grupo", () => {
  it("entrega e nota partilhadas pelo grupo; sem grupo não entrega; grupos fixos após entrega", async () => {
    const id = await as.createAssignment(db, teacher, subj.id, { title: "Projeto", dueAt: future(48), groupMode: true });
    await as.setAssignmentPublished(db, teacher, id, true);
    await expect(as.submit(db, s1, id, { body: "x" })).rejects.toMatchObject({ code: "no_group" });
    await expect(as.setGroups(db, s1, id, "G: Aluno1")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as.setGroups(db, teacher, id, "G1: Aluno1\nG2: Aluno1")).rejects.toMatchObject({ code: "student_in_two_groups" });
    await expect(as.setGroups(db, teacher, id, "G1: Desconhecido")).rejects.toMatchObject({ code: "unknown_student" });
    await db.query("update users set name='Aluno2' where id=$1", [s2.id]); // um teste anterior renomeou-o (injeção CSV)
    await as.setGroups(db, teacher, id, "Equipa: Aluno1; Aluno2");
    expect((await as.listGroups(db, s1, id))[0]!.members).toEqual(["Aluno1", "Aluno2"]);
    expect(await as.listGroups(db, sOther, id).catch(() => "negado")).toBe("negado"); // outra turma
    await as.submit(db, s1, id, { body: "trabalho em grupo" });
    expect((await as.mySubmission(db, s2, id))?.body).toBe("trabalho em grupo"); // o colega vê a entrega do grupo
    await expect(as.setGroups(db, teacher, id, "Equipa: Aluno1")).rejects.toMatchObject({ code: "groups_locked" });
    const sub = (await as.listSubmissions(db, teacher, id)).find((r) => r.studentId === s1.id)!;
    await as.gradeSubmission(db, teacher, sub.submissionId!, { points: 17, release: true });
    expect((await as.mySubmission(db, s2, id))?.gradePoints).toBe(17); // nota replicada ao colega
    expect((await nt.listNotifications(db, s2)).some((n) => n.kind === "grade")).toBe(true);
    await as.reopenSubmission(db, teacher, sub.submissionId!);
    expect((await as.mySubmission(db, s2, id))?.returned).toBe(false);
  });
});

describe("escala de notas por escola", () => {
  it("só org_admin muda; pauta normaliza para a escala", async () => {
    await expect(orgs.setGradeScale(db, teacher, org.id, 10)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(orgs.setGradeScale(db, admin, org.id, 7)).rejects.toThrow();
    const id = await as.createAssignment(db, teacher, subj.id, { title: "Escala", dueAt: future(24), maxPoints: 20 });
    await as.setAssignmentPublished(db, teacher, id, true);
    await as.submit(db, s1, id, { body: "ok" });
    const sid = (await as.listSubmissions(db, teacher, id)).find((r) => r.studentId === s1.id)!.submissionId!;
    await as.gradeSubmission(db, teacher, sid, { points: 10, release: true });
    await orgs.setGradeScale(db, admin, org.id, 100);
    const g = await gb.gradebook(db, teacher, subj.id);
    expect(g.scale).toBe(100);
    const col = g.items.findIndex((i) => i.id === id);
    expect(g.rows.find((r) => r.studentId === s1.id)!.cells[col]).toBe(50);
    await orgs.setGradeScale(db, admin, org.id, 20);
  });
});

describe("banco de perguntas", () => {
  it("guardar, importar cópias independentes; só docentes; outra disciplina não vê", async () => {
    const quizId = await qz.createQuiz(db, teacher, subj.id, { title: "Banco 1", closesAt: future(48) } as never);
    const q1id = await qz.addQuestion(db, teacher, quizId, { kind: "mcq", prompt: "2+2?", options: ["3", "4"], correct: 1, points: 2 } as never);
    const bid = await qz.saveToBank(db, teacher, q1id, "somas");
    await expect(qz.saveToBank(db, s1, q1id)).rejects.toThrow();
    await expect(qz.listBank(db, s1, subj.id)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await qz.listBank(db, teacher, subj.id, "somas"))).toHaveLength(1);
    const quiz2 = await qz.createQuiz(db, teacher, subj.id, { title: "Banco 2", closesAt: future(48) } as never);
    expect(await qz.importFromBank(db, teacher, quiz2, [bid, "nao-e-uuid"])).toBe(1);
    await qz.deleteFromBank(db, teacher, bid);
    expect((await qz.getQuizStaff(db, teacher, quiz2)).questions).toHaveLength(1); // cópia independente do banco
    await expect(qz.deleteFromBank(db, teacher2, bid)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("encarregados de educação", () => {
  it("só vê o educando ligado, só notas devolvidas; sem ligação não vê nada", async () => {
    const gd = await import("@/server/services/guardians");
    const g = await mkUser(db, "Encarregado"); const other = await mkUser(db, "Outro Enc");
    await join(org, admin, g as never, "guardian"); await join(org, admin, other as never, "guardian");
    await expect(gd.linkGuardian(db, teacher, org.id, g.id, s1.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(gd.linkGuardian(db, admin, org.id, g.id, teacher.id)).rejects.toThrow(); // alvo não é aluno
    await gd.linkGuardian(db, admin, org.id, g.id, s1.id);
    expect((await gd.myChildren(db, g, org.id)).map((c) => c.name)).toEqual(["Aluno1"]);
    expect(await gd.myChildren(db, other, org.id)).toHaveLength(0);
    await expect(gd.childOverview(db, other, org.id, s1.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(gd.childOverview(db, g, org.id, s2.id)).rejects.toBeInstanceOf(NotFoundError); // aluno não ligado
    const ov = await gd.childOverview(db, g, org.id, s1.id);
    expect(ov.subjects.length).toBeGreaterThan(0);
    expect(ov.subjects[0]!.grades.rows).toHaveLength(1); // só o educando
    // um encarregado não acede à disciplina nem às mensagens
    await expect(co.listMessages(db, g, subj.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(as.listAssignments(db, g, subj.id)).rejects.toBeInstanceOf(NotFoundError);
    await gd.unlinkGuardian(db, admin, org.id, g.id, s1.id);
    await expect(gd.childOverview(db, g, org.id, s1.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("anexos de entregas", () => {
  it("só após entrega, limite de 5, colegas/outros não veem, docente vê, devolvida bloqueia", async () => {
    const id = await as.createAssignment(db, teacher, subj.id, { title: "Com anexos", dueAt: future(24) });
    await as.setAssignmentPublished(db, teacher, id, true);
    const meta = (n: number) => ({ name: `f${n}.pdf`, mime: "application/pdf", sizeBytes: 5, sha256: "0".repeat(64), storageKey: `k${n}` });
    await expect(as.attachFile(db, s1, id, meta(0))).rejects.toMatchObject({ code: "submit_first" });
    await as.submit(db, s1, id, { body: "feito" });
    for (let i = 1; i <= 5; i++) await as.attachFile(db, s1, id, meta(i));
    await expect(as.attachFile(db, s1, id, meta(6))).rejects.toMatchObject({ code: "too_many_files" });
    await expect(as.attachFile(db, teacher, id, meta(7))).rejects.toBeInstanceOf(ForbiddenError);
    const sub = (await as.listSubmissions(db, teacher, id)).find((r) => r.studentId === s1.id)!.submissionId!;
    const files = await as.listSubmissionFiles(db, teacher, sub);
    expect(files).toHaveLength(5);
    await expect(as.listSubmissionFiles(db, s2, sub)).rejects.toBeInstanceOf(NotFoundError); // colega
    await expect(as.submissionFileForDownload(db, sB, files[0]!.id)).rejects.toBeInstanceOf(NotFoundError); // outra escola
    await as.removeSubmissionFile(db, s1, files[0]!.id);
    await expect(as.removeSubmissionFile(db, teacher, files[1]!.id)).rejects.toBeInstanceOf(ForbiddenError);
    await as.gradeSubmission(db, teacher, sub, { points: 10, release: true });
    await expect(as.attachFile(db, s1, id, meta(8))).rejects.toMatchObject({ code: "submission_locked" });
    await expect(as.removeSubmissionFile(db, s1, files[1]!.id)).rejects.toMatchObject({ code: "submission_locked" });
  });
});
