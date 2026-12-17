import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "./db/client";
import { createSession, destroySession, userFromSession, type User } from "./services/auth";
import type { Actor } from "./authz";
import { ForbiddenError, NotFoundError } from "./errors";

const SECURE = process.env.COOKIE_SECURE === "true";
export const SECURE_COOKIES = SECURE;
export const MFA_COOKIE = SECURE ? "__Host-mfa" : "mfa";
export const SESSION_COOKIE = SECURE ? "__Host-sid" : "sid";

export const getUser = cache(async (): Promise<User | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userFromSession(await getDb(), token);
});

export async function requireUser(): Promise<User> {
  const u = await getUser();
  if (!u) redirect("/entrar");
  return u;
}
export const actorOf = (u: User): Actor => ({ id: u.id, isPlatformAdmin: u.isPlatformAdmin });

export async function startSession(userId: string) {
  const db = await getDb();
  const h = await headers();
  const { token, expiresAt } = await createSession(db, userId, h.get("user-agent") ?? undefined);
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: SECURE, path: "/", expires: expiresAt });
}
export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await destroySession(await getDb(), token);
  jar.delete(SESSION_COOKIE);
}

/** Converte erros de domínio em respostas HTTP corretas nas páginas (404 não revela existência). */
export function handleDomainError(e: unknown): never {
  if (e instanceof NotFoundError || e instanceof ForbiddenError) notFound();
  throw e;
}
export async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { return handleDomainError(e); }
}
