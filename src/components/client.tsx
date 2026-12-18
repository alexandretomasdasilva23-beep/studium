"use client";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Icon } from "./icons";

export type FormState = { error?: string; ok?: string; data?: Record<string, string> } | null;

export function NavLink({ href, icon, label, exact, className, dotColor }: { href: string; icon?: string; label: string; exact?: boolean; className?: string; dotColor?: string }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={className} title={label}>
      {icon && <Icon name={icon} />}
      {dotColor && <span className="dot" data-color={dotColor} aria-hidden="true" />}
      <span className="nav-label">{label}</span>
    </Link>
  );
}

export function SidebarToggle({ label }: { label: string }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const v = localStorage.getItem("sidebar-collapsed") === "1";
    setCollapsed(v);
    document.querySelector(".app")?.setAttribute("data-collapsed", String(v));
  }, []);
  return (
    <button type="button" className="sidebar-toggle" aria-pressed={collapsed} onClick={() => {
      const v = !collapsed; setCollapsed(v); localStorage.setItem("sidebar-collapsed", v ? "1" : "0");
      document.querySelector(".app")?.setAttribute("data-collapsed", String(v));
    }}>
      <Icon name="sidebar" /><span className="nav-label">{label}</span>
    </button>
  );
}

export function SubmitButton({ children, className = "btn primary", ...rest }: { children: ReactNode; className?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return <button type="submit" className={`${className}${pending ? " loading" : ""}`} disabled={pending || rest.disabled} aria-busy={pending} {...rest}>{children}</button>;
}

/** Formulário ligado a uma server action com mensagem de erro/sucesso acessível (aria-live). */
export function ActionForm({ action, children, className, submit, submitClass, resetOnOk = true }: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>; children: ReactNode; className?: string; submit?: ReactNode; submitClass?: string; resetOnOk?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={className ?? "stack"} key={resetOnOk && state?.ok ? state.ok : undefined}>
      <div aria-live="polite">
        {state?.error && <div className="alert error" role="alert">{state.error}</div>}
        {state?.ok && <div className="alert success">{state.ok}</div>}
      </div>
      {children}
      {state?.data?.link && <div className="alert info"><div className="small muted">{state.data.label}</div><input className="input mono" readOnly value={state.data.link} onFocus={(e) => e.currentTarget.select()} aria-label={state.data.label} /></div>}
      {submit && <div><SubmitButton className={submitClass ?? "btn primary"}>{submit}</SubmitButton></div>}
    </form>
  );
}

export function ThemeSelect({ value, labels }: { value: string; labels: Record<string, string> }) {
  // aplica imediatamente no cliente; a persistência é feita por server action nas Definições
  const [v, setV] = useState(value);
  return (
    <select className="input" value={v} aria-label={labels.label} onChange={(e) => { setV(e.target.value); document.documentElement.setAttribute("data-theme", e.target.value); document.cookie = `theme=${e.target.value}; path=/; max-age=31536000; samesite=lax`; }}>
      {["system", "light", "dark"].map((k) => <option key={k} value={k}>{labels[k]}</option>)}
    </select>
  );
}

/** Caixa de pesquisa com atalho "/" (ignora quando já se escreve noutro campo). */
export function HotkeySearch({ action, placeholder, label }: { action: string; placeholder: string; label: string }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      e.preventDefault(); (document.getElementById("global-search") as HTMLInputElement | null)?.focus();
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  return (
    <form className="search" action={action} role="search">
      <Icon name="search" />
      <input id="global-search" className="input" type="search" name="q" placeholder={placeholder} aria-label={label} minLength={2} autoComplete="off" />
      <span className="kbd" aria-hidden="true">/</span>
    </form>
  );
}

/** Folha «Mais» da barra inferior móvel: restantes destinos + conta. */
export function MoreSheet({ label, children }: { label: string; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);
  return (
    <div className="tab-more">
      <button type="button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}><Icon name="more" /><span>{label}</span></button>
      {open && <div className="more-panel" role="menu">{children}</div>}
    </div>
  );
}

/** Separadores persistentes da disciplina: o ativo corresponde a qualquer rota filha. */
export function SubjectTabs({ tabs, label }: { tabs: { href: string; label: string; icon: string; match: string[]; count?: number }[]; label: string }) {
  const path = usePathname();
  return (
    <nav className="subj-tabs" aria-label={label}>
      {tabs.map((tb) => {
        const active = tb.match.some((m) => (m === tb.href ? path === m : path === m || path.startsWith(m + "/")));
        return <Link key={tb.href} href={tb.href} aria-current={active ? "page" : undefined}><Icon name={tb.icon} />{tb.label}{tb.count ? <span className="badge accent">{tb.count}</span> : null}</Link>;
      })}
    </nav>
  );
}

/** Compositor fixo: Enter envia, Shift+Enter nova linha; limpa o campo e mantém o foco após enviar. */
export function ChatComposer({ action, subjectId, placeholder, send, announceLabel, canAnnounce, hint }: { action: (prev: FormState, fd: FormData) => Promise<FormState>; subjectId: string; placeholder: string; send: string; announceLabel?: string; canAnnounce?: boolean; hint?: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState(async (prev: FormState, fd: FormData) => {
    const r = await action(prev, fd);
    if (!r?.error) { ref.current?.reset(); (ref.current?.querySelector("textarea") as HTMLTextAreaElement | null)?.focus(); }
    return r;
  }, null);
  return (
    <form ref={ref} action={formAction} className="composer">
      {state?.error && <div className="alert error" role="alert" style={{ marginBottom: "var(--sp-2)" }}>{state.error}</div>}
      <input type="hidden" name="subjectId" value={subjectId} />
      <div className="row" style={{ alignItems: "flex-end" }}>
        <label className="sr-only" htmlFor="msg">{placeholder}</label>
        <textarea id="msg" name="body" className="input" rows={1} maxLength={4000} required placeholder={placeholder}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ref.current?.requestSubmit(); } }} />
        <SubmitButton>{send}</SubmitButton>
      </div>
      <div className="row between wrap" style={{ marginTop: "var(--sp-1)" }}>
        <span className="hint">{hint}</span>
        {canAnnounce && <label className="row small"><input type="checkbox" name="kind" value="announcement" /> {announceLabel}</label>}
      </div>
    </form>
  );
}

/** Desloca a lista para a mensagem mais recente ao abrir. */
export function ScrollToEnd() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const p = ref.current?.parentElement; if (p) p.scrollTop = p.scrollHeight; });
  return <div ref={ref} />;
}

/** Seletor de idioma PT | EN (funciona sem sessão). */
export function LangSwitch({ current, action, className }: { current: string; action: (f: FormData) => void | Promise<void>; className?: string }) {
  const path = usePathname() || "/";
  return (
    <form action={action} className={className ?? "lang-switch"} aria-label="Language / Idioma">
      <input type="hidden" name="next" value={path} />
      {[["pt-PT", "PT", "Português"], ["en", "EN", "English"]].map(([v, l, name]) => (
        <button key={v} type="submit" name="locale" value={v} lang={v} aria-label={name} aria-pressed={current === v} className={current === v ? "on" : ""}>{l}</button>
      ))}
    </form>
  );
}

/** Memoriza o último espaço usado (pessoal ou escola). Só orienta o destino após o login; o servidor valida a pertença. */
export function RememberSpace({ value }: { value: string }) {
  useEffect(() => { document.cookie = `space=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`; }, [value]);
  return null;
}
