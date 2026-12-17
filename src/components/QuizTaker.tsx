"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveAnswersAction, submitAttemptAction } from "@/server/actions/lms";

type Q = { id: string; kind: "mcq" | "tf" | "open"; prompt: string; options: string[]; points: number };
export function QuizTaker({ attemptId, questions, initial, deadline, labels }: { attemptId: string; questions: Q[]; initial: Record<string, unknown>; deadline: string | null; labels: Record<string, string> }) {
  const [answers, setAnswers] = useState<Record<string, unknown>>(initial);
  const [state, setState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [left, setLeft] = useState<number | null>(deadline ? Math.max(0, Math.round((new Date(deadline).getTime() - Date.now()) / 1000)) : null);
  const [done, setDone] = useState(false);
  const latest = useRef(answers); latest.current = answers;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const submitting = useRef(false);

  const save = useCallback(async () => { setState("saving"); const r = await saveAnswersAction(attemptId, latest.current).catch(() => ({ ok: false })); setState(r.ok ? "saved" : "error"); }, [attemptId]);
  const change = (id: string, v: unknown) => { setAnswers((a) => ({ ...a, [id]: v })); setState("dirty"); clearTimeout(timer.current); timer.current = setTimeout(save, 800); };
  const submit = useCallback(async () => {
    if (submitting.current) return; submitting.current = true; clearTimeout(timer.current);
    const r = await submitAttemptAction(attemptId, latest.current).catch(() => ({ ok: false }));
    if (r.ok) { setDone(true); location.reload(); } else { submitting.current = false; setState("error"); }
  }, [attemptId]);
  useEffect(() => {
    if (left === null || done) return;
    if (left <= 0) { void submit(); return; }
    const id = setTimeout(() => setLeft((l) => (l === null ? l : Math.max(0, Math.round((new Date(deadline!).getTime() - Date.now()) / 1000)))), 1000);
    return () => clearTimeout(id);
  }, [left, done, submit, deadline]);
  useEffect(() => { const on = () => { if (state === "error" || state === "dirty") void save(); }; window.addEventListener("online", on); return () => window.removeEventListener("online", on); }, [state, save]);

  const mm = left === null ? "" : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="row between card flat" style={{ position: "sticky", top: "var(--header-h)", zIndex: 5 }}>
        <span className="status-pill" role="status" aria-live="polite" data-state={state === "saved" ? "saved" : state === "error" ? "error" : ""}>{state === "error" ? labels.error : state === "saved" ? labels.autosaved : "…"}</span>
        {left !== null && <span role="timer" className="mono" data-testid="quiz-timer" aria-label={labels.timeLeft}>{labels.timeLeft}: {mm}</span>}
      </div>
      {questions.map((q, i) => (
        <fieldset key={q.id} className="card" style={{ border: "1px solid var(--border)" }}>
          <legend className="small muted" style={{ padding: "0 var(--sp-2)" }}>{i + 1} · {q.points} {labels.points}</legend>
          <p className="wrap-anywhere"><strong>{q.prompt}</strong></p>
          {q.kind === "mcq" && q.options.map((o, k) => <label key={k} className="row" style={{ padding: "var(--sp-1) 0" }}><input type="radio" name={q.id} checked={answers[q.id] === k} onChange={() => change(q.id, k)} /> <span className="wrap-anywhere">{o}</span></label>)}
          {q.kind === "tf" && [true, false].map((v) => <label key={String(v)} className="row" style={{ padding: "var(--sp-1) 0" }}><input type="radio" name={q.id} checked={answers[q.id] === v} onChange={() => change(q.id, v)} /> {v ? labels.true : labels.false}</label>)}
          {q.kind === "open" && <textarea className="input" rows={4} aria-label={q.prompt} value={(answers[q.id] as string) ?? ""} maxLength={10000} onChange={(e) => change(q.id, e.target.value)} />}
        </fieldset>
      ))}
      <div><button type="submit" className="btn primary" disabled={done}>{labels.finish}</button></div>
    </form>
  );
}
