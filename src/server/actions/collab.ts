"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "../db/client";
import * as c from "../services/collab";
import * as as from "../services/assignments";
import { q1 } from "../db/util";
import { actorOf, requireUser } from "../session";
import { fd, fdOpt, run } from "./shared";
import { getT } from "../i18n";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { parseLocal } from "@/lib/tz";
import { safeName, validateUpload } from "@/lib/files";
import { putFile } from "../storage";
import { rateLimit } from "../services/security";
import type { FormState } from "@/components/client";

async function ctx() { const user = await requireUser(); return { db: await getDb(), actor: actorOf(user), user }; }
async function base(db: Awaited<ReturnType<typeof getDb>>, subjectId: string) {
  const r = await q1<{ slug: string }>(db, "select o.slug from subjects s join organizations o on o.id=s.org_id where s.id=$1", [subjectId]);
  return r ? `/o/${r.slug}/disciplinas/${subjectId}` : "/app";
}
async function quiet(fn: () => Promise<unknown>) {
  try { await fn(); } catch (e) { if (!(e instanceof NotFoundError || e instanceof ForbiddenError || e instanceof ValidationError)) throw e; }
  revalidatePath("/", "layout");
}

export async function postMessageAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); await c.postMessage(db, actor, fd(f, "subjectId"), fd(f, "body"), fd(f, "kind") === "announcement" ? "announcement" : "message"); });
}
export async function deleteMessageAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.deleteMessage(db, actor, fd(f, "id"))); }
export async function reportMessageAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.reportMessage(db, actor, fd(f, "id"), fd(f, "reason"))); }
export async function lockChatAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.setChatLocked(db, actor, fd(f, "subjectId"), fd(f, "locked") === "1")); }

export async function uploadFileAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const { t } = await getT();
    const subjectId = fd(f, "subjectId");
    await rateLimit(db, `upload:${actor.id}`, 30, 3600);
    await c.listFiles(db, actor, subjectId).then((r) => { if (!r.canUpload) throw new ForbiddenError(); }); // autoriza ANTES de ler o ficheiro
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new ValidationError("file_empty", "file");
    if (file.size > 10 * 1024 * 1024) throw new ValidationError("file_too_large", "file");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const name = safeName(file.name);
    const { mime } = validateUpload(name, bytes);
    const { key, sha256 } = await putFile((await q1<{ orgId: string }>(db, "select org_id from subjects where id=$1", [subjectId]))!.orgId, bytes);
    await c.addFile(db, actor, subjectId, { name, mime, sizeBytes: bytes.length, sha256, storageKey: key });
    return { ok: t("collab.uploaded") };
  });
}
export async function deleteFileAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.deleteFile(db, actor, fd(f, "id"))); }

export async function createDocAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const subjectId = fd(f, "subjectId");
    const id = await c.createDoc(db, actor, subjectId, fd(f, "title"), f.get("studentEdit") === "on");
    redirect(`${await base(db, subjectId)}/documentos/${id}`);
  });
}
export async function saveDocAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const { t } = await getT();
    const r = await c.saveDoc(db, actor, fd(f, "id"), Number(fd(f, "revision")) || 0, fd(f, "body"));
    if (!r.ok) throw new ValidationError("conflict");
    return { ok: t("common.saved") };
  });
}
export async function docOptionsAction(f: FormData) {
  const { db, actor } = await ctx();
  await quiet(() => fd(f, "intent") === "delete" ? c.deleteDoc(db, actor, fd(f, "id")) : c.setDocStudentEdit(db, actor, fd(f, "id"), fd(f, "studentEdit") === "1"));
  if (fd(f, "intent") === "delete") redirect(`${await base(db, fd(f, "subjectId"))}/documentos`);
}

export async function scheduleLessonAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, user } = await ctx();
    const day = fd(f, "date"); const s = parseLocal(day, fd(f, "start"), user.timezone); const e = parseLocal(day, fd(f, "end"), user.timezone);
    if (!s || !e) throw new ValidationError("invalid_date", "date");
    await c.scheduleLesson(db, actor, fd(f, "subjectId"), { title: fd(f, "title"), startsAt: s, endsAt: e, joinUrl: fdOpt(f, "joinUrl") });
  });
}
export async function cancelLessonAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => c.cancelLesson(db, actor, fd(f, "id"))); }

export async function attachSubmissionFileAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const { t } = await getT();
    await rateLimit(db, `upload:${actor.id}`, 30, 3600);
    const aid = fd(f, "assignmentId");
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new ValidationError("file_empty", "file");
    if (file.size > 10 * 1024 * 1024) throw new ValidationError("file_too_large", "file");
    const { assignment, access } = await as.getAssignment(db, actor, aid); // autoriza antes de gravar
    if (!as.isStudent(access)) throw new ForbiddenError();
    const bytes = new Uint8Array(await file.arrayBuffer()); const name = safeName(file.name); const { mime } = validateUpload(name, bytes);
    const { key, sha256 } = await putFile(assignment.orgId, bytes);
    await as.attachFile(db, actor, aid, { name, mime, sizeBytes: bytes.length, sha256, storageKey: key });
    return { ok: t("collab.uploaded") };
  });
}
export async function removeSubmissionFileAction(f: FormData) { const { db, actor } = await ctx(); await quiet(() => as.removeSubmissionFile(db, actor, fd(f, "id"))); }

export async function addAnnotationAction(fileId: string, a: { page: number; x: number; y: number; w: number; h: number; color?: string; note?: string }): Promise<{ id?: string; error?: boolean }> {
  const { db, actor } = await ctx();
  try { return { id: await c.addAnnotation(db, actor, fileId, a) }; } catch (e) { if (e instanceof NotFoundError || e instanceof ForbiddenError || e instanceof ValidationError) return { error: true }; throw e; }
}
export async function deleteAnnotationAction(id: string): Promise<void> {
  const { db, actor } = await ctx(); await quiet(() => c.deleteAnnotation(db, actor, id));
}
