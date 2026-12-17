import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { listMyOrgs } from "@/server/services/orgs";
import { getT } from "@/server/i18n";
import { unreadCount } from "@/server/services/notifications";
import { Shell } from "@/components/Shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { t } = await getT();
  const orgs = await listMyOrgs(await getDb(), actorOf(user));
  return <Shell unread={await unreadCount(await getDb(), actorOf(user))} user={user} orgs={orgs} space={{ kind: "personal" }} t={t}>{children}</Shell>;
}
