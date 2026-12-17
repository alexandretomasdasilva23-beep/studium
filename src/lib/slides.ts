/** Divide Markdown em diapositivos por linhas com `---` (ignora blocos de código). Função pura. */
export function splitSlides(md: string): string[] {
  const out: string[] = []; let cur: string[] = []; let fence = false;
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence;
    if (!fence && /^\s*---\s*$/.test(line)) { out.push(cur.join("\n").trim()); cur = []; continue; }
    cur.push(line);
  }
  out.push(cur.join("\n").trim());
  return out.filter((s) => s.length > 0);
}
