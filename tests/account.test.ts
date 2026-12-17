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
