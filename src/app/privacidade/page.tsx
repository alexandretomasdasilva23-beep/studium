import Link from "next/link";
import { getT } from "@/server/i18n";
export const metadata = { title: "privacidade" };
export default async function Page() {
  const { t } = await getT();
  return (
    <main className="pub-wrap" id="main" style={{ padding: "var(--sp-6) var(--sp-5)", maxWidth: 760 }}>
      <Link href="/">← {t("common.back")}</Link>
      <h1 style={{ margin: "var(--sp-4) 0" }}>{t("legal.privacy")}</h1>
      <div className="alert warn" role="note">{t("legal.draft")}</div>
      <p className="muted" style={{ marginTop: "var(--sp-4)" }}>Ver <code>docs/SECURITY_PRIVACY.md</code> para inventário de dados, finalidades, retenção e lacunas por validar.</p>
    </main>
  );
}
