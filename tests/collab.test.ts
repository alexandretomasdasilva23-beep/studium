import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { testDb, mkUser } from "./helpers";
import * as orgs from "@/server/services/orgs";
import * as learn from "@/server/services/learning";
import * as as from "@/server/services/assignments";
import * as qz from "@/server/services/quizzes";
import * as gb from "@/server/services/gradebook";
import * as co from "@/server/services/collab";
import { validateUpload, safeName } from "@/lib/files";
import * as nt from "@/server/services/notifications";
import * as cal from "@/server/services/calendar";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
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


describe("mensagens", () => {
  it("só membros da turma leem/escrevem; outra turma e outra escola não", async () => {
    await co.postMessage(db, s1, subj.id, "Olá turma");
    expect((await co.listMessages(db, s2, subj.id)).messages).toHaveLength(1);
    await expect(co.listMessages(db, sOther, subj.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(co.listMessages(db, sB, subj.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(co.postMessage(db, sB, subj.id, "intruso")).rejects.toBeInstanceOf(NotFoundError);
    await expect(co.postMessage(db, s1, subj.id, "   ")).rejects.toThrow();
  });
  it("aviso: só docentes; notifica a turma sem duplicar", async () => {
    await expect(co.postMessage(db, s1, subj.id, "aviso falso", "announcement")).rejects.toBeInstanceOf(ForbiddenError);
    await co.postMessage(db, teacher, subj.id, "Teste na sexta", "announcement");
    expect((await nt.listNotifications(db, s2)).some((n) => n.kind === "announcement")).toBe(true);
    expect((await nt.listNotifications(db, sOther)).some((n) => n.kind === "announcement")).toBe(false);
  });
  it("moderação: autor e docente apagam; outro aluno não; conteúdo apagado nunca é devolvido", async () => {
    const id = await co.postMessage(db, s1, subj.id, "segredo apagado");
    await expect(co.deleteMessage(db, s2, id)).rejects.toBeInstanceOf(ForbiddenError);
    await co.reportMessage(db, s2, id, "spam");
    expect((await co.listReports(db, teacher, subj.id))[0]?.reports).toBe(1);
    await expect(co.listReports(db, s2, subj.id)).rejects.toBeInstanceOf(ForbiddenError);
    await co.deleteMessage(db, teacher, id);
    const m = (await co.listMessages(db, s2, subj.id)).messages.find((x) => x.id === id)!;
    expect(m.deleted).toBe(true); expect(m.body).toBe("");
  });
  it("conversa limitada a docentes; limite anti-spam", async () => {
    await co.setChatLocked(db, teacher, subj.id, true);
    await expect(co.postMessage(db, s1, subj.id, "x")).rejects.toBeInstanceOf(ForbiddenError);
    await co.postMessage(db, teacher, subj.id, "só eu");
    await expect(co.setChatLocked(db, s1, subj.id, false)).rejects.toBeInstanceOf(ForbiddenError);
    await co.setChatLocked(db, teacher, subj.id, false);
    let blocked = false;
    for (let i = 0; i < 25; i++) { try { await co.postMessage(db, s2, subj.id, `m${i}`); } catch { blocked = true; break; } }
    expect(blocked).toBe(true);
  });
});

describe("ficheiros", () => {
  it("validação: tipo, tamanho, conteúdo vs extensão, nomes", () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2]);
    expect(validateUpload("a.pdf", pdf).mime).toBe("application/pdf");
    expect(() => validateUpload("a.html", new Uint8Array([60, 104]))).toThrow();
    expect(() => validateUpload("a.svg", new Uint8Array([60, 115]))).toThrow();
    expect(() => validateUpload("a.exe", new Uint8Array([77, 90]))).toThrow();
    expect(() => validateUpload("falso.pdf", new Uint8Array([60, 104, 116]))).toThrow(); // HTML disfarçado de PDF
    expect(() => validateUpload("a.pdf", new Uint8Array(0))).toThrow();
    expect(() => validateUpload("a.txt", new Uint8Array(10 * 1024 * 1024 + 1))).toThrow();
    expect(safeName("../../etc/passwd")).not.toContain("/");
  });
  it("só docentes carregam; alunos da turma descarregam; outros não", async () => {
    const meta = { name: "ficha.pdf", mime: "application/pdf", sizeBytes: 10, sha256: "0".repeat(64), storageKey: `${"a".repeat(8)}-aaaa-aaaa-aaaa-${"a".repeat(12)}/${"b".repeat(8)}-bbbb-bbbb-bbbb-${"b".repeat(12)}` };
    await expect(co.addFile(db, s1, subj.id, meta)).rejects.toBeInstanceOf(ForbiddenError);
    const id = await co.addFile(db, teacher, subj.id, meta);
    expect((await co.fileForDownload(db, s1, id)).name).toBe("ficha.pdf");
    await expect(co.fileForDownload(db, sOther, id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(co.fileForDownload(db, sB, id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(co.deleteFile(db, s1, id)).rejects.toBeInstanceOf(ForbiddenError);
    await co.deleteFile(db, teacher, id);
    await expect(co.fileForDownload(db, s1, id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("documentos partilhados", () => {
  it("só edita quem pode; conflito de revisão não sobrescreve", async () => {
    const id = await co.createDoc(db, teacher, subj.id, "Resumo", false);
    await expect(co.saveDoc(db, s1, id, 1, "x")).rejects.toBeInstanceOf(ForbiddenError);
    expect((await co.getDoc(db, s1, id)).canEdit).toBe(false);
    await co.setDocStudentEdit(db, teacher, id, true);
    const a = await co.saveDoc(db, s1, id, 1, "versão do aluno");
    expect(a).toEqual({ ok: true, revision: 2 });
    const b = await co.saveDoc(db, teacher, id, 1, "versão antiga do professor");
    expect(b.ok).toBe(false);
    expect((await co.getDoc(db, teacher, id)).doc.body).toBe("versão do aluno");
    await expect(co.getDoc(db, sOther, id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(co.createDoc(db, s1, subj.id, "x", true)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("aulas em direto", () => {
  it("agenda cria evento único, só https, cancelar remove evento, sem acesso externo", async () => {
    const s = new Date(Date.now() + 2 * H), e = new Date(Date.now() + 3 * H);
    await expect(co.scheduleLesson(db, s1, subj.id, { title: "x", startsAt: s, endsAt: e })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(co.scheduleLesson(db, teacher, subj.id, { title: "x", startsAt: s, endsAt: e, joinUrl: "javascript:alert(1)" })).rejects.toThrow();
    await expect(co.scheduleLesson(db, teacher, subj.id, { title: "x", startsAt: s, endsAt: e, joinUrl: "http://inseguro.test" })).rejects.toThrow();
    await expect(co.scheduleLesson(db, teacher, subj.id, { title: "x", startsAt: e, endsAt: s })).rejects.toThrow();
    const id = await co.scheduleLesson(db, teacher, subj.id, { title: "Aula de revisão", startsAt: s, endsAt: e, joinUrl: "https://meet.exemplo.test/abc" });
    const ev = (await cal.agenda(db, s1, new Date(), new Date(Date.now() + 86400_000), org.id)).filter((x) => x.title === "Aula de revisão");
    expect(ev).toHaveLength(1);
    await expect(co.listLessons(db, sOther, subj.id)).rejects.toBeInstanceOf(NotFoundError);
    await co.cancelLesson(db, teacher, id);
    expect((await cal.agenda(db, s1, new Date(), new Date(Date.now() + 86400_000), org.id)).filter((x) => x.title === "Aula de revisão")).toHaveLength(0);
  });
});

describe("anotações em PDF", () => {
  let n = 0; const meta = (mime: string) => ({ name: "a.pdf", mime, sizeBytes: 10, sha256: "0".repeat(64), storageKey: `k${++n}/anot` });
  it("privadas por utilizador, validadas, só em PDFs acessíveis", async () => {
    const fid = await co.addFile(db, teacher, subj.id, meta("application/pdf"));
    const aid = await co.addAnnotation(db, s1, fid, { page: 1, x: 0.1, y: 0.1, w: 0.3, h: 0.05, color: "green" });
    await co.addAnnotation(db, s2, fid, { page: 1, x: 0.2, y: 0.2, w: 0.3, h: 0.05 });
    expect((await co.listAnnotations(db, s1, fid)).map((a) => a.id)).toEqual([aid]); // colega não vê as tuas
    expect(await co.listAnnotations(db, teacher, fid)).toHaveLength(0);
    await expect(co.addAnnotation(db, s1, fid, { page: 1, x: 0.9, y: 0.1, w: 0.3, h: 0.1 })).rejects.toBeInstanceOf(ValidationError); // fora da página
    await expect(co.addAnnotation(db, s1, fid, { page: 0, x: 0, y: 0, w: 0.1, h: 0.1 })).rejects.toBeInstanceOf(ValidationError);
    await expect(co.addAnnotation(db, sOther, fid, { page: 1, x: 0, y: 0, w: 0.1, h: 0.1 })).rejects.toBeInstanceOf(NotFoundError);
    await expect(co.addAnnotation(db, sB, fid, { page: 1, x: 0, y: 0, w: 0.1, h: 0.1 })).rejects.toBeInstanceOf(NotFoundError);
    await co.deleteAnnotation(db, s2, aid); // não apaga a de outro
    expect(await co.listAnnotations(db, s1, fid)).toHaveLength(1);
    await co.deleteAnnotation(db, s1, aid);
    expect(await co.listAnnotations(db, s1, fid)).toHaveLength(0);
    const txt = await co.addFile(db, teacher, subj.id, meta("text/plain"));
    await expect(co.addAnnotation(db, s1, txt, { page: 1, x: 0, y: 0, w: 0.1, h: 0.1 })).rejects.toBeInstanceOf(ValidationError);
  });
});
