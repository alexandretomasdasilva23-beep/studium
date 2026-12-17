import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug, listClassGroups } from "@/server/services/orgs";
import { agenda } from "@/server/services/calendar";
import { listOrgSubjects } from "@/server/services/learning";
import { AgendaView, rangeFor, viewParam } from "@/components/AgendaView";
import { EventForm } from "@/components/EventForm";
import { PageHead } from "@/components/Shell";
import { isDateKey, todayKey } from "@/lib/format";

export const metadata = { title: "Agenda" };
export default async function OrgAgenda({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ vista?: string; data?: string; tipo?: string }> }) {
  const { slug } = await params; const sp = await searchParams; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  const view = viewParam(sp.vista);
  const anchor = isDateKey(sp.data) ? sp.data : todayKey(user.timezone);
  const [from, to] = rangeFor(view, anchor, user.timezone);
  const manager = ["org_admin", "coordinator"].includes(org.role);
  const [items, groups, subjects] = await Promise.all([agenda(db, actor, from, to, org.id), listClassGroups(db, actor, org.id), listOrgSubjects(db, actor, org.id)]);
  const canCreate = manager || org.role === "teacher";
  return (
    <>
      <PageHead title={`${t("agenda.title")} · ${org.name}`} />
      {canCreate && <EventForm t={t} orgId={org.id} subjects={subjects.map((s) => ({ id: s.id, name: `${s.name} (${s.groupName})` }))} groups={groups} canSchoolWide={manager} kinds={["class", "exam", "assignment", "meeting", "school"]} tz={user.timezone} />}
      <AgendaView items={items} view={view} anchor={anchor} basePath={`/o/${org.slug}/agenda`} tz={user.timezone} t={t} locale={locale} kinds={sp.tipo} />
    </>
  );
}
