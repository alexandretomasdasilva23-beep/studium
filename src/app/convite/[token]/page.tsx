import Link from "next/link";
import { getDb } from "@/server/db/client";
import { getUser } from "@/server/session";
import { getT } from "@/server/i18n";
import { previewInvitation } from "@/server/services/orgs";
import { acceptInviteAction } from "@/server/actions/auth";
import { SubmitButton } from "@/components/client";
import { APP_NAME, BrandMark } from "@/components/Shell";
import { AuthArt } from "@/components/AuthArt";

export const metadata = { title: "Convite", robots: { index: false } };
export default async function Invite({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ erro?: string }> }) {
  const { token } = await params; const sp = await searchParams;
  const { t } = await getT();
  const user = await getUser();
  const inv = await previewInvitation(await getDb(), token);
  const here = `/convite/${token}`;
  return (
    <main className="auth-split" id="main"><AuthArt /><div className="auth-form">
      <div className="card auth-card stack">
        <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link>
        {!inv || sp.erro ? <><div className="alert error" role="alert">{sp.erro ? t("invite.wrongEmail") : t("invite.invalid")}</div><Link className="btn" href="/app">{t("nav.home")}</Link></> : (
          <>
            <h1 className="wrap-anywhere">{t("invite.title", { org: inv.orgName })}</h1>
            <p>{t("invite.as", { role: t(`role.${inv.role}`) })}</p>
            {user && user.email.toLowerCase() === inv.email.toLowerCase() ? (
              <form action={acceptInviteAction.bind(null, token)}><SubmitButton>{t("invite.accept")}</SubmitButton></form>
            ) : (
              <>
                <div className="alert info">{user ? t("invite.wrongEmail") : t("invite.needLogin", { email: inv.email })}</div>
                {!user && <div className="row"><Link className="btn primary" href={`/entrar?next=${encodeURIComponent(here)}`}>{t("auth.login")}</Link><Link className="btn" href={`/registar?next=${encodeURIComponent(here)}`}>{t("auth.register")}</Link></div>}
              </>
            )}
          </>
        )}
      </div>
    </div></main>
  );
}
