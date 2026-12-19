"use client";
import { Children, cloneElement, isValidElement, useEffect, useState, useTransition, type ReactElement } from "react";
import { Icon } from "../icons";
import type { BoardL } from "@/lib/board/labels";
import { alignObjects, distributeObjects, type AlignMode } from "@/lib/board/geom";
import { COLORS, FILLS, PAPERS, PAPER_STYLES, SHAPE_KINDS, STICKY_COLORS, SHARE_ROLES, type BoardObject, type BoardRole, type BoardSettings } from "@/lib/board/types";
import * as A from "@/server/actions/boards";
import type { Opts } from "./Editor";

export type CommentRow = { id: string; authorId: string; authorName: string; objectId: string | null; x: number; y: number; parentId: string | null; body: string; resolvedAt: Date | string | null; createdAt: Date | string };

function Swatches({ value, list, onPick, label }: { value: string; list: readonly string[]; onPick: (c: string) => void; label: string }) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {list.map((c) => <button key={c} type="button" className={`sw${value === c ? " on" : ""}`} style={{ background: c === "none" ? "transparent" : c }} data-none={c === "none" ? "1" : undefined} aria-label={`${label}: ${c}`} aria-pressed={value === c} onClick={() => onPick(c)} />)}
    </div>
  );
}
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="field"><span className="small muted">{label}</span>
    {Children.map(children, (c) => (isValidElement(c) && typeof c.type === "string" && ["input", "select", "textarea"].includes(c.type) && !(c.props as Record<string, unknown>)["aria-label"] ? cloneElement(c as ReactElement<Record<string, unknown>>, { "aria-label": label }) : c))}</div>
);
/** Fecha com Esc e ao clicar fora do cartão. */
function useEscape(fn: () => void) { useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fn(); } }; window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true); }); }
export const overlayClose = (fn: () => void) => ({ onPointerDown: (e: React.PointerEvent) => { if (e.target === e.currentTarget) fn(); } });

/* ───────── Painel contextual (propriedades / definições do quadro) ───────── */
export function Panel(p: {
  L: BoardL; canEdit: boolean; canManage: boolean; tool: string; opts: Opts; setOpts: (f: (o: Opts) => Opts) => void; sel: BoardObject[];
  setProp: (props: Record<string, unknown>) => void; apply: (l: BoardObject[]) => void; del: () => void; duplicate: () => void; lock: (on: boolean) => void; order: (front: boolean) => void;
  settings: BoardSettings; setSettings: (s: Partial<BoardSettings>) => void; schoolSubject: boolean; addChild: () => void; tidy: () => void; convert: (k: "card" | "task") => void; role: BoardRole; frames: number;
}) {
  const { L, sel, opts } = p, one = sel.length === 1 ? sel[0]! : null, anyType = (t: string) => sel.some((o) => o.type === t);
  const colored = sel.filter((o) => "color" in o);
  const setO = (patch: Partial<Opts>) => p.setOpts((o) => ({ ...o, ...patch }));
  const drawing = ["pen", "highlighter"].includes(p.tool);
  return (
    <aside className="board-panel" aria-label={L("top.panel")} data-testid="board-panel">
      {sel.length === 0 && (
        <>
          {p.canEdit && (drawing || ["shape", "sticky", "text", "connector", "sheet"].includes(p.tool)) && (
            <section className="stack">
              <h3>{L(`tool.${p.tool}` as never)}</h3>
              <Field label={L("p.color")}><Swatches value={opts.color} list={COLORS} label={L("p.color")} onPick={(c) => setO({ color: c })} /></Field>
              {drawing && <Field label={L("p.width")}><input type="range" min={1} max={24} value={opts.size} onChange={(e) => setO({ size: Number(e.target.value) })} aria-label={L("p.width")} /></Field>}
              {p.tool === "sticky" && <Field label={L("p.fill")}><Swatches value={opts.sticky} list={STICKY_COLORS} label={L("p.fill")} onPick={(c) => setO({ sticky: c })} /></Field>}
              {p.tool === "shape" && <>
                <Field label={L("p.kind")}><select className="input" value={opts.shape} onChange={(e) => setO({ shape: e.target.value as Opts["shape"] })}>{SHAPE_KINDS.map((k) => <option key={k} value={k}>{L(`k.${k}` as never)}</option>)}</select></Field>
                <Field label={L("p.fill")}><Swatches value={opts.fill} list={FILLS} label={L("p.fill")} onPick={(c) => setO({ fill: c })} /></Field></>}
              {p.tool === "connector" && <>
                <Field label={L("p.style")}><select className="input" value={opts.cstyle} onChange={(e) => setO({ cstyle: e.target.value as Opts["cstyle"] })}><option value="straight">{L("p.straight")}</option><option value="elbow">{L("p.elbow")}</option><option value="curve">{L("p.curve")}</option></select></Field>
                <Field label={L("p.arrow")}><select className="input" value={opts.arrow} onChange={(e) => setO({ arrow: e.target.value as Opts["arrow"] })}><option value="none">{L("p.arrowNone")}</option><option value="end">{L("p.arrowEnd")}</option><option value="both">{L("p.arrowBoth")}</option></select></Field></>}
              {p.tool === "sheet" && <>
                <Field label={L("p.paperSize")}><select className="input" value={opts.paperSize} onChange={(e) => setO({ paperSize: e.target.value as Opts["paperSize"] })}>{Object.keys(PAPERS).map((k) => <option key={k} value={k}>{k.toUpperCase()}</option>)}</select></Field>
                <Field label={L("p.paper")}><select className="input" value={opts.paper} onChange={(e) => setO({ paper: e.target.value })}>{PAPER_STYLES.map((k) => <option key={k} value={k}>{L(`paper.${k}` as never)}</option>)}</select></Field></>}
            </section>
          )}
          <section className="stack" data-testid="board-settings">
            <h3>{L("set.title")}</h3>
            <Field label={L("set.grid")}>
              <select className="input" value={p.settings.grid} disabled={!p.canEdit} data-testid="set-grid" onChange={(e) => p.setSettings({ grid: e.target.value as BoardSettings["grid"] })}>
                <option value="none">{L("set.gridNone")}</option><option value="dots">{L("set.gridDots")}</option><option value="lines">{L("set.gridLines")}</option><option value="millimetre">{L("set.gridMm")}</option><option value="ruled">{L("set.gridRuled")}</option>
              </select>
            </Field>
            <Field label={`${L("set.gridSize")}: ${p.settings.gridSize}`}><input type="range" min={10} max={120} step={5} disabled={!p.canEdit} value={p.settings.gridSize} onChange={(e) => p.setSettings({ gridSize: Number(e.target.value) })} aria-label={L("set.gridSize")} /></Field>
            <Field label={L("set.gridOpacity")}><input type="range" min={5} max={100} disabled={!p.canEdit} value={Math.round(p.settings.gridOpacity * 100)} onChange={(e) => p.setSettings({ gridOpacity: Number(e.target.value) / 100 })} aria-label={L("set.gridOpacity")} /></Field>
            <Field label={L("set.bg")}><input type="color" disabled={!p.canEdit} value={p.settings.bg} onChange={(e) => p.setSettings({ bg: e.target.value })} aria-label={L("set.bg")} /></Field>
            <label className="row small"><input type="checkbox" disabled={!p.canEdit} checked={p.settings.snap} onChange={(e) => p.setSettings({ snap: e.target.checked })} data-testid="set-snap" /> {L("set.snap")}</label>
            {p.schoolSubject && p.canManage && (
              <Field label={L("set.studentAccess")}>
                <select className="input" value={p.settings.studentAccess} onChange={(e) => p.setSettings({ studentAccess: e.target.value as BoardSettings["studentAccess"] })} data-testid="set-student-access">
                  {(["none", "viewer", "commenter", "editor"] as const).map((k) => <option key={k} value={k}>{L(`set.sa.${k}` as never)}</option>)}
                </select>
              </Field>
            )}
            <p className="small muted" style={{ margin: 0 }}>{L("sync.note")}</p>
            <p className="small muted" style={{ margin: 0 }}>{L("set.hint")}</p>
          </section>
        </>
      )}

      {sel.length > 0 && (
        <section className="stack" data-testid="board-props">
          <h3>{sel.length > 1 ? L("p.selected", { n: sel.length }) : L(`tool.${one!.type === "node" ? "node" : one!.type === "stroke" ? "pen" : one!.type === "shape" ? "shape" : one!.type}` as never)}</h3>
          {p.canEdit && <>
            {colored.length > 0 && one?.type !== "sticky" && <Field label={L("p.color")}><Swatches value={(colored[0] as { color: string }).color} list={COLORS} label={L("p.color")} onPick={(c) => p.setProp({ color: c })} /></Field>}
            {anyType("stroke") && one?.type === "stroke" && <Field label={L("p.width")}><input type="range" min={1} max={40} value={one.size} onChange={(e) => p.setProp({ size: Number(e.target.value) })} aria-label={L("p.width")} /></Field>}
            {one?.type === "sticky" && <><Field label={L("p.fill")}><Swatches value={one.fill} list={STICKY_COLORS} label={L("p.fill")} onPick={(c) => p.setProp({ fill: c })} /></Field>
              <Field label={L("p.size")}><input type="range" min={12} max={40} value={one.size} onChange={(e) => p.setProp({ size: Number(e.target.value) })} aria-label={L("p.size")} /></Field>
              <Field label={L("p.tag")}><input className="input" maxLength={40} value={one.tag} onChange={(e) => p.setProp({ tag: e.target.value.replace(/[^\p{L}\p{N}_-]/gu, "") })} /></Field>
              <button className="btn sm" onClick={() => p.convert("card")} data-testid="to-card"><Icon name="layers" />{L("p.toCard")}</button>
              <button className="btn sm" onClick={() => p.convert("task")} data-testid="to-task"><Icon name="check" />{L("p.toTask")}</button></>}
            {one?.type === "shape" && <><Field label={L("p.kind")}><select className="input" value={one.kind} onChange={(e) => p.setProp({ kind: e.target.value })}>{SHAPE_KINDS.map((k) => <option key={k} value={k}>{L(`k.${k}` as never)}</option>)}</select></Field>
              <Field label={L("p.fill")}><Swatches value={one.fill} list={FILLS} label={L("p.fill")} onPick={(c) => p.setProp({ fill: c })} /></Field>
              <Field label={L("p.width")}><input type="range" min={0} max={12} value={one.sw} onChange={(e) => p.setProp({ sw: Number(e.target.value) })} aria-label={L("p.width")} /></Field></>}
            {one?.type === "node" && <><Field label={L("p.fill")}><Swatches value={one.fill} list={STICKY_COLORS} label={L("p.fill")} onPick={(c) => p.setProp({ fill: c })} /></Field>
              <button className="btn sm" onClick={p.addChild} data-testid="add-child"><Icon name="plus" />{L("p.addChild")}</button>
              <button className="btn sm" onClick={p.tidy} data-testid="tidy"><Icon name="target" />{L("p.layout")}</button></>}
            {one?.type === "text" && <><Field label={L("p.size")}><input type="range" min={10} max={96} value={one.size} onChange={(e) => p.setProp({ size: Number(e.target.value) })} aria-label={L("p.size")} /></Field>
              <Field label={L("p.align")}><select className="input" value={one.align} onChange={(e) => p.setProp({ align: e.target.value })}><option value="left">←</option><option value="center">↔</option><option value="right">→</option></select></Field>
              <label className="row small"><input type="checkbox" checked={one.bold} onChange={(e) => p.setProp({ bold: e.target.checked })} /> {L("p.bold")}</label></>}
            {one?.type === "connector" && <><Field label={L("p.style")}><select className="input" value={one.style} onChange={(e) => p.setProp({ style: e.target.value })}><option value="straight">{L("p.straight")}</option><option value="elbow">{L("p.elbow")}</option><option value="curve">{L("p.curve")}</option></select></Field>
              <Field label={L("p.arrow")}><select className="input" value={one.arrow} onChange={(e) => p.setProp({ arrow: e.target.value })}><option value="none">{L("p.arrowNone")}</option><option value="end">{L("p.arrowEnd")}</option><option value="both">{L("p.arrowBoth")}</option></select></Field>
              <Field label={L("p.label")}><input className="input" maxLength={200} value={one.label} onChange={(e) => p.setProp({ label: e.target.value })} data-testid="connector-label" /></Field></>}
            {one?.type === "frame" && <><Field label={L("p.name")}><input className="input" maxLength={80} value={one.name} onChange={(e) => p.setProp({ name: e.target.value })} data-testid="frame-name" /></Field>
              <Field label={L("p.order")}><input className="input" type="number" min={0} max={999} value={one.order} onChange={(e) => p.setProp({ order: Math.max(0, Math.min(999, Number(e.target.value) || 0)) })} /></Field></>}
            {one?.type === "sheet" && <><Field label={L("p.name")}><input className="input" maxLength={80} value={one.name} onChange={(e) => p.setProp({ name: e.target.value })} /></Field>
              <Field label={L("p.paper")}><select className="input" value={one.paper} onChange={(e) => p.setProp({ paper: e.target.value })} data-testid="sheet-paper">{PAPER_STYLES.map((k) => <option key={k} value={k}>{L(`paper.${k}` as never)}</option>)}</select></Field>
              <Field label={L("p.paperSize")}><select className="input" value={one.size} onChange={(e) => { const k = e.target.value as keyof typeof PAPERS; p.setProp({ size: k, w: PAPERS[k].w, h: PAPERS[k].h }); }}>{Object.keys(PAPERS).map((k) => <option key={k} value={k}>{k.toUpperCase()}</option>)}</select></Field></>}
            {sel.length >= 2 && <div className="row wrap" role="group" aria-label="Align">
              {([["l", "alignL"], ["c", "alignC"], ["r", "alignR"], ["t", "alignT"], ["m", "alignM"], ["b", "alignB"]] as [AlignMode, string][]).map(([m, k]) => <button key={m} className="btn sm" title={L(`p.${k}` as never)} aria-label={L(`p.${k}` as never)} data-testid={`align-${m}`} onClick={() => p.apply(alignObjects(sel.filter((o) => !o.locked), m))}>{({ l: "⇤", c: "↔", r: "⇥", t: "⤒", m: "↕", b: "⤓" })[m]}</button>)}
              {sel.length >= 3 && <><button className="btn sm" title={L("p.distH")} aria-label={L("p.distH")} data-testid="dist-h" onClick={() => p.apply(distributeObjects(sel.filter((o) => !o.locked), "h"))}>⇹</button><button className="btn sm" title={L("p.distV")} aria-label={L("p.distV")} data-testid="dist-v" onClick={() => p.apply(distributeObjects(sel.filter((o) => !o.locked), "v"))}>⇳</button></>}
            </div>}
            <div className="row wrap">
              <button className="btn sm" onClick={p.duplicate} data-testid="duplicate"><Icon name="layers" />{L("p.duplicate")}</button>
              <button className="btn sm" onClick={() => p.lock(!sel.every((o) => o.locked))} data-testid="lock"><Icon name="lock" />{sel.every((o) => o.locked) ? L("p.unlock") : L("p.lock")}</button>
              <button className="btn sm" onClick={() => p.order(true)}>{L("p.front")}</button><button className="btn sm" onClick={() => p.order(false)}>{L("p.back")}</button>
              <button className="btn sm danger" onClick={p.del} data-testid="delete"><Icon name="x" />{L("p.delete")}</button>
            </div></>}
        </section>
      )}
    </aside>
  );
}

/* ───────── Partilha ───────── */
type Member = { userId: string; role: BoardRole; displayName: string; email: string; expiresAt: Date | string | null };
export function ShareDialog({ L, boardId, userId, schoolSubject, onClose, onLeft }: { L: BoardL; boardId: string; userId: string; schoolSubject: boolean; onClose: () => void; onLeft: () => void }) {
  const [data, setData] = useState<{ owner: { name: string; email: string }; members: Member[]; canManage: boolean } | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [email, setEmail] = useState(""), [role, setRole] = useState<string>("viewer"), [days, setDays] = useState("");
  const [pending, start] = useTransition(); useEscape(onClose);
  const load = async () => { const r = await A.membersCall(boardId); if (r.ok && r.data) setData(r.data as never); };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => start(async () => { const r = await fn(); setMsg(r.ok ? { ok } : { err: (r as { error: string }).error }); if (r.ok) await load(); });
  return (
    <div className="board-modal" role="dialog" aria-modal="true" aria-label={L("sh.title")} data-testid="share-dialog" {...overlayClose(onClose)}>
      <div className="board-modal-card stack">
        <div className="row"><h2 className="grow" style={{ margin: 0 }}>{L("sh.title")}</h2><button className="btn ghost sm" onClick={onClose} aria-label="×"><Icon name="x" /></button></div>
        {schoolSubject && <p className="small muted" style={{ margin: 0 }}>{L("sh.schoolNote")}</p>}
        {data?.canManage ? (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); const d = Number(days); run(() => A.addMemberCall(boardId, email, role, Number.isFinite(d) && d > 0 ? d : 0), L("sh.added")); setEmail(""); }}>
            <div className="field"><label htmlFor="sh-email">{L("sh.email")}</label><input id="sh-email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" data-testid="share-email" /></div>
            <div className="row wrap">
              <div className="field grow"><label htmlFor="sh-role">{L("sh.role")}</label>
                <select id="sh-role" className="input" value={role} onChange={(e) => setRole(e.target.value)} data-testid="share-role">{SHARE_ROLES.map((r) => <option key={r} value={r}>{L(`role.${r}` as never)} — {L(`roledesc.${r}` as never)}</option>)}</select></div>
              <div className="field" style={{ width: 150 }}><label htmlFor="sh-days">{L("sh.days")}</label><input id="sh-days" className="input" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} /></div>
            </div>
            <div><button className="btn primary" type="submit" disabled={pending} data-testid="share-add">{L("sh.add")}</button></div>
          </form>
        ) : data ? <p className="small muted" style={{ margin: 0 }}>{L("sh.readonly")}</p> : null}
        <div aria-live="polite">{msg.err && <div className="alert error" role="alert">{msg.err}</div>}{msg.ok && <div className="alert success">{msg.ok}</div>}</div>
        <h3 style={{ margin: 0 }}>{L("sh.access")}</h3>
        <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0 }} data-testid="share-list">
          {data && <li className="row"><span className="grow"><b>{data.owner.name}</b> <span className="muted small">{data.owner.email}</span></span><span className="badge">{L("sh.owner")}</span></li>}
          {data?.members.map((m) => (
            <li key={m.userId} className="row wrap" data-testid="share-member">
              <span className="grow"><b>{m.displayName}</b> <span className="muted small">{m.email}</span>{m.expiresAt && <span className="muted small"> · {L("sh.expires", { date: new Date(m.expiresAt).toLocaleDateString() })}</span>}</span>
              {data.canManage ? (<>
                <select className="input" style={{ width: "auto" }} value={m.role} aria-label={L("sh.role")} onChange={(e) => run(() => A.memberRoleCall(boardId, m.userId, e.target.value))}>{SHARE_ROLES.map((r) => <option key={r} value={r}>{L(`role.${r}` as never)}</option>)}</select>
                <button className="btn sm danger" onClick={() => run(() => A.removeMemberCall(boardId, m.userId))} data-testid="share-remove">{L("sh.remove")}</button></>
              ) : <span className="badge">{L(`role.${m.role}` as never)}</span>}
            </li>
          ))}
        </ul>
        {data?.members.some((m) => m.userId === userId) && <div><button className="btn sm" data-testid="share-leave" onClick={async () => { const r = await A.removeMemberCall(boardId, userId); if (r.ok) onLeft(); else setMsg({ err: r.error }); }}>{L("sh.leave")}</button></div>}
        <p className="small muted" style={{ margin: 0 }}><Icon name="shield" /> {L("sh.noPublic")}</p>
      </div>
    </div>
  );
}

/* ───────── Comentários ───────── */
export function CommentsPanel({ L, boardId, userId, comments, canComment, canEdit, pending, focus, onClose, reload, clearPending, goTo, objs }: {
  L: BoardL; boardId: string; userId: string; comments: CommentRow[]; canComment: boolean; canEdit: boolean; pending: { x: number; y: number; objectId: string | null } | null; focus: string | null;
  onClose: () => void; reload: () => Promise<void>; clearPending: () => void; goTo: (x: number, y: number) => void; objs: Map<string, BoardObject>;
}) {
  const [body, setBody] = useState(""), [reply, setReply] = useState<Record<string, string>>({}), [showResolved, setShowResolved] = useState(false), [err, setErr] = useState("");
  const tops = comments.filter((c) => !c.parentId && (showResolved || !c.resolvedAt));
  const call = async (fn: () => Promise<{ ok: boolean; error?: string }>) => { const r = await fn(); setErr(r.ok ? "" : (r as { error: string }).error); if (r.ok) await reload(); return r.ok; };
  return (
    <aside className="board-panel" aria-label={L("cm.title")} data-testid="comments-panel">
      <div className="row"><h3 className="grow" style={{ margin: 0 }}>{L("cm.title")}</h3><button className="btn ghost sm" onClick={onClose} aria-label="×"><Icon name="x" /></button></div>
      {err && <div className="alert error" role="alert">{err}</div>}
      {pending && canComment && (
        <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (await call(() => A.addCommentCall(boardId, { body, x: pending.x, y: pending.y, objectId: pending.objectId }))) { setBody(""); clearPending(); } }}>
          <textarea className="input" required maxLength={2000} rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={L("cm.placeholder")} aria-label={L("cm.placeholder")} autoFocus data-testid="comment-body" />
          <div className="row"><button className="btn primary sm" type="submit" data-testid="comment-send">{L("cm.send")}</button><button className="btn sm" type="button" onClick={clearPending}>×</button></div>
        </form>
      )}
      {!pending && canComment && <p className="small muted" style={{ margin: 0 }}>{L("cm.hint")}</p>}
      <label className="row small"><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> {L("cm.show")}</label>
      {tops.length === 0 && <p className="muted small">{L("cm.empty")}</p>}
      <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {tops.map((c, i) => {
          const kids = comments.filter((k) => k.parentId === c.id), o = c.objectId ? objs.get(c.objectId) : undefined;
          return (
            <li key={c.id} className={`board-thread${focus === c.id ? " focus" : ""}${c.resolvedAt ? " resolved" : ""}`} data-testid="comment-thread">
              <div className="row small"><span className="pin">{i + 1}</span><b className="grow trunc">{c.authorName}</b>{c.resolvedAt && <span className="badge">{L("cm.resolved")}</span>}</div>
              <p style={{ margin: "4px 0", whiteSpace: "pre-wrap" }}>{c.body}</p>
              {kids.map((k) => <div key={k.id} className="board-reply small"><b>{k.authorName}</b>: <span style={{ whiteSpace: "pre-wrap" }}>{k.body}</span></div>)}
              <div className="row wrap">
                <button className="btn ghost sm" onClick={() => { const b = o ? { x: "x" in o ? o.x : c.x, y: "y" in o ? o.y : c.y } : c; goTo(b.x, b.y); }}><Icon name="target" /></button>
                {canComment && <button className="btn ghost sm" onClick={() => call(() => A.resolveCommentCall(boardId, c.id, !c.resolvedAt))} data-testid="comment-resolve">{c.resolvedAt ? L("cm.reopen") : L("cm.resolve")}</button>}
                {(c.authorId === userId || canEdit) && <button className="btn ghost sm" onClick={() => call(() => A.deleteCommentCall(boardId, c.id))}>{L("cm.delete")}</button>}
              </div>
              {canComment && !c.resolvedAt && (
                <form className="row" onSubmit={async (e) => { e.preventDefault(); const t = reply[c.id]?.trim(); if (t && (await call(() => A.addCommentCall(boardId, { body: t, parentId: c.id })))) setReply((r) => ({ ...r, [c.id]: "" })); }}>
                  <input className="input grow" maxLength={2000} value={reply[c.id] ?? ""} onChange={(e) => setReply((r) => ({ ...r, [c.id]: e.target.value }))} placeholder={L("cm.reply")} aria-label={L("cm.reply")} />
                  <button className="btn sm" type="submit">{L("cm.reply")}</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

/* ───────── Histórico de versões ───────── */
type Ver = { id: string; revision: number; label: string; createdAt: Date | string; authorName: string | null; objects: number };
export function HistoryDialog({ L, boardId, canManage, onClose, beforeSave, onRestored }: { L: BoardL; boardId: string; canManage: boolean; onClose: () => void; beforeSave: () => Promise<void>; onRestored: () => void }) {
  const [list, setList] = useState<Ver[] | null>(null), [label, setLabel] = useState(""), [err, setErr] = useState(""); useEscape(onClose);
  const load = async () => { const r = await A.versionsCall(boardId); if (r.ok && r.data) setList(r.data as never); else if (!r.ok) setErr(r.error); };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="board-modal" role="dialog" aria-modal="true" aria-label={L("hi.title")} data-testid="history-dialog" {...overlayClose(onClose)}>
      <div className="board-modal-card stack">
        <div className="row"><h2 className="grow" style={{ margin: 0 }}>{L("hi.title")}</h2><button className="btn ghost sm" onClick={onClose} aria-label="×"><Icon name="x" /></button></div>
        {err && <div className="alert error" role="alert">{err}</div>}
        <form className="row wrap" onSubmit={async (e) => { e.preventDefault(); await beforeSave(); const r = await A.createVersionCall(boardId, label); if (!r.ok) setErr(r.error); else { setLabel(""); await load(); } }}>
          <input className="input grow" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder={L("hi.label")} aria-label={L("hi.label")} data-testid="version-label" />
          <button className="btn primary sm" type="submit" data-testid="version-save">{L("hi.save")}</button>
        </form>
        {list && list.length === 0 && <p className="muted small">{L("hi.empty")}</p>}
        <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: "50vh", overflow: "auto" }} data-testid="version-list">
          {list?.map((v) => (
            <li key={v.id} className="row wrap">
              <span className="grow"><b>{v.label || new Date(v.createdAt).toLocaleString()}</b><span className="muted small"> · {v.authorName ?? "—"} · {L("hi.objects", { n: v.objects })}{v.label ? ` · ${new Date(v.createdAt).toLocaleString()}` : ""}</span></span>
              {canManage && <button className="btn sm" data-testid="version-restore" onClick={async () => { if (!confirm(L("hi.confirm"))) return; await beforeSave(); const r = await A.restoreVersionCall(boardId, v.id); if (r.ok) onRestored(); else setErr(r.error); }}>{L("hi.restore")}</button>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
