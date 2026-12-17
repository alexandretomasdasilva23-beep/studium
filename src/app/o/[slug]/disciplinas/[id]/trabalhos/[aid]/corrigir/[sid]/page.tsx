import { notFound } from "next/navigation";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import * as as from "@/server/services/assignments";
import { ActionForm, SubmitButton } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { gradeSubmissionAction } from "@/server/actions/lms";
import { fmtDateTime } from "@/lib/format";
import { renderMarkdown } from "@/lib/markdown";

export const metadata = { title: "Corrigir" };
export default async function Grade({ params }: { params: Promise<{ slug: string; id: string; aid: string; sid: string }> }) {
  const { slug, id, aid, sid } = await params;
  const { t, locale, db, actor, user, base } = await subjectPage(slug, id);
  const { submission: s, assignment: a, versions } = await guarded(() => as.getSubmissionForGrading(db, actor, sid));
  if (a.id !== aid || a.subjectId !== id) notFound();
  const [latest, ...older] = versions;
  const files = await as.listSubmissionFiles(db, actor, sid);
  return (
    <>
      <PageHead as="h2" crumbs={[{ href: `${base}/trabalhos/${a.id}`, label: a.title }, { label: s.studentName }]} title={s.studentName} sub={`${t("lms.submittedAt", { d: fmtDateTime(s.submittedAt, user.timezone, locale) })}${s.isLate ? ` · ${t("lms.status.late")}` : ""}`} />
      <div className="cols">
        <div className="stack">
          <section className="card"><h2>{t("lms.yourWork")}</h2>
            {latest?.body ? <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(latest.body) }} /> : null}
            {latest?.link && <p><a href={latest.link} target="_blank" rel="noopener noreferrer nofollow">{latest.link}</a></p>}</section>
          {files.length > 0 && <section className="card"><h2>{t("att.title")}</h2><ul className="list">{files.map((f) => <li key={f.id} className="list-item"><a className="wrap-anywhere" href={`${base}/trabalhos/${a.id}/anexos/${f.id}`} download>{f.name}</a></li>)}</ul></section>}
          {older.length > 0 && <details className="card"><summary>{t("lms.versions", { n: versions.length })}</summary>{older.map((v) => <div key={v.id} className="card flat" style={{ marginTop: "var(--sp-3)" }}><div className="hint">{fmtDateTime(v.createdAt, user.timezone, locale)}</div><div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(v.body) }} /></div>)}</details>}
        </div>
        <section className="card"><h2>{t("lms.grade")} {s.releasedAt && <span className="badge success">{t("lms.status.returned")}</span>}</h2>
          <ActionForm action={gradeSubmissionAction} resetOnOk={false}>
            <input type="hidden" name="submissionId" value={s.id} />
            {a.rubric.length > 0 ? a.rubric.map((r) => <div className="field" key={r.id}><label htmlFor={`rub_${r.id}`}>{r.name} (0–{r.max})</label><input id={`rub_${r.id}`} name={`rub_${r.id}`} className="input" inputMode="decimal" defaultValue={s.rubricScores[r.id] ?? ""} /></div>)
              : <div className="field"><label htmlFor="pts">{t("lms.grade")} (0–{a.maxPoints})</label><input id="pts" name="points" className="input" inputMode="decimal" defaultValue={s.gradePoints ?? ""} /></div>}
            <div className="field"><label htmlFor="fb">{t("lms.feedback")}</label><textarea id="fb" name="feedback" className="input" rows={6} defaultValue={s.feedback} maxLength={20000} /></div>
            <p className="hint">{t("lms.gradeHidden")}</p>
            <div className="row wrap"><SubmitButton className="btn" name="intent" value="save">{t("lms.save")}</SubmitButton><SubmitButton name="intent" value="release">{t("lms.return")}</SubmitButton>{s.releasedAt && <SubmitButton className="btn danger" name="intent" value="reopen">{t("lms.reopen")}</SubmitButton>}</div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
