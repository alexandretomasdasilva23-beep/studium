import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db/client";
import { q1 } from "@/server/db/util";
import { testDb, mkUser } from "./helpers";
import { runMaintenance } from "@/server/services/maintenance";
import * as orgs from "@/server/services/orgs";
import * as auth from "@/server/services/auth";
import * as nt from "@/server/services/notifications";
import { ForbiddenError, ValidationError } from "@/server/errors";
import * as gb from "@/server/services/gradebook";
import * as as from "@/server/services/assignments";
import * as learn from "@/server/services/learning";
import type { Actor } from "@/server/authz";

let db: Db; let admin: Actor, teacher: Actor & { email: string }, student: Actor & { email: string }; let org: orgs.Org; let subjId: string;
const count = async (sql: string) => (await q1<{ n: number }>(db, sql))!.n;
beforeAll(async () => {
  db = await testDb(); admin = await mkUser(db, "A"); teacher = await mkUser(db, "T"); student = await mkUser(db, "S");
  org = await orgs.createOrganization(db, admin, "Escola Ret");
  const g = await orgs.createClassGroup(db, admin, org.id, { name: "A" });
  for (const [u, role] of [[teacher, "teacher"], [student, "student"]] as const) { const { token } = await orgs.createInvitation(db, admin, org.id, { email: u.email, role, classGroupId: g.id }); await orgs.acceptInvitation(db, u, u.email, token); }
  subjId = (await learn.createOrgSubject(db, teacher, org.id, { name: "M", classGroupId: g.id })).id;
});

describe("manutenção/retenção", () => {
  it("remove sessões expiradas, tokens e limites antigos; é idempotente; preserva registos escolares", async () => {
    await auth.createSession(db, student.id); await auth.createSession(db, student.id);
    await db.query("update sessions set expires_at = now() - interval '1 day' where id = (select id from sessions limit 1)");
    await db.query("insert into rate_limits(key, hits, window_start) values ('x', 3, now() - interval '3 days')");
    await nt.notify(db, student.id, null, "x", "velha", null, "old1");
    await db.query("update notifications set created_at = now() - interval '200 days', read_at = now() - interval '199 days'");
    await nt.notify(db, student.id, null, "x", "recente", null, "new1");
    const a = await as.createAssignment(db, teacher, subjId, { title: "Registo oficial", dueAt: new Date(Date.now() + 86400_000) });
    const r1 = await runMaintenance(db);
    expect(r1.report.sessions).toBe(1); expect(r1.report.rateLimits).toBe(1); expect(r1.report.notifications).toBe(1);
    expect(await count("select count(*)::int n from notifications")).toBe(1);
    expect(await count("select count(*)::int n from assignments")).toBe(1); void a;
    const r2 = await runMaintenance(db);
    expect(Object.values(r2.report).every((n) => n === 0)).toBe(true);
  });
  it("mensagens apagadas há >30 dias são anonimizadas; ficheiros eliminados devolvem chaves", async () => {
    await db.query("insert into messages(subject_id, org_id, author_id, body, deleted_at) values ($1,$2,$3,'segredo', now() - interval '40 days')", [subjId, org.id, student.id]);
    await db.query("insert into files(subject_id, org_id, uploader_id, name, mime, size_bytes, sha256, storage_key, deleted_at) values ($1,$2,$3,'a.pdf','application/pdf',1,'0','k/k', now() - interval '40 days')", [subjId, org.id, teacher.id]);
    const r = await runMaintenance(db);
    expect(r.report.messagesScrubbed).toBe(1); expect(r.fileKeys).toEqual(["k/k"]);
    expect((await q1<{ body: string }>(db, "select body from messages"))!.body).toBe("[removida]");
  });
});

describe("períodos de avaliação", () => {
  it("só gestão cria; sem sobreposição; pauta filtra por período", async () => {
    await expect(orgs.createPeriod(db, teacher, org.id, { name: "P1", startsOn: "2026-09-01", endsOn: "2026-12-15" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(orgs.createPeriod(db, admin, org.id, { name: "P1", startsOn: "2026-12-15", endsOn: "2026-09-01" })).rejects.toBeInstanceOf(ValidationError);
    await orgs.createPeriod(db, admin, org.id, { name: "1.º período", startsOn: "2026-09-01", endsOn: "2026-12-15" });
    await expect(orgs.createPeriod(db, admin, org.id, { name: "Sobreposto", startsOn: "2026-12-01", endsOn: "2027-02-01" })).rejects.toMatchObject({ code: "period_overlap" });
    await orgs.createPeriod(db, admin, org.id, { name: "2.º período", startsOn: "2026-12-16", endsOn: "2027-03-31" });
    const [p1, p2] = await orgs.listPeriods(db, student, org.id);
    const mk = async (title: string, due: string) => { const id = await as.createAssignment(db, teacher, subjId, { title, dueAt: new Date(due) }); await as.setAssignmentPublished(db, teacher, id, true); return id; };
    await mk("No P1", "2026-10-10T12:00:00Z"); await mk("No P2", "2027-01-20T12:00:00Z");
    expect((await gb.gradebook(db, teacher, subjId, p1!.id)).items.map((i) => i.title)).toEqual(["No P1"]);
    expect((await gb.gradebook(db, teacher, subjId, p2!.id)).items.map((i) => i.title)).toEqual(["No P2"]);
    expect((await gb.gradebook(db, teacher, subjId)).items).toHaveLength(2);
    await expect(gb.gradebook(db, teacher, subjId, "00000000-0000-4000-8000-000000000000")).rejects.toThrow();
  });
});
