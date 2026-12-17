import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { gradebook } from "@/server/services/gradebook";
import { listPeriods } from "@/server/services/orgs";
import { PageHead } from "@/components/Shell";

export const metadata = { title: "Pauta" };
export default async function Pauta({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ p?: string }> }) {
  const { slug, id } = await params; const sp = await searchParams;
  const { t, db, actor, access, base } = await subjectPage(slug, id);
  const [g, periods] = await Promise.all([guarded(() => gradebook(db, actor, id, sp.p)), listPeriods(db, actor, access.subject.orgId!)]);
  return (
    <>
      <PageHead crumbs={[{ href: base, label: access.subject.name }, { label: t("lms.gradebook") }]} title={t("lms.gradebook")} sub={`${t("lms.avgNote")} ${t("grp.scale", { n: g.scale })}`} actions={<a className="btn" href={`${base}/pauta/csv${sp.p ? `?p=${encodeURIComponent(sp.p)}` : ""}`} download>{t("lms.exportCsv")}</a>} />
      {periods.length > 0 && <form className="card row wrap" method="get"><div className="field"><label htmlFor="pp">{t("per.title")}</label><select id="pp" name="p" className="input" defaultValue={sp.p ?? ""}><option value="">{t("per.all")}</option>{periods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div><button className="btn" type="submit">{t("per.apply")}</button></form>}
      <section className="card table-wrap"><table className="table"><thead><tr><th scope="col">{t("lms.student")}</th>{g.items.map((i) => <th scope="col" key={i.kind + i.id}>{i.title}<div className="hint">×{i.weight}</div></th>)}<th scope="col">{t("lms.average")}</th></tr></thead>
        <tbody>{g.rows.map((r) => <tr key={r.studentId}><th scope="row" className="wrap-anywhere" style={{ textAlign: "left" }}>{r.name}</th>{r.cells.map((c, i) => <td key={i}>{c ?? "—"}</td>)}<td><strong>{r.final ?? "—"}</strong></td></tr>)}</tbody></table>
        {g.rows.length === 0 && <p className="muted">{t("org.noMembers")}</p>}</section>
      <Link className="btn" href={base}>{t("common.back")}</Link>
    </>
  );
}
