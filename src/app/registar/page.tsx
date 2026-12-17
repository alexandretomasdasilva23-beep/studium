import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/server/session";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { registerAction } from "@/server/actions/auth";
import { APP_NAME, BrandMark } from "@/components/Shell";
import { AuthArt } from "@/components/AuthArt";
import { TimezoneField } from "@/components/TimezoneField";

export const metadata = { title: "Criar conta" };
export default async function Register({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  if (await getUser()) redirect("/app");
  const { t } = await getT();
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/app";
  return (
    <main className="auth-split" id="main"><AuthArt /><div className="auth-form">
      <div className="card auth-card stack">
        <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link>
        <h1>{t("auth.registerTitle")}</h1>
        <ActionForm action={registerAction} submit={t("auth.register")} resetOnOk={false}>
          <input type="hidden" name="next" value={next} />
          <TimezoneField />
          <div className="field"><label htmlFor="name">{t("auth.fullName")}</label><input id="name" name="name" className="input" autoComplete="name" required maxLength={120} /></div>
          <div className="field"><label htmlFor="email">{t("common.email")}</label><input id="email" name="email" type="email" className="input" autoComplete="email" required /></div>
          <div className="field"><label htmlFor="password">{t("common.password")}</label><input id="password" name="password" type="password" className="input" autoComplete="new-password" required minLength={10} aria-describedby="pw-hint" /><span id="pw-hint" className="hint">{t("auth.passwordHint")}</span></div>
        </ActionForm>
        <p className="small muted">{t("auth.haveAccount")} <Link href={`/entrar${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("auth.login")}</Link></p>
        <p className="hint">{t("auth.demoNotice")}</p>
      </div>
    </div></main>
  );
}
