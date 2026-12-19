"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "../db/client";
import * as c from "../services/content";
import { actorOf, requireUser } from "../session";
import { fd, fdOpt, run } from "./shared";
import { getT } from "../i18n";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { parseLocal } from "@/lib/tz";
import type { FormState } from "@/components/client";

async function ctx() { const user = await requireUser(); return { db: await getDb(), actor: actorOf(user), user }; }
/** Ações de um clique (sem mensagem): erros de domínio são engolidos de forma segura, o resto sobe. */
async function quiet(fn: () => Promise<unknown>) {
  try { await fn(); } catch (e) { if (!(e instanceof NotFoundError || e instanceof ForbiddenError || e instanceof ValidationError)) throw e; }
  revalidatePath("/", "layout");
}
const kindOf = (f: FormData) => (fd(f, "type") === "lesson" ? "lesson" : "module") as "lesson" | "module";
const lessonInput = (f: FormData) => ({
  title: fd(f, "title"), kind: fd(f, "kind") || "text", body: fd(f, "body"), url: fdOpt(f, "url"), refId: fdOpt(f, "refId"),
  estMinutes: fdOpt(f, "estMinutes"), required: fd(f, "required") !== "0", completion: fd(f, "completion") === "none" ? "none" : "manual",
});
const nodeInput = (f: FormData) => ({ title: fd(f, "title"), kind: fd(f, "kind") || "unit", description: fd(f, "description"), objectives: fd(f, "objectives"), estMinutes: fdOpt(f, "estMinutes") });

export async function createNodeAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await c.createNode(db, actor, fd(f, "subjectId"), fdOpt(f, "parentId"), nodeInput(f)); });
}
export async function updateNodeAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await c.updateNode(db, actor, fd(f, "id"), nodeInput(f)); });
}
export async function addLessonAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await c.addLesson(db, actor, fd(f, "moduleId"), lessonInput(f)); });
}
export async function updateLessonAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await c.updateLesson(db, actor, fd(f, "id"), lessonInput(f)); });
}
/** Rascunho / publicado / agendado (data e hora no fuso do utilizador). */
export async function setVisibilityAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, user } = await ctx();
    const mode = fd(f, "mode") as "draft" | "published" | "scheduled";
    let at: Date | null = null;
    if (mode === "scheduled") { at = parseLocal(fd(f, "date"), fd(f, "time") || "08:00", user.timezone); if (!at) throw new ValidationError("invalid_date", "publishAt"); }
    await c.setVisibility(db, actor, kindOf(f), fd(f, "id"), mode, at);
  });
}
export async function quickVisibilityAction(f: FormData) {
  const { db, actor } = await ctx(); const m = fd(f, "mode");
  await quiet(() => c.setVisibility(db, actor, kindOf(f), fd(f, "id"), m === "published" ? "published" : "draft"));
}
export async function archiveAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.setArchived(db, actor, kindOf(f), fd(f, "id"), fd(f, "archive") === "1")); }
export async function moveItemAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.moveItem(db, actor, kindOf(f), fd(f, "id"), fd(f, "dir") === "up" ? "up" : "down")); }
export async function duplicateNodeAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.duplicateNode(db, actor, fd(f, "id"))); }
export async function moveNodeToAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await c.moveNodeTo(db, actor, fd(f, "id"), fdOpt(f, "parentId")); });
}
export async function setLessonDoneAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.setLessonDone(db, actor, fd(f, "id"), fd(f, "done") === "1")); }
export async function saveTemplateAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const r = await c.saveTemplate(db, actor, fd(f, "id"), fd(f, "name")); const { t } = await getT(); return { ok: r.skipped ? t("ct.templateSavedSkipped", { n: r.skipped }) : t("ct.templateSaved") }; });
}
export async function applyTemplateAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await c.applyTemplate(db, actor, fd(f, "subjectId"), fd(f, "templateId"), fdOpt(f, "parentId")); });
}
export async function deleteTemplateAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.deleteTemplate(db, actor, fd(f, "id"))); }
