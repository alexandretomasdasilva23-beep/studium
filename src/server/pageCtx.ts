import "server-only";
import { notFound } from "next/navigation";
import { requireUser, actorOf, guarded } from "./session";
import { getDb } from "./db/client";
import { getT } from "./i18n";
import { requireSubject } from "./authz";
import { getOrgBySlug } from "./services/orgs";

/** Contexto de página de disciplina de organização: valida sessão, tenant (slug) e acesso à disciplina. */
export async function subjectPage(slug: string, id: string) {
  const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  const access = await guarded(() => requireSubject(db, actor, id));
  if (access.subject.orgId !== org.id) notFound();
  return { user, t, locale, db, actor, org, access, base: `/o/${org.slug}/disciplinas/${id}` };
}
