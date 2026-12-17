"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { addAnnotationAction, deleteAnnotationAction } from "@/server/actions/collab";

type Ann = { id: string; page: number; x: number; y: number; w: number; h: number; color: string; note: string };
type Labels = { loading: string; error: string; page: string; of: string; prev: string; next: string; hint: string; remove: string; color: string; colors: Record<string, string> };
const COLORS: Record<string, string> = { yellow: "rgba(255,214,0,.38)", green: "rgba(0,200,83,.32)", blue: "rgba(41,121,255,.32)", pink: "rgba(255,64,129,.32)" };

/** Visualizador de PDF (pdf.js, no cliente) com destaques privados por página. Sem texto selecionável: destaques são retângulos. */
export function PdfViewer({ fileId, src, initial, labels }: { fileId: string; src: string; initial: Ann[]; labels: Labels }) {
  const canvas = useRef<HTMLCanvasElement>(null); const layer = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<{ numPages: number; getPage: (n: number) => Promise<any> } | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [page, setPage] = useState(1); const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [anns, setAnns] = useState<Ann[]>(initial); const [color, setColor] = useState("yellow");
  const [drag, setDrag] = useState<{ x: number; y: number; cx: number; cy: number } | null>(null);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const lib = await import("pdfjs-dist");
        lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const doc = await lib.getDocument({ url: src }).promise;
        if (!dead) { setPdf(doc as never); setState("ok"); }
      } catch { if (!dead) setState("error"); }
    })();
    return () => { dead = true; };
  }, [src]);

  const render = useCallback(async () => {
    if (!pdf || !canvas.current) return;
    const p = await pdf.getPage(page); const vp = p.getViewport({ scale: 1.4 }); const c = canvas.current;
    c.width = vp.width; c.height = vp.height;
    await p.render({ canvasContext: c.getContext("2d")!, viewport: vp, canvas: c }).promise;
  }, [pdf, page]);
  useEffect(() => { void render(); }, [render]);

  const rel = (e: React.PointerEvent) => { const r = layer.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const down = (e: React.PointerEvent) => { const p = rel(e); setDrag({ ...p, cx: p.x, cy: p.y }); (e.target as Element).setPointerCapture?.(e.pointerId); };
  const move = (e: React.PointerEvent) => { if (drag) { const p = rel(e); setDrag({ ...drag, cx: p.x, cy: p.y }); } };
  const up = async () => {
    if (!drag) return;
    const x = Math.min(drag.x, drag.cx), y = Math.min(drag.y, drag.cy), w = Math.abs(drag.cx - drag.x), h = Math.abs(drag.cy - drag.y); setDrag(null);
    if (w < 0.01 || h < 0.005) return;
    const r = await addAnnotationAction(fileId, { page, x, y, w, h, color });
    if (r.id) setAnns((a) => [...a, { id: r.id!, page, x, y, w, h, color, note: "" }]);
  };
  const remove = async (id: string) => { setAnns((a) => a.filter((x) => x.id !== id)); await deleteAnnotationAction(id); };

  if (state === "error") return <div className="alert error" role="alert">{labels.error}</div>;
  const box = drag ? { x: Math.min(drag.x, drag.cx), y: Math.min(drag.y, drag.cy), w: Math.abs(drag.cx - drag.x), h: Math.abs(drag.cy - drag.y) } : null;
  return (
    <div className="stack">
      <div className="row wrap">
        <button className="btn sm" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>{labels.prev}</button>
        <span className="small" data-testid="pdf-page">{labels.page} {page} {labels.of} {pdf?.numPages ?? "…"}</span>
        <button className="btn sm" type="button" disabled={!pdf || page >= pdf.numPages} onClick={() => setPage(page + 1)}>{labels.next}</button>
        <label className="row small" htmlFor="pdf-color">{labels.color}
          <select id="pdf-color" className="input" style={{ width: "auto" }} value={color} onChange={(e) => setColor(e.target.value)}>{Object.keys(COLORS).map((c) => <option key={c} value={c}>{labels.colors[c]}</option>)}</select></label>
      </div>
      <p className="hint">{labels.hint}</p>
      {state === "loading" && <p className="muted" role="status">{labels.loading}</p>}
      <div style={{ position: "relative", display: "inline-block", maxWidth: "100%", overflow: "auto" }}>
        <canvas ref={canvas} style={{ display: "block", maxWidth: "100%", height: "auto" }} aria-label={`${labels.page} ${page}`} />
        <div ref={layer} data-testid="pdf-layer" style={{ position: "absolute", inset: 0, touchAction: "none", cursor: "crosshair" }} onPointerDown={down} onPointerMove={move} onPointerUp={up}>
          {anns.filter((a) => a.page === page).map((a) => (
            <div key={a.id} data-testid="pdf-ann" style={{ position: "absolute", left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%`, background: COLORS[a.color] }}>
              <button type="button" className="btn sm" style={{ position: "absolute", top: -2, right: -2, padding: "0 6px", lineHeight: 1 }} aria-label={labels.remove} onPointerDown={(e) => e.stopPropagation()} onClick={() => remove(a.id)}>×</button>
            </div>))}
          {box && <div style={{ position: "absolute", left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, background: COLORS[color], outline: "1px dashed currentColor" }} />}
        </div>
      </div>
    </div>
  );
}
