import { notFound } from "next/navigation";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import * as qz from "@/server/services/quizzes";
import { ActionForm, SubmitButton } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { QuizTaker } from "@/components/QuizTaker";
import { saveToBankAction, importBankAction, addQuestionAction, deleteQuestionAction, publishQuizAction, accommodationAction, gradeAttemptAction, startAttemptAction } from "@/server/actions/lms";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Teste" };
export default async function QuizPage({ params }: { params: Promise<{ slug: string; id: string; qid: string }> }) {
  const { slug, id, qid } = await params;
  const { t, locale, db, actor, user, access, base } = await subjectPage(slug, id);
  const labels = { autosaved: t("lms.autosaved"), error: t("err.generic"), timeLeft: t("lms.timeLeft"), points: t("lms.points").toLowerCase(), true: t("lms.true"), false: t("lms.false"), finish: t("lms.finish") };
  if (access.canManage) {
    const d = await guarded(() => qz.getQuizStaff(db, actor, qid));
    if (d.quiz.subjectId !== id) notFound();
    const locked = d.attempts.length > 0;
    const bank = locked ? [] : await qz.listBank(db, actor, id);
    return (
      <>
        <PageHead as="h2" crumbs={[{ href: base, label: access.subject.name }, { label: d.quiz.title }]} title={d.quiz.title} sub={`${d.maxScore} ${t("lms.points").toLowerCase()} · ${t("lms.attempts")}: ${d.quiz.maxAttempts}${d.quiz.durationMin ? ` · ${d.quiz.durationMin} ${t("common.minutes")}` : ""}`}
          actions={<form action={publishQuizAction}><input type="hidden" name="id" value={d.quiz.id} /><input type="hidden" name="publish" value={d.quiz.status === "published" ? "0" : "1"} /><button className="btn" type="submit">{d.quiz.status === "published" ? t("lms.unpublish") : t("lms.publish")}</button></form>} />
        <div className="cols">
          <div className="stack">
            <section className="card"><h2>{t("lms.questions")}</h2>
              {d.questions.length === 0 ? <p className="muted">{t("lms.needQuestions")}</p> : <ol className="list" style={{ paddingLeft: 0 }}>{d.questions.map((x, i) => (
                <li key={x.id} className="row" style={{ padding: "var(--sp-3) 0" }}><div className="grow wrap-anywhere"><strong>{i + 1}. {x.prompt}</strong> <span className="badge">{t(`lms.q.${x.kind}` as "lms.q.mcq")}</span> <span className="badge">{x.points}</span>
                  {x.kind === "mcq" && <ol className="small" style={{ margin: "var(--sp-1) 0 0" }}>{x.options.map((o, k) => <li key={k} style={{ fontWeight: x.correct === k ? 700 : 400 }}>{o}{x.correct === k && " ✓"}</li>)}</ol>}
                  {x.kind === "tf" && <div className="small">✓ {x.correct ? t("lms.true") : t("lms.false")}</div>}</div>
                  <form action={saveToBankAction} className="row"><input type="hidden" name="id" value={x.id} /><input name="tag" className="input" style={{ maxWidth: 110 }} placeholder={t("bank.tag")} aria-label={`${t("bank.tag")} ${i + 1}`} maxLength={40} /><button className="btn sm" type="submit">{t("bank.save")}</button></form>
                  {!locked && <form action={deleteQuestionAction}><input type="hidden" name="id" value={x.id} /><button className="btn sm danger" type="submit">{t("common.delete")}</button></form>}</li>))}</ol>}
              {locked && <p className="hint">{t("lms.locked")}</p>}
            </section>
            {!locked && bank.length > 0 && <section className="card"><h2>{t("bank.import")}</h2>
              <ActionForm action={importBankAction} submit={t("bank.importBtn")}>
                <input type="hidden" name="quizId" value={d.quiz.id} />
                <ul className="list">{bank.map((b) => <li key={b.id} className="list-item"><label className="row grow wrap-anywhere"><input type="checkbox" name="bank" value={b.id} /> {b.prompt.slice(0, 120)} <span className="badge">{t(`lms.q.${b.kind}` as "lms.q.mcq")}</span>{b.tag && <span className="badge accent">{b.tag}</span>}</label></li>)}</ul>
              </ActionForm></section>}
            {!locked && <section className="card"><h2>{t("lms.addQuestion")}</h2>
              <ActionForm action={addQuestionAction} submit={t("common.add")}>
                <input type="hidden" name="quizId" value={d.quiz.id} />
                <div className="grid-2"><div className="field"><label htmlFor="qk">{t("lms.qkind")}</label><select id="qk" name="kind" className="input"><option value="mcq">{t("lms.q.mcq")}</option><option value="tf">{t("lms.q.tf")}</option><option value="open">{t("lms.q.open")}</option></select></div>
                  <div className="field"><label htmlFor="qp">{t("lms.points")}</label><input id="qp" name="points" className="input" defaultValue="1" inputMode="decimal" /></div></div>
                <div className="field"><label htmlFor="qq">{t("lms.prompt")}</label><textarea id="qq" name="prompt" className="input" rows={2} required maxLength={4000} /></div>
                <div className="field"><label htmlFor="qo">{t("lms.options")}</label><textarea id="qo" name="options" className="input" rows={3} /></div>
                <div className="field"><label htmlFor="qc">{t("lms.correct")}</label><input id="qc" name="correct" className="input" /></div>
              </ActionForm></section>}
            {d.attempts.filter((a) => a.submittedAt).map((a) => (
              <section className="card" key={a.id}><h3>{a.studentName} · {t("lms.attempt", { n: a.attemptNo })} {a.releasedAt && <span className="badge success">{t("lms.status.returned")}</span>}</h3>
                <p className="small muted">{t("lms.auto")}: {a.autoScore ?? 0} · {t("lms.total")}: {a.total} / {d.maxScore}</p>
                <ActionForm action={gradeAttemptAction} resetOnOk={false}>
                  <input type="hidden" name="attemptId" value={a.id} />
                  {d.questions.filter((x) => x.kind === "open").map((x) => <div className="field" key={x.id}><span className="label">{x.prompt}</span><div className="card flat wrap-anywhere">{String(a.answers[x.id] ?? "—")}</div><label className="small" htmlFor={`q_${a.id}_${x.id}`}>{t("lms.manual")} (0–{x.points})</label><input id={`q_${a.id}_${x.id}`} name={`q_${x.id}`} className="input" inputMode="decimal" defaultValue={a.manualScores[x.id] ?? ""} /></div>)}
                  <div className="field"><label htmlFor={`f_${a.id}`}>{t("lms.feedback")}</label><textarea id={`f_${a.id}`} name="feedback" className="input" rows={2} /></div>
                  <div className="row"><SubmitButton className="btn" name="intent" value="save">{t("lms.save")}</SubmitButton><SubmitButton name="intent" value="release">{t("lms.release")}</SubmitButton></div>
                </ActionForm></section>))}
          </div>
          <section className="card"><h2>{t("lms.accommodation")}</h2>
            <ul className="list">{d.students.map((s) => <li key={s.userId} className="list-item"><span className="grow trunc">{s.name}</span>
              <ActionForm action={accommodationAction} className="row" resetOnOk={false}><input type="hidden" name="quizId" value={d.quiz.id} /><input type="hidden" name="studentId" value={s.userId} /><input name="extra" className="input" style={{ width: 70 }} defaultValue={s.extra ?? 0} inputMode="numeric" aria-label={`${t("lms.accommodation")}: ${s.name}`} /><SubmitButton className="btn sm">{t("common.save")}</SubmitButton></ActionForm></li>)}</ul></section>
        </div>
      </>
    );
  }
  const v = await guarded(() => qz.studentQuizView(db, actor, qid));
  if (v.quiz.subjectId !== id) notFound();
  return (
    <>
      <PageHead as="h2" crumbs={[{ href: base, label: access.subject.name }, { label: v.quiz.title }]} title={v.quiz.title} sub={`${t("lms.attemptsUsed", { n: v.attemptsUsed, m: v.quiz.maxAttempts })}${v.quiz.closesAt ? ` · ${t("lms.closesAt")}: ${fmtDateTime(v.quiz.closesAt, user.timezone, locale)}` : ""}`} />
      {v.open ? <QuizTaker attemptId={v.open.id} questions={v.open.questions} initial={v.open.answers} deadline={v.open.deadlineAt?.toISOString() ?? null} labels={labels} /> : (
        <div className="stack">
          {v.quiz.instructions && <section className="card"><p className="wrap-anywhere">{v.quiz.instructions}</p></section>}
          {v.canStart ? <form action={startAttemptAction}><input type="hidden" name="quizId" value={v.quiz.id} /><SubmitButton>{t("lms.start")}</SubmitButton></form> : <div className="alert warn">{v.quiz.closesAt && v.quiz.closesAt < new Date() ? t("lms.closedQuiz") : t("lms.noAttemptsLeft")}</div>}
          {v.results.map((r) => r.released ? (
            <section className="card" key={r.id} data-testid="quiz-result"><h2>{t("lms.attempt", { n: r.attemptNo })}: {r.total} / {r.max}</h2>{r.feedback && <p>{r.feedback}</p>}
              <ol className="list" style={{ paddingLeft: 0 }}>{r.review.map((x, i) => <li key={x.id} style={{ padding: "var(--sp-3) 0" }}><strong className="wrap-anywhere">{i + 1}. {x.prompt}</strong><div className="small">{t("lms.yourAnswer")}: {x.kind === "mcq" ? x.options[x.answer as number] ?? "—" : x.kind === "tf" ? (x.answer === null ? "—" : x.answer ? t("lms.true") : t("lms.false")) : String(x.answer ?? "—")}</div>
                {x.kind !== "open" && <div className="small muted">{t("lms.correctAnswer")}: {x.kind === "mcq" ? x.options[x.correct as number] : x.correct ? t("lms.true") : t("lms.false")}</div>}<span className="badge">{x.earned ?? "—"} / {x.points}</span></li>)}</ol></section>
          ) : <div className="alert info" key={r.id}>{t("lms.attempt", { n: r.attemptNo })}: {t("lms.awaiting")}</div>)}
        </div>
      )}
    </>
  );
}
