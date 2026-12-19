import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listBoards, boardThumbs, type BoardFilter } from "@/server/services/boards";
import { listPersonalSubjects } from "@/server/services/learning";
import { PageHead, Empty } from "@/components/Shell";
import { Icon } from "@/components/icons";
import { ActionForm } from "@/components/client";
import { createBoardAction, importBoardAction, favoriteBoardAction, archiveBoardAction, trashBoardAction, duplicateBoardAction, deleteBoardForeverAction } from "@/server/actions/boards";
import { boardL } from "@/lib/board/labels";
import { boardToSvg } from "@/lib/board/svg";
import { TEMPLATE_IDS } from "@/lib/board/templates";
import { defaultSettings } from "@/lib/board/types";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Quadros" };
const FILTERS: BoardFilter[] = ["all", "mine", "shared", "recent", "favorites", "archived", "trash"];

export default async function Boards({ searchParams }: { searchParams: Promise<{ f?: string; q?: string; v?: string; novo?: string }> }) {
  const sp = await searchParams; const user = await requireUser(); const { locale } = await getT(); const L = boardL(locale); const db = await getDb(); const actor = actorOf(user);
  const filter = (FILTERS as string[]).includes(sp.f ?? "") ? (sp.f as BoardFilter) : "all", list = sp.v === "list" ? "list" : "grid", search = (sp.q ?? "").slice(0, 80);
  const [boards, subjects] = await Promise.all([listBoards(db, actor, filter, search), listPersonalSubjects(db, actor)]);
  const thumbs = list === "grid" ? await boardThumbs(db, boards.map((b) => b.id)) : new Map();
  const href = (o: Record<string, string>) => `/app/quadros?${new URLSearchParams({ ...(filter !== "all" ? { f: filter } : {}), ...(search ? { q: search } : {}), ...(list === "list" ? { v: "list" } : {}), ...o })}`;
  const tz = user.timezone ?? "Europe/Lisbon";
  return (
    <>
      <PageHead title={L("lib.title")} sub={L("lib.sub")} actions={<Link className="btn primary" href="/app/quadros?novo=1" data-testid="new-board"><Icon name="plus" />{L("lib.new")}</Link>} />
      {sp.novo && (
        <section className="panel" aria-labelledby="h-new" data-testid="new-board-form">
          <div className="panel-head"><h2 id="h-new">{L("lib.new")}</h2></div>
          <div className="panel-body">
            <ActionForm action={createBoardAction} submit={L("lib.create")} resetOnOk={false}>
              <div className="field"><label htmlFor="bn">{L("lib.name")}</label><input id="bn" name="name" className="input" required maxLength={120} defaultValue={L("lib.new")} data-testid="board-new-name" /></div>
              <fieldset className="board-tpls" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="small muted">{L("lib.template")} — {L("lib.templates")}</legend>
                {TEMPLATE_IDS.map((id, i) => (
                  <label key={id} className="board-tpl"><input type="radio" name="template" value={id} defaultChecked={i === 0} data-testid={`tpl-${id}`} /><span><b>{L(`tpl.${id}` as never)}</b><small>{L(`tpl.${id}D` as never)}</small></span></label>
                ))}
              </fieldset>
              {subjects.length > 0 && <div className="field"><label htmlFor="bs">{L("lib.subject")}</label><select id="bs" name="subjectId" className="input" defaultValue=""><option value="">{L("lib.noSubject")}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
            </ActionForm>
          </div>
        </section>
      )}
      <div className="row wrap" style={{ gap: "var(--sp-3)" }}>
        <nav className="seg" aria-label={L("lib.title")}>
          {FILTERS.map((f) => <Link key={f} href={f === "all" ? href({ f: "" }).replace(/[?&]f=(&|$)/, "$1") : href({ f })} aria-current={filter === f ? "page" : undefined} className={filter === f ? "on" : undefined} data-testid={`filter-${f}`}>{L(`lib.${f}` as never)}</Link>)}
        </nav>
        <form method="get" role="search" className="row grow" style={{ minWidth: 200 }}>
          {filter !== "all" && <input type="hidden" name="f" value={filter} />}{list === "list" && <input type="hidden" name="v" value="list" />}
          <input name="q" className="input grow" defaultValue={search} placeholder={L("lib.search")} aria-label={L("lib.search")} maxLength={80} data-testid="board-search" />
        </form>
        <div className="seg">
          <Link href={href({ v: "grid" }).replace("v=grid", "")} aria-current={list === "grid" ? "page" : undefined} className={list === "grid" ? "on" : undefined}>{L("lib.grid")}</Link>
          <Link href={href({ v: "list" })} aria-current={list === "list" ? "page" : undefined} className={list === "list" ? "on" : undefined}>{L("lib.list")}</Link>
        </div>
      </div>

      {boards.length === 0 ? (
        <Empty title={filter === "all" && !search ? L("lib.empty") : L("lib.emptyFilter")} action={filter === "all" && !search ? <Link className="btn primary" href="/app/quadros?novo=1">{L("lib.new")}</Link> : undefined} />
      ) : (
        <ul className={list === "grid" ? "board-grid" : "stack"} style={{ listStyle: "none", margin: 0, padding: 0 }} data-testid="board-list">
          {boards.map((b) => (
            <li key={b.id} className={list === "grid" ? "board-card" : "board-row panel"} data-testid="board-item">
              <Link href={`/app/quadros/${b.id}`} className="board-thumb" aria-label={`${L("lib.open")}: ${b.name}`}>
                {list === "grid" && (thumbs.get(b.id)?.length ? <span dangerouslySetInnerHTML={{ __html: boardToSvg(thumbs.get(b.id)!, defaultSettings(), { maxW: 320, pad: 20 }).replace("<svg ", '<svg preserveAspectRatio="xMidYMid meet" ') }} /> : <span className="board-thumb-empty"><Icon name="presentation" /></span>)}
              </Link>
              <div className="board-meta">
                <Link href={`/app/quadros/${b.id}`} className="board-title trunc">{b.name}</Link>
                <span className="small muted">{L(`kind.${b.kind === "subject" ? "subject" : "personal"}` as never)}{b.subjectName ? ` · ${b.subjectName}` : ""} · {L("lib.objects", { n: b.objectCount })} · {L("lib.updated", { date: fmtDateTime(b.updatedAt, tz, locale) })}</span>
                <span className="row wrap small">{b.role !== "owner" && <span className="badge">{L(`role.${b.role}` as never)} · {L("lib.by", { name: b.ownerName })}</span>}{b.shared && b.role === "owner" && <span className="badge">{L("lib.sharedBadge")}</span>}{b.favorite && <span className="badge">★</span>}</span>
              </div>
              <div className="row wrap board-actions">
                {filter === "trash" ? <>
                  <form action={trashBoardAction}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="on" value="0" /><button className="btn sm" type="submit">{L("lib.restore")}</button></form>
                  <form action={deleteBoardForeverAction}><input type="hidden" name="id" value={b.id} /><button className="btn sm danger" type="submit">{L("lib.deleteForever")}</button></form></> : <>
                  <form action={favoriteBoardAction}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="on" value={b.favorite ? "0" : "1"} /><button className="btn ghost sm" type="submit" aria-label={b.favorite ? L("lib.unfav") : L("lib.fav")} title={b.favorite ? L("lib.unfav") : L("lib.fav")}><Icon name="star" /></button></form>
                  <form action={duplicateBoardAction}><input type="hidden" name="id" value={b.id} /><button className="btn ghost sm" type="submit" data-testid="board-dup">{L("lib.dup")}</button></form>
                  {b.role === "owner" || b.role === "manager" ? <form action={archiveBoardAction}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="on" value={b.archived ? "0" : "1"} /><button className="btn ghost sm" type="submit">{b.archived ? L("lib.unarchive") : L("lib.archive")}</button></form> : null}
                  {b.role === "owner" && <form action={trashBoardAction}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="on" value="1" /><button className="btn ghost sm" type="submit" data-testid="board-trash">{L("lib.trashIt")}</button></form>}</>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <details className="panel">
        <summary className="panel-head" style={{ cursor: "pointer" }}><h2>{L("lib.import")}</h2><Icon name="upload" /></summary>
        <div className="panel-body"><ActionForm action={importBoardAction} submit={L("lib.import")} resetOnOk={false}><div className="field"><label htmlFor="bf">{L("lib.file")}</label><input id="bf" name="file" type="file" accept="application/json,.json" required className="input" data-testid="board-import-file" /></div></ActionForm></div>
      </details>
    </>
  );
}
