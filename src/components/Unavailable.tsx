import Link from "next/link";
import { getT } from "@/server/i18n";
import { PageHead } from "./Shell";

export async function Unavailable({ kind }: { kind: "tutor" | "comm" }) {
  const { t } = await getT();
  return (
    <>
      <PageHead title={kind === "tutor" ? t("nav.tutor") : t("nav.communication")} />
      <div className="card stack" role="status">
        <span className="badge warn" style={{ alignSelf: "flex-start" }}>{t("common.unavailable")}</span>
        <h2>{kind === "tutor" ? t("unavail.tutor") : t("unavail.comm")}</h2>
        <p className="muted">{kind === "tutor" ? t("unavail.tutorBody") : t("unavail.commBody")}</p>
        {kind === "tutor" && <p className="small muted">{t("unavail.how")}</p>}
        <div className="row"><Link className="btn" href="/app/estudar">{t("nav.study")}</Link><Link className="btn" href="/app/estudio">{t("nav.studio")}</Link></div>
      </div>
    </>
  );
}
