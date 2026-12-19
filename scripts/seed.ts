/**
 * Dados FICTÍCIOS de desenvolvimento. Recusa correr em produção.
 * Todas as contas usam a mesma palavra-passe de desenvolvimento (SEED_PASSWORD ou valor abaixo) — nunca reutilizar em produção.
 */
import { createDb, migrate } from "../src/server/db/client";
import * as auth from "../src/server/services/auth";
import * as gd from "../src/server/services/guardians";
import * as orgs from "../src/server/services/orgs";
import * as learn from "../src/server/services/learning";
import * as study from "../src/server/services/study";
import * as cal from "../src/server/services/calendar";
import * as as from "../src/server/services/assignments";
import * as qz from "../src/server/services/quizzes";
import { addDaysKey, todayKey } from "../src/lib/format";

const PASSWORD = process.env.SEED_PASSWORD || "demo-password-123";

async function main() {
  if (process.env.NODE_ENV === "production") {
    // Só com consentimento explícito do operador e uma palavra-passe própria (nunca a de desenvolvimento).
    if (process.env.DEMO_SEED !== "true") throw new Error("Seed recusado em produção (define DEMO_SEED=true e SEED_PASSWORD para dados de demonstração).");
    if ((process.env.SEED_PASSWORD ?? "").length < 12 || process.env.SEED_PASSWORD === "demo-password-123") throw new Error("Em produção, SEED_PASSWORD deve ter pelo menos 12 caracteres e ser só tua.");
  }
  const db = await createDb({ url: process.env.DATABASE_URL || undefined });
  await migrate(db);
  if ((await db.query("select 1 from users where email='admin@demo.test'")).length) { console.log("Seed já aplicado."); await db.close(); return; }
  const mk = async (email: string, name: string) => { const u = await auth.register(db, { email, name, password: PASSWORD }); return { id: u.id, isPlatformAdmin: false, email }; };
  const admin = await mk("admin@demo.test", "Marta Administradora");
  const prof = await mk("prof@demo.test", "Rui Professor");
  const a1 = await mk("aluno1@demo.test", "Inês Aluna");
  const a2 = await mk("aluno2@demo.test", "Tomás Aluno");
  const indep = await mk("indep@demo.test", "Sofia Independente");
  const guardian = await mk("encarregado@demo.test", "Marta Encarregada");
  const otherAdmin = await mk("admin2@demo.test", "Paulo Outra Escola");
  const otherStudent = await mk("aluno3@demo.test", "Clara Outra Escola");

  const org = await orgs.createOrganization(db, admin, "Escola Demo");
  const gA = await orgs.createClassGroup(db, admin, org.id, { name: "10.º A", schoolYear: "2026/27" });
  const gB = await orgs.createClassGroup(db, admin, org.id, { name: "10.º B", schoolYear: "2026/27" });
  const join = async (o: typeof org, adm: typeof admin, u: typeof admin, role: string, g?: string) => { const { token } = await orgs.createInvitation(db, adm, o.id, { email: u.email, role, classGroupId: g }); await orgs.acceptInvitation(db, u, u.email, token); };
  await join(org, admin, prof, "teacher", gA.id); await join(org, admin, a1, "student", gA.id); await join(org, admin, a2, "student", gB.id);
  await join(org, admin, guardian, "guardian"); await gd.linkGuardian(db, admin, org.id, guardian.id, a1.id);

  const mat = await learn.createOrgSubject(db, prof, org.id, { name: "Matemática A", description: "Funções, limites e geometria.", classGroupId: gA.id, color: "blue" });
  const m1 = await learn.createModule(db, prof, mat.id, "Funções reais de variável real");
  const l1 = await learn.createLesson(db, prof, m1, { title: "Conceito de função", body: "Uma **função** associa a cada elemento do domínio um único elemento do contradomínio.\n\n- Domínio\n- Contradomínio\n- ==Zeros da função==" });
  await learn.createLesson(db, prof, m1, { title: "Rascunho: exercícios", body: "Ainda por rever." });
  await learn.setPublication(db, prof, "module", m1, true); await learn.setPublication(db, prof, "lesson", l1, true);
  const m2 = await learn.createModule(db, prof, mat.id, "Limites (rascunho)"); void m2;
  const ficha = await as.createAssignment(db, prof, mat.id, { title: "Ficha de exercícios 1", instructions: "Resolve os exercícios 1 a 5 e explica o raciocínio.", dueAt: new Date(Date.now() + 5 * 86400_000), maxPoints: 20, weight: 1, rubric: [{ name: "Resolução", max: 14 }, { name: "Apresentação", max: 6 }] });
  await as.setAssignmentPublished(db, prof, ficha, true);
  const teste = await qz.createQuiz(db, prof, mat.id, { title: "Teste rápido — Funções", durationMin: 20, maxAttempts: 2, closesAt: new Date(Date.now() + 10 * 86400_000), weight: 2 });
  await qz.addQuestion(db, prof, teste, { kind: "mcq", prompt: "Qual é o domínio de f(x)=1/x?", options: ["ℝ", "ℝ\\{0}", "ℝ⁺"], correct: 1, points: 4 });
  await qz.addQuestion(db, prof, teste, { kind: "tf", prompt: "Toda a função afim é injetiva se a≠0.", correct: true, points: 2 });
  await qz.addQuestion(db, prof, teste, { kind: "open", prompt: "Define zero de uma função.", points: 4 });
  await qz.setQuizPublished(db, prof, teste, true);
  await learn.createOrgSubject(db, admin, org.id, { name: "Português B", classGroupId: gB.id, color: "rose", teacherId: prof.id });

  const today = todayKey("Europe/Lisbon");
  await cal.createOrgEvent(db, prof, org.id, { title: "Aula de Matemática A", kind: "class", subjectId: mat.id, date: today, startTime: "10:00", endTime: "11:30", timezone: "Europe/Lisbon", weeklyUntil: addDaysKey(today, 120) });
  await cal.createOrgEvent(db, prof, org.id, { title: "Teste de Funções", kind: "exam", subjectId: mat.id, date: addDaysKey(today, 9), startTime: "09:00", endTime: "10:30", timezone: "Europe/Lisbon" });
  await cal.createOrgEvent(db, admin, org.id, { title: "Reunião geral de pais (calendário escolar)", kind: "school", date: addDaysKey(today, 5), startTime: "18:00", endTime: "19:00", timezone: "Europe/Lisbon" });

  const org2 = await orgs.createOrganization(db, otherAdmin, "Colégio Outro");
  const g2 = await orgs.createClassGroup(db, otherAdmin, org2.id, { name: "10.º A", schoolYear: "2026/27" });
  await join(org2, otherAdmin, otherStudent, "student", g2.id);
  const s2 = await learn.createOrgSubject(db, otherAdmin, org2.id, { name: "Biologia", classGroupId: g2.id });
  await learn.createModule(db, otherAdmin, s2.id, "Módulo confidencial desta escola");

  // Aluno independente: fluxo pessoal completo
  const hist = await learn.createPersonalSubject(db, indep, { name: "História", color: "amber" });
  const note = await learn.createDocument(db, indep, { title: "Revolução Liberal", subjectId: hist.id, content: "# Revolução Liberal\n\nA ==Revolução de 1820== começou no Porto.\n\n- Fim do absolutismo\n- Constituição de 1822" });
  const deck = await study.createDeck(db, indep, { title: "História — Liberalismo", subjectId: hist.id });
  await study.addCard(db, indep, deck, { front: "Quando começou a Revolução Liberal?", back: "1820, no Porto", sourceDocumentId: note.id });
  await study.addCard(db, indep, deck, { front: "A Constituição de {{1822}} consagrou a soberania nacional.", kind: "cloze", sourceDocumentId: note.id });
  await cal.createPersonalEvent(db, indep, { title: "Estudar História", kind: "study", subjectId: hist.id, date: today, startTime: "18:00", endTime: "19:00", timezone: "Europe/Lisbon", weeklyUntil: addDaysKey(today, 28) });

  const { ensureCatalog, linkSubjectsToCatalog } = await import("../src/server/catalog/service"); await ensureCatalog(db); await linkSubjectsToCatalog(db);
  console.log(`Seed concluído. Contas (palavra-passe: ${PASSWORD}):\n  admin@demo.test · prof@demo.test · encarregado@demo.test (educando: aluno1) · aluno1@demo.test · aluno2@demo.test · indep@demo.test\n  Outra escola: admin2@demo.test · aluno3@demo.test`);
  await db.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
