import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { listLessons } from "@/server/services/collab";
import { scheduleLessonAction, cancelLessonAction } from "@/server/actions/collab";
import { ActionForm } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Aulas" };
export default async function Aulas({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, locale, user, db, actor, access, base } = await subjectPage(slug, id);
  const { lessons, canManage } = await guarded(() => listLessons(db, actor, id));
  return (
    <>
      <PageHead crumbs={[{ href: base, label: access.subject.name }, { label: t("collab.lessons") }]} title={t("collab.lessons")} sub={t("collab.lessonsNote")} />
      <div className="alert warn" role="status"><strong>{t("common.unavailable")}:</strong> {t("collab.noVideo")}</div>
      <section className="card">{lessons.length === 0 ? <p className="muted">{t("collab.noLessons")}</p> : <ul className="list">{lessons.map((l) => (
        <li key={l.id} className="list-item"><span className="grow wrap-anywhere"><strong>{l.title}</strong>{l.status === "cancelled" && <span className="badge danger"> {t("common.cancelled")}</span>}<div className="small muted">{fmtDateTime(l.startsAt, user.timezone, locale)} → {fmtDateTime(l.endsAt, user.timezone, locale)}</div></span>
          {l.joinUrl && l.status === "scheduled" && <a className="btn sm" href={l.joinUrl} target="_blank" rel="noopener noreferrer nofollow">{t("collab.join")}</a>}
          {canManage && l.status === "scheduled" && <form action={cancelLessonAction}><input type="hidden" name="id" value={l.id} /><button className="btn sm" aria-label={`${t("collab.cancelLesson")} ${l.title}`}>{t("collab.cancelLesson")}</button></form>}</li>))}</ul>}</section>
      {canManage && <section className="card"><h2>{t("collab.scheduleLesson")}</h2>
        <ActionForm action={scheduleLessonAction} submit={t("collab.scheduleLesson")}>
          <input type="hidden" name="subjectId" value={id} />
          <div className="field"><label htmlFor="lt">{t("common.title")}</label><input id="lt" name="title" className="input" required maxLength={160} /></div>
          <div className="grid-2"><div className="field"><label htmlFor="ld">{t("collab.date")}</label><input id="ld" name="date" type="date" className="input" required /></div>
            <div className="row"><div className="field"><label htmlFor="ls">{t("collab.start")}</label><input id="ls" name="start" type="time" className="input" defaultValue="10:00" required /></div><div className="field"><label htmlFor="le">{t("collab.end")}</label><input id="le" name="end" type="time" className="input" defaultValue="11:00" required /></div></div></div>
          <div className="field"><label htmlFor="lu">{t("collab.joinUrl")}</label><input id="lu" name="joinUrl" type="url" className="input" placeholder="https://" /><span className="hint">{t("collab.joinHelp")}</span></div>
        </ActionForm></section>}
      <Link className="btn" href={base}>{t("common.back")}</Link>
    </>
  );
}
