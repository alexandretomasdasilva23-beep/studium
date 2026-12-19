import type { Db } from "@/server/db/client";
import type { Actor } from "@/server/authz";
import type { Org, ClassGroup, Member } from "@/server/services/orgs";
import type { TFn, Locale } from "@/i18n";
import { ActionForm, CatalogPicker } from "@/components/client";
import { Empty } from "@/components/Shell";
import { listDefinitions } from "@/server/catalog/service";
import { AREAS, LEVELS } from "@/server/catalog/data";
import { listSchoolSubjects, listJoinCodes } from "@/server/services/academic";
import { listOrgSubjects } from "@/server/services/learning";
import { addSchoolSubjectsAction, addLocalSchoolSubjectAction, provisionRoomsAction, createJoinCodeAction, revokeJoinCodeAction } from "@/server/actions/v4";
import { fmtDateTime } from "@/lib/format";

export async function Structure({ db, actor, org, groups, members, t, locale }: { db: Db; actor: Actor; org: Org; groups: ClassGroup[]; members: Member[]; t: TFn; locale: Locale }) {
  const [defs, offer, rooms] = await Promise.all([listDefinitions(db, locale), listSchoolSubjects(db, actor, org.id), listOrgSubjects(db, actor, org.id)]);
  const codes = await Promise.all(groups.map(async (g) => [g.id, await listJoinCodes(db, actor, org.id, g.id)] as const));
  const teachers = members.filter((m) => m.status === "active" && ["teacher", "coordinator", "org_admin"].includes(m.role));
  const byGroup = new Map<string, string[]>(); for (const r of rooms) byGroup.set(r.classGroupId!, [...(byGroup.get(r.classGroupId!) ?? []), r.name]);
  const have = offer.map((o) => o.definitionId).filter((x): x is string => !!x);
  const areas = AREAS.map((a) => [a, t(`area.${a}` as "area.matematica")] as [string, string]); const levels = LEVELS.map((l) => [l, t(`level.${l}` as "level.basico")] as [string, string]);
  const labels = { search: t("cat.search"), all: t("cat.allAreas"), allLevels: t("cat.allLevels"), selected: t("cat.selected"), none: t("cat.none"), noResults: t("cat.noResults"), level: t("cat.level"), results: t("cat.results"), added: t("cat.alreadyOffered") };
  return (
    <>
      <section className="panel" aria-labelledby="h-offer"><div className="panel-head"><h2 id="h-offer">{t("gm.offer")}</h2></div><div className="panel-body stack">
        <p className="meta" style={{ margin: 0 }}>{t("gm.offerHelp")}</p>
        {offer.length === 0 ? <Empty title={t("gm.offerEmpty")} /> : (
          <div className="table-wrap"><table className="table" data-testid="offer"><thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("gm.source")}</th></tr></thead>
            <tbody>{offer.map((o) => <tr key={o.id}><th scope="row">{o.name}</th><td>{o.definitionId ? t("gm.fromCatalog") : t("gm.local")}</td></tr>)}</tbody></table></div>
        )}
        <details><summary className="btn" style={{ display: "inline-flex" }}>{t("gm.addFromCatalog")}</summary><div style={{ marginTop: "var(--sp-4)" }}>
          <CatalogPicker action={addSchoolSubjectsAction} defs={defs} disabledIds={have} hidden={{ orgId: org.id }} submit={t("gm.addToOffer")} areas={areas} levels={levels} labels={labels} />
        </div></details>
        <details><summary className="btn" style={{ display: "inline-flex" }}>{t("gm.addLocal")}</summary><div style={{ marginTop: "var(--sp-4)" }}>
          <ActionForm action={addLocalSchoolSubjectAction} submit={t("common.add")}>
            <input type="hidden" name="orgId" value={org.id} />
            <div className="field"><label htmlFor="ln">{t("common.name")}</label><input id="ln" name="name" className="input" required maxLength={120} /></div>
            <div className="field"><label htmlFor="lc">{t("gm.code")} ({t("common.optional")})</label><input id="lc" name="code" className="input" maxLength={20} /></div>
          </ActionForm>
        </div></details>
      </div></section>

      <section className="panel" aria-labelledby="h-rooms"><div className="panel-head"><h2 id="h-rooms">{t("gm.provision")}</h2></div><div className="panel-body stack">
        {groups.length === 0 || offer.length === 0 ? <Empty title={t("gm.provisionNeeds")} /> : (
          <ActionForm action={provisionRoomsAction} submit={t("gm.createRooms")} resetOnOk={false}>
            <input type="hidden" name="orgId" value={org.id} />
            <div className="field"><label htmlFor="pg">{t("subjects.class")}</label><select id="pg" name="classGroupId" className="input">{groups.map((g) => <option key={g.id} value={g.id}>{g.name}{g.schoolYear ? ` · ${g.schoolYear}` : ""}</option>)}</select></div>
            <p className="meta" style={{ margin: 0 }}>{t("gm.provisionHelp")}</p>
            <div className="table-wrap"><table className="table"><thead><tr><th scope="col">{t("gm.create")}</th><th scope="col">{t("nav.subjects")}</th><th scope="col">{t("gm.teacher")}</th></tr></thead>
              <tbody>{offer.map((o) => (
                <tr key={o.id}>
                  <td><input type="checkbox" name="ss" value={o.id} id={`ss-${o.id}`} aria-label={o.name} data-testid={`room-${o.name}`} /></td>
                  <th scope="row"><label htmlFor={`ss-${o.id}`}>{o.name}</label></th>
                  <td><select name={`teacher_${o.id}`} className="input" aria-label={`${t("gm.teacher")} — ${o.name}`}><option value="">{t("gm.noTeacher")}</option>{teachers.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}</select></td>
                </tr>))}</tbody></table></div>
          </ActionForm>
        )}
        {groups.length > 0 && <div className="table-wrap"><table className="table"><thead><tr><th scope="col">{t("gm.col.class")}</th><th scope="col">{t("gm.rooms")}</th></tr></thead>
          <tbody>{groups.map((g) => <tr key={g.id}><th scope="row">{g.name}</th><td>{(byGroup.get(g.id) ?? []).join(" · ") || "—"}</td></tr>)}</tbody></table></div>}
      </div></section>

      <section className="panel" aria-labelledby="h-codes"><div className="panel-head"><h2 id="h-codes">{t("code.title")}</h2></div><div className="panel-body stack">
        <p className="meta" style={{ margin: 0 }}>{t("code.help")}</p>
        {groups.length === 0 ? <Empty title={t("org.noClasses")} /> : groups.map((g) => {
          const list = codes.find(([id]) => id === g.id)![1];
          return (
            <div key={g.id} className="stack" style={{ borderTop: "1px solid var(--border)", paddingTop: "var(--sp-4)" }}>
              <h3 style={{ margin: 0 }}>{g.name}</h3>
              {list.length > 0 && <ul className="list">{list.map((c) => (
                <li key={c.id} className="list-item"><span className="grow">{t("code.hint").replace("{hint}", c.hint)} · {c.uses}/{c.maxUses} · {fmtDateTime(c.expiresAt, "Europe/Lisbon", locale)}</span>
                  <span className={"badge " + (c.active ? "success" : "")}>{c.active ? t("code.active") : t("code.inactive")}</span>
                  {c.active && <form action={revokeJoinCodeAction}><input type="hidden" name="orgId" value={org.id} /><input type="hidden" name="id" value={c.id} /><button className="btn sm danger" type="submit">{t("code.revoke")}</button></form>}
                </li>))}</ul>}
              <ActionForm action={createJoinCodeAction} submit={t("code.generate")} className="row wrap" resetOnOk={false}>
                <input type="hidden" name="orgId" value={org.id} /><input type="hidden" name="classGroupId" value={g.id} />
                <div className="field"><label htmlFor={`d-${g.id}`}>{t("code.days")}</label><input id={`d-${g.id}`} name="days" type="number" min={1} max={90} defaultValue={14} className="input" style={{ width: 90 }} /></div>
                <div className="field"><label htmlFor={`m-${g.id}`}>{t("code.maxUses")}</label><input id={`m-${g.id}`} name="maxUses" type="number" min={1} max={1000} defaultValue={100} className="input" style={{ width: 100 }} /></div>
              </ActionForm>
            </div>);
        })}
      </div></section>
    </>
  );
}
