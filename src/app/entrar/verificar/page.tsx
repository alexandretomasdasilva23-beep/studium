import Link from "next/link";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { APP_NAME } from "@/components/Shell";
import { verifyMfaAction } from "@/server/actions/auth";

export const metadata = { title: "Verificação em dois passos" };
export default async function Verify({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams; const { t } = await getT();
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/app";
  return (
    <main className="auth-wrap" id="main"><div className="card auth-card stack">
      <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">S</span>{APP_NAME}</Link>
      <h1>{t("mfa.title")}</h1><p className="muted">{t("mfa.prompt")}</p>
      <ActionForm action={verifyMfaAction} submit={t("auth.login")} resetOnOk={false}>
        <input type="hidden" name="next" value={next} />
        <div className="field"><label htmlFor="code">{t("mfa.code")}</label><input id="code" name="code" className="input" autoComplete="one-time-code" inputMode="text" required autoFocus /></div>
      </ActionForm>
      <Link href="/entrar">{t("common.back")}</Link>
    </div></main>
  );
}
