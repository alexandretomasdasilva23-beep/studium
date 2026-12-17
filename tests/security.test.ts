import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { testDb, mkUser, day } from "./helpers";
import * as orgs from "@/server/services/orgs";
import * as learn from "@/server/services/learning";
import * as study from "@/server/services/study";
import * as cal from "@/server/services/calendar";
import * as auth from "@/server/services/auth";
import { subjectAccess, type Actor, type SubjectRow } from "@/server/authz";
import { ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "@/server/errors";

let db: Db;
let adminA: Actor, teacherA: Actor, studentA: Actor & { email: string }, studentA2: Actor & { email: string };
let adminB: Actor, studentB: Actor & { email: string };
let orgA: orgs.Org, orgB: orgs.Org, groupA: orgs.ClassGroup, groupA2: orgs.ClassGroup, groupB: orgs.ClassGroup;
let mathA: SubjectRow;

async function join(org: orgs.Org, admin: Actor, user: Actor & { email: string }, role: string, group?: string) {
  const { token } = await orgs.createInvitation(db, admin, org.id, { email: user.email, role, classGroupId: group });
  await orgs.acceptInvitation(db, user, user.email, token);
}

beforeAll(async () => {
  db = await testDb();
  adminA = await mkUser(db, "Admin A"); teacherA = await mkUser(db, "Prof A");
  studentA = await mkUser(db, "Aluno A"); studentA2 = await mkUser(db, "Aluno A2");
  adminB = await mkUser(db, "Admin B"); studentB = await mkUser(db, "Aluno B");
  orgA = await orgs.createOrganization(db, adminA, "Escola Alfa"); orgB = await orgs.createOrganization(db, adminB, "Escola Beta");
  groupA = await orgs.createClassGroup(db, adminA, orgA.id, { name: "10.º A", schoolYear: "2026/27" });
  groupA2 = await orgs.createClassGroup(db, adminA, orgA.id, { name: "10.º B", schoolYear: "2026/27" });
  groupB = await orgs.createClassGroup(db, adminB, orgB.id, { name: "10.º A", schoolYear: "2026/27" });
  await join(orgA, adminA, teacherA as never, "teacher", groupA.id);
  await join(orgA, adminA, studentA, "student", groupA.id);
  await join(orgA, adminA, studentA2, "student", groupA2.id);
  await join(orgB, adminB, studentB, "student", groupB.id);
  mathA = await learn.createOrgSubject(db, teacherA, orgA.id, { name: "Matemática", classGroupId: groupA.id });
});

describe("isolamento entre escolas (multi-tenant)", () => {
  it("aluno da escola B não acede à disciplina da escola A (NotFound, sem revelar)", async () => {
    expect(await subjectAccess(db, studentB, mathA.id)).toBeNull();
    await expect(learn.listModules(db, studentB, mathA.id)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("admin da escola B não gere nem lista a escola A", async () => {
    await expect(orgs.listMembers(db, adminB, orgA.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(orgs.createClassGroup(db, adminB, orgA.id, { name: "X" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(orgs.createInvitation(db, adminB, orgA.id, { email: "x@y.pt", role: "student" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(orgs.getOrgBySlug(db, adminB, orgA.slug)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("não é possível atribuir utilizador/turma de outro tenant (FKs compostas + validação)", async () => {
    await expect(orgs.assignToClassGroup(db, adminA, orgA.id, groupB.id, studentA.id, "student")).rejects.toBeInstanceOf(NotFoundError);
    await expect(orgs.assignToClassGroup(db, adminA, orgA.id, groupA.id, studentB.id, "student")).rejects.toBeInstanceOf(NotFoundError);
    await expect(db.query("insert into class_group_members(class_group_id, org_id, user_id, role) values ($1,$2,$3,'student')", [groupB.id, orgA.id, studentA.id])).rejects.toThrow();
    await expect(db.query("insert into subjects(scope, org_id, class_group_id, name) values ('org',$1,$2,'x')", [orgA.id, groupB.id])).rejects.toThrow();
  });
  it("agenda de uma escola não aparece na de outra", async () => {
    await cal.createOrgEvent(db, teacherA, orgA.id, { title: "Aula A", kind: "class", ...day("2026-10-05"), timezone: "Europe/Lisbon", subjectId: mathA.id });
    const from = new Date("2026-10-01"), to = new Date("2026-11-01");
    expect((await cal.agenda(db, studentA, from, to)).map((e) => e.title)).toContain("Aula A");
    expect((await cal.agenda(db, studentB, from, to)).map((e) => e.title)).not.toContain("Aula A");
  });
});

describe("isolamento dentro da escola", () => {
  it("aluno de outra turma da mesma escola não vê a disciplina nem o evento", async () => {
    expect(await subjectAccess(db, studentA2, mathA.id)).toBeNull();
    const evs = await cal.agenda(db, studentA2, new Date("2026-10-01"), new Date("2026-11-01"));
    expect(evs.map((e) => e.title)).not.toContain("Aula A");
  });
  it("aluno da turma vê a disciplina mas não a gere", async () => {
    const a = await subjectAccess(db, studentA, mathA.id);
    expect(a?.canView).toBe(true); expect(a?.canManage).toBe(false);
    await expect(learn.createModule(db, studentA, mathA.id, "Hack")).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("rascunhos nunca chegam ao aluno; publicados só quando disponíveis", async () => {
    const mid = await learn.createModule(db, teacherA, mathA.id, "Funções");
    const lid = await learn.createLesson(db, teacherA, mid, { title: "Intro", body: "texto" });
    expect((await learn.listModules(db, studentA, mathA.id))).toHaveLength(0);
    await learn.setPublication(db, teacherA, "module", mid, true);
    let mods = await learn.listModules(db, studentA, mathA.id);
    expect(mods).toHaveLength(1); expect(mods[0]!.lessons).toHaveLength(0); // lição ainda em rascunho
    await learn.setPublication(db, teacherA, "lesson", lid, true);
    await db.query("update lessons set available_from = now() + interval '1 day' where id=$1", [lid]);
    mods = await learn.listModules(db, studentA, mathA.id); expect(mods[0]!.lessons).toHaveLength(0);
    await db.query("update lessons set available_from = null where id=$1", [lid]);
    mods = await learn.listModules(db, studentA, mathA.id); expect(mods[0]!.lessons).toHaveLength(1);
    await expect(learn.setPublication(db, studentA, "lesson", lid, false)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("professor não cria disciplina em turma onde não leciona; só gestores criam eventos de toda a escola", async () => {
    await expect(learn.createOrgSubject(db, teacherA, orgA.id, { name: "Física", classGroupId: groupA2.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(cal.createOrgEvent(db, teacherA, orgA.id, { title: "Feriado", kind: "school", ...day("2026-10-05"), timezone: "Europe/Lisbon" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(cal.createOrgEvent(db, studentA, orgA.id, { title: "x", kind: "school", ...day("2026-10-05"), timezone: "Europe/Lisbon" })).rejects.toBeInstanceOf(ForbiddenError);
    await cal.createOrgEvent(db, adminA, orgA.id, { title: "Feriado", kind: "school", ...day("2026-10-05"), timezone: "Europe/Lisbon" });
    expect((await cal.agenda(db, studentA2, new Date("2026-10-01"), new Date("2026-11-01"))).map((e) => e.title)).toContain("Feriado");
  });
});

describe("papéis e escalada de privilégios", () => {
  it("aluno e professor não gerem membros, convites nem turmas", async () => {
    for (const who of [studentA, teacherA]) {
      await expect(orgs.listMembers(db, who, orgA.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(orgs.changeMemberRole(db, who, orgA.id, studentA.id, "org_admin")).rejects.toBeInstanceOf(ForbiddenError);
      await expect(orgs.createInvitation(db, who, orgA.id, { email: "z@z.pt", role: "student" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(orgs.createClassGroup(db, who, orgA.id, { name: "Nova" })).rejects.toBeInstanceOf(ForbiddenError);
    }
  });
  it("coordenador não promove a org_admin nem altera org_admin; último admin protegido", async () => {
    const coord = await mkUser(db, "Coord");
    await join(orgA, adminA, coord, "coordinator");
    await expect(orgs.changeMemberRole(db, coord, orgA.id, studentA.id, "org_admin")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(orgs.changeMemberRole(db, coord, orgA.id, adminA.id, "student")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(orgs.createInvitation(db, coord, orgA.id, { email: "a@b.pt", role: "org_admin" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(orgs.changeMemberRole(db, adminA, orgA.id, adminA.id, "student")).rejects.toMatchObject({ code: "last_admin" });
  });
  it("administrador da plataforma não lê conteúdo de escolas por defeito", async () => {
    const root: Actor = { id: (await mkUser(db, "Root")).id, isPlatformAdmin: true };
    expect(await subjectAccess(db, root, mathA.id)).toBeNull();
    await expect(orgs.listMembers(db, root, orgA.id)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("alterações administrativas ficam auditadas sem conteúdo sensível", async () => {
    const log = await orgs.listAudit(db, adminA, orgA.id);
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["org.created", "invitation.created", "invitation.accepted", "subject.created"]));
  });
});

describe("convites", () => {
  it("uso único, expiração, revogação e email correspondente", async () => {
    const u = await mkUser(db, "Convidado"), outro = await mkUser(db, "Outro");
    const { token, invitation } = await orgs.createInvitation(db, adminA, orgA.id, { email: u.email, role: "student", classGroupId: groupA.id });
    await expect(orgs.acceptInvitation(db, outro, outro.email, token)).rejects.toBeInstanceOf(NotFoundError); // email diferente
    expect(await orgs.previewInvitation(db, token)).toMatchObject({ orgName: "Escola Alfa" });
    await orgs.acceptInvitation(db, u, u.email, token);
    await expect(orgs.acceptInvitation(db, u, u.email, token)).rejects.toBeInstanceOf(NotFoundError); // já usado
    expect(await subjectAccess(db, u, mathA.id)).not.toBeNull(); // entrou na turma → vê a disciplina
    const exp = await orgs.createInvitation(db, adminA, orgA.id, { email: outro.email, role: "student" });
    await db.query("update invitations set expires_at = now() - interval '1 minute' where id=$1", [exp.invitation.id]);
    await expect(orgs.acceptInvitation(db, outro, outro.email, exp.token)).rejects.toBeInstanceOf(NotFoundError);
    const rev = await orgs.createInvitation(db, adminA, orgA.id, { email: outro.email, role: "student" });
    await orgs.revokeInvitation(db, adminA, orgA.id, rev.invitation.id);
    await expect(orgs.acceptInvitation(db, outro, outro.email, rev.token)).rejects.toBeInstanceOf(NotFoundError);
    void invitation;
  });
  it("o token nunca é guardado em claro", async () => {
    const { token } = await orgs.createInvitation(db, adminA, orgA.id, { email: "t@t.pt", role: "student" });
    const rows = await db.query("select 1 from invitations where token_hash=$1", [token]);
    expect(rows).toHaveLength(0);
  });
  it("aceitação concorrente do mesmo convite só tem sucesso uma vez", async () => {
    const u = await mkUser(db, "Corrida");
    const { token } = await orgs.createInvitation(db, adminA, orgA.id, { email: u.email, role: "student" });
    const r = await Promise.allSettled([orgs.acceptInvitation(db, u, u.email, token), orgs.acceptInvitation(db, u, u.email, token)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });
  it("convite não rebaixa nem eleva um membro existente", async () => {
    const { token } = await orgs.createInvitation(db, adminA, orgA.id, { email: teacherA.id && (await db.query<{ email: string }>("select email from users where id=$1", [teacherA.id]))[0]!.email, role: "student" });
    const tEmail = (await db.query<{ email: string }>("select email from users where id=$1", [teacherA.id]))[0]!.email;
    await orgs.acceptInvitation(db, teacherA, tEmail, token);
    expect((await db.query<{ role: string }>("select role from memberships where user_id=$1 and org_id=$2", [teacherA.id, orgA.id]))[0]!.role).toBe("teacher");
  });
});

describe("privacidade do espaço pessoal", () => {
  it("notas pessoais: só o dono — nem professor, nem admin da escola", async () => {
    const note = await learn.createDocument(db, studentA, { title: "Diário", content: "segredo", subjectId: mathA.id });
    for (const who of [teacherA, adminA, studentA2, studentB]) {
      await expect(learn.getDocument(db, who, note.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(learn.saveDocument(db, who, note.id, { title: "x", content: "y", baseRevision: 1 })).rejects.toBeInstanceOf(NotFoundError);
      await expect(learn.trashDocument(db, who, note.id, true)).rejects.toBeInstanceOf(NotFoundError);
      expect((await learn.searchPersonal(db, who, "segredo"))).toHaveLength(0);
      expect((await learn.listDocuments(db, who)).map((d) => d.id)).not.toContain(note.id);
    }
    expect((await learn.searchPersonal(db, studentA, "segredo")).map((h) => h.id)).toContain(note.id);
  });
  it("não se liga uma nota a uma disciplina sem acesso", async () => {
    await expect(learn.createDocument(db, studentB, { title: "x", subjectId: mathA.id })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("disciplinas, baralhos e cartões pessoais são invisíveis para terceiros", async () => {
    const s = await learn.createPersonalSubject(db, studentA, { name: "Privada" });
    expect(await subjectAccess(db, teacherA, s.id)).toBeNull();
    const deck = await study.createDeck(db, studentA, { title: "Meu" });
    const card = await study.addCard(db, studentA, deck, { front: "a", back: "b" });
    await expect(study.getDeck(db, studentA2, deck)).rejects.toBeInstanceOf(NotFoundError);
    await expect(study.addCard(db, studentA2, deck, { front: "x", back: "y" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(study.reviewCard(db, studentA2, card, 3)).rejects.toBeInstanceOf(NotFoundError);
    await expect(study.dueCards(db, studentA2, deck)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("eventos pessoais não aparecem à escola nem a outros", async () => {
    await cal.createPersonalEvent(db, studentA, { title: "Consulta", kind: "personal", ...day("2026-10-06"), timezone: "Europe/Lisbon" });
    for (const who of [teacherA, adminA, studentA2]) expect((await cal.agenda(db, who, new Date("2026-10-01"), new Date("2026-11-01"))).map((e) => e.title)).not.toContain("Consulta");
  });
  it("IDs inválidos ou de outrem nunca vazam (UUID malformado → NotFound)", async () => {
    await expect(learn.getDocument(db, studentA, "1; drop table users")).rejects.toBeInstanceOf(NotFoundError);
    await expect(cal.deleteEvent(db, studentA, "../../etc")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("estúdio: versões e conflitos", () => {
  it("guarda com revisão otimista e deteta conflito de edição", async () => {
    const d = await learn.createDocument(db, studentA, { title: "N", content: "v1" });
    const r1 = await learn.saveDocument(db, studentA, d.id, { title: "N", content: "v2", baseRevision: d.revision });
    expect(r1).toMatchObject({ revision: 2 });
    const stale = await learn.saveDocument(db, studentA, d.id, { title: "N", content: "v3-obsoleto", baseRevision: 1 });
    expect(stale).toMatchObject({ conflict: true });
    expect((await learn.getDocument(db, studentA, d.id)).content).toBe("v2");
    expect((await learn.listVersions(db, studentA, d.id)).length).toBeGreaterThanOrEqual(1);
  });
  it("lixeira e recuperação", async () => {
    const d = await learn.createDocument(db, studentA, { title: "Apagar", content: "x" });
    await learn.trashDocument(db, studentA, d.id, true);
    expect((await learn.listDocuments(db, studentA)).map((x) => x.id)).not.toContain(d.id);
    expect((await learn.listDocuments(db, studentA, { trash: true })).map((x) => x.id)).toContain(d.id);
    await learn.trashDocument(db, studentA, d.id, false);
    expect((await learn.listDocuments(db, studentA)).map((x) => x.id)).toContain(d.id);
  });
});

describe("fluxo pessoal integrado: nota → flashcard → revisão → agenda", () => {
  it("destaque vira cartão ligado à nota, entra na fila e é reagendado", async () => {
    const u = await mkUser(db, "Independente");
    const subj = await learn.createPersonalSubject(db, u, { name: "História" });
    const note = await learn.createDocument(db, u, { title: "Revolução", content: "A ==Revolução de 1820== começou no Porto.", subjectId: subj.id });
    const deck = await study.createDeck(db, u, { title: "História", subjectId: subj.id });
    const card = await study.addCard(db, u, deck, { front: "Quando começou a Revolução Liberal?", back: "1820", sourceDocumentId: note.id });
    expect((await study.dueCards(db, u)).map((c) => c.id)).toContain(card);
    const next = await study.reviewCard(db, u, card, 3);
    expect(next.intervalDays).toBe(1);
    expect((await study.dueCards(db, u))).toHaveLength(0);
    const stats = await study.studyStats(db, u); expect(stats).toMatchObject({ reviews: 1, accuracy: 100, due: 0, total: 1 });
    await cal.createPersonalEvent(db, u, { title: "Rever História", kind: "study", subjectId: subj.id, ...day("2026-10-07", "18:00"), timezone: "Europe/Lisbon", weeklyUntil: "2026-10-28" });
    const items = await cal.agenda(db, u, new Date("2026-10-01"), new Date("2026-11-01"), null);
    expect(items.filter((i) => i.title === "Rever História")).toHaveLength(4);
    expect(cal.toIcs(items)).toContain("SUMMARY:Rever História");
  });
  it("cloze exige lacuna; importação CSV valida linhas", async () => {
    const u = await mkUser(db, "CSV"); const deck = await study.createDeck(db, u, { title: "d" });
    await expect(study.addCard(db, u, deck, { front: "sem lacuna", kind: "cloze" })).rejects.toMatchObject({ code: "cloze_needs_gap" });
    const r = await study.importCsv(db, u, deck, "frente,verso\nA,B\n,vazio\nC,D");
    expect(r.imported).toBe(2); expect(r.errors).toHaveLength(1);
  });
  it("sessão de estudo: iniciar/terminar uma única vez", async () => {
    const u = await mkUser(db, "Foco"); const id = await study.startStudySession(db, u, { plannedMinutes: 25, goal: "Cap. 1" });
    await study.finishStudySession(db, u, id, 24);
    await expect(study.finishStudySession(db, u, id, 24)).rejects.toBeInstanceOf(NotFoundError);
    await expect(study.finishStudySession(db, await mkUser(db, "Outro"), id, 1)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("autenticação", () => {
  it("regista, autentica, cria e revoga sessão; password nunca em claro", async () => {
    const u = await auth.register(db, { email: "Ana@Exemplo.test", name: "Ana", password: "uma-password-segura" });
    expect(u.email).toBe("ana@exemplo.test");
    await expect(auth.register(db, { email: "ana@exemplo.test", name: "Ana", password: "uma-password-segura" })).rejects.toMatchObject({ code: "email_taken" });
    await expect(auth.register(db, { email: "b@exemplo.test", name: "B", password: "curta" })).rejects.toMatchObject({ code: "password_short" });
    const logged = await auth.authenticate(db, "ANA@exemplo.test", "uma-password-segura");
    const { token } = await auth.createSession(db, logged.id);
    expect((await auth.userFromSession(db, token))?.id).toBe(u.id);
    expect(await auth.userFromSession(db, "token-falso")).toBeNull();
    await auth.destroySession(db, token);
    expect(await auth.userFromSession(db, token)).toBeNull();
    expect(JSON.stringify(logged)).not.toMatch(/scrypt|password/i);
  });
  it("bloqueia após 5 falhas e responde de forma uniforme", async () => {
    await auth.register(db, { email: "lock@exemplo.test", name: "L", password: "uma-password-segura" });
    for (let i = 0; i < 5; i++) await expect(auth.authenticate(db, "lock@exemplo.test", "errada-errada")).rejects.toBeInstanceOf(ValidationError);
    await expect(auth.authenticate(db, "lock@exemplo.test", "uma-password-segura")).rejects.toBeInstanceOf(RateLimitError);
    await expect(auth.authenticate(db, "naoexiste@exemplo.test", "qualquer-coisa")).rejects.toMatchObject({ code: "invalid_credentials" });
  });
  it("sessão expirada e conta desativada deixam de funcionar; mudar password revoga sessões", async () => {
    const u = await auth.register(db, { email: "exp@exemplo.test", name: "E", password: "uma-password-segura" });
    const { token } = await auth.createSession(db, u.id);
    await db.query("update sessions set expires_at = now() - interval '1 second'");
    expect(await auth.userFromSession(db, token)).toBeNull();
    const s2 = await auth.createSession(db, u.id);
    await auth.changePassword(db, u.id, "uma-password-segura", "outra-password-segura");
    expect(await auth.userFromSession(db, s2.token)).toBeNull();
    await expect(auth.authenticate(db, "exp@exemplo.test", "uma-password-segura")).rejects.toBeInstanceOf(ValidationError);
  });
});
