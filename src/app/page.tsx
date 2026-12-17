import Link from "next/link";
import type { Metadata } from "next";
import { getUser } from "@/server/session";
import { getT } from "@/server/i18n";
import { APP_NAME } from "@/components/Shell";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { robots: { index: true, follow: true } };

export default async function Landing() {
  const { t } = await getT();
  const user = await getUser();
  return (
    <>
      <header className="pub-nav">
        <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">S</span>{APP_NAME}</Link>
        <nav className="row" aria-label="public">
          {user ? <Link className="btn primary" href="/app">{t("nav.home")}</Link> : <><Link className="btn ghost" href="/entrar">{t("landing.login")}</Link><Link className="btn primary" href="/registar">{t("landing.cta")}</Link></>}
        </nav>
      </header>
      <main className="pub-wrap" id="main">
        <section className="hero">
          <h1>{t("landing.hero")}</h1>
          <p>{t("landing.sub")}</p>
          <div className="row wrap" style={{ marginTop: "var(--sp-5)" }}>
            <Link className="btn primary" href="/registar">{t("landing.cta")}</Link>
            <a className="btn" href="#estado">{t("landing.demo")}</a>
          </div>
        </section>
        <section className="pub-section">
          <div className="grid-3">
            {([["users", "landing.forStudents", "landing.studentsBody"], ["book", "landing.forTeachers", "landing.teachersBody"], ["school", "landing.forSchools", "landing.schoolsBody"]] as const).map(([ic, h, b]) => (
              <div className="card flat" key={h}><Icon name={ic} /><h2 style={{ margin: "var(--sp-3) 0 var(--sp-2)" }}>{t(h)}</h2><p className="muted">{t(b)}</p></div>
            ))}
          </div>
        </section>
        <section className="pub-section grid-2">
          <div><h2><Icon name="shield" /> {t("landing.privacy")}</h2><p className="muted" style={{ marginTop: "var(--sp-2)" }}>{t("landing.privacyBody")}</p></div>
          <div id="estado"><h2>{t("landing.honest")}</h2><p className="muted" style={{ marginTop: "var(--sp-2)" }}>{t("landing.honestBody")}</p><p className="small muted">{t("landing.demoNote")}</p></div>
        </section>
        <section className="pub-section faq">
          <h2 style={{ marginBottom: "var(--sp-3)" }}>{t("landing.faq")}</h2>
          {([1, 2, 3] as const).map((n) => <details key={n}><summary>{t(`landing.faq${n}q`)}</summary><p className="muted" style={{ marginTop: "var(--sp-2)" }}>{t(`landing.faq${n}a`)}</p></details>)}
        </section>
      </main>
      <footer className="footer">
        <Link href="/privacidade">{t("legal.privacy")}</Link> · <Link href="/termos">{t("legal.terms")}</Link> · {t("landing.legalDraft")}
      </footer>
    </>
  );
}
