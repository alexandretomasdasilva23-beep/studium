import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listTasks, taskCounts, type TaskFilter } from "@/server/services/tasks";
import { listPersonalSubjects } from "@/server/services/learning";
import { addTaskAction, toggleTaskAction, rescheduleTaskAction, deleteTaskAction } from "@/server/actions/v3";
import { PageHead, Empty } from "@/components/Shell";
import { Icon } from "@/components/icons";
import { addDaysKey, todayKey } from "@/lib/format";
import { relDay } from "@/lib/rel";

export const metadata = { title: "Tarefas" };
const FILTERS: TaskFilter[] = ["today", "week", "all", "done"];
export default async function Tasks({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const sp = await searchParams; const user = await requireUser(); const { t } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const filter = (FILTERS as string[]).includes(sp.f ?? "") ? (sp.f as TaskFilter) : "today";
  const today = todayKey(user.timezone); const weekEnd = addDaysKey(today, 7);
  const [tasks, counts, subjects] = await Promise.all([listTasks(db, actor, filter, today, weekEnd), taskCounts(db, actor, today), listPersonalSubjects(db, actor)]);
  return (
    <>
      <PageHead title={t("tasks.title")} sub={t("tasks.private")} />
      <div className="stat-strip">
        <div><b>{counts.dueToday}</b><span>{t("tasks.dueToday")}</span></div>
        <div className={counts.overdue ? "tone-warn" : ""}><b>{counts.overdue}</b><span>{t("tasks.overdue")}</span></div>
        <div><b>{counts.open}</b><span>{t("tasks.open")}</span></div>
        <div><b>{counts.doneWeek}</b><span>{t("tasks.doneWeek")}</span></div>
      </div>
      <details className="panel" open={counts.open === 0}>
        <summary className="panel-head" style={{ cursor: "pointer" }}><h2>{t("tasks.add")}</h2><Icon name="plus" /></summary>
        <form action={addTaskAction} className="panel-body stack" data-testid="task-form">
          <div className="field"><label htmlFor="tt">{t("tasks.titleField")}</label><input id="tt" name="title" className="input" required maxLength={200} /></div>
          <div className="row wrap" style={{ alignItems: "flex-end" }}>
            <div className="field"><label htmlFor="td">{t("tasks.due")}</label><input id="td" name="dueOn" type="date" className="input" defaultValue={today} /></div>
            <div className="field"><label htmlFor="tp">{t("tasks.priority")}</label><select id="tp" name="priority" className="input" defaultValue="2"><option value="1">{t("tasks.p1")}</option><option value="2">{t("tasks.p2")}</option><option value="3">{t("tasks.p3")}</option></select></div>
            <div className="field"><label htmlFor="te">{t("tasks.est")}</label><input id="te" name="estMinutes" type="number" min={5} max={600} step={5} className="input" style={{ width: 110 }} /></div>
            <div className="field"><label htmlFor="ts">{t("tasks.subject")}</label><select id="ts" name="subjectId" className="input" defaultValue=""><option value="">—</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <button className="btn primary" type="submit">{t("tasks.addBtn")}</button>
          </div>
        </form>
      </details>
      <nav className="seg" aria-label={t("tasks.title")}>
        {FILTERS.map((k) => <Link key={k} href={`/app/tarefas?f=${k}`} aria-current={filter === k ? "page" : undefined}>{t(`tasks.f.${k}`)}</Link>)}
      </nav>
      {tasks.length === 0 ? <Empty title={filter === "done" ? t("tasks.emptyDone") : filter === "today" ? t("tasks.emptyToday") : t("tasks.empty")} /> : (
        <div className="panel" data-testid="task-list">
          {tasks.map((k) => {
            const late = k.status === "todo" && k.dueOn !== null && k.dueOn < today;
            return (
              <div key={k.id} className="data-row" data-testid="task">
                <div className="row" style={{ minWidth: 0 }}>
                  <form action={toggleTaskAction}><input type="hidden" name="id" value={k.id} /><input type="hidden" name="done" value={k.status === "done" ? "0" : "1"} />
                    <button className="icon-btn" type="submit" aria-label={k.status === "done" ? t("tasks.undo") : t("tasks.complete")} aria-pressed={k.status === "done"}><Icon name={k.status === "done" ? "check" : "target"} /></button></form>
                  <div style={{ minWidth: 0 }}>
                    <strong className="wrap-anywhere" style={{ textDecoration: k.status === "done" ? "line-through" : undefined, opacity: k.status === "done" ? 0.7 : 1 }}>{k.title}</strong>
                    <div className="row wrap small muted">
                      {k.priority === 1 && <span className="badge warn">{t("tasks.p1")}</span>}
                      {k.subjectName && <span className="badge">{k.subjectName}</span>}
                      {k.estMinutes && <span>{k.estMinutes} {t("common.minutes")}</span>}
                      {k.dueOn ? <span className={late ? "badge danger" : ""}>{late ? t("tasks.overdueTag") + " · " : ""}{relDay(new Date(k.dueOn + "T12:00:00Z"), user.timezone, t).text}</span> : <span>{t("tasks.noDate")}</span>}
                    </div>
                  </div>
                </div>
                <div className="row">
                  {k.status === "todo" && <form action={rescheduleTaskAction} className="row"><input type="hidden" name="id" value={k.id} /><input type="hidden" name="dueOn" value={addDaysKey(today, 1)} /><button className="btn sm ghost" type="submit">{t("tasks.tomorrow")}</button></form>}
                  <form action={deleteTaskAction}><input type="hidden" name="id" value={k.id} /><button className="btn sm ghost" type="submit" aria-label={`${t("common.delete")}: ${k.title}`}>{t("common.delete")}</button></form>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
