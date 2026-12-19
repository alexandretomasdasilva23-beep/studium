/** Modelos originais (código, sem dados pessoais). Só são criados quando o utilizador os escolhe. */
import { newId, PAPERS, type BoardObject, type BoardSettings, type PaperStyle, type PaperSize } from "./types";

export const TEMPLATE_IDS = ["blank", "mindmap", "cornell", "exercise", "kanban", "cartesian"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
type L = "pt-PT" | "en";
const T = (l: L, pt: string, en: string) => (l === "en" ? en : pt);

const sheet = (x: number, y: number, size: PaperSize, paper: PaperStyle, name = ""): BoardObject => ({ id: newId(), type: "sheet", x, y, rot: 0, z: 0, locked: false, size, paper, w: PAPERS[size].w, h: PAPERS[size].h, name });
const text = (x: number, y: number, s: string, size = 28, bold = true): BoardObject => ({ id: newId(), type: "text", x, y, rot: 0, z: 1, locked: false, w: Math.max(200, s.length * size * 0.6), h: size * 1.5, text: s, size, color: "#1f2937", align: "left", bold });
const node = (x: number, y: number, s: string, parent: string | null, fill: string, w = 150): BoardObject => ({ id: newId(), type: "node", x, y, rot: 0, z: 2, locked: false, w: parent ? w : 190, h: parent ? 48 : 64, text: s, parent, fill, color: "#111827", size: parent ? 18 : 22 });
const frame = (x: number, y: number, w: number, h: number, name: string, order: number): BoardObject => ({ id: newId(), type: "frame", x, y, rot: 0, z: 0, locked: false, w, h, name, order });
const sticky = (x: number, y: number, s: string, fill: string): BoardObject => ({ id: newId(), type: "sticky", x, y, rot: 0, z: 3, locked: false, w: 180, h: 130, text: s, fill, size: 17, tag: "" });

export function buildTemplate(id: TemplateId, l: L): { objects: BoardObject[]; settings: Partial<BoardSettings> } {
  switch (id) {
    case "mindmap": {
      const root = node(-95, -32, T(l, "Tema central", "Central topic"), null, "#fde68a");
      const kids = [[-420, -220, "#bfdbfe"], [-420, 160, "#bbf7d0"], [300, -220, "#fbcfe8"], [300, 160, "#ddd6fe"]] as const;
      return { objects: [root, ...kids.map(([x, y, f], i) => node(x, y, `${T(l, "Ideia", "Idea")} ${i + 1}`, root.id, f))], settings: { grid: "dots" } };
    }
    case "cornell": return { objects: [sheet(0, 0, "a4", "cornell", T(l, "Notas Cornell", "Cornell notes")), text(40, 28, T(l, "Tema / data", "Topic / date"), 24)], settings: { grid: "none", bg: "#eef2f7" } };
    case "exercise": return { objects: [sheet(0, 0, "a4", "margin", T(l, "Folha de exercícios", "Exercise sheet")), text(110, 30, T(l, "Exercício 1", "Exercise 1"), 26)], settings: { grid: "none", bg: "#eef2f7" } };
    case "cartesian": return { objects: [sheet(0, 0, "a4", "cartesian", T(l, "Plano cartesiano", "Cartesian plane"))], settings: { grid: "none", bg: "#eef2f7" } };
    case "kanban": {
      const cols = [T(l, "A fazer", "To do"), T(l, "Em curso", "In progress"), T(l, "Feito", "Done")];
      return { objects: [...cols.map((c, i) => frame(i * 340, 0, 310, 620, c, i)), sticky(20, 30, T(l, "Rever apontamentos", "Review notes"), "#fef08a"), sticky(20, 190, T(l, "Fazer exercícios", "Do exercises"), "#bfdbfe")], settings: { grid: "none" } };
    }
    default: return { objects: [], settings: {} };
  }
}
