import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug } from "@/server/services/orgs";
import { commHub } from "@/server/services/collab";
import { CommHub } from "@/components/CommHub";
import { PageHead } from "@/components/Shell";

export const metadata = { title: "Comunicação" };
export default async function OrgComm({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  if (org.role === "guardian") await guarded(async () => { throw new (await import("@/server/errors")).NotFoundError(); });
  const channels = await commHub(db, actor, org.id);
  return (<><PageHead title={`${t("nav.communication")} · ${org.name}`} sub={t("comm.hubSub")} /><CommHub channels={channels} t={t} tz={user.timezone} locale={locale} showOrg={false} /><p className="small muted">{t("comm.directNote")}</p></>);
}
