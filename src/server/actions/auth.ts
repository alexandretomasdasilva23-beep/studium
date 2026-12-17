"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getDb } from "../db/client";
import * as auth from "../services/auth";
import * as orgs from "../services/orgs";
import { actorOf, endSession, requireUser, startSession } from "../session";
import { fd, run } from "./shared";
import { getT } from "../i18n";
import type { FormState } from "@/components/client";

function safeNext(n: string): string { return n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n : "/app"; }

export async function loginAction(_: FormState, f: FormData): Promise<FormState> {
  const next = safeNext(fd(f, "next") || "/app");
  const r = await run(async () => {
    const db = await getDb();
    const u = await auth.authenticate(db, fd(f, "email"), fd(f, "password"));
    await startSession(u.id);
  });
  if (r?.error) return r;
  redirect(next);
}

export async function registerAction(_: FormState, f: FormData): Promise<FormState> {
  const next = safeNext(fd(f, "next") || "/app");
  const r = await run(async () => {
    const db = await getDb();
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
