import { requireUser } from "@/server/session";
import { getT } from "@/server/i18n";
import { ActionForm } from "@/components/client";
import { PageHead } from "@/components/Shell";
import { createOrgAction } from "@/server/actions/org";

export const metadata = { title: "Nova organização" };
export default async function NewOrg() {
  await requireUser(); const { t } = await getT();
  return (
    <>
      <PageHead title={t("nav.newOrg")} sub={t("org.policyNote")} />
      <section className="card" style={{ maxWidth: 520 }}>
        <ActionForm action={createOrgAction} submit={t("common.create")}>
          <div className="field"><label htmlFor="on">{t("common.name")}</label><input id="on" name="name" className="input" required minLength={2} maxLength={120} /></div>
        </ActionForm>
      </section>
    </>
  );
}
