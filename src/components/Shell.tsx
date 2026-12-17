import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import { NavLink, SidebarToggle } from "./client";
import type { User } from "@/server/services/auth";
import type { MyOrg } from "@/server/services/orgs";
import type { TFn } from "@/i18n";
import { logoutAction } from "@/server/actions/auth";

export type Space = { kind: "personal" } | { kind: "org"; org: MyOrg };
export const APP_NAME = process.env.APP_NAME || "Studium";

type NavItem = { href: string; icon: string; label: string; exact?: boolean };

export function navFor(space: Space, t: TFn): NavItem[] {
  if (space.kind === "personal") {
    return [
      { href: "/app", icon: "home", label: t("nav.home"), exact: true },
      { href: "/app/disciplinas", icon: "book", label: t("nav.subjects") },
      { href: "/app/agenda", icon: "calendar", label: t("nav.agenda") },
      { href: "/app/estudio", icon: "studio", label: t("nav.studio") },
      { href: "/app/estudar", icon: "study", label: t("nav.study") },
      { href: "/app/comunicacao", icon: "chat", label: t("nav.communication") },
      { href: "/app/tutor", icon: "spark", label: t("nav.tutor") },
    ];
  }
  const b = `/o/${space.org.slug}`;
  const base: NavItem[] = [
    { href: b, icon: "home", label: t("nav.home"), exact: true },
    { href: `${b}/disciplinas`, icon: "book", label: t("nav.subjects") },
    { href: `${b}/agenda`, icon: "calendar", label: t("nav.agenda") },
  ];
  if (["org_admin", "coordinator"].includes(space.org.role)) {
    base.push({ href: `${b}/gestao`, icon: "school", label: t("nav.management") });
  }
  return base;
}

export function Shell({ user, orgs, space, t, unread = 0, children }: { user: User; orgs: MyOrg[]; space: Space; t: TFn; unread?: number; children: ReactNode }) {
  const items = navFor(space, t);
  const home = space.kind === "personal" ? "/app" : `/o/${space.org.slug}`;
  const searchAction = space.kind === "personal" ? "/app/pesquisa" : undefined;
  const mobile = items.slice(0, 5);
  return (
    <div className="app" data-collapsed="false">
      <a className="skip-link" href="#main">{t("common.skip")}</a>
      <aside className="sidebar">
        <Link href={home} className="brand" aria-label={APP_NAME}><span className="brand-mark" aria-hidden="true">S</span><span className="brand-name">{APP_NAME}</span></Link>
        <nav className="nav" aria-label={t("nav.main")}>
          {items.map((i) => <NavLink key={i.href} {...i} />)}
        </nav>
        <div className="sidebar-foot">
          <nav className="nav" style={{ marginTop: 0 }} aria-label={t("nav.account")}>
            <NavLink href="/app/definicoes" icon="settings" label={t("nav.settings")} />
          </nav>
          <SidebarToggle label={t("nav.collapse")} />
        </div>
      </aside>
      <div className="main-col">
        <header className="header">
          <details className="menu space-switch">
            <summary className="btn sm" aria-label={t("nav.spaces")}>
              <Icon name={space.kind === "personal" ? "home" : "school"} />
              <span className="trunc">{space.kind === "personal" ? t("nav.personal") : space.org.name}</span>
            </summary>
            <div className="menu-panel">
              <div className="menu-label">{t("nav.spaces")}</div>
              <Link href="/app" aria-current={space.kind === "personal" ? "true" : undefined}>{t("nav.personal")}</Link>
              {orgs.map((o) => <Link key={o.id} href={`/o/${o.slug}`} aria-current={space.kind === "org" && space.org.id === o.id ? "true" : undefined}><span className="trunc">{o.name}</span></Link>)}
              <div className="menu-sep" />
              <Link href="/app/organizacoes/nova"><Icon name="plus" />&nbsp;{t("nav.newOrg")}</Link>
            </div>
          </details>
          {searchAction && (
            <form className="search" action={searchAction} role="search">
              <Icon name="search" />
              <input className="input" type="search" name="q" placeholder={t("search.placeholder")} aria-label={t("nav.search")} minLength={2} />
            </form>
          )}
          <div className="grow" />
          <Link href="/app/notificacoes" className="btn sm ghost" aria-label={t("notif.bell", { n: unread })} data-testid="bell"><Icon name="bell" />{unread > 0 && <span className="badge accent" data-testid="unread">{unread}</span>}</Link>
          <details className="menu">
            <summary className="avatar" role="button" aria-label={t("nav.account")}>{user.name.trim().slice(0, 1).toUpperCase()}</summary>
            <div className="menu-panel">
              <div className="menu-label wrap-anywhere">{user.name}</div>
              <div className="menu-label wrap-anywhere" style={{ textTransform: "none", paddingTop: 0 }}>{user.email}</div>
              <div className="menu-sep" />
              <Link href="/app/definicoes">{t("nav.settings")}</Link>
              <form action={logoutAction}><button type="submit"><Icon name="logout" />&nbsp;{t("nav.logout")}</button></form>
            </div>
          </details>
        </header>
        <main id="main" className="content" tabIndex={-1}>{children}</main>
      </div>
      <nav className="tabbar" aria-label={t("nav.main")}>
        {mobile.map((i) => <NavLink key={i.href} {...i} />)}
      </nav>
    </div>
  );
}

export function PageHead({ title, sub, actions, crumbs }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; crumbs?: { href?: string; label: string }[] }) {
  return (
    <div>
      {crumbs && <nav className="breadcrumbs" aria-label="breadcrumb">{crumbs.map((c, i) => <span key={i}>{c.href ? <Link href={c.href}>{c.label}</Link> : c.label}{i < crumbs.length - 1 && " / "}</span>)}</nav>}
      <div className="page-head"><div className="grow"><h1 className="wrap-anywhere">{title}</h1>{sub && <p>{sub}</p>}</div>{actions && <div className="row wrap">{actions}</div>}</div>
    </div>
  );
}
export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{body && <p>{body}</p>}{action}</div>;
}
