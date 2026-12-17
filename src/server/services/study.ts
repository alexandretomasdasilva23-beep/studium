import { z } from "zod";
import type { Db } from "../db/client";
import { q, q1, isUuid } from "../db/util";
import { requireSubject, type Actor } from "../authz";
import { NotFoundError, ValidationError } from "../errors";
import { schedule, newSchedule, type Rating, type CardSchedule } from "@/lib/srs";

export type Deck = { id: string; userId: string; subjectId: string | null; title: string; createdAt: Date; subjectName: string | null; total: number; due: number };
export type Card = { id: string; deckId: string; kind: "basic" | "cloze"; front: string; back: string; sourceDocumentId: string | null };

async function ownDeck(db: Db, actor: Actor, id: string) {
  if (!isUuid(id)) throw new NotFoundError();
  const d = await q1<{ id: string; title: string; subjectId: string | null }>(db, "select id, title, subject_id from decks where id=$1 and user_id=$2 and deleted_at is null", [id, actor.id]);
  if (!d) throw new NotFoundError();
  return d;
}

export async function createDeck(db: Db, actor: Actor, input: { title: string; subjectId?: string | null }) {
  const t = z.string().trim().min(1).max(160).safeParse(input.title);
  if (!t.success) throw new ValidationError("invalid_input", "title");
  if (input.subjectId) await requireSubject(db, actor, input.subjectId, "view");
  return (await q1<{ id: string }>(db, "insert into decks(user_id, subject_id, title) values ($1,$2,$3) returning id", [actor.id, input.subjectId || null, t.data]))!.id;
}

export async function listDecks(db: Db, actor: Actor): Promise<Deck[]> {
  return q<Deck>(db, `
    select d.id, d.user_id, d.subject_id, d.title, d.created_at, s.name as subject_name,
      (select count(*)::int from cards c where c.deck_id=d.id) as total,
      (select count(*)::int from cards c join card_state cs on cs.card_id=c.id where c.deck_id=d.id and cs.due_at <= now()) as due
    from decks d left join subjects s on s.id=d.subject_id
    where d.user_id=$1 and d.deleted_at is null order by d.created_at desc`, [actor.id]);
}

export async function getDeck(db: Db, actor: Actor, id: string) {
  const d = await ownDeck(db, actor, id);
  const cards = await q<Card & { dueAt: Date; reps: number; lapses: number; intervalDays: number }>(db,
    `select c.id, c.deck_id, c.kind, c.front, c.back, c.source_document_id, cs.due_at, cs.reps, cs.lapses, cs.interval_days
     from cards c join card_state cs on cs.card_id=c.id where c.deck_id=$1 order by c.created_at desc limit 500`, [id]);
  return { deck: d, cards };
}

export async function deleteDeck(db: Db, actor: Actor, id: string) {
  await ownDeck(db, actor, id);
  await db.query("update decks set deleted_at=now() where id=$1 and user_id=$2", [id, actor.id]);
}

const cardSchema = z.object({ front: z.string().trim().min(1).max(4000), back: z.string().trim().max(4000).default(""), kind: z.enum(["basic", "cloze"]).default("basic") });

export async function addCard(db: Db, actor: Actor, deckId: string, input: { front: string; back?: string; kind?: string; sourceDocumentId?: string | null }): Promise<string> {
  await ownDeck(db, actor, deckId);
  const p = cardSchema.safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", String(p.error.issues[0]?.path[0] ?? "front"));
  if (p.data.kind === "cloze" && !/\{\{[^}]+\}\}/.test(p.data.front)) throw new ValidationError("cloze_needs_gap", "front");
  if (p.data.kind === "basic" && !p.data.back) throw new ValidationError("invalid_input", "back");
  let src: string | null = null;
  if (input.sourceDocumentId) {
    const d = await q1(db, "select 1 from documents where id=$1 and user_id=$2", [input.sourceDocumentId, actor.id]);
    if (!d) throw new NotFoundError();
    src = input.sourceDocumentId;
  }
  return db.tx(async (t) => {
    const c = await q1<{ id: string }>(t, "insert into cards(deck_id, user_id, kind, front, back, source_document_id) values ($1,$2,$3,$4,$5,$6) returning id", [deckId, actor.id, p.data.kind, p.data.front, p.data.back, src]);
    await t.query("insert into card_state(card_id, user_id) values ($1,$2)", [c!.id, actor.id]);
    return c!.id;
  });
}

export async function deleteCard(db: Db, actor: Actor, cardId: string) {
  if (!isUuid(cardId)) throw new NotFoundError();
  await db.query("delete from cards where id=$1 and user_id=$2", [cardId, actor.id]);
}

/** Importação CSV (frente,verso) com validação linha a linha; devolve erros por linha. */
export async function importCsv(db: Db, actor: Actor, deckId: string, csv: string): Promise<{ imported: number; errors: { line: number; code: string }[] }> {
  await ownDeck(db, actor, deckId);
  if (csv.length > 500_000) throw new ValidationError("too_large", "csv");
  const rows = parseCsv(csv);
  const errors: { line: number; code: string }[] = [];
  let imported = 0;
  if (rows.length > 2000) throw new ValidationError("too_many_rows", "csv");
  for (const [i, r] of rows.entries()) {
    if (i === 0 && /^(front|frente)$/i.test((r[0] ?? "").trim())) continue;
    try { await addCard(db, actor, deckId, { front: r[0] ?? "", back: r[1] ?? "" }); imported++; }
    catch (e) { errors.push({ line: i + 1, code: e instanceof ValidationError ? e.code : "error" }); }
  }
  return { imported, errors };
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === "," || c === ";") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export function exportCsv(cards: { front: string; back: string }[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return ["frente,verso", ...cards.map((c) => `${esc(c.front)},${esc(c.back)}`)].join("\n");
}

/** Cartões vencidos (opcionalmente de um baralho), mais antigos primeiro. */
export async function dueCards(db: Db, actor: Actor, deckId?: string, limit = 50) {
  if (deckId) await ownDeck(db, actor, deckId);
  return q<Card & { intervalDays: number; ease: number; reps: number; lapses: number; dueAt: Date }>(db,
    `select c.id, c.deck_id, c.kind, c.front, c.back, c.source_document_id, cs.interval_days, cs.ease, cs.reps, cs.lapses, cs.due_at
     from card_state cs join cards c on c.id=cs.card_id join decks d on d.id=c.deck_id
     where cs.user_id=$1 and cs.due_at <= now() and d.deleted_at is null and ($2::uuid is null or c.deck_id=$2)
     order by cs.due_at limit $3`, [actor.id, deckId ?? null, limit]);
}

export async function reviewCard(db: Db, actor: Actor, cardId: string, rating: number, now = new Date()) {
  if (!isUuid(cardId) || ![1, 2, 3, 4].includes(rating)) throw new ValidationError("invalid_input", "rating");
  return db.tx(async (t) => {
    const st = await q1<{ intervalDays: number; ease: number; reps: number; lapses: number; dueAt: Date; lastReviewedAt: Date | null }>(t,
      "select interval_days, ease, reps, lapses, due_at, last_reviewed_at from card_state where card_id=$1 and user_id=$2 for update", [cardId, actor.id]);
    if (!st) throw new NotFoundError();
    const prev: CardSchedule = { ...st };
    const next = schedule(prev, rating as Rating, now);
    await t.query("update card_state set due_at=$2, interval_days=$3, ease=$4, reps=$5, lapses=$6, last_reviewed_at=$7 where card_id=$1", [cardId, next.dueAt, next.intervalDays, next.ease, next.reps, next.lapses, now]);
    await t.query("insert into reviews(card_id, user_id, rating, reviewed_at, interval_before, interval_after) values ($1,$2,$3,$4,$5,$6)", [cardId, actor.id, rating, now, prev.intervalDays, next.intervalDays]);
    return next;
  });
}

export async function studyStats(db: Db, actor: Actor) {
  const r = await q1<{ reviews: number; correct: number; due: number; total: number }>(db, `
    select (select count(*)::int from reviews where user_id=$1) as reviews,
           (select count(*)::int from reviews where user_id=$1 and rating>=3) as correct,
           (select count(*)::int from card_state cs join cards c on c.id=cs.card_id join decks d on d.id=c.deck_id where cs.user_id=$1 and cs.due_at<=now() and d.deleted_at is null) as due,
           (select count(*)::int from cards c join decks d on d.id=c.deck_id where c.user_id=$1 and d.deleted_at is null) as total`, [actor.id]);
  const hardest = await q<{ id: string; front: string; lapses: number }>(db, "select c.id, c.front, cs.lapses from card_state cs join cards c on c.id=cs.card_id where cs.user_id=$1 and cs.lapses>0 order by cs.lapses desc limit 5", [actor.id]);
  return { ...r!, accuracy: r!.reviews ? Math.round((r!.correct / r!.reviews) * 100) : null, hardest };
}

// ---------- Sessões de estudo ----------
export async function startStudySession(db: Db, actor: Actor, input: { subjectId?: string | null; goal?: string; plannedMinutes: number }) {
  const p = z.object({ goal: z.string().trim().max(300).default(""), plannedMinutes: z.number().int().min(1).max(480) }).safeParse(input);
  if (!p.success) throw new ValidationError("invalid_input", "plannedMinutes");
  if (input.subjectId) await requireSubject(db, actor, input.subjectId, "view");
  return (await q1<{ id: string }>(db, "insert into study_sessions(user_id, subject_id, goal, planned_minutes) values ($1,$2,$3,$4) returning id", [actor.id, input.subjectId || null, p.data.goal, p.data.plannedMinutes]))!.id;
}
export async function finishStudySession(db: Db, actor: Actor, id: string, actualMinutes: number) {
  if (!isUuid(id)) throw new NotFoundError();
  const m = Math.max(0, Math.min(600, Math.round(actualMinutes)));
  const r = await q1<{ id: string }>(db, "update study_sessions set actual_minutes=$3, completed_at=now() where id=$1 and user_id=$2 and completed_at is null returning id", [id, actor.id, m]);
  if (!r) throw new NotFoundError();
}
export async function studyMinutesByDay(db: Db, actor: Actor, days = 7, tz = "Europe/Lisbon") {
  return q<{ day: string; minutes: number }>(db, `select to_char((completed_at at time zone $3)::date,'YYYY-MM-DD') as day, sum(actual_minutes)::int as minutes
    from study_sessions where user_id=$1 and completed_at > now() - ($2 || ' days')::interval group by 1 order by 1`, [actor.id, String(days), tz]);
}
