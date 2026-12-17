import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { listModules } from "@/server/services/learning";
import { agenda } from "@/server/services/calendar";
import { listAssignments } from "@/server/services/assignments";
import { listMessages } from "@/server/services/collab";
import { myGrades } from "@/server/services/gradebook";
import { KIND_COLOR } from "@/components/AgendaView";
import { Empty } from "@/components/Shell";
import { Icon } from "@/components/icons";
import { fmtDateTime } from "@/lib/format";
import { relDay } from "@/lib/rel";

export const metadata = { title: "Disciplina" };
export default async function SubjectOverview({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, locale, user, db, actor, access, org, base } = await subjectPage(slug, id);
  const staff = access.canManage;
  const [modules, assignments, events, msgs, grades] = await Promise.all([
    listModules(db, actor, id), listAssignments(db, actor, id),
    agenda(db, actor, new Date(), new Date(Date.now() + 45 * 86400_000), org.id),
    listMessages(db, actor, id, 40).catch(() => null),
    staff ? null : myGrades(db, actor, id),
  ]);
  const now = Date.now();
  const upcoming = assignments.filter((a) => a.dueAt.getTime() >= now - 86400_000 && (staff ? a.status === "published" : a.myStatus === "assigned" || a.myStatus === "overdue")).slice(0, 4);
  const pending = staff ? 0 : assignments.filter((a) => a.myStatus === "assigned" || a.myStatus === "overdue").length;
  const toGrade = staff ? assignments.reduce((n, a) => n + a.toGrade, 0) : 0;
  const news = (msgs?.messages ?? []).filter((m) => m.kind === "announcement").slice(-2).reverse();
  const mine = events.filter((e) => e.subjectId === id).slice(0, 4);
  const lessons = modules.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m.title })));
  return (
    <div className="dash fade-in">
      <div className="stack">
        <div className="stat-strip">
          {staff ? (
            <>
              <Link href={`${base}/trabalhos`} className={toGrade ? "tone-warn" : ""}><b>{toGrade}</b><span>{t("sj.toReview")}</span></Link>
              <Link href={`${base}/trabalhos`}><b>{assignments.filter((a) => a.status === "published").length}</b><span>{t("lms.assignments")}</span></Link>
              <Link href={`${base}/conteudos`}><b>{lessons.length}</b><span>{t("sj.content")}</span></Link>
            </>
          ) : (
            <>
              <Link href={`${base}/trabalhos`} className={pending ? "tone-warn" : ""}><b>{pending}</b><span>{t("lms.status.assigned")}</span></Link>
              <Link href={`${base}/avaliacoes`} className="tone-accent"><b>{grades?.rows[0]?.final ?? "—"}</b><span>{t("lms.myGrades")} (0–{grades?.scale ?? 20})</span></Link>
              <Link href={`${base}/conteudos`}><b>{lessons.length}</b><span>{t("sj.content")}</span></Link>
            </>
          )}
        </div>

        <section className="panel" aria-labelledby="h-up">
          <div className="panel-head"><h2 id="h-up">{t("sj.nextUp")}</h2><Link className="btn sm ghost" href={`${base}/trabalhos`}>{t("sj.seeAll")}<Icon name="arrow" /></Link></div>
          {upcoming.length === 0 ? <div className="panel-body"><p className="muted" style={{ margin: 0 }}>{t("lms.nothingDue")}</p></div> : upcoming.map((a) => {
            const r = relDay(a.dueAt, user.timezone, t);
            return (
              <Link key={a.id} className="data-row" href={`${base}/trabalhos/${a.id}`}>
                <div style={{ minWidth: 0 }}><div className="t wrap-anywhere">{a.title}</div><div className="m">{fmtDateTime(a.dueAt, user.timezone, locale)}</div></div>
                <span className={`due-when${r.urgent ? " urgent" : ""}`}>{staff ? `${a.submitted} ${t("sj.col.submissions").toLowerCase()}` : r.text}</span>
              </Link>
            );
          })}
        </section>

        <section className="panel" aria-labelledby="h-news">
          <div className="panel-head"><h2 id="h-news">{t("sj.latestNews")}</h2><Link className="btn sm ghost" href={`${base}/mensagens`}>{t("sj.openMessages")}<Icon name="arrow" /></Link></div>
          {news.length === 0 ? <div className="panel-body"><p className="muted" style={{ margin: 0 }}>{t("sj.noNews")}</p></div> : news.map((m) => (
            <div key={m.id} className="data-row" style={{ display: "block" }}>
              <div className="row"><span className="ico-tile" style={{ ["--c" as string]: "var(--accent)" }}><Icon name="megaphone" /></span><div className="grow"><div className="t">{m.authorName}</div><div className="m">{fmtDateTime(m.createdAt, user.timezone, locale)}</div></div></div>
              <p className="wrap-anywhere" style={{ margin: "var(--sp-2) 0 0 46px" }}>{m.body}</p>
            </div>
          ))}
        </section>

        <section className="panel" aria-labelledby="h-idx">
          <div className="panel-head"><h2 id="h-idx">{t("sj.contentIndex")}</h2><Link className="btn sm ghost" href={`${base}/conteudos`}>{t("sj.seeAll")}<Icon name="arrow" /></Link></div>
          {modules.length === 0 ? <div className="panel-body"><Empty title={staff ? t("subjects.noModules") : t("sj.noModulesStudent")} /></div> : modules.slice(0, 4).map((m, i) => (
            <Link key={m.id} href={`${base}/conteudos#m-${m.id}`} className="data-row">
              <div className="row"><span className="ico-tile"><b>{i + 1}</b></span><div style={{ minWidth: 0 }}><div className="t wrap-anywhere">{m.title}</div><div className="m">{m.lessons.length} · {t("sj.content").toLowerCase()}</div></div></div>
              <Icon name="chevron" />
            </Link>
          ))}
        </section>
      </div>

      <div className="stack">
        {!staff && grades && grades.rows[0] && (
          <section className="panel" aria-labelledby="h-gr">
            <div className="panel-head"><h2 id="h-gr">{t("lms.myGrades")}</h2></div>
            <div className="panel-body">
              {grades.items.length === 0 || grades.rows[0].final === null ? <p className="small muted" style={{ margin: 0 }}>{t("lms.noGrades")}</p> : (
                <>
                  <div className="stat"><b>{grades.rows[0].final}</b><span>{t("lms.average")} · 0–{grades.scale}</span></div>
                  <ul className="list" style={{ marginTop: "var(--sp-3)" }}>{grades.items.map((it, i) => <li key={it.kind + it.id}><div className="list-item"><span className="grow trunc">{it.title}</span><strong>{grades.rows[0]!.cells[i] ?? "—"}</strong></div></li>)}</ul>
                </>
              )}
              <p className="hint" style={{ marginTop: "var(--sp-2)" }}>{t("sj.myGradesNote")}</p>
            </div>
          </section>
        )}
        {staff && (
          <section className="panel"><div className="panel-head"><h2>{t("sj.toReview")}</h2></div><div className="panel-body">
            {toGrade ? <p style={{ margin: 0 }}>{t("sj.toReviewHelp", { n: toGrade })}</p> : <p className="muted" style={{ margin: 0 }}>{t("sj.allReturned")}</p>}
            <p style={{ margin: "var(--sp-3) 0 0" }}><Link className="btn sm" href={`${base}/pauta`}>{t("sj.openGradebook")}</Link></p>
          </div></section>
        )}
        <section className="panel" aria-labelledby="h-ev">
          <div className="panel-head"><h2 id="h-ev">{t("sj.nextEvents")}</h2></div>
          <div className="panel-body">{mine.length === 0 ? <p className="small muted" style={{ margin: 0 }}>{t("agenda.empty")}</p> : mine.map((it) => <div key={it.eventId + it.dateKey} className="due"><span className="ico-tile" style={{ ["--c" as string]: `var(--c-${KIND_COLOR[it.kind]})` }}><Icon name={it.kind === "exam" ? "target" : it.kind === "assignment" ? "clipboard" : "calendar"} /></span><div style={{ minWidth: 0 }}><div className="due-title trunc">{it.title}</div><div className="due-when">{fmtDateTime(it.startsAt, user.timezone, locale)}</div></div></div>)}</div>
        </section>
      </div>
    </div>
  );
}
