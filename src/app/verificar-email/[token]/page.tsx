import Link from "next/link";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { APP_NAME, BrandMark } from "@/components/Shell";
import { AuthArt } from "@/components/AuthArt";
import { verifyEmailAction } from "@/server/actions/auth";

export const metadata = { title: "Confirmar email", robots: { index: false } };
/** Confirmação por botão (POST): pré-visualizações de links em clientes de email não consomem o token. */
export default async function VerifyEmail({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const { t } = await getT();
  return (
    <main className="auth-split" id="main"><AuthArt /><div className="auth-form"><div className="card auth-card stack">
      <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link>
      <h1>{t("recover.verifyTitle")}</h1>
      <ActionForm action={verifyEmailAction} submit={t("recover.verifyBtn")} resetOnOk={false}><input type="hidden" name="token" value={token} /></ActionForm>
      <Link href="/app">{t("common.back")}</Link>
    </div></div></main>
  );
}
