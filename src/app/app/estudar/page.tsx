import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listDecks, studyStats, studyMinutesByDay } from "@/server/services/study";
import { listPersonalSubjects } from "@/server/services/learning";
import { ActionForm } from "@/components/client";
import { PageHead, Empty } from "@/components/Shell";
import { createDeckAction } from "@/server/actions/personal";

export const metadata = { title: "Estudar" };
export default async function StudyHome() {
  const user = await requireUser(); const { t } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const [decks, stats, subjects, minutes] = await Promise.all([listDecks(db, actor), studyStats(db, actor), listPersonalSubjects(db, actor), studyMinutesByDay(db, actor, 7, user.timezone)]);
  return (
    <>
      <PageHead title={t("study.title")} actions={<><Link className="btn" href="/app/estudar/planeador">{t("plan.title")}</Link><Link className="btn" href="/app/estudar/foco">{t("focus.title")}</Link>{stats.due > 0 && <Link className="btn primary" href="/app/estudar/rever">{t("home.startReview")} ({stats.due})</Link>}</>} />
      <div className="cols">
        <div className="stack">
          <h2>{t("study.decks")}</h2>
          {decks.length === 0 ? <Empty title={t("study.noDecks")} /> : (
            <div className="grid-2">{decks.map((d) => (
              <Link key={d.id} href={`/app/estudar/${d.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
                <h3 className="wrap-anywhere">{d.title}</h3>
                <div className="row wrap" style={{ marginTop: "var(--sp-2)" }}><span className="badge">{t("study.cards", { n: d.total })}</span><span className={`badge ${d.due ? "accent" : ""}`}>{t("study.due", { n: d.due })}</span>{d.subjectName && <span className="badge">{d.subjectName}</span>}</div>
              </Link>))}</div>
          )}
        </div>
        <div className="stack">
          <section className="card"><h2>{t("study.newDeck")}</h2>
            <ActionForm action={createDeckAction} submit={t("common.create")}>
              <div className="field"><label htmlFor="dt">{t("common.title")}</label><input id="dt" name="title" className="input" required maxLength={160} /></div>
              <div className="field"><label htmlFor="ds">{t("common.subject")}</label><select id="ds" name="subjectId" className="input"><option value="">{t("common.noSubject")}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            </ActionForm></section>
          <section className="card"><h2>{t("study.stats")}</h2>
            {stats.reviews === 0 ? <p className="small muted">{t("study.noStats")}</p> : (
              <div className="stack-sm">
                <div className="row"><div className="stat"><b>{stats.reviews}</b><span>{t("study.reviews")}</span></div><div className="stat" style={{ marginLeft: "var(--sp-5)" }}><b>{stats.accuracy}%</b><span>{t("study.accuracy")}</span></div></div>
                {stats.hardest.length > 0 && <><h3>{t("study.hardest")}</h3><ul className="list">{stats.hardest.map((h) => <li key={h.id} className="list-item"><span className="trunc grow">{h.front}</span><span className="badge">{h.lapses}</span></li>)}</ul></>}
              </div>)}
            {minutes.length > 0 && <p className="small muted">{minutes.map((m) => `${m.day.slice(5)}: ${m.minutes} min`).join(" · ")}</p>}
          </section>
        </div>
      </div>
    </>
  );
}
