import Link from "next/link";
import type { HubChannel } from "@/server/services/collab";
import type { TFn, Locale } from "@/i18n";
import { Icon } from "./icons";
import { Empty } from "./Shell";
import { fmtDateTime } from "@/lib/format";

/** Central de comunicação: canais reais das turmas a que o utilizador pertence, com não lidas calculadas. */
export function CommHub({ channels, t, tz, locale, showOrg }: { channels: HubChannel[]; t: TFn; tz: string; locale: Locale; showOrg: boolean }) {
  if (channels.length === 0) return <Empty title={t("comm.noneTitle")} body={t("comm.noneBody")} />;
  const totalUnread = channels.reduce((n, c) => n + c.unread, 0);
  return (
    <section className="panel" data-testid="comm-hub" aria-label={t("nav.communication")}>
      <div className="panel-head"><h2>{t("comm.channels")}</h2><span className="small muted" data-testid="comm-total">{totalUnread ? t("comm.unread", { n: totalUnread }) : t("comm.allRead")}</span></div>
      {channels.map((c) => (
        <Link key={c.subjectId} href={`/o/${c.orgSlug}/disciplinas/${c.subjectId}/mensagens`} className="data-row" data-testid="channel" style={{ textDecoration: "none", color: "inherit" }}>
          <span className="row" style={{ minWidth: 0 }}>
            <span className="ico-tile" style={{ color: `var(--c-${c.color}, var(--accent))` }}><Icon name="chat" /></span>
            <span style={{ minWidth: 0 }}>
              <span className="row wrap"><strong className="trunc">{c.subjectName}</strong>{c.groupName && <span className="badge">{c.groupName}</span>}{showOrg && <span className="small muted">{c.orgName}</span>}
                {c.announcements > 0 && <span className="badge warn">{t("comm.annBadge")}</span>}</span>
              <span className="small muted wrap-anywhere" style={{ display: "block" }}>
                {c.lastBody ? <>{c.lastKind === "announcement" ? <strong>{t("comm.announce")}: </strong> : null}{c.lastAuthor}: {c.lastBody.slice(0, 120)}</> : t("comm.noMessages")}
              </span>
            </span>
          </span>
          <span className="row">
            {c.lastAt && <span className="small muted hide-sm">{fmtDateTime(c.lastAt, tz, locale)}</span>}
            {c.unread > 0 && <span className="badge accent" data-testid="unread">{c.unread}</span>}
          </span>
        </Link>
      ))}
    </section>
  );
}
