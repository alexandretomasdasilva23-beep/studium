/**
 * Conjunto de demonstração FICTÍCIO e reproduzível (turmas, alunos, trabalhos em estados variados, mensagens,
 * notas, cartões, sessões de estudo). Corre DEPOIS de `npm run db:seed`, é idempotente e recusa produção.
 * Nenhum nome ou conteúdo corresponde a pessoas reais. Datas relativas ao momento em que corre.
 * Uso: npx tsx scripts/seed-demo.ts   (com o servidor parado: o PGlite aceita um processo por pasta)
 */
import { createDb, migrate } from "../src/server/db/client";
import * as auth from "../src/server/services/auth";
import * as orgs from "../src/server/services/orgs";
import * as learn from "../src/server/services/learning";
import * as study from "../src/server/services/study";
import * as cal from "../src/server/services/calendar";
import * as as from "../src/server/services/assignments";
import * as collab from "../src/server/services/collab";
import { addDaysKey, todayKey } from "../src/lib/format";
import * as academic from "../src/server/services/academic";
import { ensureCatalog, linkSubjectsToCatalog } from "../src/server/catalog/service";
import * as boards from "../src/server/services/boards";
import { newId, type BoardObject } from "../src/lib/board/types";

const sticky = (x: number, y: number, text: string, fill: string): BoardObject => ({ id: newId(), type: "sticky", x, y, rot: 0, z: 5, locked: false, w: 180, h: 130, text, fill, size: 17, tag: "" });
const txt = (x: number, y: number, text: string, size = 26): BoardObject => ({ id: newId(), type: "text", x, y, rot: 0, z: 4, locked: false, w: Math.max(220, text.length * size * 0.6), h: size * 1.5, text, size, color: "#1f2937", align: "left", bold: true });
const scribble = (x: number, y: number, pts: number[], color = "#2563eb"): BoardObject => ({ id: newId(), type: "stroke", x, y, rot: 0, z: 3, locked: false, tool: "pen", color, size: 3, opacity: 1, pts });
const push = (db: Awaited<ReturnType<typeof createDb>>, a: { id: string; isPlatformAdmin: boolean }, id: string, objs: BoardObject[]) => boards.syncBoard(db, a, id, { since: 0, upserts: objs.map((obj) => ({ obj, base: 0 })), removes: [] });

/** Quadros de demonstração (conteúdo fictício; só se ainda não existir nenhum). */
async function demoBoards(db: Awaited<ReturnType<typeof createDb>>) {
  if ((await db.query("select 1 from boards limit 1")).length) return;
  const get = async (email: string) => ({ id: ((await db.query<{ id: string }>("select id from users where email=$1", [email]))[0]!).id, isPlatformAdmin: false });
  const indep = await get("indep@demo.test"), prof = await get("prof@demo.test");
  const bio = (await learn.listPersonalSubjects(db, indep)).find((x) => x.name === "Biologia");
  const m1 = await boards.createBoard(db, indep, { name: "Mapa mental — A célula", template: "mindmap", subjectId: bio?.id });
  await push(db, indep, m1, [sticky(-420, 330, "Rever organelos para o teste de sexta", "#fef08a"), sticky(-200, 330, "Pergunta: diferença entre mitose e meiose?", "#fbcfe8")]);
  const c1 = await boards.createBoard(db, indep, { name: "Notas Cornell — Fotossíntese", template: "cornell", subjectId: bio?.id });
  await push(db, indep, c1, [txt(150, 140, "Fotossíntese: fase luminosa e ciclo de Calvin", 20), txt(150, 330, "CO₂ + H₂O + luz → glicose + O₂", 18), scribble(150, 420, [0, 0, 30, -18, 60, 0, 90, -18, 120, 0], "#16a34a")]);
  const e1 = await boards.createBoard(db, indep, { name: "Exercícios de funções", template: "cartesian" });
  await push(db, indep, e1, [txt(60, 30, "f(x) = x² − 2x − 3", 24), scribble(60, 560, [0, 200, 60, 90, 120, 20, 160, 0, 200, 20, 260, 90, 320, 200], "#dc2626")]);
  await boards.addMember(db, indep, m1, "aluno1@demo.test", "commenter");
  await boards.addComment(db, await get("aluno1@demo.test"), m1, { body: "Falta ligar o núcleo ao ADN — queres que acrescente?", x: -300, y: -120 });
  // Quadro da sala de Matemática A do 10.º A (titular: prof@demo.test)
  const room = (await academic.myRooms(db, prof)).find((r) => /Matem/.test(r.name));
  if (room) {
    const a = await boards.createBoard(db, prof, { name: "Aula — Funções quadráticas", template: "kanban", subjectId: room.id });
    await push(db, prof, a, [sticky(20, 350, "Exemplo: vértice de f(x)=x²−4x+1", "#bbf7d0"), sticky(360, 30, "Trabalho de casa: ficha 4", "#fed7aa")]);
    const b = await boards.createBoard(db, prof, { name: "Brainstorming da turma", subjectId: room.id });
    await boards.setStudentAccess(db, prof, b, "editor");
    await push(db, prof, b, [txt(0, 0, "Onde vemos parábolas no dia a dia?", 28), sticky(0, 80, "Jato de água de um repuxo", "#bfdbfe"), sticky(220, 80, "Trajetória de uma bola", "#ddd6fe")]);
  }
  console.log("Quadros de demonstração criados.");
}

/** V4: catálogo, oferta da escola e um código de adesão de demonstração (idempotente). */
async function v4(db: Awaited<ReturnType<typeof createDb>>, admin: { id: string; isPlatformAdmin: boolean }, indep: { id: string; isPlatformAdmin: boolean }) {
  await ensureCatalog(db); await linkSubjectsToCatalog(db);
  await academic.addCatalogSubjects(db, indep, ["historia", "programacao", "biologia"], "pt");
  const org = (await orgs.listMyOrgs(db, admin))[0]!;
  await academic.addSchoolSubjects(db, admin, org.id, { definitionIds: ["bg", "portugues", "ingles", "ef"], custom: { name: "Clube de Robótica", code: "CR" }, locale: "pt" });
  if (!(await db.query("select 1 from join_codes")).length) {
    const g = (await orgs.listClassGroups(db, admin, org.id)).find((x) => x.name === "10.º B")!;
    const { code } = await academic.createJoinCode(db, admin, org.id, g.id, { days: 30, maxUses: 30 });
    console.log(`Código de adesão de demonstração para o 10.º B (válido 30 dias, 30 utilizações): ${code}`);
  }
}

const PASSWORD = process.env.SEED_PASSWORD || "demo-password-123";
const DAY = 86400_000;
const NAMES_A = ["Beatriz Moreira", "Diogo Ferraz", "Leonor Sampaio", "Gonçalo Teles", "Matilde Brandão", "Rafael Quintela", "Carolina Neves", "Duarte Pacheco", "Marta Vilela"];
const NAMES_B = ["André Carvalhal", "Joana Mesquita", "Simão Louro", "Ana Lúcia Bento", "Pedro Valadares", "Rita Cordeiro", "Lourenço Abrantes", "Catarina Seabra", "Hugo Pestana"];

async function main() {
  if (process.env.NODE_ENV === "production") {
    // Só com consentimento explícito do operador e uma palavra-passe própria (nunca a de desenvolvimento).
    if (process.env.DEMO_SEED !== "true") throw new Error("Seed recusado em produção (define DEMO_SEED=true e SEED_PASSWORD para dados de demonstração).");
    if ((process.env.SEED_PASSWORD ?? "").length < 12 || process.env.SEED_PASSWORD === "demo-password-123") throw new Error("Em produção, SEED_PASSWORD deve ter pelo menos 12 caracteres e ser só tua.");
  }
  const db = await createDb({ url: process.env.DATABASE_URL || undefined });
  await migrate(db);
  if (!(await db.query("select 1 from users where email='admin@demo.test'")).length) throw new Error("Corre primeiro: npx tsx scripts/seed.ts");
  const adminU = { id: (await db.query<{ id: string }>("select id from users where email='admin@demo.test'"))[0]!.id, isPlatformAdmin: false };
  const indepU = { id: (await db.query<{ id: string }>("select id from users where email='indep@demo.test'"))[0]!.id, isPlatformAdmin: false };
  if ((await db.query("select 1 from users where email='aluno10@demo.test'")).length) { await v4(db, adminU, indepU); await demoBoards(db); console.log("Demo já aplicada."); await db.close(); return; }
  const mk = async (email: string, name: string) => { const u = await auth.register(db, { email, name, password: PASSWORD }); return { id: u.id, isPlatformAdmin: false, email }; };
  const find = async (email: string) => { const r = (await db.query("select id from users where email=$1", [email]))[0] as { id: string }; return { id: r.id, isPlatformAdmin: false, email }; };
  const admin = await find("admin@demo.test"); const prof = await find("prof@demo.test"); const a1 = await find("aluno1@demo.test"); const a2 = await find("aluno2@demo.test"); const indep = await find("indep@demo.test");
  const org = (await orgs.listMyOrgs(db, admin))[0]!;
  const groups = await orgs.listClassGroups(db, admin, org.id);
  const gA = groups.find((g) => g.name === "10.º A")!; const gB = groups.find((g) => g.name === "10.º B")!;
  const join = async (u: typeof admin, role: string, g?: string) => { const { token } = await orgs.createInvitation(db, admin, org.id, { email: u.email, role, classGroupId: g }); await orgs.acceptInvitation(db, u, u.email, token); };

  // Docentes e alunos (todos fictícios)
  const prof2 = await mk("prof2@demo.test", "Helena Prof. Português"); const prof3 = await mk("prof3@demo.test", "Carlos Prof. Ciências");
  await join(prof2, "teacher", gA.id); await join(prof3, "teacher", gA.id);
  const sa: typeof admin[] = [a1]; const sb: typeof admin[] = [a2];
  for (let i = 0; i < NAMES_A.length; i++) { const u = await mk(`aluno${i + 4}@demo.test`, NAMES_A[i]!); await join(u, "student", gA.id); sa.push(u); }
  for (let i = 0; i < NAMES_B.length; i++) { const u = await mk(`aluno${i + 13}@demo.test`, NAMES_B[i]!); await join(u, "student", gB.id); sb.push(u); }

  // Disciplinas do 10.º A
  const subjects = await learn.listOrgSubjects(db, admin, org.id);
  const mat = subjects.find((s) => s.name === "Matemática A")!;
  const por = await learn.createOrgSubject(db, admin, org.id, { name: "Português", description: "Leitura, escrita e educação literária.", classGroupId: gA.id, color: "rose", teacherId: prof2.id });
  const fq = await learn.createOrgSubject(db, admin, org.id, { name: "Física e Química A", description: "Mecânica e química dos materiais.", classGroupId: gA.id, color: "violet", teacherId: prof3.id });
  const ing = await learn.createOrgSubject(db, admin, org.id, { name: "Inglês", description: "Compreensão, produção e interação.", classGroupId: gA.id, color: "green", teacherId: prof2.id });
  const his = await learn.createOrgSubject(db, admin, org.id, { name: "História A", description: "Das origens ao liberalismo.", classGroupId: gA.id, color: "amber", teacherId: prof3.id });
  const pub = async (actor: typeof admin, sid: string, title: string, lessons: [string, string][]) => { const m = await learn.createModule(db, actor, sid, title); for (const [lt, body] of lessons) { const l = await learn.createLesson(db, actor, m, { title: lt, body }); await learn.setPublication(db, actor, "lesson", l, true); } await learn.setPublication(db, actor, "module", m, true); };
  await pub(prof2, por.id, "A poesia de Camões", [["Os sonetos de Camões", "Leitura orientada de dois sonetos.\n\n- Tema do desconcerto\n- Estrutura formal"], ["Os Lusíadas: o plano", "Quatro planos narrativos: **viagem**, **mitologia**, **história de Portugal** e **reflexões do poeta**."]]);
  await pub(prof3, fq.id, "Movimentos e forças", [["Referenciais e posição", "Um referencial é um corpo ou conjunto de eixos em relação ao qual se descreve a posição."], ["Leis de Newton", "1.ª lei: inércia. 2.ª lei: F = m·a. 3.ª lei: ação-reação."]]);
  await pub(prof2, ing.id, "Unit 3 — Travel and culture", [["Vocabulary: travel", "Itinerary, landmark, souvenir, fare, departure."]]);
  await pub(prof3, his.id, "Antigo Regime e Liberalismo", [["Absolutismo em Portugal", "Poder concentrado no rei; sociedade de ordens."]]);

  // Trabalhos em estados variados (datas relativas a agora)
  const mk2 = async (actor: typeof admin, sid: string, title: string, dueDays: number, extra: Record<string, unknown> = {}, publish = true) => {
    const id = await as.createAssignment(db, actor, sid, { title, instructions: "Instruções fictícias de demonstração.", dueAt: new Date(Date.now() + dueDays * DAY), maxPoints: 20, ...extra });
    if (publish) await as.setAssignmentPublished(db, actor, id, true); return id;
  };
  const diag = await mk2(prof, mat.id, "Diagnóstico inicial", -12, { weight: 1 });
  const fun = await mk2(prof, mat.id, "Funções no quotidiano", -2, { weight: 2 });
  await mk2(prof, mat.id, "Ficha de exercícios 2", 8, { weight: 1 }, false);
  const com = await mk2(prof2, por.id, "Comentário a um soneto", 2, { weight: 2 });
  await mk2(prof2, por.id, "Ensaio sobre Os Lusíadas", 14, { weight: 3 }, false);
  const rel = await mk2(prof3, fq.id, "Relatório de laboratório: queda livre", -1, { weight: 2 });
  await mk2(prof3, fq.id, "Ficha de exercícios: leis de Newton", 4, { weight: 1 });
  await mk2(prof2, ing.id, "Writing: a postcard", 6, { weight: 1 });
  const pts = (i: number, base: number) => Math.min(20, Math.max(7, base + ((i * 7) % 9) - 3));
  const submitAll = async (aid: string, who: typeof sa, count: number, when: number, grader: typeof admin | null, release: boolean, gradeCount = count) => {
    for (let i = 0; i < Math.min(count, who.length); i++) {
      await as.submit(db, who[i]!, aid, { body: `Resposta fictícia do aluno ${i + 1}.` }, new Date(Date.now() + when * DAY - i * 3600_000));
      if (grader && i < gradeCount) {
        const subs = await as.listSubmissions(db, grader, aid); const sub = subs.find((s) => s.studentId === who[i]!.id)!;
        await as.gradeSubmission(db, grader, sub.submissionId!, { points: pts(i, 14), feedback: i % 3 === 0 ? "Bom trabalho. Atenção à justificação dos passos." : "", release });
      }
    }
  };
  await submitAll(diag, sa, 10, -13, prof, true);
  await submitAll(fun, sa, 8, -3, prof, false, 3);
  await submitAll(rel, sa, 7, -1.5, null, false);
  await submitAll(com, sa, 3, -0.5, null, false);

  // Mensagens e avisos
  await collab.postMessage(db, prof, mat.id, "Bom trabalho na ficha de diagnóstico. As notas já estão disponíveis na pauta.", "announcement");
  await collab.postMessage(db, sa[0]!, mat.id, "Professor, o exercício 3 aceita resolução gráfica?");
  await collab.postMessage(db, prof, mat.id, "Aceita, desde que justifiques os pontos de interseção.");
  await collab.postMessage(db, sa[1]!, mat.id, "Obrigado! Já percebi.");
  await collab.postMessage(db, prof2, por.id, "Lembrete: o comentário ao soneto entrega-se até quinta-feira.", "announcement");
  await collab.postMessage(db, prof3, fq.id, "Relatórios de laboratório: usem o modelo partilhado em Documentos.", "announcement");
  await collab.createDoc(db, prof3, fq.id, "Modelo de relatório", false);

  // Calendário
  const today = todayKey("Europe/Lisbon");
  const ev = async (a: typeof admin, s: { id: string }, title: string, offset: number, start: string, end: string, kind = "class") => cal.createOrgEvent(db, a, org.id, { title, kind, subjectId: s.id, date: addDaysKey(today, offset), startTime: start, endTime: end, timezone: "Europe/Lisbon", weeklyUntil: kind === "class" ? addDaysKey(today, 56) : undefined });
  await ev(prof2, por, "Aula de Português", 0, "08:30", "10:00"); await ev(prof3, fq, "Aula de Física e Química A", 0, "13:30", "15:00");
  await ev(prof2, ing, "Aula de Inglês", 1, "09:00", "10:30"); await ev(prof3, his, "Aula de História A", 2, "10:00", "11:30"); await ev(prof, mat, "Aula de Matemática A", 3, "10:00", "11:30");
  await ev(prof3, fq, "Teste de Mecânica", 12, "09:00", "10:30", "exam");

  // Espaço pessoal rico (aluna independente) + dados do 1.º aluno
  const bio = await learn.createPersonalSubject(db, indep, { name: "Biologia", color: "green" }); const ingP = await learn.createPersonalSubject(db, indep, { name: "Inglês", color: "blue" });
  const n1 = await learn.createDocument(db, indep, { title: "Fotossíntese", subjectId: bio.id, content: "# Fotossíntese\n\nProcesso em que as plantas convertem **luz** em energia química.\n\n- ==Fase luminosa== nos tilacoides\n- ==Ciclo de Calvin== no estroma\n\n> Equação: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂" });
  await learn.createDocument(db, indep, { title: "Phrasal verbs — lista", subjectId: ingP.id, content: "# Phrasal verbs\n\n- ==look up== — pesquisar\n- ==carry on== — continuar\n- ==give up== — desistir" });
  await learn.createDocument(db, indep, { title: "Plano de estudo da semana", content: "# Plano da semana\n\n- [ ] Rever Biologia (cap. 4)\n- [ ] 30 cartões de Inglês\n- [ ] Resumo de História" });
  const deck = await study.createDeck(db, indep, { title: "Biologia — Fotossíntese", subjectId: bio.id });
  const cards: [string, string][] = [["Onde ocorre a fase luminosa?", "Nos tilacoides dos cloroplastos."], ["Onde ocorre o ciclo de Calvin?", "No estroma."], ["Qual é o produto principal da fotossíntese?", "Glicose (C₆H₁₂O₆) e oxigénio."], ["Que pigmento absorve a luz?", "A clorofila."], ["Qual é o gás consumido?", "Dióxido de carbono (CO₂)."], ["Para que serve o ATP?", "Transporta energia para as reações."]];
  const ids: string[] = []; for (const [f, b] of cards) ids.push(await study.addCard(db, indep, deck, { front: f, back: b, sourceDocumentId: n1.id }));
  const deck2 = await study.createDeck(db, indep, { title: "Inglês — Phrasal verbs", subjectId: ingP.id });
  for (const [f, b] of [["look up", "pesquisar"], ["carry on", "continuar"], ["give up", "desistir"], ["turn down", "recusar"]] as const) await study.addCard(db, indep, deck2, { front: f, back: b });
  for (let i = 0; i < 3; i++) await study.reviewCard(db, indep, ids[i]!, 3 + (i % 2), new Date(Date.now() - 2 * DAY));
  for (const [m, d] of [[25, 0], [40, 1], [30, 2], [50, 3], [20, 5]] as const) { const s = await study.startStudySession(db, indep, { subjectId: bio.id, goal: "Revisão", plannedMinutes: m }); await study.finishStudySession(db, indep, s, m); await db.query("update study_sessions set completed_at = now() - ($2 || ' days')::interval - interval '1 hour' where id=$1", [s, String(d)]); }
  await cal.createPersonalEvent(db, indep, { title: "Teste de Biologia", kind: "exam", subjectId: bio.id, date: addDaysKey(today, 6), startTime: "09:00", endTime: "10:30", timezone: "Europe/Lisbon" });
  await cal.createPersonalEvent(db, indep, { title: "Estudar Inglês", kind: "study", subjectId: ingP.id, date: addDaysKey(today, 1), startTime: "17:00", endTime: "18:00", timezone: "Europe/Lisbon", weeklyUntil: addDaysKey(today, 28) });
  const m1 = await learn.createPersonalSubject(db, a1, { name: "Notas pessoais", color: "teal" });
  await learn.createDocument(db, a1, { title: "Dúvidas para o professor", subjectId: m1.id, content: "# Dúvidas\n\n- Exercício 3: resolução gráfica?\n- Rever domínios de funções racionais" });
  await mk("vazio@demo.test", "Conta Vazia (sem dados)");

  await v4(db, adminU, indepU);
  await demoBoards(db);
  console.log("Demo aplicada: 18 alunos fictícios + 2 docentes, 5 disciplinas no 10.º A, trabalhos, mensagens, notas e cartões.\nContas extra: prof2@demo.test, prof3@demo.test, aluno4@demo.test…aluno21@demo.test, vazio@demo.test (palavra-passe: " + PASSWORD + ").");
  await db.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
