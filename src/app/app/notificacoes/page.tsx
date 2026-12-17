import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listNotifications } from "@/server/services/notifications";
import { PageHead, Empty } from "@/components/Shell";
import { markNotificationsAction } from "@/server/actions/lms";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Notificações" };
export default async function Notifications() {
  const user = await requireUser(); const { t, locale } = await getT();
  const items = await listNotifications(await getDb(), actorOf(user));
  const unread = items.filter((i) => !i.readAt).length;
  return (
    <>
      <PageHead title={t("notif.title")} actions={unread > 0 ? <form action={markNotificationsAction}><button className="btn" type="submit">{t("notif.markAll")}</button></form> : undefined} />
      {items.length === 0 ? <Empty title={t("notif.empty")} /> : (
        <ul className="list card" style={{ padding: "var(--sp-2) var(--sp-4)" }}>{items.map((n) => (
          <li key={n.id} className="row" style={{ padding: "var(--sp-3) 0" }}>
            <span className={`dot${n.readAt ? "" : ""}`} style={{ background: n.readAt ? "var(--border-strong)" : "var(--accent)" }} aria-hidden="true" />
            <div className="grow wrap-anywhere"><span className="badge">{t(`notif.k.${n.kind}` as "notif.k.grade")}</span> {n.href ? <Link href={n.href}><strong>{n.title}</strong></Link> : <strong>{n.title}</strong>}<div className="hint">{fmtDateTime(n.createdAt, user.timezone, locale)}{!n.readAt && ` · ●`}</div></div>
            {!n.readAt && <form action={markNotificationsAction}><input type="hidden" name="id" value={n.id} /><button className="btn sm ghost" type="submit" aria-label={`${t("notif.markAll")}: ${n.title}`}>✓</button></form>}
          </li>))}</ul>
      )}
    </>
  );
}
