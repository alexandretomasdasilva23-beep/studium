import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { searchPersonal } from "@/server/services/learning";
import { PageHead, Empty } from "@/components/Shell";

export const metadata = { title: "Pesquisa" };
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams; const user = await requireUser(); const { t } = await getT();
  const hits = q.trim().length >= 2 ? await searchPersonal(await getDb(), actorOf(user), q) : [];
  return (
    <>
      <PageHead title={t("search.title")} sub={q} />
      <form action="/app/pesquisa" role="search" className="row"><input className="input" name="q" defaultValue={q} aria-label={t("nav.search")} placeholder={t("search.placeholder")} /><button className="btn primary" type="submit">{t("common.search")}</button></form>
      {q.trim().length < 2 ? <p className="muted">{t("search.minChars")}</p> : hits.length === 0 ? <Empty title={t("search.empty", { q })} /> : (
        <ul className="list card" style={{ padding: "var(--sp-2) var(--sp-4)" }}>{hits.map((h) => (
          <li key={h.type + h.id}><Link className="list-item" href={h.href}><span className="badge">{t(`search.type.${h.type}` as "search.type.document")}</span><span className="grow" style={{ minWidth: 0 }}><strong className="trunc" style={{ display: "block" }}>{h.title}</strong>{h.snippet && <span className="small muted trunc" style={{ display: "block" }}>{h.snippet.replace(/\s+/g, " ")}</span>}</span></Link></li>))}</ul>
      )}
    </>
  );
}
