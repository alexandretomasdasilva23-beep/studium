"use client";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Icon } from "./icons";

export type FormState = { error?: string; ok?: string; data?: Record<string, string> } | null;

export function NavLink({ href, icon, label, exact, className }: { href: string; icon?: string; label: string; exact?: boolean; className?: string }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={className} title={label}>
      {icon && <Icon name={icon} />}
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
