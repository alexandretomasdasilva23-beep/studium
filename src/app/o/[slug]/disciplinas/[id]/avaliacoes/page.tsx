import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { listQuizzes } from "@/server/services/quizzes";
import { myGrades } from "@/server/services/gradebook";
import { Empty } from "@/components/Shell";
import { QuizForm } from "@/components/AssessmentsPanel";
import { fmtDateTime } from "@/lib/format";
import { Icon } from "@/components/icons";

export const metadata = { title: "Avaliações" };
export default async function Assessments({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, locale, user, db, actor, access, org, base } = await subjectPage(slug, id);
  const staff = access.canManage;
  const [quizzes, grades] = await Promise.all([listQuizzes(db, actor, id), staff ? null : myGrades(db, actor, id)]);
  return (
    <div className="stack fade-in">
      <div className="row wrap between">
        <p className="muted" style={{ margin: 0 }}>{t("sj.scaleNote", { n: org.gradeScale })}</p>
        <div className="row wrap">
          {staff && <Link className="btn" href={`${base}/banco`}><Icon name="layers" />{t("sj.openBank")}</Link>}
          {staff && <Link className="btn primary" href={`${base}/pauta`}><Icon name="chart" />{t("sj.openGradebook")}</Link>}
        </div>
      </div>
      <section className="panel" aria-labelledby="h-q">
        <div className="panel-head"><h2 id="h-q">{t("lms.quizzes")}</h2></div>
        {quizzes.length === 0 ? <div className="panel-body"><Empty title={t("sj.noQuizzes")} /></div> : quizzes.map((z) => (
          <Link key={z.id} className="data-row" href={`${base}/testes/${z.id}`}>
            <div className="row"><span className="ico-tile"><Icon name="target" /></span><div style={{ minWidth: 0 }}><div className="t wrap-anywhere">{z.title}</div><div className="m">{t("sj.questions", { n: z.questionCount })}{z.durationMin ? ` · ${z.durationMin} ${t("common.minutes")}` : ""}{z.closesAt ? ` · ${t("lms.closesAt")} ${fmtDateTime(z.closesAt, user.timezone, locale)}` : ""}</div></div></div>
            {staff && <span className={`status ${z.status === "published" ? "ok" : "warn"}`}>{z.status === "published" ? t("common.published") : t("common.draft")}</span>}
          </Link>
        ))}
      </section>
      {!staff && grades && (
        <section className="panel" aria-labelledby="h-g">
          <div className="panel-head"><h2 id="h-g">{t("lms.myGrades")}</h2><span className="muted small">0–{grades.scale}</span></div>
          {grades.items.length === 0 || grades.rows[0]?.final == null ? <div className="panel-body"><p className="muted" style={{ margin: 0 }}>{t("lms.noGrades")}</p></div> : (
            <>
              {grades.items.map((it, i) => <div key={it.kind + it.id} className="data-row"><div className="t">{it.title}</div><strong>{grades.rows[0]!.cells[i] ?? "—"}</strong></div>)}
              <div className="data-row" style={{ background: "var(--accent-soft)" }}><div className="t">{t("lms.average")}</div><strong>{grades.rows[0]!.final}</strong></div>
            </>
          )}
          <div className="panel-body"><p className="hint" style={{ margin: 0 }}>{t("sj.myGradesNote")}</p></div>
        </section>
      )}
      {staff && <details className="panel"><summary className="panel-head" style={{ cursor: "pointer" }}><h2>{t("sj.newQuiz")}</h2><Icon name="plus" /></summary><div className="panel-body"><QuizForm access={access} t={t} /></div></details>}
    </div>
  );
}
