import { requireUser } from "@/server/session";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { updateProfileAction, changePasswordAction, logoutAllAction } from "@/server/actions/personal";

export const metadata = { title: "Definições" };
const ZONES = ["Europe/Lisbon", "Atlantic/Azores", "Atlantic/Madeira", "Europe/London", "Europe/Madrid", "Europe/Paris", "America/Sao_Paulo", "America/New_York", "Africa/Luanda", "Africa/Maputo", "UTC"];
export default async function Settings() {
  const user = await requireUser(); const { t } = await getT();
  const zones = ZONES.includes(user.timezone) ? ZONES : [user.timezone, ...ZONES];
  return (
    <>
      <PageHead title={t("settings.title")} sub={t("settings.privacyNote")} />
      <div className="cols">
        <section className="card"><h2>{t("settings.profile")}</h2>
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
          <section className="card"><h2>{t("settings.changePassword")}</h2>
            <ActionForm action={changePasswordAction} submit={t("settings.changePassword")}>
              <div className="field"><label htmlFor="cp">{t("settings.currentPassword")}</label><input id="cp" name="current" type="password" className="input" autoComplete="current-password" required /></div>
              <div className="field"><label htmlFor="np">{t("settings.newPassword")}</label><input id="np" name="next" type="password" className="input" autoComplete="new-password" minLength={10} required /><span className="hint">{t("auth.passwordHint")}</span></div>
            </ActionForm></section>
          <section className="card"><h2>{t("settings.data")}</h2>
            <p><a className="btn" href="/app/export/notas.json" download>{t("settings.exportNotes")}</a></p>
            <form action={logoutAllAction}><button className="btn danger" type="submit">{t("settings.logoutAll")}</button></form></section>
        </div>
      </div>
    </>
  );
}
