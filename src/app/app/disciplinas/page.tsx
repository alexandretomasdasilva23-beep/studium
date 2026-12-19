import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { listPersonalSubjects } from "@/server/services/learning";
import { ActionForm } from "@/components/client";
import { Empty, PageHead } from "@/components/Shell";
import { createPersonalSubjectAction } from "@/server/actions/personal";
import { Icon } from "@/components/icons";

export const metadata = { title: "Disciplinas" };
const COLORS = ["teal", "blue", "violet", "rose", "amber", "green", "slate"];
export default async function Subjects() {
  const user = await requireUser(); const { t } = await getT();
  const subjects = await listPersonalSubjects(await getDb(), actorOf(user));
  return (
    <>
      <PageHead title={t("subjects.title")} actions={<Link className="btn primary" href="/app/disciplinas/adicionar" data-testid="add-catalog">{t("cat.add")}</Link>} />
      {subjects.length === 0 ? <Empty title={t("subjects.empty")} body={t("home.firstSubjectHelp")} action={<Link className="btn primary" href="/app/disciplinas/adicionar">{t("cat.add")}</Link>} /> : (
        <div className="subject-grid">{subjects.map((s) => (
          <Link key={s.id} href={`/app/disciplinas/${s.id}`} className="subject-card" data-color={s.color}>
            <div className="row"><span className="ico-tile"><Icon name="book" /></span><h3 className="trunc grow">{s.name}</h3></div>
            {s.description && <p className="meta wrap-anywhere" style={{ margin: 0 }}>{s.description.slice(0, 140)}</p>}
          </Link>
        ))}</div>
      )}
      <details className="panel" open={subjects.length === 0}><summary className="panel-head" style={{ cursor: "pointer" }}><h2 id="h-new">{t("subjects.new")}</h2><Icon name="plus" /></summary><div className="panel-body">
        <ActionForm action={createPersonalSubjectAction} submit={t("common.create")}>
          <div className="field"><label htmlFor="sn">{t("common.name")}</label><input id="sn" name="name" className="input" required maxLength={120} /></div>
          <div className="field"><label htmlFor="sd">{t("common.description")} ({t("common.optional")})</label><textarea id="sd" name="description" className="input" rows={3} maxLength={2000} /></div>
          <div className="field"><label htmlFor="sc">{t("subjects.color")}</label><select id="sc" name="color" className="input">{COLORS.map((c) => <option key={c} value={c}>{t(`color.${c}` as "color.teal")}</option>)}</select></div>
        </ActionForm></div></details>
    </>
  );
}
