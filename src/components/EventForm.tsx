import type { TFn } from "@/i18n";
import { ActionForm } from "./client";
import { TimezoneField } from "./TimezoneField";
import { createEventAction } from "@/server/actions/personal";
import { EVENT_KINDS } from "@/server/services/calendar";

export function EventForm({ t, subjects, orgId, groups, canSchoolWide, kinds, tz }: {
  t: TFn; subjects: { id: string; name: string }[]; orgId?: string; groups?: { id: string; name: string }[]; canSchoolWide?: boolean; kinds?: readonly string[]; tz: string;
}) {
  const ks = kinds ?? EVENT_KINDS.filter((k) => k !== "school");
  return (
    <details className="card" id="novo-evento">
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>{t("agenda.new")}</summary>
      <ActionForm action={createEventAction} submit={t("common.create")} className="stack" >
        {orgId && <input type="hidden" name="orgId" value={orgId} />}
        <input type="hidden" name="timezone" value={tz} />
        <div className="field" style={{ marginTop: "var(--sp-3)" }}><label htmlFor="ev-t">{t("common.title")}</label><input id="ev-t" name="title" className="input" required maxLength={160} /></div>
        <div className="grid-2">
          <div className="field"><label htmlFor="ev-k">{t("common.kind")}</label><select id="ev-k" name="kind" className="input" defaultValue={orgId ? "class" : "study"}>{ks.map((k) => <option key={k} value={k}>{t(`kind.${k}` as "kind.class")}</option>)}</select></div>
          <div className="field"><label htmlFor="ev-s">{t("common.subject")}</label><select id="ev-s" name="subjectId" className="input"><option value="">{t("common.noSubject")}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        </div>
        {orgId && groups && <div className="field"><label htmlFor="ev-g">{t("agenda.group")}</label><select id="ev-g" name="classGroupId" className="input">{canSchoolWide && <option value="">{t("agenda.wholeSchool")}</option>}{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>}
        <div className="grid-3">
          <div className="field"><label htmlFor="ev-d">{t("common.date")}</label><input id="ev-d" name="date" type="date" className="input" required /></div>
          <div className="field"><label htmlFor="ev-a">{t("common.start")}</label><input id="ev-a" name="startTime" type="time" className="input" required defaultValue="09:00" /></div>
          <div className="field"><label htmlFor="ev-b">{t("common.end")}</label><input id="ev-b" name="endTime" type="time" className="input" required defaultValue="10:00" /></div>
        </div>
        <div className="row wrap">
          <label className="row"><input type="checkbox" name="repeat" value="weekly" /> {t("agenda.weekly")}</label>
          <input name="weeklyUntil" type="date" className="input" style={{ width: "auto" }} aria-label={t("agenda.weekly")} />
        </div>
        <div className="field"><label htmlFor="ev-n">{t("common.description")} ({t("common.optional")})</label><textarea id="ev-n" name="description" className="input" rows={2} maxLength={2000} /></div>
        <span className="hint">{t("agenda.timezone")}: {tz}{!orgId && ` · ${t("agenda.privateNote")}`}</span>
      </ActionForm>
    </details>
  );
}
