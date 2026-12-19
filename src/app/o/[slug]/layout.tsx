import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug, listMyOrgs } from "@/server/services/orgs";
import { unreadCount } from "@/server/services/notifications";
import { Shell } from "@/components/Shell";
import { listOrgSubjects } from "@/server/services/learning";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireUser(); const { t } = await getT(); const db = await getDb();
  const org = await guarded(() => getOrgBySlug(db, actorOf(user), slug)); // não-membro → 404
  const actor = actorOf(user);
  const [orgs, subjects, unread] = await Promise.all([listMyOrgs(db, actor), org.role === "guardian" ? Promise.resolve([]) : listOrgSubjects(db, actor, org.id).catch(() => []), unreadCount(db, actor)]);
  const shortcuts = subjects.slice(0, 6).map((s) => ({ id: s.id, name: s.name, color: s.color, href: `/o/${org.slug}/disciplinas/${s.id}` }));
  return <Shell shortcuts={shortcuts} unread={unread} user={user} orgs={orgs} space={{ kind: "org", org }} t={t}>{children}</Shell>;
}
