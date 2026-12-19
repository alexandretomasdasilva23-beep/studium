import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { testDb, mkUser } from "./helpers";
import * as orgs from "@/server/services/orgs";
import * as learn from "@/server/services/learning";
import * as as from "@/server/services/assignments";
import * as c from "@/server/services/content";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import type { Actor, SubjectRow } from "@/server/authz";

let db: Db;
let admin: Actor, teacher: Actor, teacher2: Actor, s1: Actor & { email: string }, s2: Actor & { email: string }, sB: Actor & { email: string }, adminB: Actor;
let org: orgs.Org, orgB: orgs.Org, gA: orgs.ClassGroup, gA2: orgs.ClassGroup;
let subj: SubjectRow, subj2: SubjectRow;
const H = 3600_000;
const future = (h: number) => new Date(Date.now() + h * H);
async function join(o: orgs.Org, adm: Actor, u: Actor & { email: string }, role: string, g?: string) {
  const { token } = await orgs.createInvitation(db, adm, o.id, { email: u.email, role, classGroupId: g });
  await orgs.acceptInvitation(db, u, u.email, token);
}
const titles = (ns: c.TreeNode[]): string[] => ns.flatMap((n) => [n.title, ...titles(n.children)]);

beforeAll(async () => {
  db = await testDb();
  admin = await mkUser(db, "Admin"); teacher = await mkUser(db, "Prof"); teacher2 = await mkUser(db, "Prof2");
  s1 = await mkUser(db, "Aluno1"); s2 = await mkUser(db, "Aluno2"); sB = await mkUser(db, "AlunoB"); adminB = await mkUser(db, "AdminB");
  org = await orgs.createOrganization(db, admin, "Escola Conteúdos"); orgB = await orgs.createOrganization(db, adminB, "Outra Escola");
  gA = await orgs.createClassGroup(db, admin, org.id, { name: "10A" }); gA2 = await orgs.createClassGroup(db, admin, org.id, { name: "10B" });
  const gB = await orgs.createClassGroup(db, adminB, orgB.id, { name: "10A" });
  await join(org, admin, teacher as never, "teacher", gA.id); await join(org, admin, teacher2 as never, "teacher", gA2.id);
  await join(org, admin, s1, "student", gA.id); await join(org, admin, s2, "student", gA.id); await join(orgB, adminB, sB, "student", gB.id);
  subj = await learn.createOrgSubject(db, teacher, org.id, { name: "Matemática", classGroupId: gA.id });
  subj2 = await learn.createOrgSubject(db, teacher2, org.id, { name: "Matemática B", classGroupId: gA2.id });
});

describe("árvore de conteúdos: visibilidade", () => {
  let unit: string, topic: string, les: string;
  it("cria unidade › tema › lição; o aluno não vê rascunhos", async () => {
    unit = await c.createNode(db, teacher, subj.id, null, { title: "Funções", kind: "unit", objectives: "Compreender função" });
    topic = await c.createNode(db, teacher, subj.id, unit, { title: "Conceito de função", kind: "topic" });
    les = await c.addLesson(db, teacher, topic, { title: "Aula introdutória", body: "Texto **rico**" });
    expect(titles((await c.getContentTree(db, teacher, subj.id)).nodes)).toEqual(["Funções", "Conceito de função"]);
    expect((await c.getContentTree(db, s1, subj.id)).nodes).toHaveLength(0);
  });
  it("publicar só a lição não a mostra se o tema continua em rascunho; publicar pais e filho mostra", async () => {
    await c.setVisibility(db, teacher, "lesson", les, "published");
    expect((await c.getContentTree(db, s1, subj.id)).nodes).toHaveLength(0);
    await c.setVisibility(db, teacher, "module", unit, "published");
    expect((await c.getContentTree(db, s1, subj.id)).nodes[0]!.children).toHaveLength(0); // tema ainda em rascunho
    await c.setVisibility(db, teacher, "module", topic, "published");
    const t = await c.getContentTree(db, s1, subj.id);
    expect(t.nodes[0]!.children[0]!.lessons.map((l) => l.title)).toEqual(["Aula introdutória"]);
  });
  it("agendado só abre quando chega a hora e exige data futura", async () => {
    await expect(c.setVisibility(db, teacher, "module", unit, "scheduled", new Date(Date.now() - 1000))).rejects.toBeInstanceOf(ValidationError);
    const u2 = await c.createNode(db, teacher, subj.id, null, { title: "Agendada" });
    await c.setVisibility(db, teacher, "module", u2, "scheduled", future(24));
    expect(titles((await c.getContentTree(db, s1, subj.id)).nodes)).not.toContain("Agendada");
    await db.query("update modules set publish_at = now() - interval '1 minute' where id=$1", [u2]); // chegou a hora
    expect(titles((await c.getContentTree(db, s1, subj.id)).nodes)).toContain("Agendada");
  });
  it("pré-visualização usa o filtro do aluno sem dar acesso a privados", async () => {
    const prev = await c.getContentTree(db, teacher, subj.id, { preview: true });
    expect(prev.preview).toBe(true); expect(prev.staff).toBe(false);
    const d = await c.createNode(db, teacher, subj.id, null, { title: "Só rascunho" });
    expect(titles((await c.getContentTree(db, teacher, subj.id, { preview: true })).nodes)).not.toContain("Só rascunho");
    expect(titles((await c.getContentTree(db, teacher, subj.id)).nodes)).toContain("Só rascunho");
    void d;
  });
  it("arquivar esconde ao aluno, mantém o progresso e restaurar repõe", async () => {
    await c.setLessonDone(db, s1, les, true);
    await c.setArchived(db, teacher, "module", topic, true);
    expect(titles((await c.getContentTree(db, s1, subj.id)).nodes)).not.toContain("Conceito de função");
    expect(titles((await c.getContentTree(db, teacher, subj.id)).nodes)).not.toContain("Conceito de função");
    expect(titles((await c.getContentTree(db, teacher, subj.id, { archived: true })).nodes)).toContain("Conceito de função");
    await c.setArchived(db, teacher, "module", topic, false);
    const l = (await c.getContentTree(db, s1, subj.id)).nodes[0]!.children[0]!.lessons[0]!;
    expect(l.done).toBe(true);
  });
});

describe("isolamento e permissões", () => {
  let n: string;
  beforeAll(async () => { n = await c.createNode(db, teacher, subj.id, null, { title: "Privada" }); });
  it("aluno, outro professor, outra turma e outra escola não escrevem nem leem", async () => {
    for (const who of [s1, teacher2, sB, adminB]) {
      await expect(c.createNode(db, who, subj.id, null, { title: "x" })).rejects.toThrow();
      await expect(c.setVisibility(db, who, "module", n, "published")).rejects.toThrow();
      await expect(c.duplicateNode(db, who, n)).rejects.toThrow();
    }
    for (const who of [teacher2, sB, adminB]) await expect(c.getContentTree(db, who, subj.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(c.createNode(db, s1, subj.id, null, { title: "x" })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("não liga recursos de outra sala nem de outro tipo", async () => {
    const aOther = await as.createAssignment(db, teacher2, subj2.id, { title: "De outra sala", dueAt: future(48) });
    await expect(c.addLesson(db, teacher, n, { title: "Ref", kind: "assignment", refId: aOther })).rejects.toBeInstanceOf(ValidationError);
    await expect(c.addLesson(db, teacher, n, { title: "Ref", kind: "file" })).rejects.toBeInstanceOf(ValidationError);
    await expect(c.addLesson(db, teacher, n, { title: "Link", kind: "link", url: "javascript:alert(1)" })).rejects.toBeInstanceOf(ValidationError);
  });
  it("recurso ligado em rascunho não revela o título ao aluno", async () => {
    const a1 = await as.createAssignment(db, teacher, subj.id, { title: "TPC secreto", dueAt: future(48) });
    const m = await c.createNode(db, teacher, subj.id, null, { title: "Com TPC" });
    const l = await c.addLesson(db, teacher, m, { title: "Entrega", kind: "assignment", refId: a1 });
    await c.setVisibility(db, teacher, "module", m, "published"); await c.setVisibility(db, teacher, "lesson", l, "published");
    const find = (t: c.ContentTree) => t.nodes.find((x) => x.title === "Com TPC")!.lessons[0]!;
    expect(find(await c.getContentTree(db, s1, subj.id)).refTitle).toBeNull();
    expect(find(await c.getContentTree(db, teacher, subj.id)).refTitle).toBe("TPC secreto");
    await as.setAssignmentPublished(db, teacher, a1, true);
    expect(find(await c.getContentTree(db, s1, subj.id)).refTitle).toBe("TPC secreto");
  });
});

describe("progresso explícito", () => {
  let les: string, unit: string;
  beforeAll(async () => {
    unit = await c.createNode(db, teacher, subj.id, null, { title: "Progresso" });
    les = await c.addLesson(db, teacher, unit, { title: "L1" });
    await c.setVisibility(db, teacher, "module", unit, "published"); await c.setVisibility(db, teacher, "lesson", les, "published");
  });
  it("aluno marca/desmarca; docente vê só contagens; docente não marca; rascunho não pode ser marcado", async () => {
    await c.setLessonDone(db, s1, les, true); await c.setLessonDone(db, s1, les, true);
    const t = await c.getContentTree(db, s1, subj.id);
    expect(t.progress.done).toBeGreaterThanOrEqual(1);
    const tt = await c.getContentTree(db, teacher, subj.id);
    const l = tt.nodes.find((x) => x.id === unit)!.lessons[0]!;
    expect(l.doneCount).toBe(1); expect(tt.enrolled).toBe(2);
    expect(JSON.stringify(tt)).not.toContain(s1.id); // nunca identifica quem concluiu
    await c.setLessonDone(db, s1, les, false);
    expect((await c.getContentTree(db, teacher, subj.id)).nodes.find((x) => x.id === unit)!.lessons[0]!.doneCount).toBe(0);
    await expect(c.setLessonDone(db, teacher, les, true)).rejects.toBeInstanceOf(ForbiddenError);
    const draft = await c.addLesson(db, teacher, unit, { title: "Rascunho" });
    await expect(c.setLessonDone(db, s1, draft, true)).rejects.toBeInstanceOf(NotFoundError);
    await expect(c.setLessonDone(db, sB, les, true)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("lição sem conclusão não conta para o progresso", async () => {
    const l2 = await c.addLesson(db, teacher, unit, { title: "Só leitura", completion: "none" }); await c.setVisibility(db, teacher, "lesson", l2, "published");
    const before = (await c.getContentTree(db, s2, subj.id)).progress.total;
    const l3 = await c.addLesson(db, teacher, unit, { title: "Opcional", required: false }); await c.setVisibility(db, teacher, "lesson", l3, "published");
    expect((await c.getContentTree(db, s2, subj.id)).progress.total).toBe(before);
    await expect(c.setLessonDone(db, s2, l2, true)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("reordenar, mover, duplicar, modelos", () => {
  it("subir/descer troca vizinhos e é estável nos limites", async () => {
    const p = await c.createNode(db, teacher, subj.id, null, { title: "Pai" });
    const a = await c.createNode(db, teacher, subj.id, p, { title: "A" }), b = await c.createNode(db, teacher, subj.id, p, { title: "B" }), d = await c.createNode(db, teacher, subj.id, p, { title: "C" });
    await c.moveItem(db, teacher, "module", d, "up"); await c.moveItem(db, teacher, "module", a, "up"); // a já é o primeiro
    const kids = (await c.getContentTree(db, teacher, subj.id)).nodes.find((n) => n.id === p)!.children.map((k) => k.title);
    expect(kids).toEqual(["A", "C", "B"]); void b;
    await expect(c.moveItem(db, teacher2, "module", d, "up")).rejects.toThrow();
  });
  it("mover impede ciclos, profundidade excessiva e outra sala", async () => {
    const a = await c.createNode(db, teacher, subj.id, null, { title: "R" });
    const b = await c.createNode(db, teacher, subj.id, a, { title: "R1" });
    await expect(c.moveNodeTo(db, teacher, a, b)).rejects.toBeInstanceOf(ValidationError);
    await expect(c.moveNodeTo(db, teacher, a, a)).rejects.toBeInstanceOf(ValidationError);
    let cur = b; for (let i = 0; i < 2; i++) cur = await c.createNode(db, teacher, subj.id, cur, { title: `N${i}` });
    await expect(c.createNode(db, teacher, subj.id, cur, { title: "demasiado fundo" })).rejects.toBeInstanceOf(ValidationError);
    const other = await c.createNode(db, teacher2, subj2.id, null, { title: "Outra" });
    await expect(c.moveNodeTo(db, teacher, a, other)).rejects.toBeInstanceOf(NotFoundError);
    const free = await c.createNode(db, teacher, subj.id, null, { title: "Livre" });
    await c.moveNodeTo(db, teacher, b, free);
    expect((await c.getContentTree(db, teacher, subj.id)).nodes.find((n) => n.id === free)!.children.map((k) => k.title)).toEqual(["R1"]);
  });
  it("duplicar cria rascunho independente sem progresso", async () => {
    const u = await c.createNode(db, teacher, subj.id, null, { title: "Original" });
    const l = await c.addLesson(db, teacher, u, { title: "Lição" }); await c.setVisibility(db, teacher, "module", u, "published"); await c.setVisibility(db, teacher, "lesson", l, "published");
    await c.setLessonDone(db, s1, l, true);
    const dup = await c.duplicateNode(db, teacher, u);
    const t = await c.getContentTree(db, teacher, subj.id);
    const copy = t.nodes.find((n) => n.id === dup)!;
    expect(copy.title).toBe("Original (cópia)"); expect(copy.status).toBe("draft"); expect(copy.lessons[0]!.doneCount).toBe(0);
    expect(titles((await c.getContentTree(db, s1, subj.id)).nodes)).not.toContain("Original (cópia)");
  });
  it("modelos: só estrutura e texto; recursos ligados não são copiados; só o autor usa", async () => {
    const u = await c.createNode(db, teacher, subj.id, null, { title: "Modelo-fonte", description: "d" });
    await c.addLesson(db, teacher, u, { title: "Texto", body: "corpo" }); await c.addLesson(db, teacher, u, { title: "Ligação", kind: "link", url: "https://exemplo.pt" });
    const a1 = await as.createAssignment(db, teacher, subj.id, { title: "TPC", dueAt: future(40) });
    await c.addLesson(db, teacher, u, { title: "Trabalho", kind: "assignment", refId: a1 });
    const { id, skipped } = await c.saveTemplate(db, teacher, u, "Unidade modelo");
    expect(skipped).toBe(1);
    expect((await c.listTemplates(db, teacher2)).length).toBe(0);
    await expect(c.applyTemplate(db, teacher2, subj2.id, id)).rejects.toBeInstanceOf(NotFoundError);
    await c.setLessonDone(db, s1, (await c.getContentTree(db, teacher, subj.id)).nodes[0]!.lessons[0]?.id ?? "00000000-0000-0000-0000-000000000000", true).catch(() => {});
    const nid = await c.applyTemplate(db, teacher, subj.id, id);
    const copy = (await c.getContentTree(db, teacher, subj.id)).nodes.find((n) => n.id === nid)!;
    expect(copy.status).toBe("draft"); expect(copy.lessons.map((l) => l.title).sort()).toEqual(["Ligação", "Texto"]);
    expect(copy.lessons.every((l) => l.doneCount === 0 && l.refId === null)).toBe(true);
    // em OUTRA sala do mesmo professor (se tivesse acesso) a cópia seria independente; sem acesso falha
    await expect(c.applyTemplate(db, teacher, subj2.id, id)).rejects.toBeInstanceOf(NotFoundError);
    await c.deleteTemplate(db, teacher2, id); expect((await c.listTemplates(db, teacher)).length).toBe(1);
  });
});
