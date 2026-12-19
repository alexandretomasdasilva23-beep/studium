import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { listMyOrgs } from "@/server/services/orgs";
import { getT } from "@/server/i18n";
import { unreadCount } from "@/server/services/notifications";
import { Shell } from "@/components/Shell";
import { listPersonalSubjects } from "@/server/services/learning";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { t } = await getT();
  const db = await getDb();
  const actor = actorOf(user);
  const [orgs, subjects, unread] = await Promise.all([listMyOrgs(db, actor), listPersonalSubjects(db, actor), unreadCount(db, actor)]); // em paralelo: menos idas à base de dados
  const shortcuts = subjects.slice(0, 5).map((s) => ({ id: s.id, name: s.name, color: s.color, href: `/app/disciplinas/${s.id}` }));
  return <Shell shortcuts={shortcuts} unread={unread} user={user} orgs={orgs} space={{ kind: "personal" }} t={t}>{children}</Shell>;
}
