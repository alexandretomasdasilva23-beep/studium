import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import * as as from "@/server/services/assignments";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { submitAssignmentAction, publishAssignmentAction, setGroupsAction } from "@/server/actions/lms";
import { attachSubmissionFileAction, removeSubmissionFileAction } from "@/server/actions/collab";
import { fmtDateTime } from "@/lib/format";
import { renderMarkdown } from "@/lib/markdown";

export const metadata = { title: "Trabalho" };
export default async function AssignmentPage({ params }: { params: Promise<{ slug: string; id: string; aid: string }> }) {
  const { slug, id, aid } = await params;
  const { t, locale, db, actor, user, access, base } = await subjectPage(slug, id);
  const { assignment: a } = await guarded(() => as.getAssignment(db, actor, aid));
  if (a.subjectId !== id) notFound();
  const staff = access.canManage;
  const [subs, mine] = await Promise.all([staff ? as.listSubmissions(db, actor, aid) : null, staff ? null : as.mySubmission(db, actor, aid)]);
  const myFiles = mine ? await as.listSubmissionFiles(db, actor, mine.id) : [];
  const groups = a.groupMode ? await as.listGroups(db, actor, aid) : [];
  const status = staff ? null : as.statusFor(a, mine ? { isLate: mine.isLate, releasedAt: mine.returned ? new Date() : null } : null);
  const closed = !staff && new Date() > a.dueAt && !a.allowLate;
  return (
    <>
      <PageHead as="h2" crumbs={[{ href: base, label: access.subject.name }, { label: a.title }]} title={a.title}
        sub={`${t("lms.dueAt")}: ${fmtDateTime(a.dueAt, user.timezone, locale)} · ${a.maxPoints} ${t("lms.points").toLowerCase()}`}
        actions={staff ? <form action={publishAssignmentAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="publish" value={a.status === "published" ? "0" : "1"} /><button className="btn" type="submit">{a.status === "published" ? t("lms.unpublish") : t("lms.publish")}</button></form> : <span className={`badge ${status === "returned" ? "success" : status === "overdue" ? "danger" : "accent"}`}>{t(`lms.status.${status}` as "lms.status.assigned")}</span>} />
      <div className="cols">
        <div className="stack">
          <section className="card"><h2>{t("lms.instructions")}</h2>{a.instructions ? <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.instructions) }} /> : <p className="muted">—</p>}
            {a.rubric.length > 0 && <><h3 style={{ marginTop: "var(--sp-4)" }}>{t("lms.rubric").split(" (")[0]}</h3><ul className="list">{a.rubric.map((r) => <li key={r.id} className="list-item"><span className="grow">{r.name}</span><span className="badge">{r.max}</span></li>)}</ul></>}</section>
          {a.groupMode && <section className="card"><h2>{t("grp.title")}</h2>
            {staff ? (<>
              <ul className="list">{groups.map((g) => <li key={g.id} className="list-item"><strong>{g.name}</strong><span className="grow wrap-anywhere small muted">{g.members.join("; ")}</span></li>)}</ul>
              <ActionForm action={setGroupsAction} submit={t("common.save")} resetOnOk={false}>
                <input type="hidden" name="assignmentId" value={a.id} />
                <div className="field"><label htmlFor="gr">{t("grp.edit")}</label><textarea id="gr" name="groups" className="input" rows={4} defaultValue={groups.map((g) => `${g.name}: ${g.members.join("; ")}`).join("\n")} placeholder={"Grupo A: Ana Silva; Rui Costa"} /><span className="hint">{t("grp.help")}</span></div>
              </ActionForm></>) : groups[0] ? <p><strong>{groups[0].name}</strong>: {groups[0].members.join("; ")}<br /><span className="small muted">{t("grp.sharedNote")}</span></p> : <div className="alert warn">{t("grp.noGroup")}</div>}
          </section>}
          {!staff && (
            <section className="card" aria-labelledby="h-work"><h2 id="h-work">{t("lms.yourWork")}</h2>
              {mine?.returned && (
                <div className="alert success" data-testid="returned"><strong>{t("lms.grade")}: {mine.gradePoints} / {a.maxPoints}</strong>{mine.feedback && <div className="prose" style={{ marginTop: "var(--sp-2)" }} dangerouslySetInnerHTML={{ __html: renderMarkdown(mine.feedback) }} />}</div>
              )}
              {mine && !mine.returned && <p className="small muted">{t("lms.submittedAt", { d: fmtDateTime(mine.submittedAt, user.timezone, locale) })} · {t("lms.versions", { n: mine.versionCount })} · {t("lms.gradeHidden")}</p>}
              {mine?.locked && mine.returned ? <p className="muted">{t("lms.lockedReturned")}</p> : closed ? <div className="alert warn">{t("lms.closedLate")}</div> : (
                <ActionForm action={submitAssignmentAction} submit={mine ? t("lms.resubmit") : t("lms.submit")} resetOnOk={false}>
                  <input type="hidden" name="assignmentId" value={a.id} />
                  <div className="field"><label htmlFor="sb">{t("lms.yourWork")}</label><textarea id="sb" name="body" className="input" rows={8} defaultValue={mine?.body ?? ""} maxLength={100000} /></div>
                  <div className="field"><label htmlFor="sl">{t("lms.link")}</label><input id="sl" name="link" type="url" className="input" defaultValue={mine?.link ?? ""} /></div>
                </ActionForm>
              )}
              {mine && <div className="stack" style={{ marginTop: "var(--sp-4)" }}><h3>{t("att.title")}</h3>
                {myFiles.length > 0 && <ul className="list">{myFiles.map((f) => <li key={f.id} className="list-item"><a className="grow wrap-anywhere" href={`${base}/trabalhos/${a.id}/anexos/${f.id}`} download>{f.name}</a>{!mine.returned && <form action={removeSubmissionFileAction}><input type="hidden" name="id" value={f.id} /><button className="btn sm" aria-label={`${t("common.delete")} ${f.name}`}>{t("common.delete")}</button></form>}</li>)}</ul>}
                {!mine.returned && !closed && <ActionForm action={attachSubmissionFileAction} submit={t("att.add")}><input type="hidden" name="assignmentId" value={a.id} /><div className="field"><label htmlFor="af">{t("collab.file")}</label><input id="af" name="file" type="file" className="input" required /><span className="hint">{t("att.help")}</span></div></ActionForm>}
              </div>}
            </section>
          )}
        </div>
        {staff && subs && (
          <section className="card table-wrap"><h2>{t("lms.submissions")}</h2>
            <table className="table"><thead><tr><th>{t("lms.student")}</th><th>{t("common.status")}</th><th>{t("lms.grade")}</th><th /></tr></thead><tbody>
              {subs.map((r) => <tr key={r.studentId}><td className="wrap-anywhere">{r.studentName}</td><td><span className={`badge ${r.status === "returned" ? "success" : r.status === "overdue" ? "danger" : r.status === "late" ? "warn" : r.status === "submitted" ? "accent" : ""}`}>{t(`lms.status.${r.status}` as "lms.status.assigned")}</span></td><td>{r.gradePoints ?? "—"}{r.gradePoints !== null && !r.released && " *"}</td>
                <td>{r.submissionId ? <Link className="btn sm" href={`${base}/trabalhos/${a.id}/corrigir/${r.submissionId}`}>{t("lms.grading")}</Link> : <span className="small muted">{t("lms.notSubmitted")}</span>}</td></tr>)}
            </tbody></table><p className="hint">* {t("lms.gradeHidden")}</p>
          </section>
        )}
      </div>
    </>
  );
}
