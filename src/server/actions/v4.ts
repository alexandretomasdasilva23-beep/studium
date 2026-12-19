"use server";
import { redirect } from "next/navigation";
import { getDb } from "../db/client";
import * as ac from "../services/academic";
import { actorOf, requireUser } from "../session";
import { fd, run } from "./shared";
import { getT } from "../i18n";
import { ForbiddenError, NotFoundError } from "../errors";
import type { FormState } from "@/components/client";

const ids = (f: FormData) => f.getAll("ids").filter((v): v is string => typeof v === "string");

export async function addCatalogSubjectsAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, t, locale } = await v4ctx();
    const r = await ac.addCatalogSubjects(db, actor, ids(f), locale);
    if (r.added + r.reactivated === 0) return { ok: t("cat.nothingNew") };
    redirect("/app/disciplinas");
  });
}
export async function addSchoolSubjectsAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, t, locale } = await v4ctx();
    const r = await ac.addSchoolSubjects(db, actor, fd(f, "orgId"), { definitionIds: ids(f), locale });
    return { ok: t("gm.offerAdded").replace("{n}", String(r.created)).replace("{s}", String(r.skipped)) };
  });
}
export async function addLocalSchoolSubjectAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, t, locale } = await v4ctx();
    const r = await ac.addSchoolSubjects(db, actor, fd(f, "orgId"), { custom: { name: fd(f, "name"), code: fd(f, "code") }, locale });
    return { ok: t("gm.offerAdded").replace("{n}", String(r.created)).replace("{s}", String(r.skipped)) };
  });
}
export async function provisionRoomsAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, t } = await v4ctx();
    const items = f.getAll("ss").filter((v): v is string => typeof v === "string").map((id) => ({ schoolSubjectId: id, teacherId: fdOptLocal(f, `teacher_${id}`) }));
    const r = await ac.provisionRooms(db, actor, fd(f, "orgId"), fd(f, "classGroupId"), items);
    return { ok: t("gm.roomsCreated").replace("{n}", String(r.created)).replace("{s}", String(r.skipped)) };
  });
}
export async function createJoinCodeAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, t } = await v4ctx();
    const days = Number(fd(f, "days")) || 14, maxUses = Number(fd(f, "maxUses")) || 100;
    const r = await ac.createJoinCode(db, actor, fd(f, "orgId"), fd(f, "classGroupId"), { days, maxUses });
    return { ok: t("code.created").replace("{code}", r.code).replace("{date}", r.expiresAt.toLocaleDateString(t("locale.tag"))) };
  });
}
export async function revokeJoinCodeAction(f: FormData) {
  const { db, actor } = await v4ctx();
  try { await ac.revokeJoinCode(db, actor, fd(f, "orgId"), fd(f, "id")); } catch (e) { if (!(e instanceof NotFoundError || e instanceof ForbiddenError)) throw e; }
  const { revalidatePath } = await import("next/cache"); revalidatePath("/", "layout");
}
export async function redeemJoinCodeAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await v4ctx();
    const r = await ac.redeemJoinCode(db, actor, fd(f, "code"));
    redirect(`/o/${r.orgSlug}/disciplinas`);
  });
}
const fdOptLocal = (f: FormData, k: string) => { const v = fd(f, k).trim(); return v === "" ? null : v; };
async function v4ctx() { const { t, locale } = await getT(); const user = await requireUser(); return { db: await getDb(), actor: actorOf(user), t, locale }; }
