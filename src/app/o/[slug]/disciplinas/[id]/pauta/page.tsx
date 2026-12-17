import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { guarded } from "@/server/session";
import { gradebook } from "@/server/services/gradebook";
import { listPeriods } from "@/server/services/orgs";
import { Empty } from "@/components/Shell";
import { Icon } from "@/components/icons";

export const metadata = { title: "Pauta" };
type SP = { p?: string; q?: string; f?: string; o?: string };
export default async function Pauta({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<SP> }) {
  const { slug, id } = await params; const sp = await searchParams;
  const { t, db, actor, access, base } = await subjectPage(slug, id);
  const [g, periods] = await Promise.all([guarded(() => gradebook(db, actor, id, sp.p)), listPeriods(db, actor, access.subject.orgId!)]);
  const nq = (sp.q ?? "").trim().toLowerCase();
  const f = ["pending", "missing", "graded"].includes(sp.f ?? "") ? sp.f! : "all";
  let rows = g.rows.filter((r) => (!nq || r.name.toLowerCase().includes(nq))
    && (f === "all" || (f === "pending" && r.states.includes("pending")) || (f === "missing" && r.states.includes("missing")) || (f === "graded" && r.final !== null)));
  if (sp.o === "avg") rows = [...rows].sort((a, b) => (b.final ?? -1) - (a.final ?? -1));
  const avgs = g.rows.map((r) => r.final).filter((x): x is number => x !== null);
  const classAvg = avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 100) / 100 : null;
  const pending = g.rows.reduce((n, r) => n + r.states.filter((s) => s === "pending").length, 0);
  const missing = g.rows.reduce((n, r) => n + r.states.filter((s) => s === "missing").length, 0);
  const href = (patch: Partial<SP>) => { const m = { ...sp, ...patch }; const qs = Object.entries(m).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`).join("&"); return `${base}/pauta${qs ? `?${qs}` : ""}`; };
  const cls = (v: number | null) => (v === null ? "" : v < g.scale / 2 ? "var(--danger)" : "var(--text)");
  return (
    <div className="stack fade-in">
      <div className="row wrap between">
        <div><h2>{t("lms.gradebook")}</h2><p className="stat-note" style={{ margin: 0 }}>{t("gb.scaleLabel", { n: g.scale })} · {t("lms.avgNote")}</p></div>
        <a className="btn" href={`${base}/pauta/csv${sp.p ? `?p=${encodeURIComponent(sp.p)}` : ""}`} download><Icon name="download" />{t("lms.exportCsv")}</a>
      </div>
      <div className="stat-strip">
        <div><b>{g.rows.length}</b><span>{t("gb.summary.students")}</span></div>
        <div className="tone-accent"><b>{classAvg ?? "—"}</b><span>{t("gb.summary.avg")}</span></div>
        <div className={pending ? "tone-warn" : ""}><b>{pending}</b><span>{t("gb.summary.pending")}</span></div>
        <div className={missing ? "tone-warn" : ""}><b>{missing}</b><span>{t("gb.summary.missing")}</span></div>
      </div>
      <form className="toolbar" method="get" role="search">
        {sp.f && <input type="hidden" name="f" value={sp.f} />}{sp.o && <input type="hidden" name="o" value={sp.o} />}
        <div className="searchbox"><Icon name="search" /><label className="sr-only" htmlFor="gq">{t("gb.search")}</label><input id="gq" className="input" type="search" name="q" defaultValue={sp.q ?? ""} placeholder={t("gb.search")} /></div>
        {periods.length > 0 && <><label className="sr-only" htmlFor="pp">{t("gb.period")}</label><select id="pp" name="p" className="input" defaultValue={sp.p ?? ""}><option value="">{t("per.all")}</option>{periods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></>}
        <button className="btn">{t("common.filter")}</button>
        <div className="grow" />
        <div className="row wrap" role="group" aria-label={t("common.filter")}>
          {([["all", "gb.filter.all"], ["pending", "gb.filter.pending"], ["missing", "gb.filter.missing"], ["graded", "gb.filter.graded"]] as const).map(([k, l]) => <Link key={k} className="chip" aria-current={f === k ? "true" : undefined} href={href({ f: k === "all" ? undefined : k })}>{t(l)}</Link>)}
          <Link className="chip" aria-current={sp.o === "avg" ? "true" : undefined} href={href({ o: sp.o === "avg" ? undefined : "avg" })}>{t("gb.sort.avg")}</Link>
        </div>
      </form>
      {g.rows.length === 0 ? <Empty title={t("gb.empty")} /> : g.items.length === 0 ? <Empty title={t("gb.emptyItems")} /> : (
        <div className="panel gb-wrap">
          <table className="table gb dense">
            <thead><tr>
              <th scope="col">{t("lms.student")}</th>
              {g.items.map((i) => <th scope="col" key={i.kind + i.id} className="num" style={{ minWidth: 120 }}><span className="trunc" style={{ display: "block", maxWidth: 160, marginLeft: "auto" }} title={i.title}>{i.title}</span><span className="hint" style={{ textTransform: "none", letterSpacing: 0 }}>{t("gb.weight", { n: i.weight })}</span></th>)}
              <th scope="col" className="num final">{t("lms.average")}</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.studentId}>
                  <th scope="row" className="wrap-anywhere" style={{ textAlign: "left", fontWeight: 600 }}>{r.name}</th>
                  {r.cells.map((c, i) => (
                    <td key={i} className="num">
                      {c !== null ? <span className="cell-ok" style={{ color: cls(c) }}>{c}</span>
                        : r.states[i] === "pending" ? <span className="status warn">{t("gb.pending")}</span>
                        : r.states[i] === "missing" ? <span className="status bad">{t("gb.missing")}</span>
                        : <span className="none">—</span>}
                    </td>
                  ))}
                  <td className="num final">{r.final ?? <span className="none">{t("gb.noGrade")}</span>}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={g.items.length + 2}><span className="muted">{t("sj.noFilter")}</span></td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
