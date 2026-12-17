import Link from "next/link";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { APP_NAME, BrandMark } from "@/components/Shell";
import { AuthArt } from "@/components/AuthArt";
import { resetPasswordAction } from "@/server/actions/auth";

export const metadata = { title: "Nova palavra-passe", robots: { index: false } };
export default async function Reset({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const { t } = await getT();
  return (
    <main className="auth-split" id="main"><AuthArt /><div className="auth-form"><div className="card auth-card stack">
      <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link>
      <h1>{t("recover.newTitle")}</h1>
      <ActionForm action={resetPasswordAction} submit={t("recover.save")} resetOnOk={false}>
        <input type="hidden" name="token" value={token} />
        <div className="field"><label htmlFor="password">{t("settings.newPassword")}</label><input id="password" name="password" type="password" className="input" autoComplete="new-password" minLength={10} required /><span className="hint">{t("auth.passwordHint")}</span></div>
      </ActionForm>
    </div></div></main>
  );
}
