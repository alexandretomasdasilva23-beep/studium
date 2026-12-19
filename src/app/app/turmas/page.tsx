import Link from "next/link";
import { requireUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { myRooms, previewJoinCode } from "@/server/services/academic";
import { ActionForm } from "@/components/client";
import { Empty, PageHead } from "@/components/Shell";
import { Icon } from "@/components/icons";
import { redeemJoinCodeAction } from "@/server/actions/v4";
import { ValidationError, RateLimitError } from "@/server/errors";

export const metadata = { title: "Turmas" };
export default async function Rooms({ searchParams }: { searchParams: Promise<{ codigo?: string; q?: string }> }) {
  const sp = await searchParams; const user = await requireUser(); const { t } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const rooms = await myRooms(db, actor);
  const q = (sp.q ?? "").trim().toLowerCase();
  const shown = q ? rooms.filter((r) => `${r.name} ${r.groupName} ${r.orgName} ${r.teacherName ?? ""}`.toLowerCase().includes(q)) : rooms;
  let preview: { orgName: string; className: string; alreadyMember: boolean } | null = null; let previewError: string | null = null;
  if (sp.codigo) {
    try { preview = await previewJoinCode(db, actor, sp.codigo); }
    catch (e) { previewError = e instanceof RateLimitError ? t("auth.rate_limited") : e instanceof ValidationError ? t("err.invalid_code") : t("err.generic"); }
  }
  const byOrg = new Map<string, typeof shown>(); for (const r of shown) byOrg.set(r.orgName, [...(byOrg.get(r.orgName) ?? []), r]);
  return (
    <>
      <PageHead title={t("rooms.title")} sub={t("rooms.sub")} />
      <section className="panel" aria-labelledby="h-join"><div className="panel-head"><h2 id="h-join">{t("join.title")}</h2><Icon name="plus" /></div><div className="panel-body stack">
        {!preview ? (
          <form method="get" className="row wrap" style={{ alignItems: "end" }}>
            <div className="field grow"><label htmlFor="jc">{t("join.code")}</label><input id="jc" name="codigo" className="input" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXXX-XXXXX" maxLength={14} defaultValue="" required /></div>
            <button className="btn primary" type="submit">{t("join.check")}</button>
          </form>
        ) : (
          <ActionForm action={redeemJoinCodeAction} submit={preview.alreadyMember ? t("join.open") : t("join.confirm")} resetOnOk={false}>
            <input type="hidden" name="code" value={sp.codigo} />
            <p style={{ margin: 0 }}>{t("join.preview").replace("{class}", preview.className).replace("{school}", preview.orgName)}</p>
            <p className="meta" style={{ margin: 0 }}>{t("join.role")}</p>
          </ActionForm>
        )}
        {previewError && <div className="alert error" role="alert">{previewError}</div>}
        <p className="meta" style={{ margin: 0 }}>{t("join.help")}</p>
      </div></section>
      {rooms.length === 0 ? <Empty title={t("rooms.empty")} body={t("rooms.emptyBody")} /> : (
        <>
          <form method="get" className="row" role="search"><div className="field grow"><label htmlFor="rq" className="sr-only">{t("common.search")}</label><input id="rq" name="q" className="input" placeholder={t("common.search")} defaultValue={sp.q ?? ""} /></div><button className="btn" type="submit">{t("common.search")}</button></form>
          {[...byOrg.entries()].map(([org, list]) => (
            <section key={org} aria-label={org} className="stack">
              <h2 style={{ margin: 0 }}>{org}</h2>
              <div className="subject-grid">{list.map((r) => (
                <Link key={r.id} href={`/o/${r.orgSlug}/disciplinas/${r.id}`} className="subject-card" data-color={r.color} data-testid="room">
                  <div className="row"><span className="ico-tile"><Icon name="school" /></span><h3 className="trunc grow">{r.name}</h3></div>
                  <p className="meta" style={{ margin: 0 }}>{r.groupName}{r.teacherName ? ` · ${r.teacherName}` : ""}</p>
                </Link>
              ))}</div>
            </section>
          ))}
        </>
      )}
    </>
  );
}
