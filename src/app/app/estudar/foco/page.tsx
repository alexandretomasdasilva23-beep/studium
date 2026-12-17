import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listPersonalSubjects } from "@/server/services/learning";
import { q } from "@/server/db/util";
import { FocusTimer } from "@/components/FocusTimer";
import { PageHead } from "@/components/Shell";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Foco" };
export default async function Focus() {
  const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb();
  const subjects = await listPersonalSubjects(db, actorOf(user));
  const recent = await q<{ id: string; goal: string; actualMinutes: number; completedAt: Date; subjectName: string | null }>(db, "select s.id, s.goal, s.actual_minutes, s.completed_at, j.name as subject_name from study_sessions s left join subjects j on j.id=s.subject_id where s.user_id=$1 and s.completed_at is not null order by s.completed_at desc limit 8", [user.id]);
  const labels = { ...Object.fromEntries(["goal", "minutes", "start", "finish", "running", "done", "pause", "resume"].map((k) => [k, t(`focus.${k}` as "focus.goal")])), subject: t("common.subject"), noSubject: t("common.noSubject"), error: t("err.generic") };
  return (
    <>
      <PageHead crumbs={[{ href: "/app/estudar", label: t("study.title") }, { label: t("focus.title") }]} title={t("focus.title")} />
      <div className="cols">
        <FocusTimer subjects={subjects.map((s) => ({ id: s.id, name: s.name }))} labels={labels} />
        <section className="card"><h2>{t("focus.history")}</h2>
          {recent.length === 0 ? <p className="small muted">{t("study.noStats")}</p> : <ul className="list">{recent.map((r) => <li key={r.id} className="list-item"><span className="grow trunc">{r.goal || r.subjectName || "—"}</span><span className="badge">{r.actualMinutes} {t("common.minutes")}</span><span className="small muted hide-sm">{fmtDateTime(r.completedAt, user.timezone, locale)}</span></li>)}</ul>}
        </section>
      </div>
    </>
  );
}
