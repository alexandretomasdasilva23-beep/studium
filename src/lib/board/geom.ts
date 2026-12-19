import { bboxOf, type BoardObject } from "./types";

export type Rect = { x: number; y: number; w: number; h: number };
export const rectsHit = (a: Rect, b: Rect) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
export const rectIn = (inner: Rect, outer: Rect) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
export const snapTo = (v: number, step: number) => Math.round(v / step) * step;

/** Move um objeto (conectores só movem as pontas livres; as ancoradas seguem o objeto). */
export function translate(o: BoardObject, dx: number, dy: number): BoardObject {
  if (o.type === "connector") return { ...o, from: o.from.obj ? o.from : { ...o.from, x: o.from.x + dx, y: o.from.y + dy }, to: o.to.obj ? o.to : { ...o.to, x: o.to.x + dx, y: o.to.y + dy } };
  return { ...o, x: o.x + dx, y: o.y + dy };
}

export type AlignMode = "l" | "c" | "r" | "t" | "m" | "b";
export function alignObjects(objs: BoardObject[], mode: AlignMode): BoardObject[] {
  const bbs = objs.map(bboxOf);
  const minX = Math.min(...bbs.map((b) => b.x)), maxX = Math.max(...bbs.map((b) => b.x + b.w)), minY = Math.min(...bbs.map((b) => b.y)), maxY = Math.max(...bbs.map((b) => b.y + b.h));
  return objs.map((o, i) => {
    const b = bbs[i]!;
    const dx = mode === "l" ? minX - b.x : mode === "r" ? maxX - (b.x + b.w) : mode === "c" ? (minX + maxX) / 2 - (b.x + b.w / 2) : 0;
    const dy = mode === "t" ? minY - b.y : mode === "b" ? maxY - (b.y + b.h) : mode === "m" ? (minY + maxY) / 2 - (b.y + b.h / 2) : 0;
    return translate(o, dx, dy);
  });
}
export function distributeObjects(objs: BoardObject[], axis: "h" | "v"): BoardObject[] {
  if (objs.length < 3) return objs;
  const key = (o: BoardObject) => (axis === "h" ? bboxOf(o).x : bboxOf(o).y), size = (o: BoardObject) => (axis === "h" ? bboxOf(o).w : bboxOf(o).h);
  const sorted = [...objs].sort((a, b) => key(a) - key(b));
  const first = key(sorted[0]!), last = key(sorted[sorted.length - 1]!) + size(sorted[sorted.length - 1]!);
  const gap = (last - first - sorted.reduce((s, o) => s + size(o), 0)) / (sorted.length - 1);
  let cur = first; const out = new Map<string, BoardObject>();
  for (const o of sorted) { const d = cur - key(o); out.set(o.id, axis === "h" ? translate(o, d, 0) : translate(o, 0, d)); cur += size(o) + gap; }
  return objs.map((o) => out.get(o.id)!);
}

/** Redimensiona por uma pega (n,s,e,w,ne,nw,se,sw) para a posição de mundo (px,py). */
export function resizeBox(start: Rect, handle: string, px: number, py: number, min = 24, keepRatio = false): Rect {
  let { x, y, w, h } = start; const r = start.x + start.w, b = start.y + start.h;
  if (handle.includes("e")) w = Math.max(min, px - start.x);
  if (handle.includes("s")) h = Math.max(min, py - start.y);
  if (handle.includes("w")) { w = Math.max(min, r - px); x = r - w; }
  if (handle.includes("n")) { h = Math.max(min, b - py); y = b - h; }
  if (keepRatio && handle.length === 2) { const k = Math.max(w / start.w, h / start.h); w = Math.max(min, start.w * k); h = Math.max(min, start.h * k); x = handle.includes("w") ? r - w : start.x; y = handle.includes("n") ? b - h : start.y; }
  return { x, y, w, h };
}

/** Organização automática de um mapa mental a partir da raiz (filhos alternam entre direita e esquerda). */
export function layoutMindmap(nodes: Extract<BoardObject, { type: "node" }>[], rootId: string): Map<string, { x: number; y: number }> {
  const byParent = new Map<string, typeof nodes>();
  for (const n of nodes) if (n.parent) byParent.set(n.parent, [...(byParent.get(n.parent) ?? []), n]);
  const root = nodes.find((n) => n.id === rootId); const out = new Map<string, { x: number; y: number }>();
  if (!root) return out;
  const GAP_X = 70, GAP_Y = 14;
  const height = (n: (typeof nodes)[number], seen: Set<string>): number => {
    if (seen.has(n.id)) return n.h; seen.add(n.id);
    const kids = byParent.get(n.id) ?? [];
    return Math.max(n.h, kids.reduce((s, k) => s + height(k, seen) + GAP_Y, -GAP_Y));
  };
  const place = (n: (typeof nodes)[number], x: number, cy: number, dir: 1 | -1, seen: Set<string>) => {
    if (seen.has(n.id)) return; seen.add(n.id);
    out.set(n.id, { x, y: cy - n.h / 2 });
    const kids = byParent.get(n.id) ?? [];
    const hs = kids.map((k) => height(k, new Set())); const total = hs.reduce((s, v) => s + v + GAP_Y, -GAP_Y);
    let y = cy - total / 2;
    kids.forEach((k, i) => { const cx = dir === 1 ? x + n.w + GAP_X : x - GAP_X - k.w; place(k, cx, y + hs[i]! / 2, dir, seen); y += hs[i]! + GAP_Y; });
  };
  const cy = root.y + root.h / 2; out.set(root.id, { x: root.x, y: root.y });
  const kids = byParent.get(root.id) ?? [], right = kids.filter((_, i) => i % 2 === 0), left = kids.filter((_, i) => i % 2 === 1);
  for (const [group, dir] of [[right, 1], [left, -1]] as const) {
    const hs = group.map((k) => height(k, new Set())), total = hs.reduce((s, v) => s + v + GAP_Y, -GAP_Y); let y = cy - total / 2;
    group.forEach((k, i) => { const x = dir === 1 ? root.x + root.w + GAP_X : root.x - GAP_X - k.w; place(k, x, y + hs[i]! / 2, dir, new Set([root.id])); y += hs[i]! + GAP_Y; });
  }
  return out;
}
