/**
 * Renderizador SVG puro (sem DOM) dos objetos do quadro.
 * Usado no cliente (edição), na exportação (SVG/PNG/PDF) e no servidor (miniaturas) → o que se vê é o que se exporta.
 * Todo o texto do utilizador passa por esc(); nunca se injeta HTML.
 */
import { bboxOf, PAPERS, type BoardObject, type BoardSettings } from "./types";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const n = (v: number) => Math.round(v * 100) / 100;
export type Ctx = { get(id: string): BoardObject | undefined };

/** Quebra de linha aproximada (largura média do carácter ≈ 0,56 × corpo). */
export function wrap(text: string, width: number, size: number): string[] {
  const max = Math.max(1, Math.floor(width / (size * 0.56))), out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (word.length > max) { if (line) { out.push(line); line = ""; } for (let i = 0; i < word.length; i += max) out.push(word.slice(i, i + max)); continue; }
      if ((line + " " + word).trim().length > max) { out.push(line); line = word; } else line = (line + " " + word).trim();
    }
    out.push(line);
  }
  return out;
}
function textBlock(text: string, x: number, y: number, w: number, size: number, color: string, align: "left" | "center" | "right", bold = false, valign: "top" | "middle" = "top", h = 0): string {
  if (!text) return "";
  const lines = wrap(text, w, size).slice(0, 200), lh = size * 1.25;
  const total = lines.length * lh;
  const top = valign === "middle" ? y + Math.max(0, (h - total) / 2) : y;
  const ax = align === "center" ? x + w / 2 : align === "right" ? x + w : x;
  const anchor = align === "center" ? "middle" : align === "right" ? "end" : "start";
  return `<text x="${n(ax)}" y="${n(top)}" font-size="${size}" fill="${esc(color)}" text-anchor="${anchor}" font-family="Inter,system-ui,sans-serif"${bold ? ' font-weight="700"' : ""}>` +
    lines.map((l, i) => `<tspan x="${n(ax)}" dy="${i === 0 ? n(size * 0.95) : n(lh)}">${esc(l) || "&#8203;"}${i < lines.length - 1 && l ? " " : ""}</tspan>`).join("") + "</text>";
}

export function strokePath(pts: number[]): string {
  if (pts.length < 4) { const x = pts[0] ?? 0, y = pts[1] ?? 0; return `M${n(x)} ${n(y)}l0.01 0`; }
  let d = `M${n(pts[0]!)} ${n(pts[1]!)}`;
  for (let i = 2; i < pts.length - 2; i += 2) { const mx = (pts[i]! + pts[i + 2]!) / 2, my = (pts[i + 1]! + pts[i + 3]!) / 2; d += `Q${n(pts[i]!)} ${n(pts[i + 1]!)} ${n(mx)} ${n(my)}`; }
  return d + `L${n(pts[pts.length - 2]!)} ${n(pts[pts.length - 1]!)}`;
}

type Pt = { x: number; y: number };
function anchor(o: BoardObject, toward: Pt): Pt {
  const b = bboxOf(o), c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = toward.x - c.x, dy = toward.y - c.y;
  if (Math.abs(dx) * b.h > Math.abs(dy) * b.w) return { x: dx > 0 ? b.x + b.w : b.x, y: c.y };
  return { x: c.x, y: dy > 0 ? b.y + b.h : b.y };
}
export function connectorEnds(o: Extract<BoardObject, { type: "connector" }>, ctx: Ctx): { a: Pt; b: Pt } {
  const fo = o.from.obj ? ctx.get(o.from.obj) : undefined, to = o.to.obj ? ctx.get(o.to.obj) : undefined;
  const fp = { x: o.from.x, y: o.from.y }, tp = { x: o.to.x, y: o.to.y };
  const fc = fo ? (() => { const b = bboxOf(fo); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; })() : fp;
  const tc = to ? (() => { const b = bboxOf(to); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; })() : tp;
  return { a: fo ? anchor(fo, tc) : fp, b: to ? anchor(to, fc) : tp };
}
function arrowHead(from: Pt, to: Pt, size: number, color: string): string {
  const ang = Math.atan2(to.y - from.y, to.x - from.x), s = Math.max(10, size * 3.5);
  const p = (a: number) => `${n(to.x - s * Math.cos(ang + a))},${n(to.y - s * Math.sin(ang + a))}`;
  return `<polygon points="${n(to.x)},${n(to.y)} ${p(0.42)} ${p(-0.42)}" fill="${esc(color)}"/>`;
}
function connectorPath(a: Pt, b: Pt, style: string): { d: string; ta: Pt; tb: Pt; mid: Pt } {
  if (style === "elbow") { const mx = (a.x + b.x) / 2; return { d: `M${n(a.x)} ${n(a.y)}H${n(mx)}V${n(b.y)}H${n(b.x)}`, ta: { x: mx, y: a.y }, tb: { x: mx, y: b.y }, mid: { x: mx, y: (a.y + b.y) / 2 } }; }
  if (style === "curve") { const dx = (b.x - a.x) / 2; return { d: `M${n(a.x)} ${n(a.y)}C${n(a.x + dx)} ${n(a.y)} ${n(b.x - dx)} ${n(b.y)} ${n(b.x)} ${n(b.y)}`, ta: { x: a.x + dx, y: a.y }, tb: { x: b.x - dx, y: b.y }, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; }
  return { d: `M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}`, ta: a, tb: b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
}

/** Linhas do papel (um único <path>, nunca milhares de elementos). */
export function paperLines(style: string, w: number, h: number): { d: string; major?: string; extra?: string } {
  let d = "", major = "", extra = "";
  const H = (y: number, x0 = 0, x1 = w) => `M${x0} ${y}H${x1}`, V = (x: number, y0 = 0, y1 = h) => `M${x} ${y0}V${y1}`;
  if (style === "ruled") for (let y = 80; y < h - 30; y += 32) d += H(y, 0, w);
  else if (style === "margin") { for (let y = 80; y < h - 30; y += 32) d += H(y, 0, w); extra = V(90, 0, h); }
  else if (style === "grid") { for (let y = 28; y < h; y += 28) d += H(y); for (let x = 28; x < w; x += 28) d += V(x); }
  else if (style === "dots") { for (let y = 32; y < h; y += 32) for (let x = 32; x < w; x += 32) d += `M${x} ${y}h0.1`; }
  else if (style === "millimetre") { for (let y = 10; y < h; y += 10) (y % 50 === 0 ? (major += H(y)) : (d += H(y))); for (let x = 10; x < w; x += 10) (x % 50 === 0 ? (major += V(x)) : (d += V(x))); }
  else if (style === "cornell") { d = H(h - 190) + V(Math.round(w * 0.28), 90, h - 190); extra = H(90); for (let y = 122; y < h - 190; y += 32) major += H(y, Math.round(w * 0.28), w); }
  else if (style === "cartesian") { const cx = Math.round(w / 2 / 40) * 40, cy = Math.round(h / 2 / 40) * 40; for (let y = 40; y < h; y += 40) d += H(y); for (let x = 40; x < w; x += 40) d += V(x); extra = H(cy) + V(cx); }
  return { d, major: major || undefined, extra: extra || undefined };
}

export function renderObject(o: BoardObject, ctx: Ctx, interactive = false): string {
  const bb = o.type === "stroke" || o.type === "connector" ? null : bboxOf(o);
  const rot = bb && o.rot ? ` transform="rotate(${n(o.rot)} ${n(bb.x + bb.w / 2)} ${n(bb.y + bb.h / 2)})"` : "";
  const attr = interactive ? ` data-oid="${esc(o.id)}"` : "";
  switch (o.type) {
    case "stroke": {
      const d = strokePath(o.pts), hl = o.tool === "highlighter";
      const hit = interactive ? `<path d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(o.size, 16)}" stroke-linecap="round" stroke-linejoin="round"/>` : "";
      return `<g${attr} transform="translate(${n(o.x)} ${n(o.y)})">${hit}<path d="${d}" fill="none" stroke="${esc(o.color)}" stroke-width="${n(o.size)}" stroke-linecap="${hl ? "square" : "round"}" stroke-linejoin="round" opacity="${hl ? 0.38 : o.opacity}" pointer-events="none"/></g>`;
    }
    case "text":
      return `<g${attr}${rot}><rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" fill="transparent"/>${textBlock(o.text, o.x, o.y, o.w, o.size, o.color, o.align, o.bold)}</g>`;
    case "sticky":
      return `<g${attr}${rot}><rect x="${n(o.x + 3)}" y="${n(o.y + 4)}" width="${n(o.w)}" height="${n(o.h)}" rx="3" fill="rgba(0,0,0,.14)"/><rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" rx="3" fill="${esc(o.fill)}"/>${textBlock(o.text, o.x + 10, o.y + 8, o.w - 20, o.size, "#1f2937", "left")}${o.tag ? `<text x="${n(o.x + 10)}" y="${n(o.y + o.h - 8)}" font-size="11" fill="#475569" font-family="Inter,system-ui,sans-serif">#${esc(o.tag)}</text>` : ""}</g>`;
    case "shape": {
      const { x, y, w, h } = o, common = `fill="${esc(o.fill)}" stroke="${esc(o.stroke)}" stroke-width="${n(o.sw)}"`;
      const geo = o.kind === "ellipse" ? `<ellipse cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" rx="${n(w / 2)}" ry="${n(h / 2)}" ${common}/>`
        : o.kind === "triangle" ? `<polygon points="${n(x + w / 2)},${n(y)} ${n(x + w)},${n(y + h)} ${n(x)},${n(y + h)}" ${common} stroke-linejoin="round"/>`
        : o.kind === "diamond" ? `<polygon points="${n(x + w / 2)},${n(y)} ${n(x + w)},${n(y + h / 2)} ${n(x + w / 2)},${n(y + h)} ${n(x)},${n(y + h / 2)}" ${common} stroke-linejoin="round"/>`
        : `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${o.kind === "round" ? n(Math.min(w, h) / 4) : 0}" ${common}/>`;
      return `<g${attr}${rot}>${geo}${textBlock(o.text, x + 8, y, w - 16, o.size, o.color, "center", false, "middle", h)}</g>`;
    }
    case "connector": {
      const { a, b } = connectorEnds(o, ctx), p = connectorPath(a, b, o.style);
      const hit = interactive ? `<path d="${p.d}" fill="none" stroke="transparent" stroke-width="16"/>` : "";
      const arrows = (o.arrow !== "none" ? arrowHead(p.tb, b, o.sw, o.color) : "") + (o.arrow === "both" ? arrowHead(p.ta, a, o.sw, o.color) : "");
      const label = o.label ? `<text x="${n(p.mid.x)}" y="${n(p.mid.y - 6)}" font-size="14" text-anchor="middle" fill="#111827" stroke="#fff" stroke-width="4" paint-order="stroke" font-family="Inter,system-ui,sans-serif">${esc(o.label)}</text>` : "";
      return `<g${attr}>${hit}<path d="${p.d}" fill="none" stroke="${esc(o.color)}" stroke-width="${n(o.sw)}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>${arrows}${label}</g>`;
    }
    case "sheet": {
      const { x, y, w, h } = o, L = paperLines(o.paper, w, h);
      const lines = (L.d ? `<path d="${L.d}" stroke="#94a3b8" stroke-width="${o.paper === "dots" ? 3 : 1}" stroke-linecap="round" opacity=".55"/>` : "") +
        (L.major ? `<path d="${L.major}" stroke="#64748b" stroke-width="1" opacity=".6"/>` : "") + (L.extra ? `<path d="${L.extra}" stroke="${o.paper === "margin" ? "#f87171" : "#475569"}" stroke-width="1.4"/>` : "");
      const title = o.name ? `<text x="${n(x)}" y="${n(y - 8)}" font-size="13" fill="#64748b" font-family="Inter,system-ui,sans-serif">${esc(o.name)}</text>` : "";
      return `<g${attr}${rot}><rect x="${n(x + 3)}" y="${n(y + 4)}" width="${n(w)}" height="${n(h)}" fill="rgba(0,0,0,.1)"/><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#fff" stroke="#cbd5e1"/><g transform="translate(${n(x)} ${n(y)})" pointer-events="none">${lines}</g>${title}</g>`;
    }
    case "frame":
      return `<g${attr}${rot}><rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" fill="none" stroke="#6366f1" stroke-width="2" stroke-dasharray="8 6" pointer-events="${interactive ? "stroke" : "none"}"/><text x="${n(o.x)}" y="${n(o.y - 8)}" font-size="14" font-weight="600" fill="#4f46e5" font-family="Inter,system-ui,sans-serif">${esc(o.name || "Frame")}</text></g>`;
    case "node": {
      let link = "";
      const par = o.parent ? ctx.get(o.parent) : undefined;
      if (par && par.type === "node") {
        const right = par.x + par.w / 2 <= o.x + o.w / 2, a = { x: right ? par.x + par.w : par.x, y: par.y + par.h / 2 }, b = { x: right ? o.x : o.x + o.w, y: o.y + o.h / 2 }, dx = (b.x - a.x) / 2;
        link = `<path d="M${n(a.x)} ${n(a.y)}C${n(a.x + dx)} ${n(a.y)} ${n(b.x - dx)} ${n(b.y)} ${n(b.x)} ${n(b.y)}" fill="none" stroke="#64748b" stroke-width="2.5" pointer-events="none"/>`;
      }
      return `${link}<g${attr}${rot}><rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" rx="${n(Math.min(o.h / 2, 24))}" fill="${esc(o.fill)}" stroke="#475569" stroke-width="1.5"/>${textBlock(o.text, o.x + 12, o.y, o.w - 24, o.size, o.color, "center", !o.parent, "middle", o.h)}</g>`;
    }
  }
}

/** Ordem de pintura: folhas e molduras no fundo, depois por z. */
const layer = (o: BoardObject) => (o.type === "sheet" ? 0 : o.type === "frame" ? 1 : o.type === "connector" ? 3 : 2);
export const sortForPaint = (objs: BoardObject[]) => [...objs].sort((a, b) => layer(a) - layer(b) || a.z - b.z);

export function boardBounds(objs: BoardObject[]) {
  if (!objs.length) return { x: 0, y: 0, w: 1200, h: 800 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of objs) { const b = bboxOf(o); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/** SVG completo (exportação e miniaturas). */
export function boardToSvg(objs: BoardObject[], settings: Pick<BoardSettings, "bg">, opts: { maxW?: number; pad?: number; bg?: boolean } = {}): string {
  const map = new Map(objs.map((o) => [o.id, o])), ctx: Ctx = { get: (id) => map.get(id) };
  const pad = opts.pad ?? 40, b = boardBounds(objs), vx = b.x - pad, vy = b.y - pad, vw = b.w + pad * 2, vh = b.h + pad * 2;
  const size = opts.maxW ? ` width="${opts.maxW}" height="${Math.max(1, Math.round((opts.maxW * vh) / vw))}"` : ` width="${Math.round(vw)}" height="${Math.round(vh)}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(vx)} ${n(vy)} ${n(vw)} ${n(vh)}"${size}>${opts.bg === false ? "" : `<rect x="${n(vx)}" y="${n(vy)}" width="${n(vw)}" height="${n(vh)}" fill="${esc(settings.bg)}"/>`}${sortForPaint(objs).map((o) => renderObject(o, ctx)).join("")}</svg>`;
}
export { PAPERS };
