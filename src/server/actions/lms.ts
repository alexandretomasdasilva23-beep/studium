"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "../db/client";
import * as as from "../services/assignments";
import * as qz from "../services/quizzes";
import * as nt from "../services/notifications";
import * as orgs from "../services/orgs";
import * as gd from "../services/guardians";
import { q1 } from "../db/util";
import { actorOf, requireUser } from "../session";
import { fd, fdOpt, run } from "./shared";
import { getT } from "../i18n";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { parseLocal } from "@/lib/tz";
import type { FormState } from "@/components/client";

async function ctx() { const user = await requireUser(); return { db: await getDb(), actor: actorOf(user), user }; }
const when = (f: FormData, k: string, tz: string, req = false) => {
  const d = fd(f, `${k}Date`), t = fd(f, `${k}Time`) || "23:59";
  if (!d) { if (req) throw new ValidationError("invalid_date", k); return null; }
  const r = parseLocal(d, t, tz); if (!r) throw new ValidationError("invalid_date", k); return r;
};
async function base(db: Awaited<ReturnType<typeof getDb>>, subjectId: string) {
  const r = await q1<{ slug: string }>(db, "select o.slug from subjects s join organizations o on o.id=s.org_id where s.id=$1", [subjectId]);
  return r ? `/o/${r.slug}/disciplinas/${subjectId}` : "/app";
}
const num = (s: string, d: number) => { const n = Number(s.replace(",", ".")); return s.trim() === "" || Number.isNaN(n) ? d : n; };

export async function createAssignmentAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, user } = await ctx(); const subjectId = fd(f, "subjectId");
    const rubric = fd(f, "rubric").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [name, pts] = l.split(";"); return { name: (name ?? "").trim(), max: num(pts ?? "", NaN) }; });
    const id = await as.createAssignment(db, actor, subjectId, { title: fd(f, "title"), instructions: fd(f, "instructions"), opensAt: when(f, "opens", user.timezone), dueAt: when(f, "due", user.timezone, true)!, allowLate: f.get("allowLate") === "on", groupMode: f.get("groupMode") === "on", maxPoints: num(fd(f, "maxPoints"), 20), weight: num(fd(f, "weight"), 1), rubric });
    redirect(`${await base(db, subjectId)}/trabalhos/${id}`);
  });
}
export async function publishAssignmentAction(f: FormData) {
  const { db, actor } = await ctx();
  try { await as.setAssignmentPublished(db, actor, fd(f, "id"), fd(f, "publish") === "1"); } catch (e) { if (!(e instanceof NotFoundError || e instanceof ForbiddenError)) throw e; }
  revalidatePath("/", "layout");
}
export async function submitAssignmentAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const { t } = await getT();
    await as.submit(db, actor, fd(f, "assignmentId"), { body: fd(f, "body"), link: fdOpt(f, "link") });
    return { ok: t("lms.status.submitted") };
  });
}
export async function gradeSubmissionAction(_: FormState, f: FormData) {
  const intent = fd(f, "intent");
  const { db, actor } = await ctx(); const { t } = await getT();
  if (intent === "reopen") return run(async () => { await as.reopenSubmission(db, actor, fd(f, "submissionId")); return { ok: t("settings.saved") }; });
  return run(async () => {
    const scores: Record<string, number> = {};
    for (const [k, v] of f.entries()) if (k.startsWith("rub_") && typeof v === "string" && v.trim() !== "") scores[k.slice(4)] = num(v, NaN);
    const pointsRaw = fd(f, "points");
    await as.gradeSubmission(db, actor, fd(f, "submissionId"), { points: pointsRaw.trim() === "" ? null : num(pointsRaw, NaN), rubricScores: scores, feedback: fd(f, "feedback"), release: intent === "release" });
    return { ok: t("settings.saved") };
  });
}

export async function createQuizAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor, user } = await ctx(); const subjectId = fd(f, "subjectId");
    const dur = fd(f, "duration").trim();
    const id = await qz.createQuiz(db, actor, subjectId, { title: fd(f, "title"), instructions: fd(f, "instructions"), opensAt: when(f, "opens", user.timezone), closesAt: when(f, "closes", user.timezone), durationMin: dur ? num(dur, NaN) : null, maxAttempts: num(fd(f, "attempts"), 1), shuffle: f.get("shuffle") === "on", weight: num(fd(f, "weight"), 1) });
    redirect(`${await base(db, subjectId)}/testes/${id}`);
  });
}
export async function addQuestionAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const kind = fd(f, "kind") as "mcq" | "tf" | "open"; const c = fd(f, "correct").trim().toLowerCase();
    const options = fd(f, "options").split("\n").map((x) => x.trim()).filter(Boolean);
    const correct = kind === "mcq" ? (c === "" ? undefined : Number(c) - 1) : kind === "tf" ? (["v", "t", "true", "verdadeiro"].includes(c) ? true : ["f", "false", "falso"].includes(c) ? false : undefined) : null;
    await qz.addQuestion(db, actor, fd(f, "quizId"), { kind, prompt: fd(f, "prompt"), options, correct: correct as number | boolean | null | undefined, points: num(fd(f, "points"), 1) });
  });
}
export async function deleteQuestionAction(f: FormData) {
  const { db, actor } = await ctx(); await qz.deleteQuestion(db, actor, fd(f, "id")).catch(() => {}); revalidatePath("/", "layout");
}
export async function publishQuizAction(f: FormData) {
  const { db, actor } = await ctx(); await qz.setQuizPublished(db, actor, fd(f, "id"), fd(f, "publish") === "1").catch(() => {}); revalidatePath("/", "layout");
}
export async function accommodationAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const { t } = await getT(); await qz.setAccommodation(db, actor, fd(f, "quizId"), fd(f, "studentId"), num(fd(f, "extra"), 0)); return { ok: t("settings.saved") }; });
}
export async function gradeAttemptAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const { t } = await getT(); const manual: Record<string, number> = {};
    for (const [k, v] of f.entries()) if (k.startsWith("q_") && typeof v === "string" && v.trim() !== "") manual[k.slice(2)] = num(v, NaN);
    await qz.gradeAttempt(db, actor, fd(f, "attemptId"), { manualScores: manual, feedback: fd(f, "feedback"), release: fd(f, "intent") === "release" });
    return { ok: t("settings.saved") };
  });
}
export async function startAttemptAction(f: FormData) {
  const { db, actor } = await ctx(); const quizId = fd(f, "quizId");
  await qz.startAttempt(db, actor, quizId).catch(() => {});
  revalidatePath("/", "layout");
}
export async function saveAnswersAction(attemptId: string, answers: Record<string, unknown>): Promise<{ ok: boolean; expired?: boolean }> {
  const { db, actor } = await ctx();
  try { await qz.saveAnswers(db, actor, attemptId, answers); return { ok: true }; } catch (e) { return { ok: false, expired: e instanceof ValidationError && e.code === "attempt_expired" }; }
}
export async function submitAttemptAction(attemptId: string, answers: Record<string, unknown>): Promise<{ ok: boolean }> {
  const { db, actor } = await ctx();
  try { await qz.submitAttempt(db, actor, attemptId, answers); revalidatePath("/", "layout"); return { ok: true }; } catch { return { ok: false }; }
}

export async function markNotificationsAction(f: FormData) {
  const { db, actor } = await ctx(); await nt.markRead(db, actor, fd(f, "id") || "all").catch(() => {}); revalidatePath("/", "layout");
}
export async function importInvitesAction(_: FormState, f: FormData) {
  return run(async () => {
    const { db, actor } = await ctx(); const { t } = await getT(); const file = f.get("file");
    const text = file instanceof File && file.size > 0 ? (file.size > 100_000 ? "" : await file.text()) : fd(f, "csv");
    const r = await orgs.importInvitations(db, actor, fd(f, "orgId"), text);
    const { headers } = await import("next/headers"); const h = await headers(); const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
    return { ok: t("lms.importResult", { n: r.created.length, e: r.errors.length }), data: r.created.length ? { link: r.created.map((c) => `${c.email},${origin}/convite/${c.token}`).join("\n"), label: t("lms.importLinks") } : undefined };
  });
}

export async function setGroupsAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const { t } = await getT(); await as.setGroups(db, actor, fd(f, "assignmentId"), fd(f, "groups")); return { ok: t("common.saved") }; });
}
export async function saveToBankAction(f: FormData) {
  const { db, actor } = await ctx(); await qz.saveToBank(db, actor, fd(f, "id"), fd(f, "tag")).catch(() => {}); revalidatePath("/", "layout");
}
export async function importBankAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const { t } = await getT(); const n = await qz.importFromBank(db, actor, fd(f, "quizId"), f.getAll("bank").map(String)); return { ok: t("bank.imported", { n }) }; });
}
export async function deleteBankAction(f: FormData) {
  const { db, actor } = await ctx(); await qz.deleteFromBank(db, actor, fd(f, "id")).catch(() => {}); revalidatePath("/", "layout");
}
export async function setGradeScaleAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const { t } = await getT(); await orgs.setGradeScale(db, actor, fd(f, "orgId"), Number(fd(f, "scale"))); return { ok: t("common.saved") }; });
}

export async function linkGuardianAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const { t } = await getT(); await gd.linkGuardian(db, actor, fd(f, "orgId"), fd(f, "guardianId"), fd(f, "studentId")); return { ok: t("common.saved") }; });
}
export async function unlinkGuardianAction(f: FormData) {
  const { db, actor } = await ctx(); await gd.unlinkGuardian(db, actor, fd(f, "orgId"), fd(f, "guardianId"), fd(f, "studentId")).catch(() => {}); revalidatePath("/", "layout");
}

export async function createPeriodAction(_: FormState, f: FormData) {
  return run(async () => { const { db, actor } = await ctx(); const { t } = await getT(); await orgs.createPeriod(db, actor, fd(f, "orgId"), { name: fd(f, "name"), startsOn: fd(f, "startsOn"), endsOn: fd(f, "endsOn") }); revalidatePath("/", "layout"); return { ok: t("common.saved") }; });
}
export async function deletePeriodAction(f: FormData) {
  const { db, actor } = await ctx(); await orgs.deletePeriod(db, actor, fd(f, "orgId"), fd(f, "id")).catch(() => {}); revalidatePath("/", "layout");
}
