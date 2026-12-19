/**
 * Modelo de dados do Quadro Visual (partilhado cliente/servidor).
 * Coordenadas em "mundo" (px lógicos). Cada objeto tem um id estável; o servidor guarda
 * uma linha por objeto (versionada) para permitir fusão por objeto e não por documento.
 */
import { z } from "zod";

export const ROLES = ["owner", "manager", "editor", "commenter", "viewer"] as const;
export type BoardRole = (typeof ROLES)[number];
export const SHARE_ROLES = ["manager", "editor", "commenter", "viewer"] as const;
export const roleRank: Record<BoardRole, number> = { viewer: 1, commenter: 2, editor: 3, manager: 4, owner: 5 };
export const can = {
  read: (r: BoardRole | null) => !!r,
  comment: (r: BoardRole | null) => !!r && roleRank[r] >= roleRank.commenter,
  edit: (r: BoardRole | null) => !!r && roleRank[r] >= roleRank.editor,
  manage: (r: BoardRole | null) => !!r && roleRank[r] >= roleRank.manager,
  own: (r: BoardRole | null) => r === "owner",
};

export const COLORS = ["#1f2937", "#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#0891b2", "#2563eb", "#7c3aed", "#db2777", "#ffffff"] as const;
export const STICKY_COLORS = ["#fef08a", "#fed7aa", "#fecaca", "#fbcfe8", "#ddd6fe", "#bfdbfe", "#bbf7d0", "#e5e7eb"] as const;
export const FILLS = ["none", "#ffffff", "#fef9c3", "#dcfce7", "#dbeafe", "#fce7f3", "#ede9fe", "#fee2e2", "#e5e7eb"] as const;

export const PAPERS = {
  a4: { w: 794, h: 1123 }, a5: { w: 559, h: 794 }, a3: { w: 1123, h: 1587 },
  letter: { w: 816, h: 1056 }, "16:9": { w: 1280, h: 720 }, square: { w: 900, h: 900 },
} as const;
export type PaperSize = keyof typeof PAPERS;
export const PAPER_STYLES = ["blank", "ruled", "grid", "dots", "margin", "millimetre", "cornell", "cartesian"] as const;
export type PaperStyle = (typeof PAPER_STYLES)[number];

export const SHAPE_KINDS = ["rect", "round", "ellipse", "triangle", "diamond"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export const LIMITS = { objects: 4000, pointsPerStroke: 3000, text: 4000, bodyBytes: 1_500_000, opsPerSync: 400, world: 1_000_000 } as const;

const num = z.number().finite().min(-LIMITS.world).max(LIMITS.world);
const dim = z.number().finite().min(1).max(100_000);
const color = z.string().regex(/^(#[0-9a-fA-F]{3,8}|none)$/);
const id = z.string().regex(/^[A-Za-z0-9_-]{6,40}$/);
const text = z.string().max(LIMITS.text);

const base = {
  id, x: num, y: num, rot: z.number().finite().min(-360).max(360).default(0),
  z: z.number().int().min(-1_000_000).max(1_000_000).default(0),
  locked: z.boolean().default(false),
};
const strokeW = z.number().finite().min(0).max(80);

export const ObjectSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("stroke"), tool: z.enum(["pen", "highlighter"]).default("pen"), color, size: strokeW, opacity: z.number().min(0.05).max(1).default(1),
    pts: z.array(z.number().finite().min(-LIMITS.world).max(LIMITS.world)).min(2).max(LIMITS.pointsPerStroke * 2) }),
  z.object({ ...base, type: z.literal("text"), w: dim, h: dim, text, size: z.number().min(8).max(200).default(24), color, align: z.enum(["left", "center", "right"]).default("left"), bold: z.boolean().default(false) }),
  z.object({ ...base, type: z.literal("sticky"), w: dim, h: dim, text, fill: color, size: z.number().min(10).max(60).default(18), tag: z.string().max(40).default("") }),
  z.object({ ...base, type: z.literal("shape"), kind: z.enum(SHAPE_KINDS), w: dim, h: dim, fill: color, stroke: color, sw: strokeW, text, size: z.number().min(8).max(100).default(18), color }),
  z.object({ ...base, type: z.literal("connector"),
    from: z.object({ obj: id.nullable(), x: num, y: num }), to: z.object({ obj: id.nullable(), x: num, y: num }),
    style: z.enum(["straight", "elbow", "curve"]).default("straight"), arrow: z.enum(["none", "end", "both"]).default("end"),
    color, sw: strokeW, label: z.string().max(200).default("") }),
  z.object({ ...base, type: z.literal("sheet"), size: z.enum(Object.keys(PAPERS) as [PaperSize, ...PaperSize[]]), paper: z.enum(PAPER_STYLES), w: dim, h: dim, name: z.string().max(80).default("") }),
  z.object({ ...base, type: z.literal("frame"), w: dim, h: dim, name: z.string().max(80).default(""), order: z.number().int().min(0).max(10_000).default(0) }),
  z.object({ ...base, type: z.literal("node"), w: dim, h: dim, text, parent: id.nullable(), fill: color, color, size: z.number().min(8).max(60).default(18) }),
]);
export type BoardObject = z.infer<typeof ObjectSchema>;
export type ObjType = BoardObject["type"];

export const SettingsSchema = z.object({
  grid: z.enum(["none", "lines", "dots", "millimetre", "ruled"]).default("dots"),
  gridSize: z.number().int().min(10).max(200).default(40),
  gridOpacity: z.number().min(0.05).max(1).default(0.35),
  bg: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#fbfbfa"),
  snap: z.boolean().default(false),
  studentAccess: z.enum(["none", "viewer", "commenter", "editor"]).default("viewer"),
});
export type BoardSettings = z.infer<typeof SettingsSchema>;
export const defaultSettings = (): BoardSettings => SettingsSchema.parse({});

/** Operação de sincronização enviada pelo cliente. `base` = revisão do objeto que o cliente conhecia (0 = novo). */
export const SyncSchema = z.object({
  since: z.number().int().min(0),
  upserts: z.array(z.object({ obj: z.unknown(), base: z.number().int().min(0) })).max(LIMITS.opsPerSync).default([]),
  removes: z.array(z.object({ id, base: z.number().int().min(0) })).max(LIMITS.opsPerSync).default([]),
});
export type SyncRequest = z.infer<typeof SyncSchema>;
export type ServerObject = { obj: BoardObject; rev: number; deleted: false } | { obj: { id: string }; rev: number; deleted: true };
export type SyncResponse = {
  revision: number; changed: ServerObject[]; conflicts: string[]; rejected: { id: string; reason: string }[];
  role: BoardRole; name: string; settings: BoardSettings;
};

export const newId = () => {
  const a = new Uint8Array(9); crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 12);
};

export function bboxOf(o: BoardObject): { x: number; y: number; w: number; h: number } {
  if (o.type === "stroke") {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < o.pts.length; i += 2) { const px = o.x + o.pts[i]!, py = o.y + o.pts[i + 1]!; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    const pad = o.size / 2; return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + o.size, h: y1 - y0 + o.size };
  }
  if (o.type === "connector") { const x = Math.min(o.from.x, o.to.x), y = Math.min(o.from.y, o.to.y); return { x, y, w: Math.abs(o.from.x - o.to.x), h: Math.abs(o.from.y - o.to.y) }; }
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}
