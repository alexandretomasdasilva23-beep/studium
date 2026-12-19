import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listDefinitions } from "@/server/catalog/service";
import { AREAS, LEVELS } from "@/server/catalog/data";
import { listPersonalSubjects } from "@/server/services/learning";
import { CatalogPicker } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { addCatalogSubjectsAction } from "@/server/actions/v4";

export const metadata = { title: "Adicionar disciplinas" };
export default async function AddSubjects() {
  const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb();
  const [defs, mine] = await Promise.all([listDefinitions(db, locale), listPersonalSubjects(db, actorOf(user))]);
  const have = mine.map((s) => (s as unknown as { definitionId: string | null }).definitionId).filter((x): x is string => !!x);
  return (
    <>
      <PageHead crumbs={[{ href: "/app/disciplinas", label: t("nav.subjects") }, { label: t("cat.add") }]} title={t("cat.title")} sub={t("cat.sub")}
        actions={<Link className="btn" href="/app/disciplinas#h-new">{t("cat.custom")}</Link>} />
      <CatalogPicker action={addCatalogSubjectsAction} defs={defs} disabledIds={have} submit={t("cat.addSelected")}
        areas={AREAS.map((a) => [a, t(`area.${a}` as "area.matematica")])} levels={LEVELS.map((l) => [l, t(`level.${l}` as "level.basico")])}
        labels={{ search: t("cat.search"), all: t("cat.allAreas"), allLevels: t("cat.allLevels"), selected: t("cat.selected"), none: t("cat.none"), noResults: t("cat.noResults"), level: t("cat.level"), results: t("cat.results"), added: t("cat.alreadyAdded") }} />
      <p className="meta">{t("cat.disclaimer")}</p>
    </>
  );
}
