import Link from "next/link";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { APP_NAME, BrandMark } from "@/components/Shell";
import { AuthArt } from "@/components/AuthArt";
import { requestResetAction } from "@/server/actions/auth";
import { mailMode } from "@/server/services/security";

export const metadata = { title: "Recuperar palavra-passe" };
export default async function Recover() {
  const { t } = await getT(); const on = mailMode() !== "off";
  return (
    <main className="auth-split" id="main"><AuthArt /><div className="auth-form"><div className="card auth-card stack">
      <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link>
      <h1>{t("recover.title")}</h1>
      {on ? <ActionForm action={requestResetAction} submit={t("recover.send")}>
        <div className="field"><label htmlFor="email">{t("common.email")}</label><input id="email" name="email" type="email" className="input" autoComplete="email" required /></div>
      </ActionForm> : <div className="alert warn" role="status"><strong>{t("common.unavailable")}:</strong> {t("recover.noMail")}</div>}
      <Link href="/entrar">{t("common.back")}</Link>
    </div></div></main>
  );
}
