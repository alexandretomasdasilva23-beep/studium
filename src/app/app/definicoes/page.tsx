import { requireUser } from "@/server/session";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { Icon } from "@/components/icons";
import { mfaEnabled, mailMode } from "@/server/services/security";
import { getDb } from "@/server/db/client";
import { MfaSection } from "@/components/MfaSection";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/server/session";
import { listSessions } from "@/server/services/security";
import { fmtDateTime } from "@/lib/format";
import { revokeSessionAction, deleteAccountAction, resendVerificationAction } from "@/server/actions/auth";
import { updateProfileAction, changePasswordAction, logoutAllAction } from "@/server/actions/personal";

export const metadata = { title: "Definições" };
const ZONES = ["Europe/Lisbon", "Atlantic/Azores", "Atlantic/Madeira", "Europe/London", "Europe/Madrid", "Europe/Paris", "America/Sao_Paulo", "America/New_York", "Africa/Luanda", "Africa/Maputo", "UTC"];
export default async function Settings() {
  const user = await requireUser(); const { t, locale } = await getT();
  const mfaOn = await mfaEnabled(await getDb(), user.id); const mail = mailMode() !== "off";
  const sessions = await listSessions(await getDb(), user.id, (await cookies()).get(SESSION_COOKIE)?.value);
  const zones = ZONES.includes(user.timezone) ? ZONES : [user.timezone, ...ZONES];
  return (
    <>
      <PageHead title={t("settings.title")} sub={t("settings.privacyNote")} />
      <div className="admin">
        <nav className="admin-nav" aria-label={t("settings.title")}>
          <a href="#perfil"><Icon name="users" />{t("set.nav.profile")}</a><a href="#seguranca"><Icon name="shield" />{t("set.nav.security")}</a><a href="#sessoes"><Icon name="clock" />{t("set.nav.sessions")}</a><a href="#dados"><Icon name="lock" />{t("set.nav.data")}</a>
        </nav>
        <div className="stack" style={{ minWidth: 0 }}>
        <section className="card" id="perfil"><h2>{t("settings.profile")}</h2>
          <ActionForm action={updateProfileAction} submit={t("common.save")} resetOnOk={false}>
            <div className="field"><label htmlFor="pn">{t("common.name")}</label><input id="pn" name="name" className="input" defaultValue={user.name} required maxLength={120} /></div>
            <div className="grid-2">
              <div className="field"><label htmlFor="pl">{t("settings.language")}</label><select id="pl" name="locale" className="input" defaultValue={user.locale}><option value="pt-PT">Português (Portugal)</option><option value="en">English</option></select></div>
              <div className="field"><label htmlFor="pz">{t("settings.timezone")}</label><select id="pz" name="timezone" className="input" defaultValue={user.timezone}>{zones.map((z) => <option key={z}>{z}</option>)}</select></div>
            </div>
            <div className="field"><label htmlFor="pt">{t("nav.theme")}</label>
              <select id="pt" name="theme" className="input" defaultValue={user.theme}>{(["system", "light", "dark"] as const).map((k) => <option key={k} value={k}>{t(`theme.${k}`)}</option>)}</select></div>
          </ActionForm></section>
        <div className="stack">
          <section className="card" id="seguranca"><h2>{t("settings.changePassword")}</h2>
            <ActionForm action={changePasswordAction} submit={t("settings.changePassword")}>
              <div className="field"><label htmlFor="cp">{t("settings.currentPassword")}</label><input id="cp" name="current" type="password" className="input" autoComplete="current-password" required /></div>
              <div className="field"><label htmlFor="np">{t("settings.newPassword")}</label><input id="np" name="next" type="password" className="input" autoComplete="new-password" minLength={10} required /><span className="hint">{t("auth.passwordHint")}</span></div>
            </ActionForm></section>
          <section className="card"><h2>{t("recover.emailStatus")}</h2>
            {user.emailVerifiedAt ? <p><span className="badge success">{t("recover.verifiedBadge")}</span></p> : mail ? <ActionForm action={resendVerificationAction} submit={t("recover.resend")}><p className="muted">{t("recover.notVerified")}</p></ActionForm> : <p className="muted">{t("recover.notVerified")} {t("recover.noMail")}</p>}</section>
          <MfaSection enabled={mfaOn} l={{ title: t("mfa.title"), on: t("mfa.on"), intro: t("mfa.intro"), begin: t("mfa.begin"), noQr: t("mfa.noQr"), activate: t("mfa.activate"), disable: t("mfa.disable"), code: t("mfa.code"), password: t("common.password"), enabled: t("mfa.enabled"), recoveryOnce: t("mfa.recoveryOnce"), secret: t("mfa.secret"), qrAlt: t("mfa.qrAlt") }} />
          <section className="card" id="sessoes"><h2>{t("sess.title")}</h2>
            <ul className="list">{sessions.map((x) => <li key={x.id} className="list-item"><span className="grow wrap-anywhere small">{(x.userAgent ?? "—").slice(0, 80)}<div className="muted">{fmtDateTime(x.lastSeenAt, user.timezone, locale)}</div></span>{x.current ? <span className="badge accent">{t("sess.current")}</span> : <form action={revokeSessionAction}><input type="hidden" name="id" value={x.id} /><button className="btn sm">{t("sess.revoke")}</button></form>}</li>)}</ul></section>
          <section className="card" id="dados"><h2>{t("del.title")}</h2><p className="muted">{t("del.body")}</p>
            <ActionForm action={deleteAccountAction} submit={t("del.btn")} submitClass="btn danger" resetOnOk={false}>
              <div className="field"><label htmlFor="dp">{t("common.password")}</label><input id="dp" name="password" type="password" className="input" autoComplete="current-password" required /></div>
              {mfaOn && <div className="field"><label htmlFor="dc">{t("mfa.code")}</label><input id="dc" name="code" className="input" autoComplete="one-time-code" required /></div>}
            </ActionForm></section>
          <section className="card"><h2>{t("settings.data")}</h2>
            <p><a className="btn" href="/app/export/notas.json" download>{t("settings.exportNotes")}</a></p>
            <form action={logoutAllAction}><button className="btn danger" type="submit">{t("settings.logoutAll")}</button></form></section>
        </div>
        </div>
      </div>
    </>
  );
}
