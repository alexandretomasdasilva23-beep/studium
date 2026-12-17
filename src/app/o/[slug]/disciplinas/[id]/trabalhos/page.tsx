import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { listAssignments } from "@/server/services/assignments";
import { Empty } from "@/components/Shell";
import { AssignmentForm } from "@/components/AssessmentsPanel";
import { fmtDateTime } from "@/lib/format";
import { relDay } from "@/lib/rel";
import { Icon } from "@/components/icons";

export const metadata = { title: "Trabalhos" };
export default async function Assignments({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ f?: string }> }) {
  const { slug, id } = await params; const sp = await searchParams;
  const { t, locale, user, db, actor, access, base } = await subjectPage(slug, id);
  const staff = access.canManage;
  const all = await listAssignments(db, actor, id);
  const filters = staff
    ? [["all", t("sj.filter.all"), all.length], ["grade", t("sj.filter.grade"), all.filter((a) => a.toGrade > 0).length], ["published", t("sj.filter.published"), all.filter((a) => a.status === "published").length], ["draft", t("sj.filter.draft"), all.filter((a) => a.status !== "published").length]] as const
    : [["all", t("sj.filter.all"), all.length], ["todo", t("sj.filter.todo"), all.filter((a) => a.myStatus === "assigned" || a.myStatus === "overdue").length], ["done", t("sj.filter.done"), all.filter((a) => a.myStatus === "submitted" || a.myStatus === "late").length], ["returned", t("sj.filter.returned"), all.filter((a) => a.myStatus === "returned").length]] as const;
  const f = filters.some(([k]) => k === sp.f) ? sp.f! : "all";
  const rows = all.filter((a) => f === "all" || (f === "grade" && a.toGrade > 0) || (f === "published" && a.status === "published") || (f === "draft" && a.status !== "published")
    || (f === "todo" && (a.myStatus === "assigned" || a.myStatus === "overdue")) || (f === "done" && (a.myStatus === "submitted" || a.myStatus === "late")) || (f === "returned" && a.myStatus === "returned"));
  const tone = (s: string) => (s === "returned" ? "ok" : s === "overdue" ? "bad" : s === "late" ? "warn" : s === "submitted" ? "info" : "");
  return (
    <div className="stack fade-in">
      <div className="toolbar">
        <div className="row wrap grow" role="group" aria-label={t("common.filter")}>{filters.map(([k, label, n]) => <Link key={k} className="chip" href={`${base}/trabalhos${k === "all" ? "" : `?f=${k}`}`} aria-current={f === k ? "true" : undefined}>{label}<span className="muted">{n}</span></Link>)}</div>
      </div>
      {all.length === 0 ? <Empty title={staff ? t("sj.noAssignmentsStaff") : t("sj.noAssignments")} /> : rows.length === 0 ? <Empty title={t("sj.noFilter")} /> : (
        <div className="panel table-wrap">
          <table className="table">
            <thead><tr><th scope="col">{t("sj.col.title")}</th><th scope="col">{t("sj.col.due")}</th><th scope="col">{staff ? t("sj.col.submissions") : t("sj.col.status")}</th>{!staff && <th scope="col" className="num">{t("sj.col.grade")}</th>}</tr></thead>
            <tbody>
              {rows.map((a) => {
                const r = relDay(a.dueAt, user.timezone, t);
                return (
                  <tr key={a.id}>
                    <td><Link href={`${base}/trabalhos/${a.id}`} className="t wrap-anywhere" style={{ fontWeight: 600, textDecoration: "none" }}>{a.title}</Link>{a.groupMode && <span className="badge" style={{ marginLeft: 8 }}><Icon name="users" />{t("grp.mode")}</span>}</td>
                    <td><div>{fmtDateTime(a.dueAt, user.timezone, locale)}</div><div className={`small ${r.urgent && (staff || a.myStatus === "assigned") ? "due-when urgent" : "muted"}`}>{r.text}</div></td>
                    <td>{staff ? <span className="row wrap"><span className={`status ${a.status === "published" ? "ok" : "warn"}`}>{a.status === "published" ? t("common.published") : t("common.draft")}</span>{a.status === "published" && <span className="muted small">{a.submitted} · {t("sj.col.submissions").toLowerCase()}</span>}{a.toGrade > 0 && <span className="badge warn">{a.toGrade} {t("sj.filter.grade").toLowerCase()}</span>}</span> : <span className={`status ${tone(a.myStatus!)}`}>{t(`lms.status.${a.myStatus}` as "lms.status.assigned")}</span>}</td>
                    {!staff && <td className="num">{a.myStatus === "returned" && a.gradePoints !== null ? `${a.gradePoints}/${a.maxPoints}` : "—"}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {staff && <details className="panel"><summary className="panel-head" style={{ cursor: "pointer" }}><h2>{t("sj.newAssignment")}</h2><Icon name="plus" /></summary><div className="panel-body"><AssignmentForm access={access} t={t} /></div></details>}
    </div>
  );
}
