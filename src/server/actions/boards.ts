"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getDb } from "../db/client";
import * as bs from "../services/boards";
import { actorOf, requireUser } from "../session";
import { fd, run } from "./shared";
import { getT } from "../i18n";
import { ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "../errors";
import type { FormState } from "@/components/client";

async function ctx() { const user = await requireUser(); const { t, locale } = await getT(); return { db: await getDb(), actor: actorOf(user), t, locale }; }

/** Para ações chamadas diretamente pelo cliente (sem <form>): devolve sempre um resultado, nunca lança. */
export type Res<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
async function act<T>(fn: (c: Awaited<ReturnType<typeof ctx>>) => Promise<T>): Promise<Res<T>> {
  const c = await ctx();
  try { const data = await fn(c); return { ok: true, data }; }
  catch (e) {
    unstable_rethrow(e);
    if (e instanceof ValidationError) { const k = `err.${e.code}` as never; const m = c.t(k); return { ok: false, error: m !== (k as string) ? m : c.t("err.invalid_input") }; }
    if (e instanceof RateLimitError) return { ok: false, error: c.t("auth.rate_limited") };
    if (e instanceof ForbiddenError || e instanceof NotFoundError) return { ok: false, error: c.t("err.forbidden") };
    console.error("[board.action]", e instanceof Error ? e.message : "erro"); return { ok: false, error: c.t("err.generic") };
  }
}

export async function createBoardAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, locale } = await ctx();
    const id = await bs.createBoard(db, actor, { name: fd(f, "name") || "Quadro", subjectId: fd(f, "subjectId") || null, template: fd(f, "template") || "blank", locale });
    redirect(`/app/quadros/${id}`);
  });
}
export async function importBoardAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx();
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0 || file.size > 1_500_000) throw new ValidationError("invalid_input", "file");
    const id = await bs.importBoardJson(db, actor, await file.text());
    redirect(`/app/quadros/${id}`);
  });
}
async function lib(fn: (c: Awaited<ReturnType<typeof ctx>>) => Promise<unknown>) {
  const c = await ctx();
  try { await fn(c); } catch (e) { unstable_rethrow(e); if (!(e instanceof NotFoundError || e instanceof ForbiddenError || e instanceof ValidationError)) throw e; }
  revalidatePath("/app/quadros");
}
export async function favoriteBoardAction(f: FormData) { await lib((c) => bs.setFavorite(c.db, c.actor, fd(f, "id"), fd(f, "on") === "1")); }
export async function archiveBoardAction(f: FormData) { await lib((c) => bs.archiveBoard(c.db, c.actor, fd(f, "id"), fd(f, "on") === "1")); }
export async function trashBoardAction(f: FormData) { await lib((c) => bs.trashBoard(c.db, c.actor, fd(f, "id"), fd(f, "on") === "1")); }
export async function deleteBoardForeverAction(f: FormData) { await lib((c) => bs.deleteBoardForever(c.db, c.actor, fd(f, "id"))); }
export async function duplicateBoardAction(f: FormData) {
  const c = await ctx(); let id: string | null = null;
  try { id = await bs.duplicateBoard(c.db, c.actor, fd(f, "id")); } catch (e) { unstable_rethrow(e); if (!(e instanceof NotFoundError || e instanceof ForbiddenError)) throw e; }
  if (id) redirect(`/app/quadros/${id}`);
}

/* — Chamadas do editor — */
export const renameBoardCall = async (id: string, name: string) => act((c) => bs.renameBoard(c.db, c.actor, id, name));
export const settingsCall = async (id: string, patch: unknown) => act((c) => bs.setBoardSettings(c.db, c.actor, id, patch));
export const favoriteCall = async (id: string, on: boolean) => act((c) => bs.setFavorite(c.db, c.actor, id, on));
export const membersCall = async (id: string) => act((c) => bs.listMembers(c.db, c.actor, id));
export const addMemberCall = async (id: string, email: string, role: string, days: number) => act((c) => bs.addMember(c.db, c.actor, id, email, role, days));
export const memberRoleCall = async (id: string, userId: string, role: string) => act((c) => bs.setMemberRole(c.db, c.actor, id, userId, role));
export const removeMemberCall = async (id: string, userId: string) => act((c) => bs.removeMember(c.db, c.actor, id, userId));
export const studentAccessCall = async (id: string, level: string) => act((c) => bs.setStudentAccess(c.db, c.actor, id, level));
export const commentsCall = async (id: string) => act((c) => bs.listComments(c.db, c.actor, id));
export const addCommentCall = async (id: string, input: { body: string; x?: number; y?: number; objectId?: string | null; parentId?: string | null }) => act((c) => bs.addComment(c.db, c.actor, id, input));
export const resolveCommentCall = async (id: string, cid: string, on: boolean) => act((c) => bs.resolveComment(c.db, c.actor, id, cid, on));
export const deleteCommentCall = async (id: string, cid: string) => act((c) => bs.deleteComment(c.db, c.actor, id, cid));
export const versionsCall = async (id: string) => act((c) => bs.listVersions(c.db, c.actor, id));
export const createVersionCall = async (id: string, label: string) => act((c) => bs.createVersion(c.db, c.actor, id, label));
export const restoreVersionCall = async (id: string, vid: string) => act((c) => bs.restoreVersion(c.db, c.actor, id, vid));
export const exportJsonCall = async (id: string) => act((c) => bs.exportBoardJson(c.db, c.actor, id));
export const stickyToCardCall = async (id: string, objId: string) => act((c) => bs.stickyToFlashcard(c.db, c.actor, id, objId));
export const stickyToTaskCall = async (id: string, objId: string) => act((c) => bs.stickyToTask(c.db, c.actor, id, objId));
export async function duplicateFromEditorCall(id: string) { return act((c) => bs.duplicateBoard(c.db, c.actor, id)); }
