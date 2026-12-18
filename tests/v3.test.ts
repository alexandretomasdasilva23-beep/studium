import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { testDb, mkUser } from "./helpers";
import * as orgs from "@/server/services/orgs";
import * as learn from "@/server/services/learning";
import * as co from "@/server/services/collab";
import * as tk from "@/server/services/tasks";
import { NOTE_TEMPLATES, TEACHER_TEMPLATES, templateById } from "@/lib/templates";
import { NotFoundError, ValidationError } from "@/server/errors";
import type { Actor, SubjectRow } from "@/server/authz";

let db: Db; let admin: Actor, teacher: Actor, s1: Actor & { email: string }, s2: Actor & { email: string }, sOther: Actor & { email: string };
let org: orgs.Org, subj: SubjectRow;
async function join(o: orgs.Org, adm: Actor, u: Actor & { email: string }, role: string, g?: string) {
  const { token } = await orgs.createInvitation(db, adm, o.id, { email: u.email, role, classGroupId: g }); await orgs.acceptInvitation(db, u, u.email, token);
}
beforeAll(async () => {
  db = await testDb();
  admin = await mkUser(db, "Admin"); teacher = await mkUser(db, "Prof"); s1 = await mkUser(db, "A1"); s2 = await mkUser(db, "A2"); sOther = await mkUser(db, "AB");
  org = await orgs.createOrganization(db, admin, "Escola V3");
  const gA = await orgs.createClassGroup(db, admin, org.id, { name: "A" }); const gB = await orgs.createClassGroup(db, admin, org.id, { name: "B" });
  await join(org, admin, teacher as never, "teacher", gA.id); await join(org, admin, s1, "student", gA.id); await join(org, admin, s2, "student", gA.id); await join(org, admin, sOther, "student", gB.id);
  subj = await learn.createOrgSubject(db, teacher, org.id, { name: "Mat", classGroupId: gA.id });
});

describe("tarefas pessoais", () => {
  it("criar, listar por filtro, concluir, reagendar e apagar", async () => {
    const a = await tk.createTask(db, s1, { title: "Ficha 3", dueOn: "2026-12-18", priority: 1, estMinutes: 30 });
    const b = await tk.createTask(db, s1, { title: "Ler capítulo", dueOn: "2026-12-22" });
    await tk.createTask(db, s1, { title: "Sem data" });
    expect((await tk.listTasks(db, s1, "today", "2026-12-18", "2026-12-25")).map((t) => t.title)).toEqual(["Ficha 3"]);
    expect((await tk.listTasks(db, s1, "week", "2026-12-18", "2026-12-25")).map((t) => t.title)).toEqual(["Ficha 3", "Ler capítulo"]);
    expect(await tk.listTasks(db, s1, "all", "2026-12-18", "2026-12-25")).toHaveLength(3);
    await tk.setTaskDone(db, s1, a, true);
    expect((await tk.listTasks(db, s1, "done", "2026-12-18", "2026-12-25")).map((t) => t.title)).toEqual(["Ficha 3"]);
    await tk.rescheduleTask(db, s1, b, "2026-12-18");
    expect((await tk.taskCounts(db, s1, "2026-12-18")).dueToday).toBe(1);
    await tk.deleteTask(db, s1, b);
    expect(await tk.listTasks(db, s1, "all", "2026-12-18", "2026-12-25")).toHaveLength(1);
  });
  it("validação e isolamento: ninguém vê ou altera tarefas de outro (nem docentes/admins)", async () => {
    await expect(tk.createTask(db, s1, { title: "  " })).rejects.toBeInstanceOf(ValidationError);
    await expect(tk.createTask(db, s1, { title: "x", dueOn: "amanhã" })).rejects.toBeInstanceOf(ValidationError);
    const id = await tk.createTask(db, s1, { title: "Privada" });
    for (const other of [s2, teacher, admin]) {
      await expect(tk.setTaskDone(db, other, id, true)).rejects.toBeInstanceOf(NotFoundError);
      await expect(tk.deleteTask(db, other, id)).rejects.toBeInstanceOf(NotFoundError);
      expect((await tk.listTasks(db, other, "all", "2026-12-18", "2026-12-25")).some((t) => t.title === "Privada")).toBe(false);
    }
  });
  it("associar a disciplina exige acesso a essa disciplina", async () => {
    await expect(tk.createTask(db, sOther, { title: "x", subjectId: subj.id })).rejects.toBeInstanceOf(NotFoundError);
    const ok = await tk.createTask(db, s2, { title: "Mat TPC", subjectId: subj.id });
    expect((await tk.listTasks(db, s2, "all", "2026-12-18", "2026-12-25")).find((t) => t.id === ok)?.subjectName).toBe("Mat");
  });
});

describe("central de comunicação", () => {
  it("não lidas reais por utilizador; ler zera; outra turma não vê o canal", async () => {
    await co.postMessage(db, s1, subj.id, "Alguém fez o exercício 2?");
    await co.postMessage(db, teacher, subj.id, "Ver página 14");
    const h2 = await co.commHub(db, s2);
    expect(h2).toHaveLength(1); expect(h2[0]!.unread).toBe(2); expect(h2[0]!.lastBody).toBe("Ver página 14");
    expect((await co.commHub(db, s1))[0]!.unread).toBe(1); // as próprias mensagens não contam
    await co.markChannelRead(db, s2, subj.id);
    expect((await co.commHub(db, s2))[0]!.unread).toBe(0);
    await co.postMessage(db, teacher, subj.id, "Novo aviso");
    expect((await co.commHub(db, s2))[0]!.unread).toBe(1);
    expect(await co.commHub(db, sOther)).toHaveLength(0);
    await expect(co.markChannelRead(db, sOther, subj.id)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("mensagens apagadas não contam como não lidas", async () => {
    const before = (await co.commHub(db, s2))[0]!.unread;
    const id = await co.postMessage(db, teacher, subj.id, "enganei-me");
    await co.deleteMessage(db, teacher, id);
    expect((await co.commHub(db, s2))[0]!.unread).toBe(before);
  });
});

describe("modelos", () => {
  it("existem em PT e EN, com ids únicos e conteúdo; criar a partir de modelo gera documento editável", async () => {
    const all = [...NOTE_TEMPLATES, ...TEACHER_TEMPLATES];
    expect(new Set(all.map((t) => t.id)).size).toBe(all.length);
    for (const t of all) for (const l of ["pt", "en"] as const) { expect(t.name[l].length).toBeGreaterThan(2); expect(t.body[l].length).toBeGreaterThan(40); }
    const tpl = templateById("cornell")!;
    const d = await learn.createDocument(db, s1, { title: tpl.name.pt, content: tpl.body.pt });
    expect((await learn.getDocument(db, s1, d.id)).content).toContain("Resumo");
  });
});
