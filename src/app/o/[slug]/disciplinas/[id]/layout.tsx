import Link from "next/link";
import { subjectPage } from "@/server/pageCtx";
import { q1 } from "@/server/db/util";
import { SubjectTabs } from "@/components/client";
import { Icon } from "@/components/icons";

/** Cabeçalho + navegação persistente da disciplina (todas as rotas filhas partilham-no). */
export default async function SubjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { t, db, access, org, base } = await subjectPage(slug, id);
  const s = access.subject;
  const [teacher, group] = await Promise.all([
    s.teacherId ? q1<{ name: string }>(db, "select name from users where id=$1", [s.teacherId]) : null,
    q1<{ name: string }>(db, "select name from class_groups where id=$1", [s.classGroupId]),
  ]);
  const tabs = [
    { href: base, label: t("sj.overview"), icon: "grid", match: [base] },
    { href: `${base}/conteudos`, label: t("sj.content"), icon: "book", match: [`${base}/conteudos`] },
    { href: `${base}/trabalhos`, label: t("lms.assignments"), icon: "clipboard", match: [`${base}/trabalhos`] },
    { href: `${base}/avaliacoes`, label: t("sj.assessments"), icon: "award", match: [`${base}/avaliacoes`, `${base}/testes`, `${base}/pauta`, `${base}/banco`] },
    { href: `${base}/ficheiros`, label: t("collab.files"), icon: "folder", match: [`${base}/ficheiros`, `${base}/documentos`] },
    { href: `${base}/mensagens`, label: t("sj.discussions"), icon: "chat", match: [`${base}/mensagens`] },
    { href: `${base}/aulas`, label: t("sj.lessons"), icon: "video", match: [`${base}/aulas`] },
  ];
  return (
    <div className="stack" style={{ gap: "var(--sp-5)" }}>
      <header className="subj-hero" data-color={s.color} style={{ ["--c" as string]: `var(--c-${s.color})` }}>
        <div className="subj-hero-top">
          <div className="grow">
            <nav className="breadcrumbs" aria-label="breadcrumb"><span><Link href={`/o/${org.slug}/disciplinas`}>{t("nav.subjects")}</Link></span><span>{s.name}</span></nav>
            <h1 className="wrap-anywhere">{s.name}</h1>
            <div className="subj-meta">
              {group && <span><Icon name="users" />{group.name}</span>}
              {teacher && <span><Icon name="book" />{teacher.name}</span>}
              <span><Icon name="school" />{org.name}</span>
            </div>
          </div>
        </div>
        <SubjectTabs tabs={tabs} label={s.name} />
      </header>
      {children}
    </div>
  );
}
