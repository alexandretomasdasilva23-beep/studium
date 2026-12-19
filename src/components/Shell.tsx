import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import { NavLink, SidebarToggle, HotkeySearch, MoreSheet, LangSwitch, RememberSpace } from "./client";
import type { User } from "@/server/services/auth";
import type { MyOrg } from "@/server/services/orgs";
import type { TFn, MessageKey } from "@/i18n";
import { logoutAction, setLocaleAction } from "@/server/actions/auth";

export type Space = { kind: "personal" } | { kind: "org"; org: MyOrg };
export const APP_NAME = process.env.APP_NAME || "Studium";

type NavItem = { href: string; icon: string; label: string; exact?: boolean };
type NavGroup = { label: string; items: NavItem[] };
export type Shortcut = { id: string; name: string; color: string; href: string };

export function navGroups(space: Space, t: TFn): NavGroup[] {
  if (space.kind === "personal") {
    return [
      { label: t("nav.group.overview"), items: [
        { href: "/app", icon: "home", label: t("nav.home"), exact: true },
        { href: "/app/agenda", icon: "calendar", label: t("nav.agenda") },
        { href: "/app/tarefas", icon: "check", label: t("nav.tasks") },
      ] },
      { label: t("nav.group.study"), items: [
        { href: "/app/disciplinas", icon: "book", label: t("nav.subjects") },
        { href: "/app/turmas", icon: "school", label: t("nav.rooms") },
        { href: "/app/estudio", icon: "studio", label: t("nav.studio") },
        { href: "/app/quadros", icon: "presentation", label: t("nav.boards") },
        { href: "/app/estudar", icon: "layers", label: t("nav.study") },
      ] },
      { label: t("nav.group.tools"), items: [
        { href: "/app/comunicacao", icon: "chat", label: t("nav.communication") },
        { href: "/app/tutor", icon: "spark", label: t("nav.tutor") },
      ] },
    ];
  }
  const b = `/o/${space.org.slug}`;
  if (space.org.role === "guardian") {
    return [{ label: t("nav.group.overview"), items: [{ href: `${b}/familia`, icon: "heart", label: t("nav.family"), exact: true }] }];
  }
  const groups: NavGroup[] = [
    { label: t("nav.group.overview"), items: [
      { href: b, icon: "home", label: t("nav.home"), exact: true },
      { href: `${b}/agenda`, icon: "calendar", label: t("nav.agenda") },
    ] },
    { label: t("nav.group.academic"), items: [{ href: `${b}/disciplinas`, icon: "book", label: t("nav.subjects") }, { href: `${b}/comunicacao`, icon: "chat", label: t("nav.communication") }] },
  ];
  if (["org_admin", "coordinator"].includes(space.org.role)) {
    groups.push({ label: t("nav.group.admin"), items: [{ href: `${b}/gestao`, icon: "school", label: t("nav.management") }] });
  }
  return groups;
}
export const navFor = (space: Space, t: TFn): NavItem[] => navGroups(space, t).flatMap((g) => g.items);

const Mark = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17.5V8l7-3.5L19 8v9.5M5 17.5 12 21l7-3.5M9 11.2l3 1.6 3-1.6" /></svg>;
export const BrandMark = Mark;

export function Shell({ user, orgs, space, t, unread = 0, shortcuts = [], children }: { user: User; orgs: MyOrg[]; space: Space; t: TFn; unread?: number; shortcuts?: Shortcut[]; children: ReactNode }) {
  const groups = navGroups(space, t);
  const items = groups.flatMap((g) => g.items);
  const home = space.kind === "personal" ? "/app" : space.org.role === "guardian" ? `/o/${space.org.slug}/familia` : `/o/${space.org.slug}`;
  const searchAction = space.kind === "personal" ? "/app/pesquisa" : undefined;
  const primary = items.slice(0, 4);
  const rest = items.slice(4);
  return (
    <div className="app" data-collapsed="false">
      <RememberSpace value={space.kind === "personal" ? "personal" : space.org.slug} />
      <a className="skip-link" href="#main">{t("common.skip")}</a>
      <aside className="sidebar">
        <Link href={home} className="brand" aria-label={APP_NAME}><span className="brand-mark" aria-hidden="true"><Mark /></span><span className="brand-name">{APP_NAME}</span></Link>
        {space.kind === "org" && <div className="sidebar-ctx"><span className="muted">{t("nav.currentSpace")}</span><b className="trunc">{space.org.name}</b></div>}
        <nav aria-label={t("nav.main")}>
          {groups.map((g) => (
            <div className="nav-group" key={g.label}>
              <div className="nav-group-label">{g.label}</div>
              <div className="nav">{g.items.map((i) => <NavLink key={i.href} {...i} />)}</div>
            </div>
          ))}
          {shortcuts.length > 0 && (
            <div className="nav-group">
              <div className="nav-group-label">{t("nav.group.shortcuts")}</div>
              <div className="nav">{shortcuts.map((s) => <NavLink key={s.id} href={s.href} label={s.name} dotColor={s.color} />)}</div>
            </div>
          )}
        </nav>
        <div className="sidebar-foot">
          <div className="nav"><NavLink href="/app/definicoes" icon="settings" label={t("nav.settings")} /></div>
          <SidebarToggle label={t("nav.collapse")} />
        </div>
      </aside>
      <div className="main-col">
        <header className="header">
          <details className="menu space-switch">
            <summary className="btn sm" aria-label={t("nav.spaces")}>
              <Icon name={space.kind === "personal" ? "home" : "school"} />
              <span className="trunc">{space.kind === "personal" ? t("nav.personal") : space.org.name}</span>
              <Icon name="chevron" className="icon chev" />
            </summary>
            <div className="menu-panel">
              <div className="menu-label">{t("nav.yourSpaces")}</div>
              <Link className="menu-item" href="/app" aria-current={space.kind === "personal" ? "true" : undefined}><Icon name="home" /><span className="grow">{t("nav.personal")}</span></Link>
              {orgs.map((o) => <Link className="menu-item" key={o.id} href={`/o/${o.slug}`} aria-current={space.kind === "org" && space.org.id === o.id ? "true" : undefined}><Icon name="school" /><span className="trunc grow">{o.name}</span><span className="badge">{t(`role.${o.role}` as MessageKey)}</span></Link>)}
              <div className="menu-sep" />
              <Link className="menu-item" href="/app/organizacoes/nova"><Icon name="plus" />{t("nav.newOrg")}</Link>
            </div>
          </details>
          {searchAction && <HotkeySearch action={searchAction} placeholder={t("nav.searchHint")} label={t("nav.search")} />}
          <div className="grow" />
          <Link href="/app/notificacoes" className="icon-btn" aria-label={t("notif.bell", { n: unread })} data-testid="bell"><Icon name="bell" />{unread > 0 && <span className="badge accent" data-testid="unread">{unread}</span>}</Link>
          <details className="menu">
            <summary className="avatar" role="button" aria-label={t("nav.account")}>{user.name.trim().slice(0, 1).toUpperCase()}</summary>
            <div className="menu-panel">
              <div className="row" style={{ padding: "var(--sp-2) var(--sp-3)" }}><span className="avatar lg" aria-hidden="true">{user.name.trim().slice(0, 1).toUpperCase()}</span><div className="grow"><div className="wrap-anywhere" style={{ fontWeight: 650 }}>{user.name}</div><div className="small muted wrap-anywhere">{user.email}</div></div></div>
              <div className="menu-sep" />
              <div className="menu-item" style={{ justifyContent: "space-between" }}><span>{t("settings.language")}</span><LangSwitch current={user.locale} action={setLocaleAction} /></div>
              <Link className="menu-item" href="/app/definicoes"><Icon name="settings" />{t("nav.settings")}</Link>
              <Link className="menu-item" href="/app/notificacoes"><Icon name="bell" />{t("nav.notifications")}</Link>
              <div className="menu-sep" />
              <form action={logoutAction}><button type="submit" className="menu-item"><Icon name="logout" />{t("nav.logout")}</button></form>
            </div>
          </details>
        </header>
        <main id="main" className="content fade-in" tabIndex={-1}>{children}</main>
      </div>
      <nav className="tabbar" aria-label={t("nav.main")}>
        {primary.map((i) => <NavLink key={i.href} {...i} />)}
        <MoreSheet label={t("nav.more")}>
          {rest.map((i) => <Link key={i.href} href={i.href}><Icon name={i.icon} />{i.label}</Link>)}
          <Link href="/app/definicoes"><Icon name="settings" />{t("nav.settings")}</Link>
          <Link href="/app/notificacoes"><Icon name="bell" />{t("nav.notifications")}</Link>
          <form action={logoutAction}><button type="submit"><Icon name="logout" />{t("nav.logout")}</button></form>
        </MoreSheet>
      </nav>
    </div>
  );
}

export function PageHead({ title, sub, actions, crumbs, as: H = "h1" }: { as?: "h1" | "h2"; title: ReactNode; sub?: ReactNode; actions?: ReactNode; crumbs?: { href?: string; label: string }[] }) {
  return (
    <div>
      {crumbs && <nav className="breadcrumbs" aria-label="breadcrumb">{crumbs.map((c, i) => <span key={i}>{c.href ? <Link href={c.href}>{c.label}</Link> : c.label}</span>)}</nav>}
      <div className="page-head"><div className="grow"><H className="wrap-anywhere">{title}</H>{sub && <p>{sub}</p>}</div>{actions && <div className="row wrap">{actions}</div>}</div>
    </div>
  );
}
export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{body && <p>{body}</p>}{action}</div>;
}
