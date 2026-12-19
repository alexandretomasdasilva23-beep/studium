import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { testDb, mkUser } from "./helpers";
import * as orgs from "@/server/services/orgs";
import * as learn from "@/server/services/learning";
import * as ac from "@/server/services/academic";
import { CATALOG, AREAS, LEVELS } from "@/server/catalog/data";
import { listDefinitions, searchDefinitions, ensureCatalog } from "@/server/catalog/service";
import { NotFoundError, ValidationError, RateLimitError } from "@/server/errors";
import type { Actor } from "@/server/authz";

let db: Db; let admin: Actor, tPrinc: Actor, tOutro: Actor, sA: Actor, sB: Actor, newbie: Actor, other: Actor, otherAdmin: Actor;
let org: orgs.Org, gA: orgs.ClassGroup, gB: orgs.ClassGroup;
beforeAll(async () => {
  db = await testDb();
  admin = await mkUser(db, "Admin"); tPrinc = await mkUser(db, "ProfM"); tOutro = await mkUser(db, "ProfF"); sA = await mkUser(db, "AlunoA"); sB = await mkUser(db, "AlunoB"); newbie = await mkUser(db, "Novo"); other = await mkUser(db, "Outro"); otherAdmin = await mkUser(db, "AdminOutro");
  org = await orgs.createOrganization(db, admin, "Escola Horizonte");
  gA = await orgs.createClassGroup(db, admin, org.id, { name: "10.º A", schoolYear: "2026/27" }); gB = await orgs.createClassGroup(db, admin, org.id, { name: "10.º B", schoolYear: "2026/27" });
  for (const [u, role, g] of [[tPrinc, "teacher", undefined], [tOutro, "teacher", undefined], [sA, "student", gA.id], [sB, "student", gB.id]] as const) {
    const { token } = await orgs.createInvitation(db, admin, org.id, { email: (u as never as { email: string }).email, role, classGroupId: g }); await orgs.acceptInvitation(db, u, (u as never as { email: string }).email, token);
  }
});

describe("catálogo", () => {
  it("dados íntegros: ids únicos, nomes PT/EN, áreas e níveis válidos", () => {
    const ids = CATALOG.map((c) => c.id); expect(new Set(ids).size).toBe(ids.length);
    for (const c of CATALOG) { expect(c.namePt.length).toBeGreaterThan(1); expect(c.nameEn.length).toBeGreaterThan(1); expect(AREAS).toContain(c.area); expect(c.levels.length).toBeGreaterThan(0); c.levels.forEach((l) => expect(LEVELS).toContain(l)); }
    expect(CATALOG.length).toBeGreaterThanOrEqual(90);
    // variantes curriculares distintas não se fundem
    for (const id of ["mat-a", "mat-b", "macs", "fisico-quimica", "fq-a"]) expect(ids).toContain(id);
  });
  it("seed idempotente e só reescreve quando a versão muda", async () => {
    await ensureCatalog(db); await ensureCatalog(db);
    expect((await listDefinitions(db, "pt")).length).toBe(CATALOG.length);
  });
  it("pesquisa sem acentos, PT e EN, com sinónimos e variantes distintas", async () => {
    const all = await listDefinitions(db, "pt");
    const r1 = searchDefinitions(all, "fisica").map((d) => d.id);
    expect(r1).toContain("fq-a"); expect(r1).toContain("fisica"); expect(r1).toContain("fisico-quimica");
    expect(searchDefinitions(all, "Física e Química A")[0]!.id).toBe("fq-a");
    expect(searchDefinitions(all, "physics").map((d) => d.id)).toContain("fq-a");
    expect(searchDefinitions(all, "maths").map((d) => d.id)).toContain("mat");
    expect(searchDefinitions(all, "matematica a")[0]!.id).toBe("mat-a");
    expect(searchDefinitions(all, "zzzzxq")).toEqual([]);
    const en = await listDefinitions(db, "en"); expect(en.find((d) => d.id === "ingles")!.name).toBe("English");
  });
});

describe("disciplinas pessoais a partir do catálogo", () => {
  it("adiciona várias, não duplica, reativa arquivadas e cria personalizada em paralelo", async () => {
    const r = await ac.addCatalogSubjects(db, newbie, ["mat-a", "fq-a", "ingles"], "pt");
    expect(r).toEqual({ added: 3, skipped: 0, reactivated: 0 });
    expect(await ac.addCatalogSubjects(db, newbie, ["mat-a", "fq-a", "ingles"], "pt")).toEqual({ added: 0, skipped: 3, reactivated: 0 });
    await learn.createPersonalSubject(db, newbie, { name: "Xadrez" });
    let list = await learn.listPersonalSubjects(db, newbie); expect(list.map((s) => s.name).sort()).toEqual(["Física e Química A", "Inglês", "Matemática A", "Xadrez"]);
    await ac.archivePersonalSubject(db, newbie, list.find((s) => s.name === "Inglês")!.id, true);
    expect(await ac.addCatalogSubjects(db, newbie, ["ingles"], "pt")).toEqual({ added: 0, skipped: 0, reactivated: 1 });
    list = await learn.listPersonalSubjects(db, newbie); expect(list).toHaveLength(4);
  });
  it("ids inválidos recusados; outro utilizador não arquiva a disciplina alheia; docente não vê as pessoais", async () => {
    await expect(ac.addCatalogSubjects(db, newbie, ["nao-existe"], "pt")).rejects.toBeInstanceOf(ValidationError);
    await expect(ac.addCatalogSubjects(db, newbie, [], "pt")).rejects.toBeInstanceOf(ValidationError);
    const mine = (await learn.listPersonalSubjects(db, newbie))[0];
    await expect(ac.archivePersonalSubject(db, other, mine!.id, true)).rejects.toBeInstanceOf(NotFoundError);
    expect(await learn.listPersonalSubjects(db, tPrinc)).toHaveLength(0);
  });
});

describe("oferta da escola e criação de salas em massa", () => {
  let ssIds: string[];
  it("só gestores configuram a oferta; sem duplicados; local não toca no catálogo", async () => {
    await expect(ac.addSchoolSubjects(db, tPrinc, org.id, { definitionIds: ["mat-a"], locale: "pt" })).rejects.toThrow();
    const r = await ac.addSchoolSubjects(db, admin, org.id, { definitionIds: ["mat-a", "fq-a", "bg", "portugues", "ingles", "mat-a"], custom: { name: "Clube de Robótica", code: "CR" }, locale: "pt" });
    expect(r).toEqual({ created: 6, skipped: 0 });
    expect(await ac.addSchoolSubjects(db, admin, org.id, { definitionIds: ["mat-a"], custom: { name: "clube de robótica" }, locale: "pt" })).toEqual({ created: 0, skipped: 2 });
    expect((await listDefinitions(db, "pt")).length).toBe(CATALOG.length);
    ssIds = (await ac.listSchoolSubjects(db, admin, org.id)).map((s) => s.id); expect(ssIds).toHaveLength(6);
  });
  it("cria salas na turma com professores diferentes, numa só operação; a disciplina opcional não é atribuída", async () => {
    const all = await ac.listSchoolSubjects(db, admin, org.id); const by = (n: string) => all.find((s) => s.name === n)!.id;
    const r = await ac.provisionRooms(db, admin, org.id, gA.id, [{ schoolSubjectId: by("Matemática A"), teacherId: tPrinc.id }, { schoolSubjectId: by("Física e Química A"), teacherId: tOutro.id }, { schoolSubjectId: by("Português") }, { schoolSubjectId: by("Inglês") }]);
    expect(r).toEqual({ created: 4, skipped: 0 });
    expect(await ac.provisionRooms(db, admin, org.id, gA.id, [{ schoolSubjectId: by("Matemática A"), teacherId: tPrinc.id }])).toEqual({ created: 0, skipped: 1 });
    const aRooms = await orgs.listClassGroups(db, admin, org.id); expect(aRooms.length).toBe(2);
    // aluno de A vê 4; clube de robótica (opcional) não foi atribuído; aluno de B não vê nenhuma
    expect((await ac.myRooms(db, sA)).map((r) => r.name).sort()).toEqual(["Física e Química A", "Inglês", "Matemática A", "Português"]);
    expect(await ac.myRooms(db, sB)).toHaveLength(0);
    // professor vê as suas salas + as da turma sem titular atribuído (regra herdada); nunca a de Física (titular: outro)
    expect((await ac.myRooms(db, tPrinc)).map((r) => r.name).sort()).toEqual(["Inglês", "Matemática A", "Português"]);
    // mesma disciplina noutra turma = sala e pauta separadas
    await ac.provisionRooms(db, admin, org.id, gB.id, [{ schoolSubjectId: by("Matemática A"), teacherId: tOutro.id }]);
    const roomA = (await ac.myRooms(db, sA)).find((r) => r.name === "Matemática A")!, roomB = (await ac.myRooms(db, sB))[0]!;
    expect(roomA.id).not.toBe(roomB.id); expect(roomA.teacherName).toBe("ProfM"); expect(roomB.teacherName).toBe("ProfF");
    // professor de 10.º B não acede à sala do 10.º A
    const { requireSubject } = await import("@/server/authz");
    await expect(requireSubject(db, tOutro, roomA.id, "view")).rejects.toBeInstanceOf(NotFoundError);
    await expect(requireSubject(db, tPrinc, roomA.id, "manage")).resolves.toBeTruthy();
    // dentro da mesma turma, o professor de Matemática não gere a sala de Física (titular diferente)
    const fq = (await ac.myRooms(db, tOutro)).find((r) => r.name === "Física e Química A")!;
    await expect(requireSubject(db, tPrinc, fq.id, "manage")).rejects.toBeInstanceOf(NotFoundError);
  });
  it("recusa professor sem papel docente, turma de outra escola e utilizadores sem poderes", async () => {
    const all = await ac.listSchoolSubjects(db, admin, org.id);
    await expect(ac.provisionRooms(db, admin, org.id, gA.id, [{ schoolSubjectId: all[0]!.id, teacherId: sA.id }])).rejects.toBeInstanceOf(ValidationError);
    await expect(ac.provisionRooms(db, tPrinc, org.id, gA.id, [{ schoolSubjectId: all[0]!.id }])).rejects.toThrow();
    const org2 = await orgs.createOrganization(db, otherAdmin, "Outra");
    await expect(ac.provisionRooms(db, otherAdmin, org2.id, gA.id, [{ schoolSubjectId: all[0]!.id }])).rejects.toBeInstanceOf(NotFoundError);
    await expect(ac.addSchoolSubjects(db, otherAdmin, org.id, { definitionIds: ["fisica"], locale: "pt" })).rejects.toThrow();
  });
});

describe("códigos de adesão", () => {
  it("fluxo completo: gerar, pré-visualizar, aderir como aluno, ver as salas da turma e nada mais", async () => {
    const { code } = await ac.createJoinCode(db, admin, org.id, gA.id, { days: 7, maxUses: 2 });
    expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    const raw = (await db.query<{ code_hash: string }>("select code_hash from join_codes"))[0]!.code_hash; expect(raw).not.toContain(code.replace("-", ""));
    const p = await ac.previewJoinCode(db, newbie, code.toLowerCase().replace("-", " "));
    expect(p).toEqual({ orgName: "Escola Horizonte", className: "10.º A", alreadyMember: false });
    const r = await ac.redeemJoinCode(db, newbie, code);
    expect(r.orgSlug).toBe(org.slug);
    expect((await orgs.listMyOrgs(db, newbie)).find((o) => o.id === org.id)!.role).toBe("student");
    expect((await ac.myRooms(db, newbie)).map((x) => x.name).sort()).toEqual(["Física e Química A", "Inglês", "Matemática A", "Português"]);
    // idempotente: repetir não duplica nem gasta utilizações
    await ac.redeemJoinCode(db, newbie, code);
    expect((await db.query<{ uses: number }>("select uses from join_codes"))[0]!.uses).toBe(1);
    const list = await ac.listJoinCodes(db, admin, org.id, gA.id); expect(list[0]).toMatchObject({ uses: 1, active: true });
  });
  it("não eleva papéis: professor/gestor que usa um código de aluno mantém o papel e não entra como aluno", async () => {
    const { code } = await ac.createJoinCode(db, admin, org.id, gB.id);
    await ac.redeemJoinCode(db, tPrinc, code); await ac.redeemJoinCode(db, admin, code);
    const roles = Object.fromEntries((await orgs.listMembers(db, admin, org.id)).map((m) => [m.name, m.role]));
    expect(roles.ProfM).toBe("teacher"); expect(roles.Admin).toBe("org_admin");
    expect((await db.query("select 1 from class_group_members where class_group_id=$1 and user_id=$2", [gB.id, tPrinc.id])).length).toBe(0);
  });
  it("inválido, expirado, revogado e esgotado dão o mesmo erro; código de uma escola não chega a outra", async () => {
    await expect(ac.redeemJoinCode(db, other, "AAAAA-AAAAA")).rejects.toMatchObject({ code: "invalid_code" });
    await expect(ac.redeemJoinCode(db, other, "curto")).rejects.toMatchObject({ code: "invalid_code" });
    const c1 = await ac.createJoinCode(db, admin, org.id, gA.id); const id1 = (await ac.listJoinCodes(db, admin, org.id, gA.id))[0]!.id;
    await ac.revokeJoinCode(db, admin, org.id, id1);
    await expect(ac.redeemJoinCode(db, other, c1.code)).rejects.toMatchObject({ code: "invalid_code" });
    const c2 = await ac.createJoinCode(db, admin, org.id, gA.id); await db.query("update join_codes set expires_at = now() - interval '1 minute' where code_hash=$1", [(await db.query<{ code_hash: string }>("select code_hash from join_codes order by created_at desc limit 1"))[0]!.code_hash]);
    await expect(ac.redeemJoinCode(db, other, c2.code)).rejects.toMatchObject({ code: "invalid_code" });
    const c3 = await ac.createJoinCode(db, admin, org.id, gA.id, { maxUses: 1 });
    await ac.redeemJoinCode(db, other, c3.code); const o2 = await mkUser(db, "Segundo");
    await expect(ac.redeemJoinCode(db, o2, c3.code)).rejects.toMatchObject({ code: "invalid_code" });
  });
  it("só docentes da turma/gestores geram códigos; limita tentativas (anti-enumeração)", async () => {
    await expect(ac.createJoinCode(db, sA, org.id, gA.id)).rejects.toThrow();
    await expect(ac.createJoinCode(db, tPrinc, org.id, gB.id)).rejects.toBeInstanceOf(NotFoundError); // não leciona no 10.º B
    const guesser = await mkUser(db, "Adivinha");
    let limited = false;
    for (let i = 0; i < 14; i++) { try { await ac.redeemJoinCode(db, guesser, "BBBBB-CCCCC"); } catch (e) { if (e instanceof RateLimitError) { limited = true; break; } } }
    expect(limited).toBe(true);
  });
});
