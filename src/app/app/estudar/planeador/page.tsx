import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { agenda } from "@/server/services/calendar";
import { planExam } from "@/lib/planner";
import { fmtDateTime } from "@/lib/format";
import { PageHead } from "@/components/Shell";

export const metadata = { title: "Planeador de exame" };
export default async function Planner({ searchParams }: { searchParams: Promise<{ e?: string; h?: string }> }) {
  const sp = await searchParams; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const now = new Date();
  const exams = (await agenda(db, actor, now, new Date(now.getTime() + 90 * 86400_000))).filter((e) => e.kind === "exam");
  const hours = Math.min(200, Math.max(1, Number(sp.h) || 10));
  const sel = exams.find((e) => e.eventId + e.dateKey === sp.e) ?? exams[0];
  const plan = sel ? planExam({ today: now, examDate: sel.startsAt, totalMinutes: hours * 60, restWeekdays: [] }) : null;
  return (
    <>
      <PageHead crumbs={[{ href: "/app/estudar", label: t("study.title") }, { label: t("plan.title") }]} title={t("plan.title")} sub={t("plan.note")} />
      {exams.length === 0 ? <div className="card"><p className="muted">{t("plan.noExams")}</p><Link className="btn" href="/app/agenda">{t("nav.agenda")}</Link></div> : (
        <>
          <form className="card row wrap" method="get">
            <div className="field"><label htmlFor="pe">{t("plan.exam")}</label><select id="pe" name="e" className="input" defaultValue={sel ? sel.eventId + sel.dateKey : ""}>{exams.map((e) => <option key={e.eventId + e.dateKey} value={e.eventId + e.dateKey}>{e.title} — {fmtDateTime(e.startsAt, user.timezone, locale)}</option>)}</select></div>
            <div className="field"><label htmlFor="ph">{t("plan.hours")}</label><input id="ph" name="h" type="number" min={1} max={200} className="input" defaultValue={hours} style={{ maxWidth: 110 }} /></div>
            <button className="btn primary" type="submit">{t("plan.calc")}</button>
          </form>
          {plan && <section className="card">
            {plan.days.length === 0 ? <p className="muted">{t("plan.tooLate")}</p> : <>
              {!plan.feasible && <div className="alert warn" role="status">{t("plan.unrealistic")}</div>}
              <p className="small muted">{t("plan.perDay", { n: plan.perDay })}</p>
              <div className="table-wrap"><table className="table"><thead><tr><th scope="col">{t("plan.day")}</th><th scope="col">{t("plan.minutes")}</th></tr></thead>
                <tbody>{plan.days.map((d) => <tr key={d.date}><th scope="row" style={{ textAlign: "left" }}>{d.date}{d.kind === "light" && <span className="badge"> {t("plan.light")}</span>}</th><td>{d.minutes}</td></tr>)}</tbody></table></div></>}
          </section>}
        </>)}
    </>
  );
}
