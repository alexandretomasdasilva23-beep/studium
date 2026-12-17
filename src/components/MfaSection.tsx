"use client";
import { useActionState } from "react";
import { ActionForm, SubmitButton, type FormState } from "./client";
import { mfaBeginAction, mfaEnableAction, mfaDisableAction } from "@/server/actions/auth";

type L = Record<"title" | "on" | "intro" | "begin" | "noQr" | "activate" | "disable" | "code" | "password" | "enabled" | "recoveryOnce" | "secret" | "qrAlt", string>;

/** Cliente: mantém os códigos de recuperação no ecrã mesmo depois de a página revalidar (só são mostrados uma vez). */
export function MfaSection({ enabled, l }: { enabled: boolean; l: L }) {
  const [enableState, enableAction] = useActionState<FormState, FormData>(mfaEnableAction, null);
  const [beginState, beginAction] = useActionState<FormState, FormData>(mfaBeginAction as never, null);
  const codes = enableState?.data?.link;
  return (
    <section className="card"><h2>{l.title}</h2>
      {codes && <div className="alert success" role="status"><p><strong>{l.enabled}</strong></p><p className="small">{l.recoveryOnce}</p><p className="mono wrap-anywhere" data-testid="recovery-codes">{codes}</p></div>}
      {enabled ? (<>
        {!codes && <p><span className="badge success">{l.on}</span></p>}
        <ActionForm action={mfaDisableAction} submit={l.disable} submitClass="btn danger">
          <div className="field"><label htmlFor="mdp">{l.password}</label><input id="mdp" name="password" type="password" className="input" autoComplete="current-password" required /></div>
          <div className="field"><label htmlFor="mdc">{l.code}</label><input id="mdc" name="code" className="input" autoComplete="one-time-code" required /></div>
        </ActionForm></>) : (<>
        <p className="muted">{l.intro}</p>
        <form action={beginAction} className="stack">
          {beginState?.error && <div className="alert error" role="alert">{beginState.error}</div>}
          {beginState?.data?.qr && <div className="stack"><img alt={l.qrAlt} width={192} height={192} src={`data:image/svg+xml;utf8,${encodeURIComponent(beginState.data.qr)}`} style={{ background: "#fff", padding: 8, borderRadius: 8 }} /><label className="small" htmlFor="msec">{l.secret}</label><input id="msec" className="input mono" readOnly value={beginState.data.link ?? ""} onFocus={(e) => e.currentTarget.select()} /><span className="hint">{l.noQr}</span></div>}
          <div><SubmitButton className="btn">{l.begin}</SubmitButton></div>
        </form>
        <form action={enableAction} className="stack">
          {enableState?.error && <div className="alert error" role="alert">{enableState.error}</div>}
          <div className="field"><label htmlFor="mec">{l.code}</label><input id="mec" name="code" className="input" inputMode="numeric" autoComplete="one-time-code" required /></div>
          <div><SubmitButton>{l.activate}</SubmitButton></div>
        </form></>)}
    </section>
  );
}
