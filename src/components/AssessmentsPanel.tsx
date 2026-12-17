import Link from "next/link";
import type { TFn, Locale } from "@/i18n";
import type { SubjectAccess } from "@/server/authz";
import { ActionForm } from "./client";
import { createAssignmentAction, createQuizAction } from "@/server/actions/lms";
import { fmtDateTime } from "@/lib/format";
import type { listAssignments } from "@/server/services/assignments";
import type { Quiz } from "@/server/services/quizzes";

export function DateTimeFields({ name, label, t, required }: { name: string; label: string; t: TFn; required?: boolean }) {
  return (
    <div className="field"><span className="label" id={`l-${name}`}>{label}</span>
      <div className="row"><input name={`${name}Date`} type="date" className="input" aria-labelledby={`l-${name}`} required={required} /><input name={`${name}Time`} type="time" className="input" aria-label={`${label} — ${t("lms.time")}`} defaultValue="23:59" style={{ maxWidth: 130 }} /></div></div>
  );
}

export function AssignmentForm({ access, t }: { access: SubjectAccess; t: TFn }) {
  return (
          <>
            <ActionForm action={createAssignmentAction} submit={t("common.create")}>
              <input type="hidden" name="subjectId" value={access.subject.id} />
              <div className="field" style={{ marginTop: "var(--sp-3)" }}><label htmlFor="na-t">{t("common.title")}</label><input id="na-t" name="title" className="input" required maxLength={160} /></div>
              <div className="field"><label htmlFor="na-i">{t("lms.instructions")}</label><textarea id="na-i" name="instructions" className="input" rows={3} maxLength={20000} /></div>
              <DateTimeFields name="opens" label={t("lms.opensAt")} t={t} /><DateTimeFields name="due" label={t("lms.dueAt")} t={t} required />
              <div className="grid-2"><div className="field"><label htmlFor="na-m">{t("lms.maxPoints")}</label><input id="na-m" name="maxPoints" className="input" defaultValue="20" inputMode="decimal" /></div><div className="field"><label htmlFor="na-w">{t("lms.weight")}</label><input id="na-w" name="weight" className="input" defaultValue="1" inputMode="decimal" /></div></div>
              <div className="field"><label htmlFor="na-r">{t("lms.rubric")}</label><textarea id="na-r" name="rubric" className="input" rows={3} placeholder={"Conteúdo;12\nForma;8"} /><span className="hint">{t("lms.rubricHelp")}</span></div>
              <label className="row"><input type="checkbox" name="allowLate" defaultChecked /> {t("lms.allowLate")}</label>
              <label className="row"><input type="checkbox" name="groupMode" /> {t("grp.mode")}</label>
            </ActionForm></>
  );
}
export function QuizForm({ access, t }: { access: SubjectAccess; t: TFn }) {
  return (
    <>

            <ActionForm action={createQuizAction} submit={t("common.create")}>
              <input type="hidden" name="subjectId" value={access.subject.id} />
              <div className="field" style={{ marginTop: "var(--sp-3)" }}><label htmlFor="nq-t">{t("common.title")}</label><input id="nq-t" name="title" className="input" required maxLength={160} /></div>
              <div className="field"><label htmlFor="nq-i">{t("lms.instructions")}</label><textarea id="nq-i" name="instructions" className="input" rows={2} maxLength={20000} /></div>
              <DateTimeFields name="opens" label={t("lms.opensAt")} t={t} /><DateTimeFields name="closes" label={t("lms.closesAt")} t={t} />
              <div className="grid-3"><div className="field"><label htmlFor="nq-d">{t("lms.duration")}</label><input id="nq-d" name="duration" className="input" inputMode="numeric" /></div><div className="field"><label htmlFor="nq-a">{t("lms.attempts")}</label><input id="nq-a" name="attempts" className="input" defaultValue="1" inputMode="numeric" /></div><div className="field"><label htmlFor="nq-w">{t("lms.weight")}</label><input id="nq-w" name="weight" className="input" defaultValue="1" inputMode="decimal" /></div></div>
              <label className="row"><input type="checkbox" name="shuffle" /> {t("lms.shuffle")}</label>
            </ActionForm>    </>
  );
}
