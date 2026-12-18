"use server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { getDb } from "../db/client";
import * as auth from "../services/auth";
import * as orgs from "../services/orgs";
import * as sec from "../services/security";
import { SECURE_COOKIES, MFA_COOKIE } from "../session";
import { actorOf, endSession, requireUser, startSession } from "../session";
import { fd, run } from "./shared";
import { getT } from "../i18n";
import type { FormState } from "@/components/client";

async function ipKey() { const h = await headers(); const xf = h.get("x-forwarded-for"); return (xf ? xf.split(",").pop()!.trim() : "na").slice(0, 64); }
function safeNext(n: string): string { return n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n : "/app"; }

/** Destino após login: o pedido explícito manda; senão, o último espaço usado — só se o utilizador ainda for membro (validado no servidor). */
async function landingFor(userId: string | null, rawNext: string): Promise<string> {
  if (rawNext && rawNext !== "/app") return safeNext(rawNext);
  const slug = (await cookies()).get("space")?.value;
  if (!userId || !slug || slug === "personal" || !/^[a-z0-9-]{2,80}$/.test(slug)) return "/app";
  const db = await getDb();
  const m = await db.query<{ role: string }>("select m.role from memberships m join organizations o on o.id=m.org_id where o.slug=$1 and m.user_id=$2 and m.status='active'", [slug, userId]);
  return m[0] ? (m[0].role === "guardian" ? `/o/${slug}/familia` : `/o/${slug}`) : "/app";
}

export async function loginAction(_: FormState, f: FormData): Promise<FormState> {
  const rawNext = fd(f, "next");
  let next = safeNext(rawNext || "/app");
  let mfa = false;
  const r = await run(async () => {
    const db = await getDb();
    const u = await auth.authenticate(db, fd(f, "email"), fd(f, "password"));
    next = await landingFor(u.id, rawNext);
    if (await sec.mfaEnabled(db, u.id)) {
      const token = await sec.createMfaChallenge(db, u.id);
      (await cookies()).set(MFA_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: SECURE_COOKIES, path: "/", maxAge: 300 });
      mfa = true; return;
    }
    await startSession(u.id);
  });
  if (r?.error) return r;
  if (mfa) redirect(`/entrar/verificar?next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function registerAction(_: FormState, f: FormData): Promise<FormState> {
  const next = safeNext(fd(f, "next") || "/app");
  const r = await run(async () => {
    const db = await getDb();
    await sec.rateLimit(db, `register:${await ipKey()}`, 10, 3600);
    const { locale } = await getT();
    const u = await auth.register(db, { email: fd(f, "email"), name: fd(f, "name"), password: fd(f, "password"), locale, timezone: fd(f, "timezone") || "Europe/Lisbon" });
    await startSession(u.id);
  });
  if (r?.error) return r;
  redirect(next);
}

export async function logoutAction() {
  await endSession();
  redirect("/");
}

export async function acceptInviteAction(token: string): Promise<void> {
  const user = await requireUser();
  const db = await getDb();
  const r = await orgs.acceptInvitation(db, actorOf(user), user.email, token).catch(() => null);
  if (!r) redirect(`/convite/${encodeURIComponent(token)}?erro=1`);
  redirect(`/o/${r.orgSlug}`);
}

export async function setLocaleCookie(locale: string) {
  (await cookies()).set("locale", locale === "en" ? "en" : "pt-PT", { path: "/", maxAge: 31536000, sameSite: "lax" });
}

export async function verifyMfaAction(_: FormState, f: FormData): Promise<FormState> {
  const next = safeNext(fd(f, "next") || "/app");
  const r = await run(async () => {
    const db = await getDb(); const jar = await cookies();
    const token = jar.get(MFA_COOKIE)?.value; if (!token) throw new (await import("../errors")).ValidationError("mfa_expired");
    const uid = await sec.completeMfaChallenge(db, token, fd(f, "code"));
    jar.delete(MFA_COOKIE);
    await startSession(uid);
  });
  if (r?.error) return r;
  redirect(next);
}
export async function requestResetAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const db = await getDb(); const { t } = await getT();
    await sec.requestPasswordReset(db, fd(f, "email"), await ipKey());
    return { ok: t("recover.sent") };
  });
}
export async function resetPasswordAction(_: FormState, f: FormData): Promise<FormState> {
  const r = await run(async () => { await sec.resetPassword(await getDb(), fd(f, "token"), fd(f, "password")); });
  if (r?.error) return r;
  redirect("/entrar?alterada=1");
}
export async function verifyEmailAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => { const { t } = await getT(); await sec.verifyEmail(await getDb(), fd(f, "token")); return { ok: t("recover.verified") }; });
}
export async function resendVerificationAction(_: FormState): Promise<FormState> {
  return run(async () => { const user = await requireUser(); const { t } = await getT(); await sec.requestEmailVerification(await getDb(), user.id); return { ok: t("recover.verifySent") }; });
}
export async function mfaBeginAction(_: FormState): Promise<FormState> {
  return run(async () => { const user = await requireUser(); const { t } = await getT(); const r = await sec.mfaBegin(await getDb(), user.id, user.email); const QR = (await import("qrcode")).default; const qr = await QR.toString(r.uri, { type: "svg", margin: 1, width: 192 }); return { ok: t("mfa.started"), data: { link: r.secret, label: t("mfa.secret"), qr } }; });
}
export async function mfaEnableAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => { const user = await requireUser(); const { t } = await getT(); const codes = await sec.mfaEnable(await getDb(), user.id, fd(f, "code")); return { ok: t("mfa.enabled"), data: { link: codes.join("   "), label: t("mfa.recoveryOnce") } }; });
}
export async function mfaDisableAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => { const user = await requireUser(); const { t } = await getT(); await sec.mfaDisable(await getDb(), user.id, fd(f, "password"), fd(f, "code")); return { ok: t("mfa.disabled") }; });
}

export async function revokeSessionAction(f: FormData) {
  const user = await requireUser(); await sec.revokeSession(await getDb(), user.id, fd(f, "id"));
  const { revalidatePath } = await import("next/cache"); revalidatePath("/app/definicoes");
}
export async function deleteAccountAction(_: FormState, f: FormData): Promise<FormState> {
  const r = await run(async () => { const user = await requireUser(); await sec.deleteAccount(await getDb(), user.id, fd(f, "password"), fd(f, "code")); });
  if (r?.error) return r;
  await endSession(); redirect("/?conta=eliminada");
}

/** Muda o idioma: cookie para visitantes; se houver sessão, grava também a preferência da conta. */
export async function setLocaleAction(f: FormData) {
  const locale = fd(f, "locale") === "en" ? "en" : "pt-PT";
  const next = safeNext(fd(f, "next") || "/");
  await setLocaleCookie(locale);
  const user = await import("../session").then((m) => m.getUser());
  if (user) await (await getDb()).query("update users set locale=$1 where id=$2", [locale, user.id]);
  redirect(next === "/app" && !fd(f, "next") ? "/" : next);
}
