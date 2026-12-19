import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { testDb, mkUser } from "./helpers";
import * as orgs from "@/server/services/orgs";
import * as ac from "@/server/services/academic";
import * as bs from "@/server/services/boards";
import * as study from "@/server/services/study";
import * as tasks from "@/server/services/tasks";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { ObjectSchema, newId, defaultSettings, type BoardObject } from "@/lib/board/types";
import { boardToSvg, renderObject } from "@/lib/board/svg";
import { buildTemplate, TEMPLATE_IDS } from "@/lib/board/templates";
import { alignObjects, distributeObjects, layoutMindmap } from "@/lib/board/geom";
import { ensureCatalog } from "@/server/catalog/service";
import type { Actor } from "@/server/authz";

type U = Actor & { email: string; name: string };
let db: Db; let owner: U, ed: U, com: U, vw: U, mgr: U, out: U, admin: U, teacher: U, stud: U, stud2: U, otherSchoolStud: U;
const sticky = (text = "olá", x = 0, y = 0): BoardObject => ({ id: newId(), type: "sticky", x, y, rot: 0, z: 1, locked: false, w: 180, h: 130, text, fill: "#fef08a", size: 18, tag: "" });
const stroke = (): BoardObject => ({ id: newId(), type: "stroke", x: 10, y: 10, rot: 0, z: 1, locked: false, tool: "pen", color: "#1f2937", size: 4, opacity: 1, pts: [0, 0, 5, 5, 10, 8] });
const revOf = (r: { changed: { obj: { id: string }; rev: number }[] }, id: string) => r.changed.find((c) => c.obj.id === id)!.rev;
const push = (actor: Actor, id: string, upserts: { obj: unknown; base: number }[] = [], removes: { id: string; base: number }[] = [], since = 0) => bs.syncBoard(db, actor, id, { since, upserts, removes });
const orgRoom = async () => {
  await ensureCatalog(db);
  const org = await orgs.createOrganization(db, admin, "Escola Quadros"); const g = await orgs.createClassGroup(db, admin, org.id, { name: "10.º A", schoolYear: "2026/27" });
  for (const [u, role, cg] of [[teacher, "teacher", undefined], [stud, "student", g.id], [stud2, "student", g.id]] as const) { const { token } = await orgs.createInvitation(db, admin, org.id, { email: u.email, role, classGroupId: cg }); await orgs.acceptInvitation(db, u, u.email, token); }
  await ac.addSchoolSubjects(db, admin, org.id, { definitionIds: ["mat-a"], locale: "pt" });
  const ss = (await ac.listSchoolSubjects(db, admin, org.id))[0]!; await ac.provisionRooms(db, admin, org.id, g.id, [{ schoolSubjectId: ss.id, teacherId: teacher.id }]);
  const room = (await ac.myRooms(db, teacher))[0]!; return { org, room };
};

beforeAll(async () => {
  db = await testDb();
  owner = await mkUser(db, "Dono"); ed = await mkUser(db, "Editor"); com = await mkUser(db, "Comentador"); vw = await mkUser(db, "Leitor"); mgr = await mkUser(db, "Gestor"); out = await mkUser(db, "Fora");
  admin = await mkUser(db, "Admin"); teacher = await mkUser(db, "Prof"); stud = await mkUser(db, "Aluno1"); stud2 = await mkUser(db, "Aluno2"); otherSchoolStud = await mkUser(db, "AlunoOutraEscola");
});

describe("modelo e renderização", () => {
  it("o esquema rejeita ids, cores, números e tamanhos inválidos", () => {
    const ok = sticky(); expect(ObjectSchema.safeParse(ok).success).toBe(true);
    for (const bad of [{ ...ok, id: "x" }, { ...ok, id: "a b c d e f" }, { ...ok, fill: "red" }, { ...ok, x: NaN }, { ...ok, x: 1e12 }, { ...ok, w: 0 }, { ...ok, text: "a".repeat(4001) }, { ...ok, type: "iframe" }, { ...stroke(), pts: [1] }])
      expect(ObjectSchema.safeParse(bad).success).toBe(false);
  });
  it("texto do utilizador é escapado no SVG (sem injeção) e a exportação não contém scripts", () => {
    const o = sticky(`<script>alert(1)</script><img src=x onerror=alert(2)> "q" 'a' &`); const svg = boardToSvg([o], defaultSettings());
    expect(svg).not.toMatch(/<script|<img/); expect(svg).toContain("&lt;script&gt;");
    const t: BoardObject = { id: newId(), type: "sheet", x: 0, y: 0, rot: 0, z: 0, locked: false, size: "a4", paper: "grid", w: 794, h: 1123, name: `"><svg onload=alert(1)>` };
    expect(renderObject(t, { get: () => undefined })).not.toContain("<svg onload");
  });
  it("modelos originais produzem objetos válidos nas duas línguas", () => {
    for (const id of TEMPLATE_IDS) for (const l of ["pt-PT", "en"] as const) for (const o of buildTemplate(id, l).objects) expect(ObjectSchema.safeParse(o).success, `${id}/${l}`).toBe(true);
    expect(buildTemplate("blank", "en").objects).toHaveLength(0);
  });
  it("alinhar, distribuir e organizar mapa mental", () => {
    const a = sticky("a", 0, 0), b = sticky("b", 300, 50), c = sticky("c", 100, 200);
    expect(alignObjects([a, b, c], "l").every((o) => (o as { x: number }).x === 0)).toBe(true);
    const d = distributeObjects([a, b, c], "h").map((o) => (o as { x: number }).x); expect(d[0]).toBe(0); expect(d[1]! - d[2]!).not.toBe(0);
    const t = buildTemplate("mindmap", "pt-PT").objects.filter((o): o is Extract<BoardObject, { type: "node" }> => o.type === "node"), root = t.find((n) => !n.parent)!;
    const pos = layoutMindmap(t, root.id); expect(pos.size).toBe(t.length);
    const xs = t.filter((n) => n.parent).map((n) => pos.get(n.id)!.x); expect(xs.some((x) => x > root.x)).toBe(true); expect(xs.some((x) => x < root.x)).toBe(true);
  });
});

describe("quadro pessoal: privacidade e papéis", () => {
  let id: string;
  it("só o dono vê; outros, admins e plataforma recebem não encontrado", async () => {
    id = await bs.createBoard(db, owner, { name: "Meu quadro" });
    for (const u of [out, admin, { ...admin, isPlatformAdmin: true }]) { await expect(bs.loadBoard(db, u, id)).rejects.toBeInstanceOf(NotFoundError); await expect(push(u, id, [{ obj: sticky(), base: 0 }])).rejects.toBeInstanceOf(NotFoundError); }
    expect((await bs.listBoards(db, out)).length).toBe(0); expect((await bs.listBoards(db, admin)).length).toBe(0);
    await expect(bs.createBoard(db, owner, { name: "   " })).rejects.toBeInstanceOf(ValidationError);
    await expect(bs.loadBoard(db, owner, "não-é-uuid")).rejects.toBeInstanceOf(NotFoundError);
  });
  it("partilha por email com papéis; ligações públicas não existem; email desconhecido falha", async () => {
    for (const [u, r] of [[ed, "editor"], [com, "commenter"], [vw, "viewer"], [mgr, "manager"]] as const) await bs.addMember(db, owner, id, u.email, r);
    await expect(bs.addMember(db, owner, id, "ninguem@exemplo.test", "viewer")).rejects.toBeInstanceOf(ValidationError);
    await expect(bs.addMember(db, owner, id, "mau", "viewer")).rejects.toBeInstanceOf(ValidationError);
    await expect(bs.addMember(db, owner, id, ed.email, "owner")).rejects.toBeInstanceOf(ValidationError);
    await expect(bs.addMember(db, ed, id, out.email, "viewer")).rejects.toBeInstanceOf(ForbiddenError); // editor não partilha
    await expect(bs.addMember(db, mgr, id, out.email, "manager")).rejects.toBeInstanceOf(ForbiddenError); // só o dono cria co-gestores
    expect((await bs.listBoards(db, vw, "shared")).map((b) => b.id)).toContain(id);
    expect((await bs.listMembers(db, vw, id)).members.every((m) => m.email === "")).toBe(true); // leitor não vê emails
  });
  it("escrita: editor/gestor/dono escrevem; comentador/leitor recebem Forbidden; leitura sempre devolve alterações", async () => {
    const o = sticky("1"); const r = await push(ed, id, [{ obj: o, base: 0 }]); expect(r.revision).toBeGreaterThan(0); expect(r.role).toBe("editor");
    for (const u of [com, vw]) { await expect(push(u, id, [{ obj: sticky(), base: 0 }])).rejects.toBeInstanceOf(ForbiddenError); await expect(push(u, id, [], [{ id: o.id, base: 1 }])).rejects.toBeInstanceOf(ForbiddenError); }
    const pull = await push(vw, id, [], [], 0); expect(pull.changed.some((c) => c.obj.id === o.id)).toBe(true); expect(pull.role).toBe("viewer");
    await expect(bs.renameBoard(db, ed, id, "x")).rejects.toBeInstanceOf(ForbiddenError); await bs.renameBoard(db, mgr, id, "Renomeado"); await expect(bs.trashBoard(db, mgr, id, true)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("comentários: comentador comenta, leitor não; autor/editor resolvem; terceiros não", async () => {
    await bs.addComment(db, com, id, { body: "Olá", x: 5, y: 5 }); await expect(bs.addComment(db, vw, id, { body: "x" })).rejects.toBeInstanceOf(ForbiddenError); await expect(bs.addComment(db, out, id, { body: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(bs.addComment(db, com, id, { body: "   " })).rejects.toBeInstanceOf(ValidationError);
    const c = (await bs.listComments(db, owner, id))[0]!; await bs.addComment(db, ed, id, { body: "resposta", parentId: c.id });
    await expect(bs.resolveComment(db, vw, id, c.id, true)).rejects.toBeInstanceOf(ForbiddenError); await bs.resolveComment(db, com, id, c.id, true); await bs.resolveComment(db, ed, id, c.id, false);
    await expect(bs.deleteComment(db, ed, id, c.id)).rejects.toBeInstanceOf(ForbiddenError); await bs.deleteComment(db, owner, id, c.id); expect((await bs.listComments(db, owner, id)).length).toBe(0); // apaga respostas em cascata
  });
  it("papéis alterados e acessos revogados aplicam-se de imediato; expiração respeitada; sair do quadro", async () => {
    await bs.setMemberRole(db, owner, id, ed.id, "viewer"); await expect(push(ed, id, [{ obj: sticky(), base: 0 }])).rejects.toBeInstanceOf(ForbiddenError);
    await bs.setMemberRole(db, owner, id, ed.id, "editor"); await bs.removeMember(db, owner, id, vw.id); await expect(bs.loadBoard(db, vw, id)).rejects.toBeInstanceOf(NotFoundError);
    await db.query("update board_members set expires_at = now() - interval '1 minute' where board_id=$1 and user_id=$2", [id, com.id]); await expect(bs.loadBoard(db, com, id)).rejects.toBeInstanceOf(NotFoundError);
    await bs.removeMember(db, ed, id, ed.id); await expect(bs.loadBoard(db, ed, id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(bs.removeMember(db, mgr, id, owner.id)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("lixeira: só o dono apaga/restaura; desaparece da listagem e do acesso", async () => {
    const b = await bs.createBoard(db, owner, { name: "Temp" }); await bs.trashBoard(db, owner, b, true);
    await expect(bs.loadBoard(db, owner, b)).rejects.toBeInstanceOf(NotFoundError); expect((await bs.listBoards(db, owner, "trash")).map((x) => x.id)).toContain(b);
    await expect(bs.trashBoard(db, out, b, false)).rejects.toBeInstanceOf(NotFoundError); await bs.trashBoard(db, owner, b, false); await bs.loadBoard(db, owner, b);
    await bs.trashBoard(db, owner, b, true); await expect(bs.deleteBoardForever(db, out, b)).rejects.toBeInstanceOf(NotFoundError); await bs.deleteBoardForever(db, owner, b);
  });
});

describe("sincronização por objeto", () => {
  let id: string;
  beforeAll(async () => { id = await bs.createBoard(db, owner, { name: "Sync" }); for (const u of [ed]) await bs.addMember(db, owner, id, u.email, "editor"); });
  it("grava, devolve revisão e só as alterações desde `since`", async () => {
    const a = sticky("a"), b = stroke(); const r1 = await push(owner, id, [{ obj: a, base: 0 }, { obj: b, base: 0 }]); expect(r1.changed.length).toBe(2); expect(r1.conflicts).toEqual([]);
    const r2 = await push(owner, id, [], [], r1.revision); expect(r2.changed).toEqual([]); expect(r2.revision).toBe(r1.revision);
    const r3 = await push(owner, id, [{ obj: { ...a, text: "a2" } as BoardObject, base: revOf(r1, a.id) }], [], r1.revision); expect(r3.changed.length).toBe(1); expect(r3.revision).toBeGreaterThan(r1.revision);
  });
  it("conflito: edição com base antiga sobre objeto alterado por outro NÃO é aplicada; o mesmo autor pode atualizar", async () => {
    const a = sticky("c0"); const r1 = await push(owner, id, [{ obj: a, base: 0 }]); const rev1 = revOf(r1, a.id);
    const r2 = await push(ed, id, [{ obj: { ...a, text: "do editor" } as BoardObject, base: rev1 }], [], r1.revision); expect(r2.conflicts).toEqual([]);
    const r3 = await push(owner, id, [{ obj: { ...a, text: "do dono (base antiga)" } as BoardObject, base: rev1 }], [], r1.revision); expect(r3.conflicts).toEqual([a.id]);
    const server = r3.changed.find((c) => c.obj.id === a.id); expect(server && !server.deleted && (server.obj as { text: string }).text).toBe("do editor");
    const r4 = await push(ed, id, [{ obj: { ...a, text: "outra do editor" } as BoardObject, base: rev1 }], [], r2.revision); expect(r4.conflicts).toEqual([]); // mesmo autor: sem conflito
    const r5 = await push(owner, id, [], [{ id: a.id, base: rev1 }]); expect(r5.conflicts).toEqual([a.id]); // apagar com base antiga também é conflito
  });
  it("apagar cria marcador que chega a quem sincroniza; ressuscitar com novo upsert", async () => {
    const a = sticky("del"); const r1 = await push(owner, id, [{ obj: a, base: 0 }]); const rev = revOf(r1, a.id);
    const r2 = await push(owner, id, [], [{ id: a.id, base: rev }], r1.revision); expect(r2.changed.find((c) => c.obj.id === a.id)).toMatchObject({ deleted: true });
    expect((await bs.loadBoard(db, owner, id)).objects.some((o) => o.obj.id === a.id)).toBe(false);
    const r3 = await push(owner, id, [{ obj: a, base: revOf(r2, a.id) }], [], r2.revision); expect(r3.changed.find((c) => c.obj.id === a.id)!.deleted).toBe(false);
  });
  it("objetos bloqueados: leitores/editores não os alteram; gestor sim; desbloquear é permitido", async () => {
    const a = { ...sticky("lock"), locked: true } as BoardObject; const r1 = await push(owner, id, [{ obj: a, base: 0 }]); const rev = revOf(r1, a.id);
    const r2 = await push(ed, id, [{ obj: { ...a, text: "x" } as BoardObject, base: rev }], [], r1.revision); expect(r2.rejected).toEqual([{ id: a.id, reason: "locked" }]);
    const r3 = await push(ed, id, [], [{ id: a.id, base: rev }], r1.revision); expect(r3.rejected[0]?.reason).toBe("locked");
    const r4 = await push(ed, id, [{ obj: { ...a, locked: false } as BoardObject, base: rev }], [], r1.revision); expect(r4.rejected).toEqual([]);
  });
  it("validação por objeto: inválidos são rejeitados sem impedir os válidos; limite de objetos; corpo malformado", async () => {
    const good = sticky("ok"); const r = await push(owner, id, [{ obj: { ...good, id: newId(), fill: "javascript:alert(1)" }, base: 0 }, { obj: { type: "iframe", id: "abcdef123" }, base: 0 }, { obj: good, base: 0 }]);
    expect(r.rejected.length).toBe(2); expect(r.changed.some((c) => c.obj.id === good.id)).toBe(true);
    await expect(bs.syncBoard(db, owner, id, { since: -1 })).rejects.toBeInstanceOf(ValidationError); await expect(bs.syncBoard(db, owner, id, "x")).rejects.toBeInstanceOf(ValidationError);
    await expect(bs.syncBoard(db, owner, id, { since: 0, upserts: Array.from({ length: 401 }, () => ({ obj: sticky(), base: 0 })) })).rejects.toBeInstanceOf(ValidationError);
    const lim = await bs.createBoard(db, owner, { name: "Limite" });
    await db.query("insert into board_objects(board_id,id,type,data,rev) select $1, 'o'||g::text||'abcdef', 'text', '{}'::jsonb, 1 from generate_series(1,4000) g", [lim]);
    const rr = await push(owner, lim, [{ obj: sticky(), base: 0 }]); expect(rr.rejected[0]?.reason).toBe("limit");
  });
  it("configurações: validadas; acesso dos alunos só por quem gere", async () => {
    await bs.setBoardSettings(db, ed, id, { grid: "lines", gridSize: 60, snap: true }); expect((await bs.loadBoard(db, owner, id)).settings).toMatchObject({ grid: "lines", gridSize: 60, snap: true });
    await expect(bs.setBoardSettings(db, ed, id, { gridSize: 5000 })).rejects.toBeInstanceOf(ValidationError); await expect(bs.setBoardSettings(db, ed, id, { bg: "url(x)" })).rejects.toBeInstanceOf(ValidationError);
    await expect(bs.setBoardSettings(db, ed, id, { studentAccess: "editor" })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("versões, exportação e importação", () => {
  it("histórico: guardar, restaurar (preserva o estado atual) e permissões", async () => {
    const id = await bs.createBoard(db, owner, { name: "Hist" }); await bs.addMember(db, owner, id, ed.email, "editor"); await bs.addMember(db, owner, id, mgr.email, "manager");
    const a = sticky("v1"); const r1 = await push(owner, id, [{ obj: a, base: 0 }]); await bs.createVersion(db, owner, id, "Versão 1");
    await push(owner, id, [{ obj: sticky("depois"), base: 0 }, { obj: { ...a, text: "v2" } as BoardObject, base: revOf(r1, a.id) }], [], r1.revision);
    const vs = await bs.listVersions(db, ed, id); const v1 = vs.find((v) => v.label === "Versão 1")!; expect(v1.objects).toBe(1);
    await expect(bs.restoreVersion(db, ed, id, v1.id)).rejects.toBeInstanceOf(ForbiddenError); await expect(bs.listVersions(db, out, id)).rejects.toBeInstanceOf(NotFoundError);
    await bs.restoreVersion(db, mgr, id, v1.id);
    const now = await bs.loadBoard(db, owner, id); expect(now.objects.length).toBe(1); expect((now.objects[0]!.obj as { text: string }).text).toBe("v1");
    expect((await bs.listVersions(db, owner, id)).some((v) => v.label === "Antes de restaurar")).toBe(true); // o estado anterior não se perdeu
    await expect(bs.restoreVersion(db, owner, id, "x")).rejects.toBeInstanceOf(NotFoundError);
    const pull = await push(ed, id, [], [], r1.revision); expect(pull.changed.some((c) => c.deleted)).toBe(true); // outros clientes recebem a restauração
  });
  it("JSON: exportar → importar cria cópia; objetos inválidos e formato errado são recusados", async () => {
    const id = await bs.createBoard(db, owner, { name: "Origem", template: "mindmap" }); const ex = await bs.exportBoardJson(db, owner, id); expect(ex.format).toBe("studium.board"); expect(ex.objects.length).toBe(5);
    await expect(bs.exportBoardJson(db, out, id)).rejects.toBeInstanceOf(NotFoundError);
    const copy = await bs.importBoardJson(db, out, JSON.stringify(ex)); expect((await bs.loadBoard(db, out, copy)).objects.length).toBe(5); await expect(bs.loadBoard(db, owner, copy)).rejects.toBeInstanceOf(NotFoundError);
    const dirty = { ...ex, objects: [...ex.objects, { type: "evil", id: "abcdef1234" }, { ...sticky(), fill: "x" }] }; expect((await bs.loadBoard(db, owner, await bs.importBoardJson(db, owner, JSON.stringify(dirty)))).objects.length).toBe(5);
    for (const bad of ["{", "[]", JSON.stringify({ ...ex, format: "outro" }), JSON.stringify({ ...ex, version: 2 }), JSON.stringify({ ...ex, name: "" })]) await expect(bs.importBoardJson(db, owner, bad)).rejects.toBeInstanceOf(ValidationError);
  });
  it("duplicar: cópia independente com o mesmo conteúdo; partilhas não são copiadas", async () => {
    const id = await bs.createBoard(db, owner, { name: "Dup", template: "kanban" }); await bs.addMember(db, owner, id, ed.email, "editor");
    const d = await bs.duplicateBoard(db, owner, id); expect((await bs.loadBoard(db, owner, d)).objects.length).toBe(5); await expect(bs.loadBoard(db, ed, d)).rejects.toBeInstanceOf(NotFoundError);
    const viaEd = await bs.duplicateBoard(db, ed, id); expect((await bs.loadBoard(db, ed, viaEd)).role).toBe("owner");
  });
  it("biblioteca: filtros, pesquisa, favoritos e arquivo", async () => {
    const u = await mkUser(db, "Biblio"); const a = await bs.createBoard(db, u, { name: "Química orgânica" }), b = await bs.createBoard(db, u, { name: "Geometria" });
    await bs.setFavorite(db, u, a, true); await bs.archiveBoard(db, u, b, true);
    expect((await bs.listBoards(db, u)).map((x) => x.name)).toEqual(["Química orgânica"]); expect((await bs.listBoards(db, u, "favorites")).length).toBe(1); expect((await bs.listBoards(db, u, "archived")).map((x) => x.name)).toEqual(["Geometria"]);
    expect((await bs.listBoards(db, u, "all", "quimica".replace("q", "Q"))).length).toBe(1); expect((await bs.listBoards(db, u, "all", "zzz")).length).toBe(0); expect((await bs.listBoards(db, u, "mine")).length).toBe(1);
    await expect(bs.setFavorite(db, out, a, true)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("integração e quadros de disciplina", () => {
  it("nota → cartão de estudo / tarefa na conta de quem converte (nunca na do dono)", async () => {
    const id = await bs.createBoard(db, owner, { name: "Estudo" }); await bs.addMember(db, owner, id, vw.email, "viewer");
    const s = sticky("Capital de Portugal?\nLisboa"); await push(owner, id, [{ obj: s, base: 0 }, { obj: { ...sticky(), id: newId(), text: "" }, base: 0 }]);
    const r = await bs.stickyToFlashcard(db, vw, id, s.id); const decks = await study.listDecks(db, vw); expect(decks.find((d) => d.id === r.deckId)?.total).toBe(1); expect((await study.listDecks(db, owner)).length).toBe(0);
    await bs.stickyToFlashcard(db, vw, id, s.id); expect((await study.listDecks(db, vw)).length).toBe(1); // reutiliza o baralho do quadro
    await bs.stickyToTask(db, vw, id, s.id); expect((await tasks.listTasks(db, vw, "all", "2026-01-01", "2026-01-07")).length).toBe(1); expect((await tasks.listTasks(db, owner, "all", "2026-01-01", "2026-01-07")).length).toBe(0);
    await expect(bs.stickyToFlashcard(db, out, id, s.id)).rejects.toBeInstanceOf(NotFoundError); await expect(bs.stickyToFlashcard(db, vw, id, "inexistente")).rejects.toBeInstanceOf(ValidationError);
  });
  it("quadro de uma sala da escola: professor titular gere; alunos da turma têm o acesso definido; outras turmas/escolas não entram", async () => {
    const { org, room } = await orgRoom();
    await expect(bs.createBoard(db, stud, { name: "x", subjectId: room.id })).rejects.toBeInstanceOf(ForbiddenError); // aluno não cria quadro da sala
    const id = await bs.createBoard(db, teacher, { name: "Aula 1", subjectId: room.id });
    expect((await bs.loadBoard(db, stud, id)).role).toBe("viewer"); expect((await bs.loadBoard(db, stud2, id)).role).toBe("viewer");
    await expect(push(stud, id, [{ obj: sticky(), base: 0 }])).rejects.toBeInstanceOf(ForbiddenError);
    await expect(bs.loadBoard(db, otherSchoolStud, id)).rejects.toBeInstanceOf(NotFoundError); await expect(bs.loadBoard(db, out, id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await bs.listBoards(db, stud)).map((b) => b.id)).toContain(id);
    await expect(bs.setStudentAccess(db, stud, id, "editor")).rejects.toBeInstanceOf(ForbiddenError); await bs.setStudentAccess(db, teacher, id, "editor");
    expect((await push(stud, id, [{ obj: sticky("do aluno"), base: 0 }])).changed.length).toBe(1);
    await bs.setStudentAccess(db, teacher, id, "commenter"); await expect(push(stud, id, [{ obj: sticky(), base: 0 }])).rejects.toBeInstanceOf(ForbiddenError); await bs.addComment(db, stud, id, { body: "dúvida" });
    await bs.setStudentAccess(db, teacher, id, "none"); await expect(bs.loadBoard(db, stud, id)).rejects.toBeInstanceOf(NotFoundError); expect((await bs.listBoards(db, stud)).length).toBe(0);
    expect((await bs.loadBoard(db, admin, id)).role).toBe("manager"); // gestores da escola gerem o quadro da disciplina da escola (não o pessoal)
    await expect(bs.setStudentAccess(db, owner, id, "viewer")).rejects.toBeInstanceOf(NotFoundError);
    const pers = await bs.createBoard(db, teacher, { name: "Pessoal do prof" }); await expect(bs.loadBoard(db, admin, pers)).rejects.toBeInstanceOf(NotFoundError); void org;
  });
  it("disciplina pessoal: o quadro fica só do dono", async () => {
    const { createPersonalSubject } = await import("@/server/services/learning"); const s = await createPersonalSubject(db, owner, { name: "Latim" });
    const id = await bs.createBoard(db, owner, { name: "Declinações", subjectId: s.id }); expect((await bs.loadBoard(db, owner, id)).board.kind).toBe("subject"); await expect(bs.loadBoard(db, out, id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(bs.createBoard(db, out, { name: "x", subjectId: s.id })).rejects.toBeInstanceOf(NotFoundError);
  });
});
