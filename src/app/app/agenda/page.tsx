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
export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ vista?: string; data?: string; tipo?: string }> }) {
  const sp = await searchParams; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const view = viewParam(sp.vista);
  const anchor = isDateKey(sp.data) ? sp.data : todayKey(user.timezone);
  const [from, to] = rangeFor(view, anchor, user.timezone);
  const [items, subjects] = await Promise.all([agenda(db, actor, from, to), listPersonalSubjects(db, actor)]);
  return (
    <>
      <PageHead title={t("agenda.title")} actions={<Link className="btn sm" href="/app/export/agenda.ics" prefetch={false}>{t("agenda.exportIcs")}</Link>} />
      <EventForm t={t} subjects={subjects} tz={user.timezone} />
      <AgendaView items={items} view={view} anchor={anchor} basePath="/app/agenda" tz={user.timezone} t={t} locale={locale} showOrg kinds={sp.tipo} />
      {items.length === 0 && <p className="muted">{t("agenda.empty")}</p>}
    </>
  );
}
