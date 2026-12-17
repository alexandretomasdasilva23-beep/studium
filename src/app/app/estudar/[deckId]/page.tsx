import Link from "next/link";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getDeck } from "@/server/services/study";
import { ActionForm } from "@/components/client";
import { PageHead, Empty } from "@/components/Shell";
import { addCardAction, deleteCardAction, deleteDeckAction, importCsvAction } from "@/server/actions/personal";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Baralho" };
export default async function DeckPage({ params }: { params: Promise<{ deckId: string }> }) {
  const { deckId } = await params; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb();
  const { deck, cards } = await guarded(() => getDeck(db, actorOf(user), deckId));
  const due = cards.filter((c) => c.dueAt <= new Date()).length;
  return (
    <>
      <PageHead crumbs={[{ href: "/app/estudar", label: t("study.title") }, { label: deck.title }]} title={deck.title}
        actions={<>{cards.length > 0 && <a className="btn" href={`/app/estudar/${deck.id}/exportar`} download>{t("study.csvExport")}</a>}<Link className="btn primary" href={`/app/estudar/${deck.id}/rever`} aria-disabled={due === 0}>{t("study.review")} ({due})</Link></>} />
      <div className="cols">
        <div className="stack">
          {cards.length === 0 ? <Empty title={t("study.noDecks")} /> : (
            <ul className="list card" style={{ padding: "var(--sp-2) var(--sp-4)" }}>{cards.map((c) => (
              <li key={c.id} className="row" style={{ padding: "var(--sp-3) 0" }}>
                <div className="grow wrap-anywhere"><strong>{c.front}</strong>{c.kind === "basic" && <div className="muted">{c.back}</div>}<div className="hint">{c.kind === "cloze" ? t("study.cloze") : t("study.basic")} · {fmtDateTime(c.dueAt, user.timezone, locale)}{c.lapses > 0 && ` · ${c.lapses}×`}</div></div>
                <form action={deleteCardAction}><input type="hidden" name="id" value={c.id} /><button className="btn sm danger" type="submit" aria-label={`${t("common.delete")}: ${c.front.slice(0, 30)}`}>{t("common.delete")}</button></form>
              </li>))}</ul>
          )}
        </div>
        <div className="stack">
          <section className="card"><h2>{t("study.addCard")}</h2>
            <ActionForm action={addCardAction} submit={t("study.addCard")}>
              <input type="hidden" name="deckId" value={deck.id} />
              <div className="field"><label htmlFor="ck">{t("common.kind")}</label><select id="ck" name="kind" className="input"><option value="basic">{t("study.basic")}</option><option value="cloze">{t("study.cloze")}</option></select></div>
              <div className="field"><label htmlFor="cf">{t("study.front")}</label><textarea id="cf" name="front" className="input" rows={2} required maxLength={4000} /><span className="hint">{t("studio.clozeHelp")}</span></div>
              <div className="field"><label htmlFor="cb">{t("study.back")}</label><textarea id="cb" name="back" className="input" rows={2} maxLength={4000} /></div>
            </ActionForm></section>
          <section className="card"><h2>{t("study.csvImport")}</h2>
            <ActionForm action={importCsvAction} submit={t("common.import")} submitClass="btn">
              <input type="hidden" name="deckId" value={deck.id} />
              <div className="field"><label htmlFor="cv">CSV</label><input id="cv" name="file" type="file" accept=".csv,text/csv" className="input" /></div>
            </ActionForm></section>
          <form action={deleteDeckAction}><input type="hidden" name="id" value={deck.id} /><button className="btn danger sm" type="submit">{t("study.deleteDeck")}</button></form>
        </div>
      </div>
    </>
  );
}
