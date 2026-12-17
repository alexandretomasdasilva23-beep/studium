import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/server/session";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { loginAction } from "@/server/actions/auth";
import { APP_NAME, BrandMark } from "@/components/Shell";
import { AuthArt } from "@/components/AuthArt";

export const metadata = { title: "Entrar" };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; alterada?: string }> }) {
  const sp = await searchParams;
  if (await getUser()) redirect("/app");
  const { t } = await getT();
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/app";
  return (
    <main className="auth-split" id="main"><AuthArt /><div className="auth-form">
      <div className="card auth-card stack">
        <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link>
        <h1>{t("auth.loginTitle")}</h1>
        {sp.alterada && <div className="alert success">{t("settings.passwordChanged")}</div>}
        <ActionForm action={loginAction} submit={t("auth.login")} resetOnOk={false}>
          <input type="hidden" name="next" value={next} />
          <div className="field"><label htmlFor="email">{t("common.email")}</label><input id="email" name="email" type="email" className="input" autoComplete="email" required /></div>
          <div className="field"><label htmlFor="password">{t("common.password")}</label><input id="password" name="password" type="password" className="input" autoComplete="current-password" required /></div>
        </ActionForm>
        <p className="small"><Link href="/recuperar">{t("recover.forgot")}</Link></p>
        <p className="small muted">{t("auth.noAccount")} <Link href={`/registar${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("auth.register")}</Link></p>
        <p className="hint">{t("auth.demoNotice")}</p>
      </div>
    </div></main>
  );
}
