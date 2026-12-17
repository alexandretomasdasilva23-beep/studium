import { redirect } from "next/navigation";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug } from "@/server/services/orgs";
import { myChildren, childOverview } from "@/server/services/guardians";
import { PageHead } from "@/components/Shell";
import { fmtDateTime } from "@/lib/format";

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
      {overviews.length === 0 && <div className="card"><p className="muted">{t("fam.none")}</p></div>}
      {overviews.map((c) => (
        <section className="card stack" key={c.name} aria-label={c.name}>
          <h2>{c.name}</h2>
          {c.subjects.length === 0 && <p className="muted">{t("fam.noSubjects")}</p>}
          {c.subjects.map((s) => {
            const r = s.grades.rows[0];
            return (
              <div key={s.subjectId} className="card flat">
                <div className="card-head"><h3>{s.subjectName}</h3>{r?.final != null && <span className="badge accent">{t("lms.average")}: {r.final} / {s.grades.scale}</span>}</div>
                {s.grades.items.length > 0 && <ul className="list">{s.grades.items.map((it, i) => <li key={it.kind + it.id} className="list-item"><span className="grow wrap-anywhere">{it.title}</span><strong>{r?.cells[i] ?? "—"}</strong></li>)}</ul>}
                {s.upcoming.length > 0 && <><h4>{t("fam.upcoming")}</h4><ul className="list">{s.upcoming.map((u) => <li key={u.title + u.dueAt.toISOString()} className="list-item"><span className="grow wrap-anywhere">{u.title}</span><span className="small muted">{fmtDateTime(u.dueAt, user.timezone, locale)}</span><span className={`badge ${u.submitted ? "success" : ""}`}>{u.submitted ? t("lms.status.submitted") : t("lms.status.assigned")}</span></li>)}</ul></>}
              </div>
            );
          })}
        </section>
      ))}
      <p className="hint">{t("fam.privacy")}</p>
    </>
  );
}
