import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { listBank } from "@/server/services/quizzes";
import { deleteBankAction } from "@/server/actions/lms";
import { PageHead } from "@/components/Shell";

export const metadata = { title: "Banco de perguntas" };
export default async function Bank({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ tag?: string }> }) {
  const { slug, id } = await params; const sp = await searchParams;
  const { t, db, actor, access, base } = await subjectPage(slug, id);
  const items = await guarded(() => listBank(db, actor, id, sp.tag));
  return (
    <>
      <PageHead crumbs={[{ href: base, label: access.subject.name }, { label: t("bank.title") }]} title={t("bank.title")} sub={t("bank.note")} />
      <form className="card row wrap" method="get"><div className="field"><label htmlFor="bt">{t("bank.tag")}</label><input id="bt" name="tag" className="input" defaultValue={sp.tag ?? ""} /></div><button className="btn" type="submit">{t("common.search")}</button></form>
      <section className="card">{items.length === 0 ? <p className="muted">{t("bank.empty")}</p> : <ul className="list">{items.map((b) => (
        <li key={b.id} className="list-item"><span className="grow wrap-anywhere">{b.prompt}<div className="small muted"><span className="badge">{t(`lms.q.${b.kind}` as "lms.q.mcq")}</span> {b.points} {t("lms.points").toLowerCase()} {b.tag && <span className="badge accent">{b.tag}</span>}</div></span>
          <form action={deleteBankAction}><input type="hidden" name="id" value={b.id} /><button className="btn sm danger" aria-label={`${t("common.delete")}: ${b.prompt.slice(0, 40)}`}>{t("common.delete")}</button></form></li>))}</ul>}</section>
      <Link className="btn" href={base}>{t("common.back")}</Link>
    </>
  );
}
