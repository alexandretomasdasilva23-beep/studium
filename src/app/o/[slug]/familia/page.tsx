import { redirect } from "next/navigation";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug } from "@/server/services/orgs";
import { myChildren, childOverview } from "@/server/services/guardians";
import { PageHead } from "@/components/Shell";
import { fmtDateTime } from "@/lib/format";
import { Icon } from "@/components/icons";

export const metadata = { title: "Família" };
export default async function Family({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  if (org.role !== "guardian") redirect(`/o/${org.slug}`);
  const kids = await myChildren(db, actor, org.id);
  const overviews = await Promise.all(kids.map((k) => guarded(() => childOverview(db, actor, org.id, k.studentId))));
  return (
    <>
      <PageHead title={t("fam.title")} sub={t("fam.note")} />
      {overviews.length === 0 && <div className="empty"><Icon name="heart" /><p>{t("fam.none")}</p></div>}
      {overviews.map((c) => (
        <section className="stack" key={c.name} aria-label={c.name}>
          <div className="row"><span className="avatar lg" aria-hidden="true">{c.name.slice(0, 1)}</span><div><h2>{c.name}</h2><span className="small muted">{t("fam.studentOf")}</span></div></div>
          {c.subjects.length === 0 && <p className="muted">{t("fam.noSubjects")}</p>}
          <div className="subject-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))" }}>
            {c.subjects.map((s) => {
              const r = s.grades.rows[0];
              return (
                <div key={s.subjectId} className="panel" style={{ borderTop: "3px solid var(--accent)" }}>
                  <div className="panel-head"><h3>{s.subjectName}</h3>{r?.final != null && <span className="badge accent">{t("lms.average")}: {r.final} / {s.grades.scale}</span>}</div>
                  {s.grades.items.map((it, i) => <div key={it.kind + it.id} className="data-row"><span className="wrap-anywhere">{it.title}</span>{r?.cells[i] != null ? <strong>{r.cells[i]}</strong> : <span className="muted small">{t("fam.noReturned")}</span>}</div>)}
                  {s.upcoming.length > 0 && <div className="panel-body" style={{ borderTop: "1px solid var(--border)" }}><div className="section-title">{t("fam.upcoming")}</div>{s.upcoming.map((u) => <div key={u.title + u.dueAt.toISOString()} className="due"><span className="grow wrap-anywhere due-title">{u.title}</span><span className="due-when">{fmtDateTime(u.dueAt, user.timezone, locale)}</span></div>)}</div>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <p className="hint">{t("fam.privacy")}</p>
    </>
  );
}
