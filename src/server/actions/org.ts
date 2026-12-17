"use server";
import { redirect } from "next/navigation";
import { getDb } from "../db/client";
import * as orgs from "../services/orgs";
import * as learn from "../services/learning";
import { actorOf, requireUser } from "../session";
import { fd, fdOpt, run } from "./shared";
import { getT } from "../i18n";
import { ForbiddenError, NotFoundError } from "../errors";
import type { FormState } from "@/components/client";

async function ctx() { const user = await requireUser(); return { db: await getDb(), actor: actorOf(user), user }; }
const origin = async () => { const { headers } = await import("next/headers"); const h = await headers(); return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`; };

export async function createOrgAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const o = await orgs.createOrganization(db, actor, fd(f, "name")); redirect(`/o/${o.slug}/gestao`); });
}
export async function createClassAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await orgs.createClassGroup(db, actor, fd(f, "orgId"), { name: fd(f, "name"), schoolYear: fd(f, "schoolYear") }); });
}
export async function createInviteAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const { t } = await getT();
    const { token } = await orgs.createInvitation(db, actor, fd(f, "orgId"), { email: fd(f, "email"), role: fd(f, "role"), classGroupId: fdOpt(f, "classGroupId") });
    return { ok: t("org.inviteCreated"), data: { link: `${await origin()}/convite/${token}`, label: t("org.inviteLink") } };
  });
}
export async function revokeInviteAction(f: FormData) {
  const { db, actor } = await ctx();
  await orgs.revokeInvitation(db, actor, fd(f, "orgId"), fd(f, "id")).catch((e) => { if (!(e instanceof NotFoundError || e instanceof ForbiddenError)) throw e; });
  const { revalidatePath } = await import("next/cache"); revalidatePath("/", "layout");
}
export async function assignClassAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await orgs.assignToClassGroup(db, actor, fd(f, "orgId"), fd(f, "classGroupId"), fd(f, "userId"), fd(f, "role") === "teacher" ? "teacher" : "student"); });
}
export async function changeRoleAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await orgs.changeMemberRole(db, actor, fd(f, "orgId"), fd(f, "userId"), fd(f, "role")); });
}
export async function createOrgSubjectAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx();
    const s = await learn.createOrgSubject(db, actor, fd(f, "orgId"), { name: fd(f, "name"), description: fd(f, "description"), color: fd(f, "color") || "blue", classGroupId: fd(f, "classGroupId"), teacherId: fdOpt(f, "teacherId") });
    redirect(`/o/${fd(f, "slug")}/disciplinas/${s.id}`);
  });
}
