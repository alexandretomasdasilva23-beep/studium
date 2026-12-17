"use client";
import { useEffect, useRef, useState } from "react";
import { startFocusAction, finishFocusAction } from "@/server/actions/personal";

export function FocusTimer({ subjects, labels }: { subjects: { id: string; name: string }[]; labels: Record<string, string> }) {
  const [minutes, setMinutes] = useState(25);
  const [goal, setGoal] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [session, setSession] = useState<{ id: string } | null>(null);
  const [remaining, setRemaining] = useState(25 * 60);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState("");
  const elapsed = useRef(0); // segundos efetivos (sem pausas)
  const last = useRef(0);

  useEffect(() => {
    if (!session || paused) return;
    last.current = Date.now();
    const id = setInterval(() => {
      const now = Date.now(); elapsed.current += (now - last.current) / 1000; last.current = now;
      setRemaining(Math.max(0, Math.round(minutes * 60 - elapsed.current)));
    }, 500);
    return () => { clearInterval(id); elapsed.current += (Date.now() - last.current) / 1000; };
  }, [session, paused, minutes]);
  useEffect(() => { if (session && remaining === 0) void finish(); }); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    const r = await startFocusAction({ subjectId: subjectId || null, goal, minutes });
    if (!r.id) { setMsg(labels.error!); return; }
    elapsed.current = 0; setRemaining(minutes * 60); setPaused(false); setMsg(""); setSession({ id: r.id });
  };
  const finish = async () => {
    if (!session) return;
    const id = session.id; setSession(null);
    const mins = Math.max(0, Math.round(elapsed.current / 60));
    const r = await finishFocusAction(id, mins);
    setMsg(r.ok ? labels.done!.replace("{n}", String(mins)) : labels.error!);
    if (r.ok) setTimeout(() => location.reload(), 900);
  };
  const mm = String(Math.floor(remaining / 60)).padStart(2, "0"), ss = String(remaining % 60).padStart(2, "0");
  return (
    <div className="card stack">
      {msg && <div className="alert info" role="status">{msg}</div>}
      {!session ? (
        <>
          <div className="grid-2">
            <div className="field"><label htmlFor="fm">{labels.minutes}</label><input id="fm" type="number" min={1} max={240} className="input" value={minutes} onChange={(e) => { const v = Math.max(1, Math.min(240, Number(e.target.value) || 25)); setMinutes(v); setRemaining(v * 60); }} /></div>
            <div className="field"><label htmlFor="fs">{labels.subject}</label><select id="fs" className="input" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">{labels.noSubject}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          </div>
          <div className="field"><label htmlFor="fg">{labels.goal}</label><input id="fg" className="input" value={goal} maxLength={300} onChange={(e) => setGoal(e.target.value)} /></div>
          <div><button type="button" className="btn primary" onClick={start}>{labels.start}</button></div>
        </>
      ) : (
        <>
          <div className="timer" role="timer" aria-live="off" data-testid="timer">{mm}:{ss}</div>
          <div className="small muted" style={{ textAlign: "center" }}>{labels.running}{goal && ` · ${goal}`}</div>
          <div className="row" style={{ justifyContent: "center" }}>
            <button type="button" className="btn" onClick={() => setPaused((p) => !p)}>{paused ? labels.resume : labels.pause}</button>
            <button type="button" className="btn primary" onClick={finish}>{labels.finish}</button>
          </div>
        </>
      )}
    </div>
  );
}
