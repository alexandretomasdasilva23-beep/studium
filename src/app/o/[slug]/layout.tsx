import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug, listMyOrgs } from "@/server/services/orgs";
import { unreadCount } from "@/server/services/notifications";
import { Shell } from "@/components/Shell";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireUser(); const { t } = await getT(); const db = await getDb();
  const org = await guarded(() => getOrgBySlug(db, actorOf(user), slug)); // não-membro → 404
  const orgs = await listMyOrgs(db, actorOf(user));
  return <Shell unread={await unreadCount(await getDb(), actorOf(user))} user={user} orgs={orgs} space={{ kind: "org", org }} t={t}>{children}</Shell>;
}
