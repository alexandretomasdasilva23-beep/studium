import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { dueCards } from "@/server/services/study";
import { Review } from "@/components/Review";
import { PageHead } from "@/components/Shell";

export async function ReviewPage({ deckId }: { deckId?: string }) {
  const user = await requireUser(); const { t } = await getT(); const db = await getDb();
  const cards = await guarded(() => dueCards(db, actorOf(user), deckId, 50));
  const labels = Object.fromEntries(["reveal", "again", "hard", "good", "easy", "finished", "nothingDue", "remaining", "trying", "intervalNote"].map((k) => [k, t(`study.${k}` as "study.again")]));
  return (
    <>
      <PageHead crumbs={[{ href: "/app/estudar", label: t("study.title") }, { label: t("study.review") }]} title={t("study.review")} />
      <div style={{ maxWidth: 680, width: "100%", margin: "0 auto" }}>
        <Review cards={cards.map((c) => ({ id: c.id, kind: c.kind, front: c.front, back: c.back, intervalDays: c.intervalDays, ease: c.ease, reps: c.reps, lapses: c.lapses }))} labels={{ ...labels, back: t("common.back"), error: t("err.generic") }} backHref="/app/estudar" />
      </div>
    </>
  );
}
