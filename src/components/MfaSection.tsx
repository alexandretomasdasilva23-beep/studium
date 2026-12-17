"use client";
import { useActionState } from "react";
import { ActionForm, SubmitButton, type FormState } from "./client";
import { mfaBeginAction, mfaEnableAction, mfaDisableAction } from "@/server/actions/auth";

type L = Record<"title" | "on" | "intro" | "begin" | "noQr" | "activate" | "disable" | "code" | "password" | "enabled" | "recoveryOnce" | "secret", string>;

/** Cliente: mantém os códigos de recuperação no ecrã mesmo depois de a página revalidar (só são mostrados uma vez). */
export function MfaSection({ enabled, l }: { enabled: boolean; l: L }) {
  const [enableState, enableAction] = useActionState<FormState, FormData>(mfaEnableAction, null);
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
        <ActionForm action={mfaBeginAction as never} submit={l.begin} resetOnOk={false}><span className="hint">{l.noQr}</span></ActionForm>
        <form action={enableAction} className="stack">
          {enableState?.error && <div className="alert error" role="alert">{enableState.error}</div>}
          <div className="field"><label htmlFor="mec">{l.code}</label><input id="mec" name="code" className="input" inputMode="numeric" autoComplete="one-time-code" required /></div>
          <div><SubmitButton>{l.activate}</SubmitButton></div>
        </form></>)}
    </section>
  );
}
