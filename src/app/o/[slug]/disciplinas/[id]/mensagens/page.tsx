import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { listMessages, listReports } from "@/server/services/collab";
import { postMessageAction, deleteMessageAction, reportMessageAction, lockChatAction } from "@/server/actions/collab";
import { ActionForm } from "@/components/client";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PageHead } from "@/components/Shell";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Mensagens" };
export default async function Mensagens({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, locale, user, db, actor, access, base } = await subjectPage(slug, id);
  const data = await guarded(() => listMessages(db, actor, id));
  const reports = data.canModerate ? await listReports(db, actor, id) : [];
  return (
    <>
      <AutoRefresh />
      <PageHead crumbs={[{ href: base, label: access.subject.name }, { label: t("collab.messages") }]} title={t("collab.messages")} sub={t("collab.messagesNote")}
        actions={data.canModerate ? <form action={lockChatAction}><input type="hidden" name="subjectId" value={id} /><input type="hidden" name="locked" value={data.locked ? "0" : "1"} /><button className="btn">{data.locked ? t("collab.unlock") : t("collab.lock")}</button></form> : undefined} />
      {data.locked && <div className="alert info" role="status">{t("collab.locked")}</div>}
      <section className="card stack" aria-label={t("collab.messages")}>
        {data.messages.length === 0 && <p className="muted">{t("collab.noMessages")}</p>}
        <ul className="list" aria-live="polite">
          {data.messages.map((m) => (
            <li key={m.id} className="list-item" style={{ alignItems: "flex-start" }}>
              <div className="grow wrap-anywhere">
                <div className="small muted">{m.deleted ? "" : <strong>{m.authorName}</strong>} {m.kind === "announcement" && <span className="badge accent">{t("collab.announcement")}</span>} · {fmtDateTime(m.createdAt, user.timezone, locale)}</div>
                {m.deleted ? <p className="muted"><em>{t("collab.removed")}</em></p> : <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{m.body}</p>}
              </div>
              {!m.deleted && <div className="row">
                {m.canDelete && <form action={deleteMessageAction}><input type="hidden" name="id" value={m.id} /><button className="btn sm" aria-label={`${t("common.delete")} — ${m.authorName}`}>{t("common.delete")}</button></form>}
                {m.authorId !== actor.id && <form action={reportMessageAction}><input type="hidden" name="id" value={m.id} /><button className="btn sm" aria-label={`${t("collab.report")} — ${m.authorName}`}>{t("collab.report")}</button></form>}
              </div>}
            </li>
          ))}
        </ul>
        {data.canPost ? (
          <ActionForm action={postMessageAction} submit={t("collab.send")}>
            <input type="hidden" name="subjectId" value={id} />
            <div className="field"><label htmlFor="msg">{t("collab.write")}</label><textarea id="msg" name="body" className="input" rows={3} maxLength={4000} required /></div>
            {data.canModerate && <label className="row"><input type="checkbox" name="kind" value="announcement" /> {t("collab.asAnnouncement")}</label>}
          </ActionForm>
        ) : <p className="muted">{t("collab.readOnly")}</p>}
      </section>
      {reports.length > 0 && <section className="card"><h2>{t("collab.reports")}</h2><ul className="list">{reports.map((r) => <li key={r.messageId} className="list-item"><span className="grow wrap-anywhere"><strong>{r.authorName}</strong>: {r.body.slice(0, 160)}</span><span className="badge warn">{r.reports}</span><form action={deleteMessageAction}><input type="hidden" name="id" value={r.messageId} /><button className="btn sm">{t("common.delete")}</button></form></li>)}</ul></section>}
      <Link className="btn" href={base}>{t("common.back")}</Link>
    </>
  );
}
