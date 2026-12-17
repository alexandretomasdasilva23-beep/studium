/**
 * Renderer Markdown mínimo e SEGURO. Todo o HTML do utilizador é escapado ANTES de qualquer transformação;
 * só geramos um conjunto fechado de etiquetas. Links limitados a http(s)/mailto. Sem HTML cru, sem imagens remotas.
 * Cobertura: títulos, negrito, itálico, destaque ==texto==, código, listas, checklists, citações, links, tabelas simples não.
 * (Editor rico — Tiptap/ProseMirror — está planeado para a Fase 4; ver docs/ROADMAP.md.)
 */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function inline(raw: string): string {
  let s = escapeHtml(raw);
  const codes: string[] = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_, text, url) => `<a href="${url}" rel="noopener noreferrer nofollow" target="_blank">${text}</a>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  s = s.replace(/==([^=]+)==/g, "<mark>$1</mark>");
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
  return s;
}

export function renderMarkdown(src: string): string {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let code = false;
  let para: string[] = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join("<br>")}</p>`); para = []; } };
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };

  for (const line of lines) {
    if (line.startsWith("```")) {
      flushPara(); closeList();
      if (code) { out.push("</code></pre>"); code = false; } else { out.push("<pre><code>"); code = true; }
      continue;
    }
    if (code) { out.push(escapeHtml(line) + "\n"); continue; }
    let m: RegExpExecArray | null;
    if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) {
      flushPara(); closeList();
      const level = m[1]!.length + 1; // h1 reservado ao título da página
      out.push(`<h${level}>${inline(m[2]!)}</h${level}>`);
    } else if ((m = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/.exec(line))) {
      flushPara(); if (list !== "ul") { closeList(); out.push('<ul class="checklist">'); list = "ul"; }
      const done = m[1] !== " ";
      out.push(`<li><input type="checkbox" disabled${done ? " checked" : ""} aria-label="${done ? "concluído" : "por concluir"}"> ${inline(m[2]!)}</li>`);
    } else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) {
      flushPara(); if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; }
      out.push(`<li>${inline(m[1]!)}</li>`);
    } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
      flushPara(); if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; }
      out.push(`<li>${inline(m[1]!)}</li>`);
    } else if ((m = /^>\s?(.*)$/.exec(line))) {
      flushPara(); closeList(); out.push(`<blockquote>${inline(m[1]!)}</blockquote>`);
    } else if (line.trim() === "") {
      flushPara(); closeList();
    } else {
      closeList(); para.push(line);
    }
  }
  if (code) out.push("</code></pre>");
  flushPara(); closeList();
  return out.join("\n");
}
