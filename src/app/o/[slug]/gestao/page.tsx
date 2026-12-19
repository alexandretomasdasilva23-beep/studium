import Link from "next/link";
import { requireUser, actorOf, guarded } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getT } from "@/server/i18n";
import { getOrgBySlug, listAudit, listClassGroups, listPeriods, listInvitations, listMembers } from "@/server/services/orgs";
import { requireOrgRole, MANAGER_ROLES } from "@/server/authz";
import { ActionForm } from "@/components/client";
import { PageHead, Empty } from "@/components/Shell";
import { createPeriodAction, deletePeriodAction } from "@/server/actions/lms";
import { listLinks } from "@/server/services/guardians";
import { linkGuardianAction, unlinkGuardianAction, setGradeScaleAction, importInvitesAction } from "@/server/actions/lms";
import { assignClassAction, changeRoleAction, createClassAction, createInviteAction, revokeInviteAction } from "@/server/actions/org";
import { fmtDateTime } from "@/lib/format";
import { Icon } from "@/components/icons";
import { Structure } from "./Structure";

export const metadata = { title: "Gestão" };
const ROLES = ["student", "teacher", "coordinator", "org_admin"] as const;
export default async function Manage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sec?: string }> }) {
  const { slug } = await params; const sp = await searchParams; const user = await requireUser(); const { t, locale } = await getT(); const db = await getDb(); const actor = actorOf(user);
  const org = await guarded(() => getOrgBySlug(db, actor, slug));
  await guarded(() => requireOrgRole(db, actor, org.id, MANAGER_ROLES)); // professor/aluno → 404
  const sec = ["visao", "turmas", "estrutura", "membros", "encarregados", "convites", "academico", "auditoria"].includes(sp.sec ?? "") ? sp.sec! : "visao";
  const periods = ["visao", "academico"].includes(sec) ? await listPeriods(db, actor, org.id) : [];
  const links = sec === "encarregados" ? await listLinks(db, actor, org.id) : [];
  const [groups, members, invites, audit] = await Promise.all([listClassGroups(db, actor, org.id), listMembers(db, actor, org.id), listInvitations(db, actor, org.id), sec === "auditoria" ? listAudit(db, actor, org.id) : []]);
  const base = `/o/${org.slug}/gestao`;
  const state = (i: (typeof invites)[number]) => i.acceptedAt ? ["success", t("org.accepted")] : i.revokedAt ? ["", t("org.revoked")] : i.expiresAt < new Date() ? ["warn", t("org.expired")] : ["accent", t("org.pending")];
  return (
    <>
      <PageHead crumbs={[{ href: `/o/${org.slug}`, label: org.name }, { label: t("nav.management") }]} title={t("nav.management")} />
      <div className="admin">
        <nav className="admin-nav" aria-label={t("nav.management")}>
          {([["visao", "gm.overview", "grid"], ["turmas", "org.classes", "users"], ["estrutura", "gm.structure", "book"], ["membros", "gm.people", "school"], ["encarregados", "fam.guardians", "heart"], ["convites", "org.invitations", "plus"], ["academico", "gm.academic", "award"], ["auditoria", "nav.audit", "shield"]] as const).map(([k, l, ic]) => <Link key={k} href={`${base}?sec=${k}`} aria-current={sec === k ? "page" : undefined}><Icon name={ic} />{t(l)}</Link>)}
        </nav>
        <div className="stack" style={{ minWidth: 0 }}>

      {sec === "visao" && (() => {
        const active = members.filter((m) => m.status === "active");
        const steps = [
          [t("gm.setup.classes"), groups.length > 0, "turmas"], [t("gm.setup.people"), active.filter((m) => m.role === "student" || m.role === "teacher").length > 0, "convites"],
          [t("gm.setup.scale"), true, "academico"], [t("gm.setup.periods"), periods.length > 0, "academico"],
        ] as const;
        const pend = invites.filter((i) => !i.acceptedAt && !i.revokedAt && i.expiresAt >= new Date()).length;
        return (
          <>
            <div className="stat-strip"><div><b>{active.filter((m) => m.role === "student").length}</b><span>{t("gm.statStudents")}</span></div><div><b>{active.filter((m) => ["teacher", "coordinator", "org_admin"].includes(m.role)).length}</b><span>{t("oh.teachers")}</span></div><div><b>{groups.length}</b><span>{t("org.classes")}</span></div><div className={pend ? "tone-accent" : ""}><b>{pend}</b><span>{t("gm.invitesPending")}</span></div></div>
            <section className="panel" aria-labelledby="h-setup"><div className="panel-head"><h2 id="h-setup">{t("gm.setupTitle")}</h2></div>
              {steps.map(([label, done, to]) => <Link key={label} className="data-row" href={`${base}?sec=${to}`}><span className="row"><span className="ico-tile" style={{ ["--c" as string]: done ? "var(--success)" : "var(--warn)" }}><Icon name={done ? "check" : "clock"} /></span><span className="t">{label}</span></span><span className={`status ${done ? "ok" : "warn"}`}>{done ? t("gm.done") : t("gm.todo")}</span></Link>)}
            </section>
            <section className="panel"><div className="panel-head"><h2>{t("gm.privacy")}</h2></div><div className="panel-body"><p style={{ margin: 0 }}>{t("org.policyNote")}</p></div></section>
          </>
        );
      })()}

      {sec === "turmas" && (
        <>
          {groups.length === 0 ? <Empty title={t("org.noClasses")} /> : (
            <section className="panel table-wrap"><table className="table"><thead><tr><th scope="col">{t("gm.col.class")}</th><th scope="col">{t("gm.col.year")}</th><th scope="col" className="num">{t("gm.col.members")}</th></tr></thead>
              <tbody>{groups.map((g) => <tr key={g.id}><th scope="row">{g.name}</th><td>{g.schoolYear || "—"}</td><td className="num">{g.memberCount}</td></tr>)}</tbody></table></section>
          )}
          <div className="grid-2" style={{ alignItems: "start" }}>
            <section className="panel"><div className="panel-head"><h2>{t("org.newClass")}</h2></div><div className="panel-body">
              <ActionForm action={createClassAction} submit={t("common.create")}>
                <input type="hidden" name="orgId" value={org.id} />
                <div className="field"><label htmlFor="gn">{t("common.name")}</label><input id="gn" name="name" className="input" required maxLength={120} /></div>
                <div className="field"><label htmlFor="gy">{t("org.schoolYear")}</label><input id="gy" name="schoolYear" className="input" placeholder="2026/27" maxLength={20} /></div>
              </ActionForm></div></section>
            {groups.length > 0 && members.length > 0 && <section className="panel"><div className="panel-head"><h2>{t("org.addToClass")}</h2></div><div className="panel-body">
              <ActionForm action={assignClassAction} submit={t("common.add")}>
                <input type="hidden" name="orgId" value={org.id} />
                <div className="field"><label htmlFor="ag">{t("subjects.class")}</label><select id="ag" name="classGroupId" className="input">{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
                <div className="field"><label htmlFor="au">{t("org.members")}</label><select id="au" name="userId" className="input">{members.filter((m) => m.status === "active").map((m) => <option key={m.userId} value={m.userId}>{m.name} — {t(`role.${m.role}`)}</option>)}</select></div>
                <div className="field"><label htmlFor="ar">{t("common.role")}</label><select id="ar" name="role" className="input"><option value="student">{t("role.student")}</option><option value="teacher">{t("role.teacher")}</option></select></div>
              </ActionForm></div></section>}
          </div>
        </>
      )}

      {sec === "estrutura" && <Structure db={db} actor={actor} org={org} groups={groups} members={members} t={t} locale={locale} />}

      {sec === "academico" && (
        <section className="panel">
          <div className="panel-head"><h2>{t("gm.academic")}</h2></div>
          <div className="setting-row">
            <div><h3>{t("grp.scaleTitle")}</h3><p>{t("gm.scaleDesc")}</p></div>
            <ActionForm action={setGradeScaleAction} submit={t("common.save")} resetOnOk={false}>
              <input type="hidden" name="orgId" value={org.id} />
              <div className="field"><label htmlFor="gs">{t("grp.scaleLabel")}</label><select id="gs" name="scale" className="input" defaultValue={String(org.gradeScale)}>{[5, 10, 20, 100].map((n) => <option key={n} value={n}>0–{n}</option>)}</select><span className="hint">{t("grp.scaleHelp")}</span></div>
            </ActionForm>
          </div>
          <div className="setting-row">
            <div><h3>{t("per.title")}</h3><p>{t("gm.periodsDesc")}</p></div>
            <div className="stack">
              {periods.length === 0 ? <p className="muted small" style={{ margin: 0 }}>{t("gm.noPeriods")}</p> : <ul className="list">{periods.map((p) => <li key={p.id} className="list-item"><span className="grow">{p.name} <span className="small muted">{p.startsOn} → {p.endsOn}</span></span><form action={deletePeriodAction}><input type="hidden" name="orgId" value={org.id} /><input type="hidden" name="id" value={p.id} /><button className="btn sm" type="submit" aria-label={`${t("common.delete")} ${p.name}`}>{t("common.delete")}</button></form></li>)}</ul>}
              <details className="panel"><summary className="panel-head" style={{ cursor: "pointer" }}><h2>{t("common.add")}</h2><Icon name="plus" /></summary><div className="panel-body">
                <ActionForm action={createPeriodAction} submit={t("common.add")}>
                  <input type="hidden" name="orgId" value={org.id} />
                  <div className="field"><label htmlFor="pn">{t("common.name")}</label><input id="pn" name="name" className="input" required maxLength={60} placeholder="1.º período" /></div>
                  <div className="grid-2"><div className="field"><label htmlFor="ps">{t("per.from")}</label><input id="ps" name="startsOn" type="date" className="input" required /></div><div className="field"><label htmlFor="pe">{t("per.to")}</label><input id="pe" name="endsOn" type="date" className="input" required /></div></div>
                </ActionForm></div></details>
            </div>
          </div>
        </section>
      )}

      {sec === "membros" && (
        <section className="card table-wrap"><table className="table"><thead><tr><th>{t("common.name")}</th><th>{t("common.email")}</th><th>{t("common.role")}</th></tr></thead><tbody>
          {members.map((m) => <tr key={m.userId}><td className="wrap-anywhere">{m.name}</td><td className="wrap-anywhere">{m.email}</td><td>
            <ActionForm action={changeRoleAction} className="row" submit={t("common.save")} submitClass="btn sm">
              <input type="hidden" name="orgId" value={org.id} /><input type="hidden" name="userId" value={m.userId} />
              <select name="role" className="input" defaultValue={m.role} aria-label={`${t("org.changeRole")}: ${m.name}`} style={{ width: "auto" }}>{[...ROLES, "guardian", "moderator"].map((r) => <option key={r} value={r} disabled={r === "org_admin" && org.role !== "org_admin"}>{t(`role.${r}` as "role.student")}</option>)}</select>
            </ActionForm></td></tr>)}
        </tbody></table></section>
      )}

      {sec === "encarregados" && (() => {
        const gs = members.filter((m) => m.role === "guardian" && m.status === "active"), ss = members.filter((m) => m.role === "student" && m.status === "active");
        return (
          <div className="cols">
            <section className="card"><h2>{t("fam.links")}</h2>
              {links.length === 0 ? <p className="muted">{t("fam.noLinks")}</p> : <ul className="list">{links.map((l) => <li key={l.guardianId + l.studentId} className="list-item"><span className="grow wrap-anywhere">{l.guardianName} → {l.studentName}</span><form action={unlinkGuardianAction}><input type="hidden" name="orgId" value={org.id} /><input type="hidden" name="guardianId" value={l.guardianId} /><input type="hidden" name="studentId" value={l.studentId} /><button className="btn sm" aria-label={`${t("common.delete")}: ${l.guardianName} → ${l.studentName}`}>{t("common.delete")}</button></form></li>)}</ul>}
            </section>
            <section className="card"><h2>{t("fam.link")}</h2>
              {gs.length === 0 || ss.length === 0 ? <p className="muted">{t("fam.needMembers")}</p> : <ActionForm action={linkGuardianAction} submit={t("fam.link")}>
                <input type="hidden" name="orgId" value={org.id} />
                <div className="field"><label htmlFor="lg">{t("role.guardian")}</label><select id="lg" name="guardianId" className="input">{gs.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}</select></div>
                <div className="field"><label htmlFor="ls">{t("role.student")}</label><select id="ls" name="studentId" className="input">{ss.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}</select></div>
              </ActionForm>}
            </section>
          </div>
        );
      })()}

      {sec === "convites" && (
        <div className="cols">
          <section className="card table-wrap"><h2>{t("org.invitations")}</h2>
            {invites.length === 0 ? <p className="muted">{t("common.none")}</p> : <table className="table"><tbody>{invites.map((i) => { const [tone, label] = state(i); const open = !i.acceptedAt && !i.revokedAt; return (
              <tr key={i.id}><td className="wrap-anywhere">{i.email}<div className="hint">{t(`role.${i.role}`)} · {fmtDateTime(i.createdAt, user.timezone, locale)}</div></td><td><span className={`badge ${tone}`}>{label}</span></td>
                <td>{open && <form action={revokeInviteAction}><input type="hidden" name="orgId" value={org.id} /><input type="hidden" name="id" value={i.id} /><button className="btn sm" type="submit">{t("org.revoke")}</button></form>}</td></tr>); })}</tbody></table>}
          </section>
          <section className="card"><h2>{t("org.invite")}</h2>
            <ActionForm action={createInviteAction} submit={t("org.invite")}>
              <input type="hidden" name="orgId" value={org.id} />
              <div className="field"><label htmlFor="ie">{t("org.inviteEmail")}</label><input id="ie" name="email" type="email" className="input" required /></div>
              <div className="field"><label htmlFor="ir">{t("common.role")}</label><select id="ir" name="role" className="input" defaultValue="student">{ROLES.map((r) => <option key={r} value={r} disabled={r === "org_admin" && org.role !== "org_admin"}>{t(`role.${r}`)}</option>)}</select></div>
              <div className="field"><label htmlFor="ic">{t("subjects.class")} ({t("common.optional")})</label><select id="ic" name="classGroupId" className="input"><option value="">—</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
            </ActionForm></section>
          <section className="card"><h2>{t("lms.importInvites")}</h2>
            <ActionForm action={importInvitesAction} submit={t("common.import")} submitClass="btn"><input type="hidden" name="orgId" value={org.id} />
              <div className="field"><label htmlFor="ci">CSV</label><input id="ci" name="file" type="file" accept=".csv,text/csv" className="input" /></div></ActionForm></section>
        </div>
      )}

      {sec === "auditoria" && (
        <section className="card table-wrap"><h2>{t("org.audit")}</h2>
          {audit.length === 0 ? <p className="muted">{t("org.noAudit")}</p> : <table className="table"><thead><tr><th>{t("common.date")}</th><th>{t("common.name")}</th><th>{t("common.status")}</th></tr></thead><tbody>{audit.map((a) => <tr key={a.id}><td>{fmtDateTime(a.createdAt, user.timezone, locale)}</td><td>{a.actorName ?? "—"}</td><td className="mono small">{a.action}</td></tr>)}</tbody></table>}
        </section>
      )}
        </div>
      </div>
    </>
  );
}
