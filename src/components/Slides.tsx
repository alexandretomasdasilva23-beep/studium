"use client";
import { useEffect, useRef, useState } from "react";

/** Apresentação de diapositivos: setas/PageUp/PageDown/espaço navegam, Esc sai do ecrã inteiro. Conteúdo já é HTML seguro (Markdown escapado no servidor). */
export function Slides({ slides, labels }: { slides: string[]; labels: { prev: string; next: string; full: string; slide: string } }) {
  const [i, setI] = useState(0); const box = useRef<HTMLDivElement>(null);
  const go = (n: number) => setI(Math.max(0, Math.min(slides.length - 1, n)));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); setI((x) => Math.min(slides.length - 1, x + 1)); }
      if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [slides.length]);
  return (
    <div ref={box} className="card stack" style={{ minHeight: "60vh" }}>
      <div className="prose" aria-live="polite" aria-label={`${labels.slide} ${i + 1}/${slides.length}`} style={{ flex: 1, fontSize: "1.25rem" }} dangerouslySetInnerHTML={{ __html: slides[i] ?? "" }} />
      <div className="row" style={{ justifyContent: "space-between" }}>
        <button className="btn" type="button" onClick={() => go(i - 1)} disabled={i === 0}>{labels.prev}</button>
        <span className="small muted" data-testid="slide-pos">{i + 1} / {slides.length}</span>
        <button className="btn" type="button" onClick={() => box.current?.requestFullscreen?.()}>{labels.full}</button>
        <button className="btn primary" type="button" onClick={() => go(i + 1)} disabled={i === slides.length - 1}>{labels.next}</button>
      </div>
    </div>
  );
}
