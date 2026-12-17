"use client";
import { useEffect, useMemo, useState } from "react";
import { reviewCardAction } from "@/server/actions/personal";
import { previewIntervals } from "@/lib/srs";
import { renderMarkdown } from "@/lib/markdown";

type C = { id: string; kind: "basic" | "cloze"; front: string; back: string; intervalDays: number; ease: number; reps: number; lapses: number };
const mask = (s: string) => s.replace(/\{\{([^}]+)\}\}/g, "[…]");
const fill = (s: string) => s.replace(/\{\{([^}]+)\}\}/g, (_, a) => `<span class="cloze-gap">${a.replace(/[<>&]/g, "")}</span>`);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function Review({ cards, labels, backHref }: { cards: C[]; labels: Record<string, string>; backHref: string }) {
  const [queue, setQueue] = useState(cards);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const [err, setErr] = useState(false);
  const total = cards.length;
  const cur = queue[0];
  const previews = useMemo(() => cur ? previewIntervals({ intervalDays: cur.intervalDays, ease: cur.ease, reps: cur.reps, lapses: cur.lapses, dueAt: new Date(), lastReviewedAt: null }, new Date()) : null, [cur]);

  const rate = async (r: 1 | 2 | 3 | 4) => {
    if (!cur) return;
    const res = await reviewCardAction(cur.id, r);
    if (!res.ok) { setErr(true); return; }
    setErr(false); setShown(false);
    setQueue((q) => { const [first, ...rest] = q; return r === 1 && first ? [...rest, first] : rest; }); // "falhei" volta ao fim desta sessão
    if (r !== 1) setDone((d) => d + 1);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      if (!shown && (e.key === " " || e.key === "Enter")) { e.preventDefault(); setShown(true); }
      else if (shown && ["1", "2", "3", "4"].includes(e.key)) rate(Number(e.key) as 1 | 2 | 3 | 4);
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });

  if (!cur) return (
    <div className="card stack" style={{ textAlign: "center" }} role="status">
      <h2>{total ? labels.finished : labels.nothingDue}</h2>
      {total > 0 && <p className="muted">{done}/{total}</p>}
      <div><a className="btn primary" href={backHref}>{labels.back}</a></div>
    </div>
  );
  return (
    <div className="stack">
      <div className="row between small muted"><span>{labels.remaining?.replace("{n}", String(queue.length))}</span><span>{done}/{total}</span></div>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      {err && <div className="alert error" role="alert">{labels.error}</div>}
      <div className="card flashcard" aria-live="polite">
        <div className="prose" data-testid="card-front">{cur.kind === "cloze" ? mask(cur.front) : cur.front}</div>
        {shown && <div className="answer prose" data-testid="card-back" dangerouslySetInnerHTML={{ __html: cur.kind === "cloze" ? fill(esc(cur.front)) : renderMarkdown(cur.back) }} />}
        {!shown && <span className="hint">{labels.trying}</span>}
      </div>
      {!shown ? (
        <button type="button" className="btn primary" onClick={() => setShown(true)}>{labels.reveal} <span className="hint">(␣)</span></button>
      ) : (
        <>
          <div className="rating" role="group" aria-label="classificação">
            {([[1, "again"], [2, "hard"], [3, "good"], [4, "easy"]] as const).map(([r, k]) => (
              <button key={r} type="button" className={`btn${r === 3 ? " primary" : ""}`} onClick={() => rate(r)}>{labels[k]}<small>{previews![r]} · {r}</small></button>
            ))}
          </div>
          <p className="hint">{labels.intervalNote}</p>
        </>
      )}
    </div>
  );
}
