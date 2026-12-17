"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { renderMarkdown } from "@/lib/markdown";
import { saveDocumentAction, cardFromSelectionAction } from "@/server/actions/personal";

type Labels = Record<string, string>;
type Deck = { id: string; title: string };

export function NoteEditor({ doc, decks, labels }: { doc: { id: string; title: string; content: string; revision: number }; decks: Deck[]; labels: Labels }) {
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [revision, setRevision] = useState(doc.revision);
  const [state, setState] = useState<"saved" | "dirty" | "saving" | "error" | "conflict" | "offline">("saved");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [panel, setPanel] = useState<null | { front: string; back: string; kind: "basic" | "cloze" }>(null);
  const [deckId, setDeckId] = useState(decks[0]?.id ?? "");
  const [newDeck, setNewDeck] = useState("");
  const [msg, setMsg] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef({ title, content, revision });
  latest.current = { title, content, revision };
  const saving = useRef(false);

  const save = useCallback(async () => {
    if (saving.current) return;
    if (!navigator.onLine) { setState("offline"); return; }
    saving.current = true; setState("saving");
    const snap = { ...latest.current };
    const r = await saveDocumentAction(doc.id, snap.title, snap.content, snap.revision).catch(() => ({ ok: false as const, error: "net", conflict: false }));
    saving.current = false;
    if (r.ok) {
      setRevision(r.revision);
      latest.current.revision = r.revision;
      // se houve edições durante o envio, volta a agendar
      setState(latest.current.content !== snap.content || latest.current.title !== snap.title ? "dirty" : "saved");
      if (latest.current.content !== snap.content || latest.current.title !== snap.title) schedule();
    } else if (r.conflict) setState("conflict");
    else setState("error");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);
  const schedule = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(save, 900); }, [save]);

  const stateRef = useRef(state); stateRef.current = state;
  const saveRef = useRef(save); saveRef.current = save;

  // Listeners de rede e proteção contra fecho com alterações por guardar (registados uma só vez).
  useEffect(() => {
    const on = () => { if (stateRef.current === "offline" || stateRef.current === "error") void saveRef.current(); };
    const off = () => setState((s) => (s === "saved" ? s : "offline"));
    const beforeUnload = (e: BeforeUnloadEvent) => { if (["dirty", "saving", "error", "offline"].includes(stateRef.current)) e.preventDefault(); };
    window.addEventListener("online", on); window.addEventListener("offline", off); window.addEventListener("beforeunload", beforeUnload);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); window.removeEventListener("beforeunload", beforeUnload); };
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const edit = (fn: () => void) => { fn(); if (stateRef.current !== "conflict") { setState("dirty"); schedule(); } };

  const sel = () => { const a = area.current!; return { s: a.selectionStart, e: a.selectionEnd, text: a.value.slice(a.selectionStart, a.selectionEnd) }; };
  const highlight = () => {
    const { s, e, text } = sel(); if (!text) { setMsg(labels.selectFirst!); return; }
    setMsg(""); edit(() => setContent(content.slice(0, s) + "==" + text + "==" + content.slice(e)));
  };
  const openCard = (cloze: boolean) => {
    const { s, e, text } = sel(); if (!text.trim()) { setMsg(labels.selectFirst!); return; }
    setMsg("");
    if (cloze) {
      const ls = content.lastIndexOf("\n", s - 1) + 1, le = content.indexOf("\n", e) === -1 ? content.length : content.indexOf("\n", e);
      const line = content.slice(ls, s).replace(/==/g, "") + "{{" + text.replace(/==/g, "") + "}}" + content.slice(e, le).replace(/==/g, "");
      setPanel({ front: line.trim(), back: "", kind: "cloze" });
    } else setPanel({ front: "", back: text.replace(/==/g, "").trim(), kind: "basic" });
  };
  const createCard = async () => {
    if (!panel) return;
    const r = await cardFromSelectionAction({ documentId: doc.id, deckId: deckId || null, newDeckTitle: newDeck, front: panel.front, back: panel.back, kind: panel.kind });
    if (r.ok) { setMsg(labels.cardCreated!); setPanel(null); if (r.deckId && !deckId) setDeckId(r.deckId); } else setMsg(r.error ?? "");
  };

  const words = content.trim() ? content.trim().split(/\s+/).length : 0;
  const statusText = { saved: labels.saved, dirty: "…", saving: labels.saving, error: labels.error, conflict: labels.conflict, offline: labels.offline }[state];

  return (
    <div className="stack">
      <div className="row wrap between">
        <input className="title-input" aria-label={labels.title} placeholder={labels.untitled} value={title} maxLength={200} onChange={(e) => edit(() => setTitle(e.target.value))} disabled={state === "conflict"} />
      </div>
      <div className="row wrap between">
        <div className="row wrap">
          <div className="row" role="group" aria-label="modo">
            <button type="button" className="btn sm" aria-pressed={mode === "edit"} onClick={() => setMode("edit")}>{labels.edit}</button>
            <button type="button" className="btn sm" aria-pressed={mode === "preview"} onClick={() => setMode("preview")}>{labels.preview}</button>
          </div>
          <button type="button" className="btn sm" onClick={highlight} disabled={mode !== "edit"}>{labels.highlight}</button>
          <button type="button" className="btn sm" onClick={() => openCard(false)} disabled={mode !== "edit"}>{labels.makeCard}</button>
          <button type="button" className="btn sm" onClick={() => openCard(true)} disabled={mode !== "edit"}>{labels.cloze}</button>
        </div>
        <span className="status-pill" data-state={state === "saved" ? "saved" : state === "error" || state === "conflict" || state === "offline" ? "error" : ""} role="status" aria-live="polite">{statusText} · {labels.words?.replace("{n}", String(words))}</span>
      </div>
      {state === "conflict" && <div className="alert warn" role="alert">{labels.conflictLong} <button type="button" className="btn sm" onClick={() => location.reload()}>{labels.reload}</button></div>}
      {msg && <div className="alert info" role="status">{msg}</div>}
      {panel && (
        <div className="card flat stack" role="dialog" aria-label={labels.makeCard}>
          <div className="field"><label htmlFor="cf">{labels.cardFront}</label><textarea id="cf" className="input" rows={2} value={panel.front} onChange={(e) => setPanel({ ...panel, front: e.target.value })} /></div>
          {panel.kind === "basic" && <div className="field"><label htmlFor="cb">{labels.cardBack}</label><textarea id="cb" className="input" rows={2} value={panel.back} onChange={(e) => setPanel({ ...panel, back: e.target.value })} /></div>}
          {panel.kind === "cloze" && <p className="hint">{labels.clozeHelp}</p>}
          <div className="grid-2">
            <div className="field"><label htmlFor="cd">{labels.cardDeck}</label>
              <select id="cd" className="input" value={deckId} onChange={(e) => setDeckId(e.target.value)}>{decks.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}<option value="">{labels.newDeck}</option></select></div>
            {!deckId && <div className="field"><label htmlFor="nd">{labels.newDeck}</label><input id="nd" className="input" value={newDeck} onChange={(e) => setNewDeck(e.target.value)} placeholder={title || labels.untitled} /></div>}
          </div>
          <div className="row"><button type="button" className="btn primary sm" onClick={createCard}>{labels.create}</button><button type="button" className="btn sm" onClick={() => setPanel(null)}>{labels.cancel}</button></div>
        </div>
      )}
      {mode === "edit" ? (
        <div className="field">
          <textarea ref={area} className="input" style={{ minHeight: "58vh", fontFamily: "var(--font-mono)" }} aria-label={labels.body} value={content} onChange={(e) => edit(() => setContent(e.target.value))} readOnly={state === "conflict"} spellCheck />
          <span className="hint">{labels.mdHelp}</span>
        </div>
      ) : (
        <div className="card flat prose" data-testid="preview" dangerouslySetInnerHTML={{ __html: renderMarkdown(content) || `<p class="muted">—</p>` }} />
      )}
    </div>
  );
}
