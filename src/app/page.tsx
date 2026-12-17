import Link from "next/link";
import type { Metadata } from "next";
import { getUser } from "@/server/session";
import { getT } from "@/server/i18n";
import { APP_NAME, BrandMark } from "@/components/Shell";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { robots: { index: true, follow: true } };

function Shot({ src, alt, hero }: { src: string; alt: string; hero?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={`shot${hero ? "" : " full"}`} src={`/screens/${src}`} alt={alt} width={1440} height={900} loading={hero ? "eager" : "lazy"} decoding="async" />;
}

export default async function Landing() {
  const { t } = await getT();
  const user = await getUser();
  const alt = t("lp.shotAlt");
  const features = [["book", "lp.f1t", "lp.f1b"], ["calendar", "lp.f2t", "lp.f2b"], ["studio", "lp.f3t", "lp.f3b"], ["layers", "lp.f4t", "lp.f4b"], ["clipboard", "lp.f5t", "lp.f5b"], ["timer", "lp.f6t", "lp.f6b"]] as const;
  return (
    <>
      <a className="skip-link" href="#main">{t("common.skip")}</a>
      <header className="pub-bar">
        <div className="pub-nav">
          <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link>
          <nav className="pub-links" aria-label="public">
            <a href="#produto">{t("lp.navProduct")}</a><a href="#escolas">{t("lp.navSchools")}</a><a href="#estudantes">{t("lp.navStudents")}</a><a href="#privacidade">{t("lp.navPrivacy")}</a><a href="#faq">{t("lp.navHelp")}</a>
          </nav>
          <div className="row">
            {user ? <Link className="btn primary" href="/app">{t("nav.home")}</Link> : <><Link className="btn ghost" href="/entrar">{t("landing.login")}</Link><Link className="btn primary" href="/registar">{t("lp.cta1")}</Link></>}
          </div>
        </div>
      </header>
      <main id="main">
        <section className="hero2">
          <div className="hero2-in">
            <div style={{ paddingBottom: "var(--sp-7)" }}>
              <p className="eyebrow">{t("lp.eyebrow")}</p>
              <h1>{t("lp.h1")}</h1>
              <p className="lead">{t("lp.lead")}</p>
              <div className="row wrap" style={{ margin: "var(--sp-5) 0 var(--sp-3)" }}>
                <Link className="btn primary lg" href="/registar">{t("lp.cta1")}<Icon name="arrow" /></Link>
                <a className="btn lg" href="#produto">{t("lp.cta2")}</a>
              </div>
              <p className="small muted" style={{ maxWidth: "46ch" }}>{t("lp.heroNote")}</p>
            </div>
            <div className="hero-shot"><Shot hero src="dash-personal.jpg" alt={alt} /></div>
          </div>
        </section>

        <section className="band" id="produto">
          <div className="pub-wide">
            <p className="eyebrow">{t("lp.navProduct")}</p>
            <h2 className="display">{t("lp.visionTitle")}</h2>
            <p className="muted" style={{ maxWidth: "62ch", fontSize: "var(--fs-lg)" }}>{t("lp.visionBody")}</p>
            <div className="feat-grid">
              {features.map(([ic, h, b]) => <div className="feat" key={h}><Icon name={ic} /><h3>{t(h)}</h3><p>{t(b)}</p></div>)}
            </div>
            <div style={{ marginTop: "var(--sp-6)" }}><Shot src="agenda.jpg" alt={alt} /></div>
          </div>
        </section>

        <section className="band alt" id="estudantes">
          <div className="pub-wide split">
            <div>
              <p className="eyebrow">{t("lp.stuEyebrow")}</p>
              <h2 className="display">{t("lp.stuTitle")}</h2>
              <p className="muted" style={{ fontSize: "var(--fs-lg)" }}>{t("lp.stuBody")}</p>
              <ol className="flow" style={{ gridTemplateColumns: "repeat(2, minmax(0,1fr))" }}>
                {(["lp.flow1", "lp.flow2", "lp.flow3", "lp.flow4"] as const).map((k) => <li key={k}><b>{t(k)}</b></li>)}
              </ol>
            </div>
            <div><Shot src="studio.jpg" alt={alt} /></div>
          </div>
        </section>

        <section className="band" id="escolas">
          <div className="pub-wide split rev">
            <div>
              <p className="eyebrow">{t("lp.schEyebrow")}</p>
              <h2 className="display">{t("lp.schTitle")}</h2>
              <p className="muted" style={{ fontSize: "var(--fs-lg)" }}>{t("lp.schBody")}</p>
              <ul className="stack-sm" style={{ listStyle: "none", padding: 0, margin: "var(--sp-4) 0 0" }}>
                {(["lp.sch1", "lp.sch2", "lp.sch3", "lp.sch4", "lp.sch5"] as const).map((k) => <li key={k} className="row" style={{ alignItems: "flex-start" }}><span style={{ color: "var(--accent)", marginTop: 2 }}><Icon name="check" /></span><span>{t(k)}</span></li>)}
              </ul>
            </div>
            <div><Shot src="gradebook.jpg" alt={alt} /></div>
          </div>
        </section>

        <section className="band alt">
          <div className="pub-wide split">
            <div>
              <p className="eyebrow">{t("lp.colEyebrow")}</p>
              <h2 className="display">{t("lp.colTitle")}</h2>
              <p className="muted" style={{ fontSize: "var(--fs-lg)" }}>{t("lp.colBody")}</p>
              <div className="panel" style={{ marginTop: "var(--sp-4)" }}>
                <div className="panel-head"><h3>{t("lp.soonTitle")}</h3></div>
                <div className="panel-body">
                  <ul className="stack-sm" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {(["lp.soon1", "lp.soon2", "lp.soon3", "lp.soon4"] as const).map((k) => <li key={k}>{t(k)}<span className="tag-soon">{t("lp.soonTitle")}</span></li>)}
                  </ul>
                  <p className="small muted" style={{ margin: "var(--sp-3) 0 0" }}>{t("lp.soonNote")}</p>
                </div>
              </div>
            </div>
            <div><Shot src="messages.jpg" alt={alt} /></div>
          </div>
        </section>

        <section className="band" id="privacidade">
          <div className="pub-wide">
            <p className="eyebrow">{t("lp.privEyebrow")}</p>
            <h2 className="display">{t("lp.privTitle")}</h2>
            <div className="feat-grid" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
              {(["lp.priv1", "lp.priv2", "lp.priv3", "lp.priv4"] as const).map((k) => <div className="feat" key={k}><Icon name="shield" /><p>{t(k)}</p></div>)}
            </div>
            <p className="small muted" style={{ marginTop: "var(--sp-3)" }}>{t("lp.privNote")}</p>
          </div>
        </section>

        <section className="band alt">
          <div className="pub-wide">
            <h2 className="display">{t("lp.pathTitle")}</h2>
            <div className="journeys">
              <div className="journey">
                <Icon name="school" /><h3>{t("lp.pathSchool")}</h3><p>{t("lp.pathSchoolBody")}</p>
                <ul><li>{t("lp.pathSchool1")}</li><li>{t("lp.pathSchool2")}</li><li>{t("lp.pathSchool3")}</li></ul>
                <div><Link className="btn" href="/registar">{t("lp.pathSchoolCta")}</Link></div>
              </div>
              <div className="journey primary">
                <Icon name="studio" /><h3>{t("lp.pathSelf")}</h3><p>{t("lp.pathSelfBody")}</p>
                <ul><li>{t("lp.pathSelf1")}</li><li>{t("lp.pathSelf2")}</li><li>{t("lp.pathSelf3")}</li></ul>
                <div><Link className="btn" href="/registar">{t("lp.pathSelfCta")}</Link></div>
              </div>
            </div>
          </div>
        </section>

        <section className="band" id="faq">
          <div className="pub-wide" style={{ maxWidth: 860 }}>
            <h2 className="display">{t("landing.faq")}</h2>
            <div className="faq">
              {([1, 2, 3] as const).map((n) => <details key={n}><summary>{t(`landing.faq${n}q`)}</summary><p className="muted" style={{ marginTop: "var(--sp-2)" }}>{t(`landing.faq${n}a`)}</p></details>)}
              {([4, 5] as const).map((n) => <details key={n}><summary>{t(`lp.faq${n}q`)}</summary><p className="muted" style={{ marginTop: "var(--sp-2)" }}>{t(`lp.faq${n}a`)}</p></details>)}
            </div>
          </div>
        </section>
      </main>
      <footer className="foot">
        <div className="pub-wide">
          <div className="foot-grid">
            <div><Link href="/" className="brand" style={{ padding: 0 }}><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link><p className="small muted" style={{ marginTop: "var(--sp-2)", maxWidth: "34ch" }}>{t("lp.footTag")}</p></div>
            <div><h4>{t("lp.footProduct")}</h4><a href="#produto">{t("lp.navProduct")}</a><a href="#escolas">{t("lp.navSchools")}</a><a href="#estudantes">{t("lp.navStudents")}</a></div>
            <div><h4>{t("lp.footLegal")}</h4><Link href="/privacidade">{t("legal.privacy")}</Link><Link href="/termos">{t("legal.terms")}</Link></div>
            <div><h4>{t("lp.footStatus")}</h4><span className="small muted" style={{ display: "block" }}>{t("lp.footDev")}</span><span className="small muted" style={{ display: "block" }}>{t("lp.footDraft")}</span></div>
          </div>
          <div className="foot-legal">{t("lp.footRights")}</div>
        </div>
      </footer>
    </>
  );
}
