"use server";
import { redirect } from "next/navigation";
import { getDb } from "../db/client";
import * as learn from "../services/learning";
import * as study from "../services/study";
import * as cal from "../services/calendar";
import * as auth from "../services/auth";
import { actorOf, endSession, requireUser } from "../session";
import { fd, fdOpt, run } from "./shared";
import { getT } from "../i18n";
import { ForbiddenError, NotFoundError } from "../errors";
import type { FormState } from "@/components/client";

async function ctx() { const user = await requireUser(); return { db: await getDb(), actor: actorOf(user), user }; }

// ---- Disciplinas
export async function createPersonalSubjectAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const s = await learn.createPersonalSubject(db, actor, { name: fd(f, "name"), description: fd(f, "description"), color: fd(f, "color") || "teal" }); redirect(`/app/disciplinas/${s.id}`); });
}
export async function createModuleAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await learn.createModule(db, actor, fd(f, "subjectId"), fd(f, "title")); });
}
export async function createLessonAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await learn.createLesson(db, actor, fd(f, "moduleId"), { title: fd(f, "title"), kind: fd(f, "kind") || "text", body: fd(f, "body"), url: fdOpt(f, "url") }); });
}
export async function setPublicationAction(f: FormData) {
  const { db, actor } = await ctx();
  try { await learn.setPublication(db, actor, fd(f, "kind") === "module" ? "module" : "lesson", fd(f, "id"), fd(f, "publish") === "1"); } catch (e) { if (!(e instanceof NotFoundError || e instanceof ForbiddenError)) throw e; }
  const { revalidatePath } = await import("next/cache"); revalidatePath("/", "layout");
}

// ---- Estúdio
export async function createDocumentAction(f: FormData) {
  const { db, actor } = await ctx();
  const subjectId = fdOpt(f, "subjectId");
  const d = await learn.createDocument(db, actor, { title: "", content: "", subjectId }).catch(() => null);
  redirect(d ? `/app/estudio/${d.id}` : "/app/estudio");
}
export async function createFromTemplateAction(f: FormData) {
  const { db, actor } = await ctx(); const { locale } = await getT();
  const { templateById, TEACHER_TEMPLATES } = await import("@/lib/templates");
  const tpl = templateById(fd(f, "template")) ?? TEACHER_TEMPLATES.find((x) => x.id === fd(f, "template"));
  if (!tpl) redirect("/app/estudio");
  const l = locale === "en" ? "en" : "pt";
  const d = await learn.createDocument(db, actor, { title: tpl.name[l], content: tpl.body[l], subjectId: fdOpt(f, "subjectId") }).catch(() => null);
  redirect(d ? `/app/estudio/${d.id}` : "/app/estudio");
}
type SaveResult = { ok: true; revision: number; at: string } | { ok: false; conflict?: boolean; error?: string };
export async function saveDocumentAction(id: string, title: string, content: string, baseRevision: number): Promise<SaveResult> {
  const { db, actor } = await ctx();
  try {
    const r = await learn.saveDocument(db, actor, id, { title, content, baseRevision });
    if ("conflict" in r) return { ok: false, conflict: true };
    return { ok: true, revision: r.revision, at: r.updatedAt.toISOString() };
  } catch (e) { console.error("[save]", e instanceof Error ? e.message : "erro"); return { ok: false, error: "error" }; }
}
export async function trashDocumentAction(f: FormData) {
  const { db, actor } = await ctx();
  await learn.trashDocument(db, actor, fd(f, "id"), fd(f, "trash") === "1").catch(() => {});
  redirect("/app/estudio");
}
export async function favoriteDocumentAction(f: FormData) {
  const { db, actor } = await ctx(); await learn.toggleFavorite(db, actor, fd(f, "id")).catch(() => {});
  const { revalidatePath } = await import("next/cache"); revalidatePath("/", "layout");
}
export async function restoreVersionAction(f: FormData) {
  const { db, actor } = await ctx(); const id = fd(f, "id");
  await learn.restoreVersion(db, actor, id, fd(f, "versionId")).catch(() => {});
  redirect(`/app/estudio/${id}`);
}
export async function setDocumentSubjectAction(f: FormData) {
  const { db, actor } = await ctx(); const id = fd(f, "id");
  const d = await learn.getDocument(db, actor, id).catch(() => null);
  if (d) await learn.saveDocument(db, actor, id, { title: d.title, content: d.content, baseRevision: d.revision, subjectId: fdOpt(f, "subjectId") }).catch(() => {});
  redirect(`/app/estudio/${id}`);
}

/** Cria um cartão a partir de uma seleção numa nota (baralho existente ou novo). */
export async function cardFromSelectionAction(input: { documentId: string; deckId: string | null; newDeckTitle: string; front: string; back: string; kind: "basic" | "cloze" }): Promise<{ ok: boolean; error?: string; deckId?: string }> {
  const { db, actor } = await ctx();
  const { t } = await getT();
  try {
    const doc = await learn.getDocument(db, actor, input.documentId);
    let deckId = input.deckId;
    if (!deckId) deckId = await study.createDeck(db, actor, { title: input.newDeckTitle.trim() || doc.title || t("studio.untitled"), subjectId: doc.subjectId });
    await study.addCard(db, actor, deckId, { front: input.front, back: input.back, kind: input.kind, sourceDocumentId: doc.id });
    return { ok: true, deckId };
  } catch (e) {
    if (e instanceof Error && "code" in e && (e as { code: string }).code === "cloze_needs_gap") return { ok: false, error: t("err.cloze_needs_gap") };
    return { ok: false, error: t("err.invalid_input") };
  }
}

// ---- Estudar
export async function createDeckAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const id = await study.createDeck(db, actor, { title: fd(f, "title"), subjectId: fdOpt(f, "subjectId") }); redirect(`/app/estudar/${id}`); });
}
export async function addCardAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await study.addCard(db, actor, fd(f, "deckId"), { front: fd(f, "front"), back: fd(f, "back"), kind: fd(f, "kind") || "basic" }); });
}
export async function deleteCardAction(f: FormData) {
  const { db, actor } = await ctx(); await study.deleteCard(db, actor, fd(f, "id"));
  const { revalidatePath } = await import("next/cache"); revalidatePath("/", "layout");
}
export async function deleteDeckAction(f: FormData) {
  const { db, actor } = await ctx(); await study.deleteDeck(db, actor, fd(f, "id")).catch(() => {}); redirect("/app/estudar");
}
export async function importCsvAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const { t } = await getT();
    const file = f.get("file");
    const text = file instanceof File && file.size > 0 ? (file.size > 500_000 ? "" : await file.text()) : fd(f, "csv");
    const r = await study.importCsv(db, actor, fd(f, "deckId"), text);
    return { ok: t("study.imported", { n: r.imported }) + (r.errors.length ? " " + t("study.importErrors", { n: r.errors.length }) : "") };
  });
}
export async function reviewCardAction(cardId: string, rating: number): Promise<{ ok: boolean }> {
  const { db, actor } = await ctx();
  try { await study.reviewCard(db, actor, cardId, rating); return { ok: true }; } catch { return { ok: false }; }
}
export async function startFocusAction(input: { subjectId: string | null; goal: string; minutes: number }): Promise<{ id?: string }> {
  const { db, actor } = await ctx();
  try { return { id: await study.startStudySession(db, actor, { subjectId: input.subjectId, goal: input.goal, plannedMinutes: input.minutes }) }; } catch { return {}; }
}
export async function finishFocusAction(id: string, minutes: number): Promise<{ ok: boolean }> {
  const { db, actor } = await ctx();
  try { await study.finishStudySession(db, actor, id, minutes); return { ok: true }; } catch { return { ok: false }; }
}

// ---- Agenda
export async function createEventAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, user } = await ctx();
    const input = { title: fd(f, "title"), kind: fd(f, "kind"), description: fd(f, "description"), date: fd(f, "date"), startTime: fd(f, "startTime"), endTime: fd(f, "endTime"), timezone: fd(f, "timezone") || user.timezone, weeklyUntil: fd(f, "repeat") === "weekly" ? fdOpt(f, "weeklyUntil") : null, subjectId: fdOpt(f, "subjectId"), classGroupId: fdOpt(f, "classGroupId") };
    const orgId = fdOpt(f, "orgId");
    if (orgId) await cal.createOrgEvent(db, actor, orgId, input); else await cal.createPersonalEvent(db, actor, input);
  });
}
export async function eventOpAction(f: FormData) {
  const { db, actor } = await ctx();
  const id = fd(f, "id"), op = fd(f, "op");
  try {
    if (op === "delete") await cal.deleteEvent(db, actor, id);
    else if (op === "cancel") await cal.cancelEvent(db, actor, id);
    else if (op === "skip") await cal.skipOccurrence(db, actor, id, fd(f, "date"));
  } catch (e) { if (!(e instanceof NotFoundError || e instanceof ForbiddenError)) throw e; }
  const { revalidatePath } = await import("next/cache"); revalidatePath("/", "layout");
}

// ---- Definições
export async function updateProfileAction(_: FormState, f: FormData) {
  return run(async () => { const { db, user } = await ctx(); const { t } = await getT();
    await auth.updatePreferences(db, user.id, { name: fd(f, "name"), locale: fd(f, "locale"), theme: fd(f, "theme"), timezone: fd(f, "timezone") });
    return { ok: t("settings.saved") }; });
}
export async function changePasswordAction(_: FormState, f: FormData) {
  const r = await run(async () => { const { db, user } = await ctx(); await auth.changePassword(db, user.id, fd(f, "current"), fd(f, "next")); });
  if (r?.error) return r;
  redirect("/entrar?alterada=1");
}
export async function logoutAllAction() {
  const { db, user } = await ctx(); await auth.destroyAllSessions(db, user.id); await endSession(); redirect("/entrar");
}
