import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { listMessages, listReports, channelPreviews, markChannelRead } from "@/server/services/collab";
import { postMessageAction, deleteMessageAction, reportMessageAction, lockChatAction } from "@/server/actions/collab";
import { ChatComposer, ScrollToEnd } from "@/components/client";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Icon } from "@/components/icons";
import { fmtDay, fmtTime, todayKey } from "@/lib/format";
import { utcToWall, wallDateKey } from "@/lib/tz";

export const metadata = { title: "Discussões" };
export default async function Discussions({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, locale, user, db, actor, access, org, base } = await subjectPage(slug, id);
  const [data, channels] = await Promise.all([guarded(() => listMessages(db, actor, id)), channelPreviews(db, actor, org.id)]);
  await markChannelRead(db, actor, id);
  const reports = data.canModerate ? await listReports(db, actor, id) : [];
  const today = todayKey(user.timezone);
  let lastDay = "";
  return (
    <div className="stack fade-in">
      <AutoRefresh />
      {data.locked && <div className="alert info" role="status">{t("collab.locked")}</div>}
      <div className="chat">
        <aside className="chat-side" aria-label={t("chat.channels")}>
          <h2>{t("chat.channels")}</h2>
          <div style={{ overflowY: "auto" }}>
            {channels.map((c) => (
              <Link key={c.id} className="chan" href={`/o/${org.slug}/disciplinas/${c.id}/mensagens`} aria-current={c.id === id ? "true" : undefined}>
                <span className="dot" data-color={c.color} style={{ marginTop: 7 }} />
                <span style={{ minWidth: 0 }}><b className="trunc">{c.name}</b><span className="prev" style={{ display: "block" }}>{c.last ? `${c.last.authorName.split(" ")[0]}: ${c.last.body}` : t("chat.noPreview")}</span></span>
              </Link>
            ))}
          </div>
        </aside>
        <section className="chat-main" aria-label={access.subject.name}>
          <div className="chat-top">
            <div style={{ minWidth: 0 }}><strong className="trunc" style={{ display: "block" }}>{access.subject.name}</strong><span className="small muted">{t("collab.messagesNote").split(".")[0]}.</span></div>
            {data.canModerate && <form action={lockChatAction}><input type="hidden" name="subjectId" value={id} /><input type="hidden" name="locked" value={data.locked ? "0" : "1"} /><button className="btn sm"><Icon name="lock" />{data.locked ? t("collab.unlock") : t("collab.lock")}</button></form>}
          </div>
          <div className="chat-feed" aria-live="polite">
            {data.messages.length === 0 && <div className="empty" style={{ margin: "auto", border: 0 }}><Icon name="chat" /><p>{t("chat.empty")}</p></div>}
            {data.messages.map((m) => {
              const day = wallDateKey(utcToWall(m.createdAt, user.timezone)); const sep = day !== lastDay; lastDay = day;
              return (
                <div key={m.id}>
                  {sep && <div className="day-sep">{day === today ? t("common.today") : fmtDay(day, locale)}</div>}
                  <div className={`msg${m.kind === "announcement" ? " announce" : ""}`}>
                    <span className="avatar sm" aria-hidden="true">{m.deleted ? "·" : m.authorName.slice(0, 1).toUpperCase()}</span>
                    <div style={{ minWidth: 0 }}>
                      {m.deleted ? <p className="muted" style={{ margin: 0 }}><em>{t("collab.removed")}</em></p> : (
                        <>
                          <div><span className="who">{m.authorId === actor.id ? t("chat.you") : m.authorName}</span><span className="when">{fmtTime(m.createdAt, user.timezone, locale)}</span></div>
                          <div className="txt">{m.body}</div>
                          <div className="row msg-actions" style={{ gap: "var(--sp-2)", marginTop: 2 }}>
                            {m.canDelete && <form action={deleteMessageAction}><input type="hidden" name="id" value={m.id} /><button className="btn sm ghost" aria-label={`${t("common.delete")} — ${m.authorName}`}>{t("common.delete")}</button></form>}
                            {m.authorId !== actor.id && <form action={reportMessageAction}><input type="hidden" name="id" value={m.id} /><button className="btn sm ghost" aria-label={`${t("collab.report")} — ${m.authorName}`}>{t("collab.report")}</button></form>}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <ScrollToEnd />
          </div>
          {data.canPost ? <ChatComposer action={postMessageAction} subjectId={id} placeholder={t("collab.write")} send={t("collab.send")} canAnnounce={data.canModerate} announceLabel={t("collab.asAnnouncement")} hint={`${t("chat.composeHint")} · ${t("chat.polling")}`} /> : <div className="composer"><p className="muted" style={{ margin: 0 }}>{t("collab.readOnly")}</p></div>}
        </section>
      </div>
      {reports.length > 0 && (
        <section className="panel"><div className="panel-head"><h2>{t("collab.reports")}</h2></div>{reports.map((r) => <div key={r.messageId} className="data-row"><span className="wrap-anywhere"><strong>{r.authorName}</strong>: {r.body.slice(0, 160)}</span><span className="badge warn">{r.reports}</span></div>)}</section>
      )}
    </div>
  );
}
