import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listDecks, studyStats, studyMinutesByDay } from "@/server/services/study";
import { listPersonalSubjects } from "@/server/services/learning";
import { ActionForm } from "@/components/client";
import { PageHead, Empty } from "@/components/Shell";
import { createDeckAction } from "@/server/actions/personal";
import { Icon } from "@/components/icons";

export const metadata = { title: "Estudar" };
export default async function StudyHome() {
  const user = await requireUser(); const { t } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const [decks, stats, subjects, minutes] = await Promise.all([listDecks(db, actor), studyStats(db, actor), listPersonalSubjects(db, actor), studyMinutesByDay(db, actor, 7, user.timezone)]);
  return (
    <>
      <PageHead title={t("study.title")} actions={<><Link className="btn" href="/app/estudar/planeador">{t("plan.title")}</Link><Link className="btn" href="/app/estudar/foco">{t("focus.title")}</Link>{stats.due > 0 && <Link className="btn primary" href="/app/estudar/rever">{t("home.startReview")} ({stats.due})</Link>}</>} />
      <div className="dash">
        <div className="stack">
          <h2 className="section-title" style={{ margin: 0 }}>{t("study.decks")}</h2>
          {decks.length === 0 ? <Empty title={t("study.noDecks")} body={t("st.noDecksHelp")} /> : (
            <div className="subject-grid">{decks.map((d) => (
              <Link key={d.id} href={`/app/estudar/${d.id}`} className="deck-card">
                <div className="row"><span className="ico-tile"><Icon name="layers" /></span><h3 className="wrap-anywhere grow">{d.title}</h3></div>
                <div className="row wrap"><span className="badge">{t("study.cards", { n: d.total })}</span><span className={`badge ${d.due ? "accent" : ""}`}>{t("study.due", { n: d.due })}</span>{d.subjectName && <span className="badge">{d.subjectName}</span>}</div>
                {d.total > 0 && <div className="progress thin" aria-hidden="true"><i style={{ width: `${Math.round(((d.total - d.due) / d.total) * 100)}%` }} /></div>}
              </Link>))}</div>
          )}
          <details className="panel"><summary className="panel-head" style={{ cursor: "pointer" }}><h2>{t("study.newDeck")}</h2><Icon name="plus" /></summary><div className="panel-body">
            <ActionForm action={createDeckAction} submit={t("common.create")}>
              <div className="field"><label htmlFor="dt">{t("common.title")}</label><input id="dt" name="title" className="input" required maxLength={160} /></div>
              <div className="field"><label htmlFor="ds">{t("common.subject")}</label><select id="ds" name="subjectId" className="input"><option value="">{t("common.noSubject")}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            </ActionForm></div></details>
        </div>
        <div className="stack">
          <section className="panel"><div className="panel-head"><h2>{t("study.stats")}</h2></div><div className="panel-body">
            {stats.reviews === 0 ? <p className="small muted" style={{ margin: 0 }}>{t("study.noStats")}</p> : (
              <div className="stack-sm">
                <div className="row"><div className="stat"><b>{stats.reviews}</b><span>{t("study.reviews")}</span></div><div className="stat" style={{ marginLeft: "var(--sp-5)" }}><b>{stats.accuracy}%</b><span>{t("study.accuracy")}</span></div></div>
                {stats.hardest.length > 0 && <><h3 style={{ marginTop: "var(--sp-3)" }}>{t("st.hardestTitle")}</h3><ul className="list">{stats.hardest.map((h) => <li key={h.id} className="list-item"><span className="trunc grow">{h.front}</span><span className="badge">{h.lapses}</span></li>)}</ul></>}
              </div>)}
          </div></section>
          <section className="panel"><div className="panel-head"><h2>{t("st.minutes7")}</h2><strong>{minutes.reduce((n, m) => n + m.minutes, 0)}</strong></div><div className="panel-body">
            {minutes.length === 0 ? <p className="small muted" style={{ margin: 0 }}>{t("study.noStats")}</p> : (
              <div className="stack-sm">{minutes.map((m) => <div key={m.day} className="row" style={{ gap: "var(--sp-3)" }}><span className="small muted" style={{ width: 44 }}>{m.day.slice(8)}/{m.day.slice(5, 7)}</span><div className="progress grow" aria-hidden="true"><i style={{ width: `${Math.min(100, (m.minutes / Math.max(60, ...minutes.map((x) => x.minutes))) * 100)}%` }} /></div><span className="small" style={{ width: 52, textAlign: "right" }}>{m.minutes} min</span></div>)}</div>
            )}
          </div></section>
        </div>
      </div>
    </>
  );
}
