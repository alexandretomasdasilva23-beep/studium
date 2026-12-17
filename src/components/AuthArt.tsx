import Link from "next/link";
import { getT } from "@/server/i18n";
import { APP_NAME, BrandMark } from "./Shell";

/** Painel lateral das páginas de autenticação (esconde-se em ecrãs estreitos). */
export async function AuthArt() {
  const { t } = await getT();
  return (
    <aside className="auth-art" aria-hidden="false">
      <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true"><BrandMark /></span>{APP_NAME}</Link>
      <div><h2>{t("auth.artTitle")}</h2><p>{t("auth.artBody")}</p></div>
      <p className="small">{t("auth.artNote")}</p>
    </aside>
  );
}
