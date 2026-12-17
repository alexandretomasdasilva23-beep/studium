import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { gradebook } from "@/server/services/gradebook";
import { PageHead } from "@/components/Shell";

export const metadata = { title: "Pauta" };
export default async function Pauta({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, db, actor, access, base } = await subjectPage(slug, id);
  const g = await guarded(() => gradebook(db, actor, id));
  return (
    <>
      <PageHead crumbs={[{ href: base, label: access.subject.name }, { label: t("lms.gradebook") }]} title={t("lms.gradebook")} sub={`${t("lms.avgNote")} ${t("grp.scale", { n: g.scale })}`} actions={<a className="btn" href={`${base}/pauta/csv`} download>{t("lms.exportCsv")}</a>} />
      <section className="card table-wrap"><table className="table"><thead><tr><th scope="col">{t("lms.student")}</th>{g.items.map((i) => <th scope="col" key={i.kind + i.id}>{i.title}<div className="hint">×{i.weight}</div></th>)}<th scope="col">{t("lms.average")}</th></tr></thead>
        <tbody>{g.rows.map((r) => <tr key={r.studentId}><th scope="row" className="wrap-anywhere" style={{ textAlign: "left" }}>{r.name}</th>{r.cells.map((c, i) => <td key={i}>{c ?? "—"}</td>)}<td><strong>{r.final ?? "—"}</strong></td></tr>)}</tbody></table>
        {g.rows.length === 0 && <p className="muted">{t("org.noMembers")}</p>}</section>
      <Link className="btn" href={base}>{t("common.back")}</Link>
    </>
  );
}
