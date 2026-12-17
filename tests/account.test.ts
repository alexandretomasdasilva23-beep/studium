import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/server/db/client";
import { q1 } from "@/server/db/util";
import { testDb, mkUser } from "./helpers";
import * as sec from "@/server/services/security";
import * as auth from "@/server/services/auth";
import { RateLimitError, ValidationError } from "@/server/errors";

let db: Db;
beforeAll(async () => { db = await testDb(); process.env.MAIL_TRANSPORT = "log"; vi.spyOn(console, "log").mockImplementation(() => {}); });
const lastToken = async (email: string, path: string) => {
  const m = await q1<{ body: string }>(db, "select body from mail_outbox where to_email=$1 order by created_at desc, id desc limit 1", [email]);
  return new RegExp(`${path}/([\\w-]+)`).exec(m!.body)![1]!;
};

describe("limitador", () => {
  it("bloqueia após o máximo e reinicia a janela", async () => {
    for (let i = 0; i < 3; i++) await sec.rateLimit(db, "t:a", 3, 60);
    await expect(sec.rateLimit(db, "t:a", 3, 60)).rejects.toBeInstanceOf(RateLimitError);
    await db.query("update rate_limits set window_start = now() - interval '2 minutes' where key='t:a'");
    await sec.rateLimit(db, "t:a", 3, 60);
  });
});

describe("recuperação de palavra-passe", () => {
  it("token uso único, expira, invalida sessões e pedidos anteriores; não revela se o email existe", async () => {
    const u = await mkUser(db, "Rec");
    await auth.createSession(db, u.id);
    await sec.requestPasswordReset(db, "inexistente@exemplo.test");
    expect(await q1(db, "select 1 from mail_outbox where to_email='inexistente@exemplo.test'")).toBeNull();
    await sec.requestPasswordReset(db, u.email);
    const t1 = await lastToken(u.email, "repor");
    await sec.requestPasswordReset(db, u.email);
    const t2 = await lastToken(u.email, "repor");
    await expect(sec.resetPassword(db, t1, "nova-palavra-passe-1")).rejects.toThrow(); // substituído pelo pedido mais recente
    await expect(sec.resetPassword(db, t2, "curta")).rejects.toBeInstanceOf(ValidationError);
    await sec.resetPassword(db, t2, "nova-palavra-passe-1");
    await expect(sec.resetPassword(db, t2, "outra-palavra-passe-2")).rejects.toThrow(); // uso único
    expect((await auth.authenticate(db, u.email, "nova-palavra-passe-1")).id).toBe(u.id);
    expect((await q1<{ n: number }>(db, "select count(*)::int n from sessions where user_id=$1", [u.id]))!.n).toBe(0);
  });
  it("token expirado é recusado; sem transporte de email não envia nada", async () => {
    const u = await mkUser(db, "Exp");
    await sec.requestPasswordReset(db, u.email);
    const t = await lastToken(u.email, "repor");
    await db.query("update auth_tokens set expires_at = now() - interval '1 minute'");
    await expect(sec.resetPassword(db, t, "nova-palavra-passe-1")).rejects.toThrow();
    process.env.MAIL_TRANSPORT = "";
    const before = (await q1<{ n: number }>(db, "select count(*)::int n from mail_outbox"))!.n;
    await sec.requestPasswordReset(db, u.email, "outro-ip");
    expect((await q1<{ n: number }>(db, "select count(*)::int n from mail_outbox"))!.n).toBe(before);
    process.env.MAIL_TRANSPORT = "log";
  });
  it("limita pedidos por email", async () => {
    const u = await mkUser(db, "Lim");
    for (let i = 0; i < 3; i++) await sec.requestPasswordReset(db, u.email);
    await expect(sec.requestPasswordReset(db, u.email)).rejects.toBeInstanceOf(RateLimitError);
  });
});

describe("verificação de email", () => {
  it("confirma uma vez", async () => {
    const u = await mkUser(db, "Ver");
    await sec.requestEmailVerification(db, u.id);
    const t = await lastToken(u.email, "verificar-email");
    await sec.verifyEmail(db, t);
    expect((await q1<{ v: Date | null }>(db, "select email_verified_at v from users where id=$1", [u.id]))!.v).not.toBeNull();
    await expect(sec.verifyEmail(db, t)).rejects.toThrow();
  });
});

describe("MFA (TOTP)", () => {
  it("vetor RFC 6238 (SHA1, 59 s → 94287082)", () => {
    expect(sec.totp(Buffer.from("12345678901234567890"), 1).endsWith("287082")).toBe(true);
    expect(sec.base32Decode(sec.base32(Buffer.from("hello!")))).toEqual(Buffer.from("hello!"));
  });
  it("ativação, anti-replay, recuperação de uso único, desafio limitado e desativação", async () => {
    const u = await mkUser(db, "Mfa");
    const { secret } = await sec.mfaBegin(db, u.id, u.email);
    const key = sec.base32Decode(secret); const step = Math.floor(Date.now() / 30000);
    await expect(sec.mfaEnable(db, u.id, "000000")).rejects.toThrow();
    const codes = await sec.mfaEnable(db, u.id, sec.totp(key, step));
    expect(codes).toHaveLength(8);
    expect(await sec.mfaEnabled(db, u.id)).toBe(true);
    // replay do mesmo código recusado
    expect(await sec.verifySecondFactor(db, u.id, sec.totp(key, step))).toBe(false);
    expect(await sec.verifySecondFactor(db, u.id, sec.totp(key, step + 1))).toBe(true);
    // recuperação: uso único
    expect(await sec.verifySecondFactor(db, u.id, codes[0]!)).toBe(true);
    expect(await sec.verifySecondFactor(db, u.id, codes[0]!)).toBe(false);
    // desafio de login: 5 tentativas
    const ch = await sec.createMfaChallenge(db, u.id);
    for (let i = 0; i < 5; i++) await expect(sec.completeMfaChallenge(db, ch, "123456")).rejects.toThrow();
    await expect(sec.completeMfaChallenge(db, ch, codes[1]!)).rejects.toThrow(); // já esgotado
    const ch2 = await sec.createMfaChallenge(db, u.id);
    expect(await sec.completeMfaChallenge(db, ch2, codes[1]!)).toBe(u.id);
    await expect(sec.completeMfaChallenge(db, ch2, codes[2]!)).rejects.toThrow(); // desafio consumido
    // desativar exige palavra-passe + segundo fator
    await expect(sec.mfaDisable(db, u.id, "errada-errada-1", codes[2]!)).rejects.toThrow();
    await sec.mfaDisable(db, u.id, "palavra-passe-de-teste-1", codes[2]!);
    expect(await sec.mfaEnabled(db, u.id)).toBe(false);
  });
  it("segredo guardado cifrado", async () => {
    const u = await mkUser(db, "Cif");
    const { secret } = await sec.mfaBegin(db, u.id, u.email);
    const row = await q1<{ secretEnc: string }>(db, "select secret_enc from user_mfa where user_id=$1", [u.id]);
    expect(row!.secretEnc).not.toContain(secret);
  });
});

describe("sessões e eliminação de conta", () => {
  it("lista e revoga só sessões próprias", async () => {
    const a = await mkUser(db, "S1"), b = await mkUser(db, "S2");
    const sa = await auth.createSession(db, a.id, "UA-A"); await auth.createSession(db, a.id, "UA-A2"); await auth.createSession(db, b.id, "UA-B");
    const list = await sec.listSessions(db, a.id, sa.token);
    expect(list).toHaveLength(2); expect(list.filter((s) => s.current)).toHaveLength(1);
    const bSess = (await sec.listSessions(db, b.id))[0]!;
    await sec.revokeSession(db, a.id, bSess.id); // tentativa de revogar sessão alheia
    expect(await sec.listSessions(db, b.id)).toHaveLength(1);
    await sec.revokeSession(db, a.id, list.find((s) => !s.current)!.id);
    expect(await sec.listSessions(db, a.id, sa.token)).toHaveLength(1);
  });
  it("eliminar conta: palavra-passe obrigatória, apaga conteúdo pessoal, anonimiza e impede login", async () => {
    const u = await mkUser(db, "Del");
    await db.query("insert into decks(user_id, name) values ($1,'D')", [u.id]).catch(() => {});
    await expect(sec.deleteAccount(db, u.id, "errada-errada-1")).rejects.toBeInstanceOf(ValidationError);
    await sec.deleteAccount(db, u.id, "palavra-passe-de-teste-1");
    const row = await q1<{ email: string; name: string; disabledAt: Date | null }>(db, "select email, name, disabled_at from users where id=$1", [u.id]);
    expect(row!.email).toMatch(/^removido-/); expect(row!.name).toBe("Utilizador removido"); expect(row!.disabledAt).not.toBeNull();
    expect((await q1<{ n: number }>(db, "select count(*)::int n from decks where user_id=$1", [u.id]))!.n).toBe(0);
    await expect(auth.authenticate(db, u.email, "palavra-passe-de-teste-1")).rejects.toThrow();
  });
});

it("não deixa eliminar o único administrador de uma escola", async () => {
  const { createOrganization } = await import("@/server/services/orgs");
  const adm = await mkUser(db, "Adm");
  await createOrganization(db, adm, "Escola Única");
  await expect(sec.deleteAccount(db, adm.id, "palavra-passe-de-teste-1")).rejects.toMatchObject({ code: "last_admin" });
});
