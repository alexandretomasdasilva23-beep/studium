import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { agenda } from "@/server/services/calendar";
import { listPersonalSubjects } from "@/server/services/learning";
import { AgendaView, rangeFor, viewParam } from "@/components/AgendaView";
import { EventForm } from "@/components/EventForm";
import { PageHead } from "@/components/Shell";
import { isDateKey, todayKey } from "@/lib/format";
import Link from "next/link";

export const metadata = { title: "Agenda" };
export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ vista?: string; data?: string; tipo?: string; fonte?: string }> }) {
  const sp = await searchParams; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const view = viewParam(sp.vista); const fonte = sp.fonte === "pessoal" || sp.fonte === "escolas" ? sp.fonte : "tudo";
  const anchor = isDateKey(sp.data) ? sp.data : todayKey(user.timezone);
  const [from, to] = rangeFor(view, anchor, user.timezone);
  const [items, subjects] = await Promise.all([agenda(db, actor, from, to, undefined, fonte === "pessoal" ? "personal" : fonte === "escolas" ? "org" : undefined), listPersonalSubjects(db, actor)]);
  return (
    <>
      <PageHead title={t("agenda.title")} actions={<Link className="btn sm" href="/app/export/agenda.ics" prefetch={false}>{t("agenda.exportIcs")}</Link>} />
      <div className="row wrap" data-testid="sources">
        <span className="small muted">{t("agenda.source")}:</span>
        <nav className="seg" aria-label={t("agenda.source")}>
          {([["tudo", "agenda.srcAll"], ["pessoal", "agenda.srcPersonal"], ["escolas", "agenda.srcSchools"]] as const).map(([k, l]) => {
            const q = new URLSearchParams({ ...(sp.vista ? { vista: sp.vista } : {}), ...(sp.data ? { data: sp.data } : {}), ...(sp.tipo ? { tipo: sp.tipo } : {}), ...(k !== "tudo" ? { fonte: k } : {}) }).toString();
            return <Link key={k} href={`/app/agenda${q ? `?${q}` : ""}`} aria-current={fonte === k ? "page" : undefined}>{t(l)}</Link>;
          })}
        </nav>
        <span className="small muted">{t("agenda.srcNote")}</span>
      </div>
      <EventForm t={t} subjects={subjects} tz={user.timezone} />
      <AgendaView items={items} view={view} anchor={anchor} basePath={fonte === "tudo" ? "/app/agenda" : `/app/agenda?fonte=${fonte}`} tz={user.timezone} t={t} locale={locale} showOrg kinds={sp.tipo} />
      {items.length === 0 && <p className="muted">{t("agenda.empty")}</p>}
    </>
  );
}
