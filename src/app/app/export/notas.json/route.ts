import { NextResponse } from "next/server";
import { getUser } from "@/server/session";
import { getDb } from "@/server/db/client";
import { q } from "@/server/db/util";

/** Exportação dos dados pessoais do utilizador (direito de portabilidade): notas e cartões. */
export async function GET() {
  const user = await getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const db = await getDb();
  const notes = await q(db, "select id, title, content, tags, created_at, updated_at from documents where user_id=$1 and deleted_at is null order by created_at", [user.id]);
  const cards = await q(db, "select c.front, c.back, c.kind, d.title as deck from cards c join decks d on d.id=c.deck_id where c.user_id=$1 and d.deleted_at is null order by d.title, c.created_at", [user.id]);
  return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), notes, cards }, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": 'attachment; filename="studium-dados.json"', "cache-control": "private, no-store" } });
}
