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
  const orgs = await listMyOrgs(db, actorOf(user));
  const shortcuts = (await listPersonalSubjects(db, actorOf(user))).slice(0, 5).map((s) => ({ id: s.id, name: s.name, color: s.color, href: `/app/disciplinas/${s.id}` }));
  return <Shell shortcuts={shortcuts} unread={await unreadCount(await getDb(), actorOf(user))} user={user} orgs={orgs} space={{ kind: "personal" }} t={t}>{children}</Shell>;
}
