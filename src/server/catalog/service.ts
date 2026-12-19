import type { Db } from "../db/client";
import { q, q1 } from "../db/util";
import { CATALOG, CATALOG_VERSION, type Area, type Level } from "./data";

/** Idempotente: só reescreve quando a versão do catálogo muda; nunca apaga (descontinua). */
export async function ensureCatalog(db: Db) {
  const cur = await q1<{ value: string }>(db, "select value from catalog_meta where key='version'");
  if (cur && Number(cur.value) === CATALOG_VERSION) return;
  await db.tx(async (t) => {
    for (const e of CATALOG) {
      await t.query(`insert into subject_definitions(id, area, name_pt, name_en, aliases, levels, color, position, status, catalog_version)
        values ($1,$2,$3,$4,$5,$6,$7,$8,'active',$9)
        on conflict (id) do update set area=$2, name_pt=$3, name_en=$4, aliases=$5, levels=$6, color=$7, position=$8, status='active', catalog_version=$9`,
        [e.id, e.area, e.namePt, e.nameEn, e.aliases, e.levels, e.color, e.position, CATALOG_VERSION]);
    }
    const ids = CATALOG.map((e) => e.id);
    await t.query("update subject_definitions set status='deprecated' where not (id = any($1::text[]))", [ids]);
    await t.query("insert into catalog_meta(key, value) values ('version',$1) on conflict (key) do update set value=$1", [String(CATALOG_VERSION)]);
  });
  await linkSubjectsToCatalog(db);
}

export type Definition = { id: string; area: Area; name: string; otherName: string; aliases: string; levels: Level[]; color: string };
export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

export async function listDefinitions(db: Db, locale: string): Promise<Definition[]> {
  const rows = await q<{ id: string; area: Area; namePt: string; nameEn: string; aliases: string; levels: Level[]; color: string }>(db, "select id, area, name_pt, name_en, aliases, levels, color from subject_definitions where status='active' order by position");
  return rows.map((r) => ({ id: r.id, area: r.area, name: locale === "en" ? r.nameEn : r.namePt, otherName: locale === "en" ? r.namePt : r.nameEn, aliases: r.aliases, levels: r.levels, color: r.color }));
}

/** Pesquisa sem acentos, por nome (PT/EN) e sinónimos; resultados mais específicos primeiro. */
export function searchDefinitions(all: Definition[], query: string) {
  const t = norm(query); if (!t) return all;
  const words = t.split(" ");
  return all.map((d) => {
    const hay = norm(`${d.name} ${d.otherName} ${d.aliases}`);
    if (!words.every((w) => hay.includes(w))) return null;
    const names = [norm(d.name), norm(d.otherName)];
    const score = names.includes(t) ? 0 : names.some((n) => n.startsWith(t)) ? 1 : names.some((n) => n.includes(t)) ? 2 : 3;
    return { d, score };
  }).filter(Boolean).sort((a, b) => a!.score - b!.score).map((x) => x!.d);
}

/** Migração de compatibilidade: liga disciplinas existentes ao catálogo quando o nome coincide exatamente (sem inventar equivalências).
 *  Idempotente; nunca altera nomes, notas ou conteúdos. Cria a oferta da escola (school_subjects) a partir das salas existentes. */
export async function linkSubjectsToCatalog(db: Db) {
  await db.tx(async (t) => {
    await t.query(`update subjects s set definition_id = d.id from subject_definitions d
      where s.definition_id is null and d.status='active' and (lower(s.name)=lower(d.name_pt) or lower(s.name)=lower(d.name_en))`);
    await t.query(`insert into school_subjects(org_id, definition_id, name)
      select distinct s.org_id, s.definition_id, d.name_pt from subjects s join subject_definitions d on d.id=s.definition_id
      where s.scope='org' and s.org_id is not null on conflict do nothing`);
    await t.query(`update subjects s set school_subject_id = ss.id from school_subjects ss
      where s.scope='org' and s.school_subject_id is null and ss.org_id=s.org_id and ss.definition_id=s.definition_id
        and not exists (select 1 from subjects x where x.class_group_id=s.class_group_id and x.school_subject_id=ss.id and x.archived_at is null)`);
  });
}
