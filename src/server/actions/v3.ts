"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "../db/client";
import * as tk from "../services/tasks";
import { actorOf, requireUser } from "../session";
import { fd, fdOpt } from "./shared";
import { ForbiddenError, NotFoundError, ValidationError } from "../errors";

async function ctx() { const user = await requireUser(); return { db: await getDb(), actor: actorOf(user), user }; }
const soft = async (fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { if (!(e instanceof NotFoundError || e instanceof ForbiddenError || e instanceof ValidationError)) throw e; } revalidatePath("/app", "layout"); };

export async function addTaskAction(f: FormData) {
  const { db, actor } = await ctx();
  await soft(() => tk.createTask(db, actor, { title: fd(f, "title"), dueOn: fdOpt(f, "dueOn"), priority: fd(f, "priority") || 2, estMinutes: fdOpt(f, "estMinutes"), subjectId: fdOpt(f, "subjectId"), notes: fd(f, "notes") }));
}
export async function toggleTaskAction(f: FormData) { const { db, actor } = await ctx(); await soft(() => tk.setTaskDone(db, actor, fd(f, "id"), fd(f, "done") === "1")); }
export async function rescheduleTaskAction(f: FormData) { const { db, actor } = await ctx(); await soft(() => tk.rescheduleTask(db, actor, fd(f, "id"), fdOpt(f, "dueOn") ?? null)); }
export async function deleteTaskAction(f: FormData) { const { db, actor } = await ctx(); await soft(() => tk.deleteTask(db, actor, fd(f, "id"))); }
