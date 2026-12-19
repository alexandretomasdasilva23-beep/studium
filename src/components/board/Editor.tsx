"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Icon } from "../icons";
import { ToolIcon, FullscreenIcon } from "./ToolIcons";
import { boardL, type BoardL } from "@/lib/board/labels";
import {
  bboxOf, can, newId, LIMITS, PAPERS, STICKY_COLORS, COLORS, ObjectSchema,
  type BoardObject, type BoardRole, type BoardSettings, type ServerObject, type SyncResponse, type ObjType,
} from "@/lib/board/types";
import { boardBounds, boardToSvg, renderObject, sortForPaint, connectorEnds } from "@/lib/board/svg";
import { rectsHit, rectIn, snapTo, translate, resizeBox, layoutMindmap, type Rect } from "@/lib/board/geom";
import * as A from "@/server/actions/boards";
import { Panel, ShareDialog, CommentsPanel, HistoryDialog, overlayClose, type CommentRow } from "./Panels";

export type EditorProps = {
  boardId: string; locale: string; userId: string;
  initial: { name: string; role: BoardRole; settings: BoardSettings; revision: number; objects: { obj: BoardObject; rev: number }[]; view: View | null; favorite: boolean; archived: boolean; schoolSubject: boolean };
};
export type View = { x: number; y: number; k: number };
type Tool = "select" | "hand" | "pen" | "highlighter" | "eraser" | "text" | "sticky" | "shape" | "connector" | "sheet" | "frame" | "node" | "comment";
export type Opts = { color: string; size: number; fill: string; sticky: string; shape: (typeof import("@/lib/board/types").SHAPE_KINDS)[number]; paper: string; paperSize: keyof typeof PAPERS; cstyle: "straight" | "elbow" | "curve"; arrow: "none" | "end" | "both" };
type Status = "saved" | "saving" | "offline" | "error" | "conflict" | "readonly" | "expired";
type Change = { before: Map<string, BoardObject | null>; after: Map<string, BoardObject | null> };
type Gesture =
  | { kind: "pan"; sx: number; sy: number; v: View }
  | { kind: "move"; start: { x: number; y: number }; before: Map<string, BoardObject>; moved: boolean }
  | { kind: "marquee"; x0: number; y0: number; add: boolean }
  | { kind: "draw"; tool: "pen" | "highlighter"; pts: number[]; ox: number; oy: number }
  | { kind: "create"; tool: "shape" | "frame" | "sheet"; x0: number; y0: number }
  | { kind: "connect"; from: { obj: string | null; x: number; y: number }; id: string }
  | { kind: "resize"; id: string; handle: string; start: BoardObject; rect: Rect }
  | { kind: "rotate"; id: string; start: BoardObject }
  | { kind: "end"; id: string; which: "from" | "to"; start: BoardObject }
  | { kind: "erase" };

const MAX_HIST = 200;
let clipboard: BoardObject[] = [];
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const TEXT_TYPES: ObjType[] = ["text", "sticky", "shape", "node"];

const ObjG = memo(function ObjG({ html }: { html: string }) { return <g dangerouslySetInnerHTML={{ __html: html }} />; });

/** O editor ocupa o ecrã todo: vai para o <body> para não ficar preso ao contentor com animação da página. */
export default function Editor(props: EditorProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  return mounted ? createPortal(<EditorInner {...props} />, document.body) : null;
}

function EditorInner({ boardId, locale, userId, initial }: EditorProps) {
  const L: BoardL = useMemo(() => boardL(locale), [locale]);
  const [role, setRole] = useState<BoardRole>(initial.role);
  const canEdit = can.edit(role) && !initial.archived, canComment = can.comment(role), canManage = can.manage(role);

  /* ───────── Estado do documento ───────── */
  const [objs, setObjs] = useState<Map<string, BoardObject>>(() => new Map(initial.objects.map((o) => [o.obj.id, o.obj])));
  const objsRef = useRef(objs);
  const revs = useRef(new Map(initial.objects.map((o) => [o.obj.id, o.rev])));
  const dirty = useRef(new Map<string, number>());
  const ver = useRef(0), since = useRef(initial.revision);
  const undoS = useRef<Change[]>([]), redoS = useRef<Change[]>([]);
  const [histTick, setHistTick] = useState(0);
  const [settings, setSettings] = useState<BoardSettings>(initial.settings);
  const [name, setName] = useState(initial.name);
  const [favorite, setFavorite] = useState(initial.favorite);
  const [status, setStatus] = useState<Status>(canEdit ? "saved" : "readonly");
  const [toast, setToast] = useState<string | null>(null);
  const say = useCallback((m: string) => { setToast(m); setTimeout(() => setToast((c) => (c === m ? null : c)), 3500); }, []);

  /* ───────── Vista e ferramentas ───────── */
  const wrapRef = useRef<HTMLDivElement>(null), svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>(initial.view ?? { x: 120, y: 100, k: 1 });
  const viewRef = useRef(view); viewRef.current = view;
  const [size, setSize] = useState({ w: 1200, h: 800 });
  const [tool, setTool] = useState<Tool>(canEdit ? "select" : "hand");
  const [opts, setOpts] = useState<Opts>({ color: COLORS[0], size: 4, fill: "#ffffff", sticky: STICKY_COLORS[0], shape: "rect", paper: "ruled", paperSize: "a4", cstyle: "straight", arrow: "end" });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const selRef = useRef(sel); selRef.current = sel;
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ kind: string; d?: string; rect?: Rect; color?: string; w?: number; x2?: number; y2?: number } | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [dialog, setDialog] = useState<null | "share" | "history" | "export">(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [pendingComment, setPendingComment] = useState<{ x: number; y: number; objectId: string | null } | null>(null);
  const [focusComment, setFocusComment] = useState<string | null>(null);
  const [present, setPresent] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [space, setSpace] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; v: View; cx: number; cy: number } | null>(null);

  useEffect(() => { objsRef.current = objs; }, [objs]);
  const world = (cx: number, cy: number) => { const r = svgRef.current!.getBoundingClientRect(), v = viewRef.current; return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k }; };
  const snapV = (v: number) => (settings.snap ? snapTo(v, settings.gridSize) : v);

  /* ───────── Mutações com histórico ───────── */
  const patch = useCallback((changes: Map<string, BoardObject | null>, record = true) => {
    const cur = objsRef.current, next = new Map(cur), before = new Map<string, BoardObject | null>();
    for (const [id, o] of changes) { before.set(id, cur.get(id) ?? null); if (o) next.set(id, o); else next.delete(id); dirty.current.set(id, ++ver.current); }
    objsRef.current = next; setObjs(next);
    if (record) { undoS.current.push({ before, after: new Map(changes) }); if (undoS.current.length > MAX_HIST) undoS.current.shift(); redoS.current = []; setHistTick((t) => t + 1); }
    scheduleSync();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const record = (before: Map<string, BoardObject | null>) => {
    const after = new Map<string, BoardObject | null>(); for (const id of before.keys()) after.set(id, objsRef.current.get(id) ?? null);
    undoS.current.push({ before, after }); if (undoS.current.length > MAX_HIST) undoS.current.shift(); redoS.current = []; setHistTick((t) => t + 1);
  };
  const undo = () => { const c = undoS.current.pop(); if (!c) return; patch(c.before, false); redoS.current.push(c); setHistTick((t) => t + 1); };
  const redo = () => { const c = redoS.current.pop(); if (!c) return; patch(c.after, false); undoS.current.push(c); setHistTick((t) => t + 1); };
  const add = (o: BoardObject, select = true) => {
    if ([...objsRef.current.values()].length >= LIMITS.objects) { say(L("msg.limit")); return false; }
    patch(new Map([[o.id, o]])); if (select) setSel(new Set([o.id])); return true;
  };
  const topZ = () => { let z = 0; for (const o of objsRef.current.values()) z = Math.max(z, o.z); return z + 1; };
  const base = () => ({ rot: 0, z: topZ(), locked: false });

  /* ───────── Sincronização (assíncrona, por objeto) ───────── */
  const inflight = useRef(false), again = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null), backoff = useRef(0);
  const viewSent = useRef(""), busy = useRef(false);
  function scheduleSync() { if (!canEdit) return; if (timer.current) clearTimeout(timer.current); setStatus((s) => (s === "readonly" || s === "expired" ? s : "saving")); timer.current = setTimeout(() => void flush(), 700); }
  const flush = useCallback(async () => {
    if (inflight.current) { again.current = true; return; }
    inflight.current = true;
    try {
      do {
        again.current = false;
        const pushed = new Map(dirty.current), upserts: { obj: BoardObject; base: number }[] = [], removes: { id: string; base: number }[] = [];
        if (can.edit(role)) for (const id of pushed.keys()) {
          const o = objsRef.current.get(id), b = revs.current.get(id);
          if (o) upserts.push({ obj: o, base: b ?? 0 }); else if (b !== undefined) removes.push({ id, base: b }); else dirty.current.delete(id);
        }
        const v = viewRef.current, vs = JSON.stringify([Math.round(v.x), Math.round(v.y), Math.round(v.k * 100)]);
        const body = { since: since.current, upserts: upserts.slice(0, LIMITS.opsPerSync), removes: removes.slice(0, LIMITS.opsPerSync), ...(vs !== viewSent.current ? { view: v } : {}) };
        let res: Response;
        try { res = await fetch(`/api/boards/${boardId}/sync`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" }); }
        catch { setStatus("offline"); backoff.current = Math.min(30_000, (backoff.current || 2000) * 2); timer.current = setTimeout(() => void flush(), backoff.current); return; }
        if (res.status === 401) { setStatus("expired"); return; }
        if (res.status === 403 || res.status === 404) { setStatus("readonly"); setRole("viewer"); return; }
        if (!res.ok) { setStatus("error"); backoff.current = Math.min(30_000, (backoff.current || 2000) * 2); timer.current = setTimeout(() => void flush(), backoff.current); return; }
        backoff.current = 0; viewSent.current = vs;
        const data = (await res.json()) as SyncResponse;
        applyResponse(data, pushed, upserts.length + removes.length > 0);
      } while (again.current);
    } finally { inflight.current = false; }
  }, [boardId, role]); // eslint-disable-line react-hooks/exhaustive-deps
  function applyResponse(d: SyncResponse, pushed: Map<string, number>, wrote: boolean) {
    since.current = Math.max(since.current, d.revision);
    const conflicts = new Set(d.conflicts), rejected = new Set(d.rejected.map((r) => r.id)); let adopted = 0, next: Map<string, BoardObject> | null = null;
    const m = () => (next ??= new Map(objsRef.current));
    for (const ch of d.changed as ServerObject[]) {
      const id = ch.obj.id;
      if (pushed.has(id) && !conflicts.has(id) && !rejected.has(id)) { if (ch.deleted) revs.current.delete(id); else revs.current.set(id, ch.rev); continue; }
      if (dirty.current.has(id) && !conflicts.has(id) && !rejected.has(id)) { if (!ch.deleted) revs.current.set(id, ch.rev); continue; }
      if (busy.current && selRef.current.has(id)) continue;
      if (ch.deleted) { m().delete(id); revs.current.delete(id); } else { m().set(id, ch.obj); revs.current.set(id, ch.rev); }
      if (conflicts.has(id)) adopted++;
    }
    for (const [id, v] of pushed) if (!conflicts.has(id) && dirty.current.get(id) === v) dirty.current.delete(id);
    for (const id of conflicts) dirty.current.delete(id);
    for (const id of rejected) { dirty.current.delete(id); }
    if (next) { objsRef.current = next; setObjs(next); }
    if (d.role !== role) setRole(d.role);
    setName((n) => (document.activeElement?.id === "board-name" ? n : d.name)); setSettings(d.settings);
    if (adopted) { setStatus("conflict"); say(L("msg.conflictN", { n: adopted })); } else if (d.rejected.length) { setStatus("error"); say(L("msg.rejected")); }
    else setStatus(dirty.current.size ? "saving" : can.edit(d.role) && !initial.archived ? "saved" : "readonly");
    if (wrote && !dirty.current.size && !adopted && !d.rejected.length) setStatus("saved");
  }
  useEffect(() => {
    const poll = setInterval(() => { if (!document.hidden && !busy.current && !inflight.current) void flush(); }, 5000);
    const onVis = () => { if (!document.hidden) void flush(); }, onOnline = () => void flush();
    const onUnload = (e: BeforeUnloadEvent) => { if (dirty.current.size) { e.preventDefault(); e.returnValue = ""; } };
    document.addEventListener("visibilitychange", onVis); window.addEventListener("online", onOnline); window.addEventListener("beforeunload", onUnload);
    return () => { clearInterval(poll); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", onOnline); window.removeEventListener("beforeunload", onUnload); };
  }, [flush]);

  /* ───────── Tamanho do ecrã, zoom e navegação ───────── */
  useEffect(() => {
    const el = wrapRef.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    setPanelOpen(window.innerWidth > 1100);
    return () => ro.disconnect();
  }, []);
  const zoomAt = (px: number, py: number, k2: number) => setView((v) => { const k = clamp(k2, 0.05, 8); return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k }; });
  const fit = (list?: BoardObject[]) => {
    const l = list ?? [...objsRef.current.values()]; if (!l.length) { setView({ x: size.w / 2 - 200, y: size.h / 2 - 150, k: 1 }); return; }
    const b = boardBounds(l), pad = 80, k = clamp(Math.min((size.w - pad * 2) / b.w, (size.h - pad * 2) / b.h), 0.05, 2);
    setView({ k, x: size.w / 2 - (b.x + b.w / 2) * k, y: size.h / 2 - (b.y + b.h / 2) * k });
  };
  useEffect(() => {
    const el = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); const r = el.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (e.ctrlKey || e.metaKey || e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50) zoomAt(px, py, viewRef.current.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false }); return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /* ───────── Texto: edição na tela ───────── */
  const commitText = (id: string, text: string) => {
    setEditing(null); const o = objsRef.current.get(id); if (!o || !("text" in o)) return;
    if (o.type === "text" && text.trim() === "") { patch(new Map([[id, null]])); setSel(new Set()); return; }
    if (text === o.text) return;
    let n: BoardObject = { ...o, text };
    if (o.type === "text") n = { ...n, h: Math.max(o.size * 1.4, text.split("\n").length * o.size * 1.3 + 8), w: Math.max(o.w, 40) } as BoardObject;
    patch(new Map([[id, n]]));
  };

  /* ───────── Ações sobre a seleção ───────── */
  const selected = () => [...sel].map((id) => objs.get(id)).filter((o): o is BoardObject => !!o);
  const unlockedSel = () => selected().filter((o) => !o.locked);
  const del = () => {
    if (!canEdit) return; const ch = new Map<string, BoardObject | null>(); let skipped = false;
    for (const o of selected()) { if (o.locked) skipped = true; else ch.set(o.id, null); }
    // conectores ligados a objetos apagados ficam com as pontas soltas na última posição
    for (const o of objsRef.current.values()) if (o.type === "connector" && !ch.has(o.id) && ((o.from.obj && ch.has(o.from.obj)) || (o.to.obj && ch.has(o.to.obj)))) {
      const { a, b } = connectorEnds(o, { get: (i) => objsRef.current.get(i) }); ch.set(o.id, { ...o, from: ch.has(o.from.obj ?? "") || !o.from.obj ? { obj: null, x: a.x, y: a.y } : o.from, to: ch.has(o.to.obj ?? "") || !o.to.obj ? { obj: null, x: b.x, y: b.y } : o.to });
    }
    if (ch.size) patch(ch); if (skipped) say(L("msg.locked")); setSel(new Set());
  };
  const duplicate = (list = unlockedSel().length ? selected() : []) => {
    if (!canEdit || !list.length) return; const ids = new Map(list.map((o) => [o.id, newId()])); const ch = new Map<string, BoardObject | null>(); let z = topZ();
    for (const o of list) { const nid = ids.get(o.id)!; const c = translate({ ...o, id: nid, z: z++, locked: false } as BoardObject, 24, 24);
      if (c.type === "connector") ch.set(nid, { ...c, from: c.from.obj && ids.has(c.from.obj) ? { ...c.from, obj: ids.get(c.from.obj)! } : c.from, to: c.to.obj && ids.has(c.to.obj) ? { ...c.to, obj: ids.get(c.to.obj)! } : c.to });
      else if (c.type === "node") ch.set(nid, { ...c, parent: c.parent && ids.has(c.parent) ? ids.get(c.parent)! : c.parent });
      else ch.set(nid, c); }
    patch(ch); setSel(new Set(ids.values()));
  };
  const setProp = (props: Record<string, unknown>) => {
    if (!canEdit) return; const ch = new Map<string, BoardObject | null>();
    for (const o of unlockedSel()) { const n = { ...o, ...props } as BoardObject; if (ObjectSchema.safeParse(n).success) ch.set(o.id, n); }
    if (ch.size) patch(ch);
  };
  const lockSel = (on: boolean) => { const ch = new Map<string, BoardObject | null>(); for (const o of selected()) ch.set(o.id, { ...o, locked: on }); if (ch.size) patch(ch); };
  const order = (front: boolean) => { const ch = new Map<string, BoardObject | null>(); let lo = Infinity, hi = -Infinity; for (const o of objsRef.current.values()) { lo = Math.min(lo, o.z); hi = Math.max(hi, o.z); } let i = 0; for (const o of unlockedSel()) ch.set(o.id, { ...o, z: front ? hi + 1 + i++ : lo - 1 - i++ }); if (ch.size) patch(ch); };
  const applyList = (list: BoardObject[]) => { const ch = new Map<string, BoardObject | null>(); for (const o of list) ch.set(o.id, o); patch(ch); };
  const addChild = () => {
    const p = selected()[0]; if (!p || p.type !== "node") return;
    const sibs = [...objsRef.current.values()].filter((o) => o.type === "node" && o.parent === p.id).length;
    const rootRight = true, c: BoardObject = { id: newId(), type: "node", ...base(), x: p.x + (rootRight ? p.w + 70 : -220), y: p.y + sibs * 62 - 20, w: 160, h: 48, text: "", parent: p.id, fill: STICKY_COLORS[sibs % STICKY_COLORS.length]!, color: "#111827", size: 18 };
    if (add(c)) setEditing(c.id);
  };
  const tidy = () => {
    const p = selected()[0]; if (!p || p.type !== "node") return;
    let root: BoardObject = p; const seen = new Set<string>();
    while (root.type === "node" && root.parent && !seen.has(root.id)) { seen.add(root.id); const up = objsRef.current.get(root.parent); if (!up) break; root = up; }
    const nodes = [...objsRef.current.values()].filter((o): o is Extract<BoardObject, { type: "node" }> => o.type === "node");
    const pos = layoutMindmap(nodes, root.id), ch = new Map<string, BoardObject | null>();
    for (const n of nodes) { const q = pos.get(n.id); if (q && (q.x !== n.x || q.y !== n.y)) ch.set(n.id, { ...n, x: q.x, y: q.y }); }
    if (ch.size) patch(ch);
  };
  const convert = async (kind: "card" | "task") => {
    const o = selected()[0]; if (!o || o.type !== "sticky") return; await flush();
    const r = kind === "card" ? await A.stickyToCardCall(boardId, o.id) : await A.stickyToTaskCall(boardId, o.id);
    say(r.ok ? L(kind === "card" ? "msg.card" : "msg.task") : r.error);
  };
  const pasteLines = (text: string) => {
    const lines = text.split(/\r?\n/).map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean).slice(0, 60);
    if (!lines.length || !canEdit) return; const v = viewRef.current, cx = (size.w / 2 - v.x) / v.k, cy = (size.h / 2 - v.y) / v.k, cols = Math.ceil(Math.sqrt(lines.length));
    const ch = new Map<string, BoardObject | null>(), ids: string[] = []; let z = topZ();
    lines.forEach((l, i) => { const id = newId(); ids.push(id); ch.set(id, { id, type: "sticky", ...base(), z: z++, x: cx - (cols * 200) / 2 + (i % cols) * 200, y: cy - 80 + Math.floor(i / cols) * 150, w: 180, h: 130, text: l.slice(0, 400), fill: STICKY_COLORS[i % STICKY_COLORS.length]!, size: 17, tag: "" }); });
    patch(ch); setSel(new Set(ids)); if (lines.length > 1) say(L("msg.pasted", { n: lines.length }));
  };

  /* ───────── Criação por teclado/clique ───────── */
  const create = (t: Tool, x: number, y: number, w?: number, h?: number): string | null => {
    if (!canEdit) return null; x = snapV(x); y = snapV(y);
    let o: BoardObject | null = null;
    if (t === "text") o = { id: newId(), type: "text", ...base(), x, y, w: 260, h: 36, text: "", size: 24, color: opts.color === "#ffffff" ? COLORS[0] : opts.color, align: "left", bold: false };
    else if (t === "sticky") o = { id: newId(), type: "sticky", ...base(), x: x - 90, y: y - 65, w: 180, h: 130, text: "", fill: opts.sticky, size: 18, tag: "" };
    else if (t === "shape") o = { id: newId(), type: "shape", ...base(), kind: opts.shape, x: w ? x : x - 80, y: h ? y : y - 50, w: w ?? 160, h: h ?? 100, fill: opts.fill, stroke: opts.color === "#ffffff" ? COLORS[0] : opts.color, sw: 2, text: "", size: 18, color: "#1f2937" };
    else if (t === "frame") o = { id: newId(), type: "frame", ...base(), z: 0, x, y, w: w ?? 480, h: h ?? 320, name: "", order: [...objsRef.current.values()].filter((q) => q.type === "frame").length };
    else if (t === "sheet") { const p = PAPERS[opts.paperSize]; o = { id: newId(), type: "sheet", ...base(), z: 0, x: x - p.w / 2, y: y - 40, w: p.w, h: p.h, size: opts.paperSize, paper: opts.paper as never, name: "" }; }
    else if (t === "node") o = { id: newId(), type: "node", ...base(), x: x - 95, y: y - 32, w: 190, h: 64, text: "", parent: null, fill: "#fde68a", color: "#111827", size: 22 };
    if (!o || !add(o)) return null;
    if (TEXT_TYPES.includes(o.type)) setEditing(o.id);
    return o.id;
  };
  const centerPt = () => ({ x: (size.w / 2 - view.x) / view.k, y: (size.h / 2 - view.y) / view.k });

  /* ───────── Ponteiro ───────── */
  const oidAt = (t: EventTarget | null) => (t instanceof Element ? t.closest("[data-oid]")?.getAttribute("data-oid") ?? null : null);
  const handleAt = (t: EventTarget | null) => (t instanceof Element ? t.closest("[data-handle]")?.getAttribute("data-handle") ?? null : null);
  const objectsInside = (c: BoardObject) => { const r = bboxOf(c); return [...objsRef.current.values()].filter((o) => o.id !== c.id && !o.locked && o.type !== "frame" && o.type !== "sheet" && rectIn(bboxOf(o), r)); };

  const onPointerDown = (e: React.PointerEvent) => {
    setMenu(null); if (!(e.target instanceof Element && e.target.closest("textarea"))) { e.preventDefault(); wrapRef.current?.focus(); } // evita que o foco por defeito do rato feche a caixa de texto acabada de abrir
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) { // pinça: cancela o gesto atual e começa zoom/pan com dois dedos
      gesture.current = null; setDraft(null); const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), v: viewRef.current, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; return;
    }
    if (present !== null) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const w = world(e.clientX, e.clientY);
    if (e.button === 1 || space || tool === "hand" || (e.button === 0 && !canEdit && tool === "select" && !oidAt(e.target))) { gesture.current = { kind: "pan", sx: e.clientX, sy: e.clientY, v: viewRef.current }; busy.current = true; return; }
    if (e.button !== 0) return;
    busy.current = true;
    const handle = handleAt(e.target), oid = oidAt(e.target);
    if (tool === "comment") {
      if (!canComment) return; setPendingComment({ x: w.x, y: w.y, objectId: oid }); setCommentsOpen(true); busy.current = false; return;
    }
    if (tool === "select" || !canEdit) {
      if (handle && canEdit) {
        const o = selected()[0]; if (!o) return;
        if (handle === "rot") gesture.current = { kind: "rotate", id: o.id, start: o };
        else if (handle === "from" || handle === "to") gesture.current = { kind: "end", id: o.id, which: handle, start: o };
        else gesture.current = { kind: "resize", id: o.id, handle, start: o, rect: bboxOf(o) };
        return;
      }
      if (oid) {
        const o = objsRef.current.get(oid); if (!o) return;
        let ns = new Set(selRef.current);
        if (e.shiftKey) { if (ns.has(oid)) ns.delete(oid); else ns.add(oid); setSel(ns); if (!ns.has(oid)) { busy.current = false; return; } }
        else if (!ns.has(oid)) { ns = new Set([oid]); setSel(ns); }
        if (!canEdit) { busy.current = false; return; }
        const before = new Map<string, BoardObject>();
        for (const id of ns) { const q = objsRef.current.get(id); if (q && !q.locked) { before.set(id, q); if (q.type === "frame" || q.type === "sheet") for (const inner of objectsInside(q)) if (!ns.has(inner.id)) before.set(inner.id, inner); } }
        if (before.size === 0) { say(L("msg.locked")); busy.current = false; return; }
        gesture.current = { kind: "move", start: w, before, moved: false }; return;
      }
      if (!e.shiftKey) setSel(new Set());
      gesture.current = { kind: "marquee", x0: w.x, y0: w.y, add: e.shiftKey }; setDraft({ kind: "marquee", rect: { x: w.x, y: w.y, w: 0, h: 0 } }); return;
    }
    if (tool === "pen" || tool === "highlighter") {
      gesture.current = { kind: "draw", tool, pts: [0, 0], ox: w.x, oy: w.y };
      setDraft({ kind: "stroke", d: "M0 0l0.01 0", color: opts.color, w: tool === "highlighter" ? Math.max(opts.size * 3, 14) : opts.size, x2: w.x, y2: w.y }); setSel(new Set()); return;
    }
    if (tool === "eraser") { gesture.current = { kind: "erase" }; eraseAt(e.clientX, e.clientY); return; }
    if (tool === "shape" || tool === "frame" || tool === "sheet") { gesture.current = { kind: "create", tool, x0: w.x, y0: w.y }; setDraft({ kind: tool, rect: { x: w.x, y: w.y, w: 0, h: 0 } }); return; }
    if (tool === "connector") {
      const hit = oid ? objsRef.current.get(oid) : undefined; const from = hit && hit.type !== "connector" && hit.type !== "stroke" ? { obj: hit.id, x: w.x, y: w.y } : { obj: null, x: snapV(w.x), y: snapV(w.y) };
      const id = newId(); gesture.current = { kind: "connect", from, id }; setDraft({ kind: "connector", x2: w.x, y2: w.y, rect: { x: from.x, y: from.y, w: 0, h: 0 } }); return;
    }
    // criação por clique: texto, nota, nó
    busy.current = false; create(tool, w.x, w.y); setTool("select");
  };

  const eraseAt = (cx: number, cy: number) => {
    const el = document.elementFromPoint(cx, cy), id = oidAt(el); if (!id) return;
    const o = objsRef.current.get(id); if (o?.type === "stroke" && !o.locked) { patch(new Map([[id, null]])); }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }], d = Math.hypot(a.x - b.x, a.y - b.y), p = pinch.current, r = svgRef.current!.getBoundingClientRect();
      const k = clamp((p.v.k * d) / p.d, 0.05, 8), cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top, ox = p.cx - r.left, oy = p.cy - r.top;
      setView({ k, x: cx - ((ox - p.v.x) * k) / p.v.k, y: cy - ((oy - p.v.y) * k) / p.v.k }); return;
    }
    const g = gesture.current; if (!g) return;
    const w = world(e.clientX, e.clientY);
    switch (g.kind) {
      case "pan": setView({ ...g.v, x: g.v.x + e.clientX - g.sx, y: g.v.y + e.clientY - g.sy }); break;
      case "move": {
        let dx = w.x - g.start.x, dy = w.y - g.start.y; if (!g.moved && Math.hypot(dx, dy) * viewRef.current.k < 3) return; g.moved = true;
        if (settings.snap) { const first = [...g.before.values()][0]!; const b = bboxOf(first); dx = snapTo(b.x + dx, settings.gridSize) - b.x; dy = snapTo(b.y + dy, settings.gridSize) - b.y; }
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const ch = new Map<string, BoardObject | null>(); for (const [id, o] of g.before) ch.set(id, translate(o, dx, dy)); patch(ch, false); break;
      }
      case "marquee": { const r = { x: Math.min(g.x0, w.x), y: Math.min(g.y0, w.y), w: Math.abs(w.x - g.x0), h: Math.abs(w.y - g.y0) }; setDraft({ kind: "marquee", rect: r }); break; }
      case "draw": {
        const x = w.x - g.ox, y = w.y - g.oy, n = g.pts.length, minD = 1.2 / viewRef.current.k;
        if (Math.hypot(x - g.pts[n - 2]!, y - g.pts[n - 1]!) < minD || n >= LIMITS.pointsPerStroke * 2 - 2) return;
        g.pts.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
        setDraft((d) => d && ({ ...d, d: pathOf(g.pts) })); break;
      }
      case "create": { const x1 = snapV(w.x), y1 = snapV(w.y), x0 = snapV(g.x0), y0 = snapV(g.y0); setDraft({ kind: g.tool, rect: { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) } }); break; }
      case "connect": setDraft({ kind: "connector", x2: w.x, y2: w.y, rect: { x: g.from.x, y: g.from.y, w: 0, h: 0 } }); break;
      case "resize": {
        const s = g.start; if (s.type === "stroke" || s.type === "connector") return;
        let r = resizeBox(g.rect, g.handle, snapV(w.x), snapV(w.y), 24, e.shiftKey);
        if (s.type === "text") r = { ...r, h: s.h, y: s.y };
        patch(new Map([[s.id, { ...s, x: r.x, y: r.y, w: r.w, h: r.h } as BoardObject]]), false); break;
      }
      case "rotate": { const s = g.start; if (s.type === "stroke" || s.type === "connector") return; const b = bboxOf(s); let a = (Math.atan2(w.y - (b.y + b.h / 2), w.x - (b.x + b.w / 2)) * 180) / Math.PI + 90; if (a > 180) a -= 360; if (e.shiftKey) a = Math.round(a / 15) * 15; patch(new Map([[s.id, { ...s, rot: Math.round(a) } as BoardObject]]), false); break; }
      case "end": {
        const s = g.start; if (s.type !== "connector") return; const oid = oidAt(document.elementFromPoint(e.clientX, e.clientY)), tgt = oid && oid !== s.id ? objsRef.current.get(oid) : undefined;
        const end = tgt && tgt.type !== "connector" && tgt.type !== "stroke" ? { obj: tgt.id, x: w.x, y: w.y } : { obj: null, x: snapV(w.x), y: snapV(w.y) };
        patch(new Map([[s.id, { ...s, [g.which]: end } as BoardObject]]), false); break;
      }
      case "erase": eraseAt(e.clientX, e.clientY); break;
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null;
    const g = gesture.current; gesture.current = null; busy.current = false; if (!g) return; setDraft(null);
    const w = world(e.clientX, e.clientY);
    switch (g.kind) {
      case "move": if (g.moved) record(new Map(g.before)); break;
      case "resize": case "rotate": case "end": record(new Map([[g.start.id, g.start]])); break;
      case "marquee": {
        const r = { x: Math.min(g.x0, w.x), y: Math.min(g.y0, w.y), w: Math.abs(w.x - g.x0), h: Math.abs(w.y - g.y0) };
        if (r.w < 3 && r.h < 3) break;
        const hit = [...objsRef.current.values()].filter((o) => rectsHit(r, bboxOf(o)) && (o.type === "frame" || o.type === "sheet" ? rectIn(bboxOf(o), r) : true)).map((o) => o.id);
        setSel(new Set(g.add ? [...selRef.current, ...hit] : hit)); break;
      }
      case "draw": {
        if (g.pts.length < 4) g.pts.push(g.pts[0]! + 0.5, g.pts[1]! + 0.5);
        const hl = g.tool === "highlighter"; add({ id: newId(), type: "stroke", ...base(), x: g.ox, y: g.oy, tool: g.tool, color: opts.color, size: hl ? Math.max(opts.size * 3, 14) : opts.size, opacity: 1, pts: g.pts }, false); break;
      }
      case "create": {
        const x1 = snapV(w.x), y1 = snapV(w.y), x0 = snapV(g.x0), y0 = snapV(g.y0), r = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
        if (r.w < 8 && r.h < 8) create(g.tool, g.x0, g.y0); else create(g.tool, r.x, r.y, r.w, r.h);
        setTool("select"); break;
      }
      case "connect": {
        const oid = oidAt(document.elementFromPoint(e.clientX, e.clientY)), tgt = oid && oid !== g.from.obj ? objsRef.current.get(oid) : undefined;
        const to = tgt && tgt.type !== "connector" && tgt.type !== "stroke" ? { obj: tgt.id, x: w.x, y: w.y } : { obj: null, x: snapV(w.x), y: snapV(w.y) };
        if (Math.hypot(to.x - g.from.x, to.y - g.from.y) < 12 && !to.obj) break;
        add({ id: g.id, type: "connector", ...base(), x: 0, y: 0, from: g.from, to, style: opts.cstyle, arrow: opts.arrow, color: opts.color === "#ffffff" ? COLORS[0] : opts.color, sw: 2.5, label: "" }); setTool("select"); break;
      }
    }
  };

  /* ───────── Teclado ───────── */
  const api = useRef({ undo, redo, del, duplicate, fit, setTool, nudge: (dx: number, dy: number) => {} });
  api.current = { undo, redo, del, duplicate, fit, setTool, nudge: (dx, dy) => { const ch = new Map<string, BoardObject | null>(); for (const o of unlockedSel()) ch.set(o.id, translate(o, dx, dy)); if (ch.size) patch(ch); } };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return; const a = api.current, mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (e.code === "Space") { e.preventDefault(); setSpace(true); return; }
      if (present !== null) { if (e.key === "ArrowRight" || e.key === "PageDown") goFrame(1); else if (e.key === "ArrowLeft" || e.key === "PageUp") goFrame(-1); else if (e.key === "Escape") stopPresent(); return; }
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) a.redo(); else a.undo(); return; }
      if (mod && k === "y") { e.preventDefault(); a.redo(); return; }
      if (mod && k === "d") { e.preventDefault(); a.duplicate(); return; }
      if (mod && k === "a") { e.preventDefault(); setSel(new Set(objsRef.current.keys())); return; }
      if (mod && k === "0") { e.preventDefault(); a.fit(); return; }
      if (mod) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); a.del(); return; }
      if (e.key === "Escape") { setSel(new Set()); setEditing(null); setMenu(null); a.setTool("select"); return; }
      if (e.key.startsWith("Arrow")) { e.preventDefault(); const s = e.shiftKey ? 10 : 1; a.nudge(e.key === "ArrowLeft" ? -s : e.key === "ArrowRight" ? s : 0, e.key === "ArrowUp" ? -s : e.key === "ArrowDown" ? s : 0); return; }
      if (e.key === "+" || e.key === "=") { zoomAt(size.w / 2, size.h / 2, viewRef.current.k * 1.2); return; }
      if (e.key === "-") { zoomAt(size.w / 2, size.h / 2, viewRef.current.k / 1.2); return; }
      if (e.key === "Enter" && ["text", "sticky", "shape", "sheet", "frame", "node"].includes(toolRef.current)) { const c = centerPt(); create(toolRef.current, c.x, c.y); setTool("select"); return; }
      const map: Record<string, Tool> = { v: "select", h: "hand", p: "pen", m: "highlighter", e: "eraser", t: "text", n: "sticky", r: "shape", l: "connector", f: "frame", s: "sheet", c: "comment" };
      const t = map[k]; if (t && (canEdit || t === "select" || t === "hand" || (t === "comment" && canComment))) a.setTool(t);
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const toolRef = useRef(tool); toolRef.current = tool;
  useEffect(() => { if (dialog !== "export") return; const h = (e: KeyboardEvent) => { if (e.key === "Escape") setDialog(null); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [dialog]);

  useEffect(() => { // copiar/colar nativos (funciona com o teclado e com os menus do browser)
    const copy = (e: ClipboardEvent, cut: boolean) => { if (isTyping(e.target) || !selRef.current.size) return; const list = [...selRef.current].map((i) => objsRef.current.get(i)).filter((o): o is BoardObject => !!o); if (!list.length) return; e.preventDefault(); clipboard = list; e.clipboardData?.setData("text/plain", list.map((o) => ("text" in o ? o.text : "")).filter(Boolean).join("\n") || "Studium"); e.clipboardData?.setData("application/x-studium-board", "1"); if (cut) api.current.del(); else say(L("msg.copied")); };
    const onCopy = (e: ClipboardEvent) => copy(e, false), onCut = (e: ClipboardEvent) => copy(e, true);
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target) || !canEdit) return; const own = e.clipboardData?.types.includes("application/x-studium-board"), txt = e.clipboardData?.getData("text/plain") ?? "";
      e.preventDefault();
      if (own && clipboard.length) { const ids = new Map(clipboard.map((o) => [o.id, newId()])); const ch = new Map<string, BoardObject | null>(); let z = topZ(); for (const o of clipboard) { const nid = ids.get(o.id)!; let c = translate({ ...o, id: nid, z: z++, locked: false } as BoardObject, 32, 32); if (c.type === "connector") c = { ...c, from: c.from.obj && ids.has(c.from.obj) ? { ...c.from, obj: ids.get(c.from.obj)! } : c.from, to: c.to.obj && ids.has(c.to.obj) ? { ...c.to, obj: ids.get(c.to.obj)! } : c.to }; if (c.type === "node") c = { ...c, parent: c.parent && ids.has(c.parent) ? ids.get(c.parent)! : c.parent }; ch.set(nid, c); } patch(ch); setSel(new Set(ids.values())); clipboard = clipboard.map((o) => translate(o, 32, 32)); }
      else if (txt.trim()) pasteLines(txt);
    };
    document.addEventListener("copy", onCopy); document.addEventListener("cut", onCut); document.addEventListener("paste", onPaste);
    return () => { document.removeEventListener("copy", onCopy); document.removeEventListener("cut", onCut); document.removeEventListener("paste", onPaste); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* ───────── Apresentação por molduras ───────── */
  const frames = useMemo(() => [...objs.values()].filter((o): o is Extract<BoardObject, { type: "frame" }> => o.type === "frame").sort((a, b) => a.order - b.order || a.y - b.y || a.x - b.x), [objs]);
  const showFrame = (i: number) => { const f = frames[i]; if (!f) return; const k = clamp(Math.min(size.w / (f.w + 80), size.h / (f.h + 80)), 0.05, 4); setView({ k, x: size.w / 2 - (f.x + f.w / 2) * k, y: size.h / 2 - (f.y + f.h / 2) * k }); };
  const goFrame = (d: number) => setPresent((p) => { const n = clamp((p ?? 0) + d, 0, Math.max(0, frames.length - 1)); showFrame(n); return n; });
  const startPresent = () => { if (!frames.length) { say(L("pr.none")); return; } setSel(new Set()); setPresent(0); showFrame(0); wrapRef.current?.parentElement?.requestFullscreen?.().catch(() => {}); };
  const stopPresent = () => { setPresent(null); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  useEffect(() => { const h = () => { if (!document.fullscreenElement) setPresent(null); }; document.addEventListener("fullscreenchange", h); return () => document.removeEventListener("fullscreenchange", h); }, []);

  /* ───────── Comentários ───────── */
  const loadComments = useCallback(async () => { const r = await A.commentsCall(boardId); if (r.ok && r.data) setComments(r.data as CommentRow[]); }, [boardId]);
  useEffect(() => { if (!commentsOpen && comments.length === 0) void loadComments(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!commentsOpen) return; void loadComments(); const t = setInterval(() => { if (!document.hidden) void loadComments(); }, 10_000); return () => clearInterval(t); }, [commentsOpen, loadComments]);

  /* ───────── Exportação ───────── */
  const download = (blob: Blob, file: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const fileName = (ext: string) => `${name.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 60) || "quadro"}.${ext}`;
  const exportAs = async (fmt: "svg" | "png" | "json", onlySel: boolean) => {
    const list = onlySel && sel.size ? selected() : [...objs.values()];
    if (fmt === "json") { const r = await A.exportJsonCall(boardId); if (r.ok) download(new Blob([JSON.stringify(r.data, null, 1)], { type: "application/json" }), fileName("json")); else say(r.error); return; }
    if (!list.length) { say(L("msg.nothing")); return; }
    const svg = boardToSvg(list, settings, { bg: true });
    if (fmt === "svg") { download(new Blob([svg], { type: "image/svg+xml" }), fileName("svg")); say(L("ex.done")); return; }
    const m = svg.match(/width="(\d+)" height="(\d+)"/); const w0 = Number(m?.[1] ?? 1000), h0 = Number(m?.[2] ?? 800), sc = Math.min(2, 4096 / Math.max(w0, h0));
    const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = Math.round(w0 * sc); c.height = Math.round(h0 * sc); const x = c.getContext("2d")!; x.drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => { if (b) { download(b, fileName("png")); say(L("ex.done")); } }, "image/png"); };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };

  /* ───────── Renderização ───────── */
  const cache = useRef(new Map<string, { o: BoardObject; a?: BoardObject; b?: BoardObject; html: string }>());
  const ctx = useMemo(() => ({ get: (id: string) => objs.get(id) }), [objs]);
  const painted = useMemo(() => sortForPaint([...objs.values()]), [objs]);
  const vp: Rect = { x: -view.x / view.k - 200, y: -view.y / view.k - 200, w: size.w / view.k + 400, h: size.h / view.k + 400 };
  const htmlOf = (o: BoardObject) => {
    const dep = o.type === "connector" ? [o.from.obj ? objs.get(o.from.obj) : undefined, o.to.obj ? objs.get(o.to.obj) : undefined] : o.type === "node" ? [o.parent ? objs.get(o.parent) : undefined] : [];
    const c = cache.current.get(o.id);
    if (c && c.o === o && c.a === dep[0] && c.b === dep[1]) return c.html;
    const html = renderObject(o, ctx, true); cache.current.set(o.id, { o, a: dep[0], b: dep[1], html }); return html;
  };
  const visible = painted.filter((o) => sel.has(o.id) || rectsHit(vp, bboxOf(o)) || o.type === "connector");
  const showGrid = settings.grid !== "none" && present === null;
  let mult = 1; while (settings.gridSize * view.k * mult < 14) mult *= 2;
  const gs = settings.gridSize * view.k * mult;
  const editObj = editing ? objs.get(editing) : undefined;
  const one = sel.size === 1 ? objs.get([...sel][0]!) : undefined;
  const hs = 9 / view.k;
  const canUndo = undoS.current.length > 0 && canEdit, canRedo = redoS.current.length > 0 && canEdit; void histTick;

  const tools: { id: Tool; icon: string; key: string; need: "edit" | "comment" | "view" }[] = [
    { id: "select", icon: "mark", key: "V", need: "view" }, { id: "hand", icon: "arrow", key: "H", need: "view" },
    { id: "pen", icon: "edit", key: "P", need: "edit" }, { id: "highlighter", icon: "pin", key: "M", need: "edit" }, { id: "eraser", icon: "x", key: "E", need: "edit" },
    { id: "text", icon: "file", key: "T", need: "edit" }, { id: "sticky", icon: "clipboard", key: "N", need: "edit" }, { id: "shape", icon: "layers", key: "R", need: "edit" },
    { id: "connector", icon: "link", key: "L", need: "edit" }, { id: "frame", icon: "presentation", key: "F", need: "edit" }, { id: "sheet", icon: "book", key: "S", need: "edit" },
    { id: "node", icon: "target", key: "", need: "edit" }, { id: "comment", icon: "chat", key: "C", need: "comment" },
  ];
  const stLabel = L(`st.${status}` as never);
  const cursor = space || tool === "hand" ? "grab" : tool === "select" ? "default" : tool === "eraser" ? "cell" : "crosshair";

  return (
    <div className="board-root" data-testid="board-editor" data-present={present !== null ? "1" : undefined}>
      {present === null && (
        <header className="board-top">
          <Link href="/app/quadros" className="btn ghost sm" aria-label={L("top.back")} title={L("top.back")}><Icon name="arrow" /><span className="sr-or-wide">{L("top.back")}</span></Link>
          <input id="board-name" className="board-name" value={name} aria-label={L("top.name")} maxLength={120} readOnly={!canManage}
            onChange={(e) => setName(e.target.value)} onBlur={async () => { if (canManage && name.trim() && name !== initial.name) { const r = await A.renameBoardCall(boardId, name); if (!r.ok) say(r.error); } }}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
          <span className={`board-status st-${status}`} role="status" aria-live="polite" data-testid="save-status" data-status={status}>{stLabel}</span>
          <span className="grow" />
          <button className="btn ghost sm" onClick={undo} disabled={!canUndo} aria-label={L("top.undo")} title={`${L("top.undo")} (Ctrl+Z)`} data-testid="undo"><span className="flip"><Icon name="arrow" /></span></button>
          <button className="btn ghost sm" onClick={redo} disabled={!canRedo} aria-label={L("top.redo")} title={`${L("top.redo")} (Ctrl+Y)`} data-testid="redo"><Icon name="arrow" /></button>
          <button className="btn ghost sm" onClick={async () => { const on = !favorite; setFavorite(on); const r = await A.favoriteCall(boardId, on); if (!r.ok) setFavorite(!on); }} aria-pressed={favorite} aria-label={L("top.favorite")} title={L("top.favorite")}><span className={favorite ? "fav-on" : undefined}><Icon name="star" /></span></button>
          <button className="btn ghost sm" onClick={() => setCommentsOpen((v) => !v)} aria-pressed={commentsOpen} data-testid="open-comments"><Icon name="chat" /><span className="sr-or-wide">{L("top.comments")}</span></button>
          {canEdit && <button className="btn ghost sm" onClick={() => setDialog("history")} data-testid="open-history"><Icon name="clock" /><span className="sr-or-wide">{L("top.history")}</span></button>}
          <button className="btn ghost sm" onClick={startPresent} data-testid="present"><Icon name="presentation" /><span className="sr-or-wide">{L("top.present")}</span></button>
          <button className="btn ghost sm" onClick={() => setDialog("export")} data-testid="open-export"><Icon name="download" /><span className="sr-or-wide">{L("top.export")}</span></button>
          <button className="btn primary sm" onClick={() => setDialog("share")} data-testid="open-share"><Icon name="users" />{L("top.share")}</button>
          <button className="btn ghost sm" onClick={() => setPanelOpen((v) => !v)} aria-pressed={panelOpen} aria-label={L("top.panel")} title={L("top.panel")}><Icon name="sidebar" /></button>
        </header>
      )}

      <div className="board-stage" ref={wrapRef} tabIndex={-1} style={{ cursor }} onContextMenu={(e) => { e.preventDefault(); const id = oidAt(e.target); if (id && !sel.has(id)) setSel(new Set([id])); if (id || sel.size) setMenu({ x: e.clientX, y: e.clientY }); }}>
        <svg ref={svgRef} className="board-svg" role="group" aria-label={L("a11y.canvas")} data-testid="board-canvas" data-zoom={view.k.toFixed(3)}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onDoubleClick={(e) => { if (!canEdit) return; const id = oidAt(document.elementFromPoint(e.clientX, e.clientY)), o = id ? objs.get(id) : undefined; if (!o || o.locked) return; if (TEXT_TYPES.includes(o.type)) setEditing(o.id); else { setPanelOpen(true); } }}>
          <defs>
            <pattern id="g-minor" patternUnits="userSpaceOnUse" width={gs} height={gs} x={view.x - gs / 2} y={view.y - gs / 2}>
              {settings.grid === "dots" && <circle cx={gs / 2} cy={gs / 2} r={clamp(1 + view.k * 0.5, 1, 2.2)} fill="#64748b" opacity={settings.gridOpacity * 1.6} />}
              {(settings.grid === "lines" || settings.grid === "millimetre") && <path d={`M${gs / 2} 0V${gs}M0 ${gs / 2}H${gs}`} stroke="#94a3b8" strokeWidth="1" opacity={settings.gridOpacity} fill="none" />}
              {settings.grid === "ruled" && <path d={`M0 ${gs / 2}H${gs}`} stroke="#94a3b8" strokeWidth="1" opacity={settings.gridOpacity} fill="none" />}
            </pattern>
            <pattern id="g-major" patternUnits="userSpaceOnUse" width={gs * 5} height={gs * 5} x={view.x - gs / 2} y={view.y - gs / 2}>
              <path d={`M${gs / 2} 0V${gs * 5}M0 ${gs / 2}H${gs * 5}`} stroke="#64748b" strokeWidth="1" opacity={settings.gridOpacity * 1.4} fill="none" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={settings.bg} data-bg="1" />
          {showGrid && <rect width="100%" height="100%" fill="url(#g-minor)" pointerEvents="none" data-testid="grid" />}
          {showGrid && settings.grid === "millimetre" && <rect width="100%" height="100%" fill="url(#g-major)" pointerEvents="none" />}
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`} data-testid="world">
            {visible.map((o) => <ObjG key={o.id} html={htmlOf(o)} />)}
            {draft?.kind === "stroke" && <path transform={`translate(${draft.x2} ${draft.y2})`} d={draft.d} fill="none" stroke={draft.color} strokeWidth={draft.w} strokeLinecap="round" strokeLinejoin="round" opacity={tool === "highlighter" ? 0.38 : 1} pointerEvents="none" />}
            {draft?.kind === "marquee" && draft.rect && <rect {...draft.rect} fill="rgba(13,95,110,.1)" stroke="#0d5f6e" strokeWidth={1 / view.k} strokeDasharray={`${4 / view.k}`} pointerEvents="none" />}
            {(draft?.kind === "shape" || draft?.kind === "frame" || draft?.kind === "sheet") && draft.rect && <rect {...draft.rect} fill="rgba(99,102,241,.08)" stroke="#6366f1" strokeWidth={1.5 / view.k} strokeDasharray={`${6 / view.k}`} pointerEvents="none" />}
            {draft?.kind === "connector" && draft.rect && <line x1={draft.rect.x} y1={draft.rect.y} x2={draft.x2} y2={draft.y2} stroke="#475569" strokeWidth={2 / view.k} strokeDasharray={`${6 / view.k}`} pointerEvents="none" />}
            {present === null && [...sel].map((id) => { const o = objs.get(id); if (!o) return null; const b = bboxOf(o); return <rect key={id} x={b.x - 3 / view.k} y={b.y - 3 / view.k} width={b.w + 6 / view.k} height={b.h + 6 / view.k} fill="none" stroke={o.locked ? "#94a3b8" : "#0d5f6e"} strokeWidth={1.5 / view.k} strokeDasharray={o.locked ? `${4 / view.k}` : undefined} pointerEvents="none" data-testid="selection" />; })}
            {present === null && canEdit && one && !one.locked && one.type !== "stroke" && one.type !== "connector" && (() => {
              const b = bboxOf(one), pts: [string, number, number][] = [["nw", b.x, b.y], ["n", b.x + b.w / 2, b.y], ["ne", b.x + b.w, b.y], ["e", b.x + b.w, b.y + b.h / 2], ["se", b.x + b.w, b.y + b.h], ["s", b.x + b.w / 2, b.y + b.h], ["sw", b.x, b.y + b.h], ["w", b.x, b.y + b.h / 2]];
              const cur: Record<string, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };
              const only = one.type === "text" ? ["e", "w"] : null;
              return <g transform={one.rot ? `rotate(${one.rot} ${b.x + b.w / 2} ${b.y + b.h / 2})` : undefined}>
                {pts.filter(([h]) => !only || only.includes(h)).map(([h, x, y]) => <rect key={h} data-handle={h} x={x - hs / 2} y={y - hs / 2} width={hs} height={hs} fill="#fff" stroke="#0d5f6e" strokeWidth={1.5 / view.k} style={{ cursor: cur[h] }} />)}
                <line x1={b.x + b.w / 2} y1={b.y} x2={b.x + b.w / 2} y2={b.y - 24 / view.k} stroke="#0d5f6e" strokeWidth={1 / view.k} pointerEvents="none" />
                <circle data-handle="rot" cx={b.x + b.w / 2} cy={b.y - 24 / view.k} r={hs * 0.65} fill="#fff" stroke="#0d5f6e" strokeWidth={1.5 / view.k} style={{ cursor: "grab" }} />
              </g>;
            })()}
            {present === null && canEdit && one?.type === "connector" && !one.locked && (() => { const { a, b } = connectorEnds(one, ctx); return <>{([["from", a], ["to", b]] as const).map(([w, p]) => <circle key={w} data-handle={w} cx={p.x} cy={p.y} r={hs * 0.7} fill="#fff" stroke="#0d5f6e" strokeWidth={1.5 / view.k} style={{ cursor: "move" }} />)}</>; })()}
            {commentsOpen && comments.filter((c) => !c.parentId && !c.resolvedAt).map((c, i) => { const o = c.objectId ? objs.get(c.objectId) : undefined, b = o ? bboxOf(o) : null, x = b ? b.x + b.w : c.x, y = b ? b.y : c.y;
              return <g key={c.id} transform={`translate(${x} ${y}) scale(${1 / view.k})`} style={{ cursor: "pointer" }} onPointerDown={(e) => { e.stopPropagation(); setFocusComment(c.id); }}><circle r="13" fill="#f59e0b" stroke="#fff" strokeWidth="2" /><text textAnchor="middle" y="4.5" fontSize="12" fontWeight="700" fill="#1f2937">{i + 1}</text></g>; })}
            {pendingComment && <g transform={`translate(${pendingComment.x} ${pendingComment.y}) scale(${1 / view.k})`} pointerEvents="none"><circle r="13" fill="#0d5f6e" stroke="#fff" strokeWidth="2" /><text textAnchor="middle" y="4.5" fontSize="12" fontWeight="700" fill="#fff">+</text></g>}
          </g>
        </svg>

        {editObj && "text" in editObj && (() => {
          const b = bboxOf(editObj), fs = ("size" in editObj ? editObj.size : 18) * view.k, pad = editObj.type === "sticky" ? 8 : editObj.type === "text" ? 0 : 8;
          return <textarea key={editObj.id} autoFocus className="board-edit" data-testid="board-text-edit" aria-label={L("p.text")} defaultValue={editObj.text}
            style={{ left: b.x * view.k + view.x + pad * view.k, top: b.y * view.k + view.y + (editObj.type === "text" ? 0 : pad * view.k), width: (b.w - pad * 2) * view.k, height: Math.max(b.h - pad * 2, 30) * view.k, fontSize: fs, lineHeight: 1.25, textAlign: editObj.type === "text" ? editObj.align : editObj.type === "sticky" ? "left" : "center", color: editObj.type === "sticky" ? "#1f2937" : editObj.type === "text" ? editObj.color : "#111827" }}
            maxLength={LIMITS.text} onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => commitText(editObj.id, e.currentTarget.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur(); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) (e.target as HTMLTextAreaElement).blur(); if (e.key === "Tab" && editObj.type === "node") { e.preventDefault(); const t = e.currentTarget.value; commitText(editObj.id, t); setTimeout(addChild, 0); } }} />;
        })()}

        {objs.size === 0 && present === null && <div className="board-empty" aria-hidden="true"><strong>{L("empty.title")}</strong><span>{L("empty.hint")}</span></div>}

        {present === null && (
          <nav className="board-tools" aria-label={L("a11y.tools")} data-testid="board-tools">
            {tools.filter((t) => (t.need === "view") || (t.need === "comment" ? canComment : canEdit)).map((t) => (
              <button key={t.id} className={`tool${tool === t.id ? " on" : ""}`} aria-pressed={tool === t.id} aria-label={L(`tool.${t.id}` as never)} title={`${L(`tool.${t.id}` as never)}${t.key ? ` (${t.key})` : ""}`} data-testid={`tool-${t.id}`} onClick={() => { setTool(t.id); if (t.id === "comment") setCommentsOpen(true); }}><ToolIcon id={t.id} /></button>
            ))}
          </nav>
        )}

        {present === null && (
          <div className="board-zoom" role="group" aria-label="Zoom">
            <button className="btn ghost sm" onClick={() => zoomAt(size.w / 2, size.h / 2, view.k / 1.25)} aria-label={L("zoom.out")} title={L("zoom.out")}>−</button>
            <button className="btn ghost sm" onClick={() => zoomAt(size.w / 2, size.h / 2, 1)} title={L("zoom.reset")} data-testid="zoom-pct">{Math.round(view.k * 100)}%</button>
            <button className="btn ghost sm" onClick={() => zoomAt(size.w / 2, size.h / 2, view.k * 1.25)} aria-label={L("zoom.in")} title={L("zoom.in")}>+</button>
            <button className="btn ghost sm" onClick={() => fit()} aria-label={L("zoom.fit")} title={`${L("zoom.fit")} (Ctrl+0)`} data-testid="zoom-fit"><Icon name="target" /></button>
            <button className="btn ghost sm" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void wrapRef.current?.parentElement?.requestFullscreen?.(); }} aria-label={L("top.fullscreen")} title={L("top.fullscreen")}><FullscreenIcon /></button>
          </div>
        )}
        {present === null && objs.size > 0 && <Minimap objs={[...objs.values()]} view={view} size={size} title={L("mini.title")} onGo={(x, y) => setView((v) => ({ ...v, x: size.w / 2 - x * v.k, y: size.h / 2 - y * v.k }))} />}

        {present !== null && (
          <div className="board-present" role="group" aria-label={L("pr.frames")}>
            <button className="btn sm" onClick={() => goFrame(-1)} disabled={present <= 0}>{L("pr.prev")}</button>
            <span>{present + 1} / {frames.length} · {frames[present]?.name}</span>
            <button className="btn sm" onClick={() => goFrame(1)} disabled={present >= frames.length - 1}>{L("pr.next")}</button>
            <button className="btn sm" onClick={stopPresent}>{L("pr.exit")}</button>
          </div>
        )}
        {toast && <div className="board-toast" role="status">{toast}</div>}
        {menu && (
          <div className="board-menu" style={{ left: menu.x, top: menu.y }} role="menu" onPointerDown={(e) => e.stopPropagation()}>
            {canEdit && <><button role="menuitem" onClick={() => { duplicate(); setMenu(null); }}>{L("p.duplicate")}</button>
              <button role="menuitem" onClick={() => { order(true); setMenu(null); }}>{L("p.front")}</button><button role="menuitem" onClick={() => { order(false); setMenu(null); }}>{L("p.back")}</button>
              <button role="menuitem" onClick={() => { lockSel(!selected().every((o) => o.locked)); setMenu(null); }}>{selected().every((o) => o.locked) ? L("p.unlock") : L("p.lock")}</button>
              <button role="menuitem" className="danger" onClick={() => { del(); setMenu(null); }}>{L("p.delete")}</button></>}
            {!canEdit && <button role="menuitem" onClick={() => setMenu(null)}>{L("msg.nothing")}</button>}
          </div>
        )}
      </div>

      {panelOpen && present === null && !commentsOpen && (
        <Panel L={L} canEdit={canEdit} canManage={canManage} tool={tool} opts={opts} setOpts={setOpts} sel={selected()} setProp={setProp} apply={applyList} del={del} duplicate={() => duplicate()} lock={lockSel} order={order}
          settings={settings} setSettings={async (p) => { const next = { ...settings, ...p }; setSettings(next); const r = await A.settingsCall(boardId, p); if (!r.ok) say(r.error); }} schoolSubject={initial.schoolSubject}
          addChild={addChild} tidy={tidy} convert={convert} role={role} frames={frames.length} />
      )}
      {commentsOpen && present === null && (
        <CommentsPanel L={L} boardId={boardId} userId={userId} comments={comments} canComment={canComment} canEdit={canEdit} pending={pendingComment} focus={focusComment} onClose={() => { setCommentsOpen(false); setPendingComment(null); if (tool === "comment") setTool("select"); }}
          reload={loadComments} clearPending={() => setPendingComment(null)} goTo={(x, y) => setView((v) => ({ ...v, x: size.w / 2 - x * v.k, y: size.h / 2 - y * v.k }))} objs={objs} />
      )}
      {dialog === "share" && <ShareDialog L={L} boardId={boardId} userId={userId} schoolSubject={initial.schoolSubject} onClose={() => setDialog(null)} onLeft={() => { location.href = "/app/quadros"; }} />}
      {dialog === "history" && <HistoryDialog L={L} boardId={boardId} canManage={canManage} onClose={() => setDialog(null)} beforeSave={flush} onRestored={() => location.reload()} />}
      {dialog === "export" && (
        <div className="board-modal" role="dialog" aria-modal="true" aria-label={L("top.export")} {...overlayClose(() => setDialog(null))}>
          <div className="board-modal-card stack">
            <div className="row"><h2 style={{ margin: 0 }} className="grow">{L("top.export")}</h2><button className="btn ghost sm" onClick={() => setDialog(null)} aria-label="×"><Icon name="x" /></button></div>
            {([["png", "ex.png"], ["svg", "ex.svg"], ["json", "ex.json"]] as const).map(([f, k]) => <button key={f} className="btn" data-testid={`export-${f}`} onClick={() => void exportAs(f, false)}><Icon name="download" />{L(k)}</button>)}
            {sel.size > 0 && <><hr className="hr" />{(["png", "svg"] as const).map((f) => <button key={f} className="btn" data-testid={`export-sel-${f}`} onClick={() => void exportAs(f, true)}><Icon name="download" />{L("ex.selection")} · {f.toUpperCase()}</button>)}</>}
          </div>
        </div>
      )}
    </div>
  );
}

function pathOf(pts: number[]) { let d = `M${pts[0]} ${pts[1]}`; for (let i = 2; i < pts.length; i += 2) d += `L${pts[i]} ${pts[i + 1]}`; return d; }

function Minimap({ objs, view, size, onGo, title }: { objs: BoardObject[]; view: View; size: { w: number; h: number }; onGo: (x: number, y: number) => void; title: string }) {
  const b = boardBounds(objs), vx = -view.x / view.k, vy = -view.y / view.k, vw = size.w / view.k, vh = size.h / view.k;
  const x0 = Math.min(b.x, vx), y0 = Math.min(b.y, vy), x1 = Math.max(b.x + b.w, vx + vw), y1 = Math.max(b.y + b.h, vy + vh), W = x1 - x0, H = y1 - y0;
  return (
    <svg className="board-mini" viewBox={`${x0} ${y0} ${W} ${H}`} role="img" aria-label={title} data-testid="minimap" onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); onGo(x0 + ((e.clientX - r.left) / r.width) * W, y0 + ((e.clientY - r.top) / r.height) * H); }}>
      {objs.slice(0, 600).map((o) => { const q = bboxOf(o); return <rect key={o.id} x={q.x} y={q.y} width={Math.max(q.w, W / 80)} height={Math.max(q.h, W / 80)} fill={o.type === "sheet" ? "#e2e8f0" : o.type === "sticky" ? (o as { fill: string }).fill : "#64748b"} opacity={o.type === "sheet" ? 0.9 : 0.8} />; })}
      <rect x={vx} y={vy} width={vw} height={vh} fill="rgba(13,95,110,.12)" stroke="#0d5f6e" strokeWidth={W / 150} />
    </svg>
  );
}
