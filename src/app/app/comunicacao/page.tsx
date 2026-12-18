import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { commHub } from "@/server/services/collab";
import { CommHub } from "@/components/CommHub";
import { PageHead } from "@/components/Shell";

export const metadata = { title: "Comunicação" };
export default async function Comm() {
  const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const channels = await commHub(db, actor);
  return (<><PageHead title={t("nav.communication")} sub={t("comm.hubSub")} /><CommHub channels={channels} t={t} tz={user.timezone} locale={locale} showOrg /><p className="small muted">{t("comm.personalNote")}</p><p className="small muted">{t("comm.directNote")}</p></>);
}
