import { NextResponse } from "next/server";
import { getUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { getDeck, exportCsv } from "@/server/services/study";
import { NotFoundError } from "@/server/errors";

export async function GET(_: Request, { params }: { params: Promise<{ deckId: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { deckId } = await params;
  try {
    const { deck, cards } = await getDeck(await getDb(), actorOf(user), deckId);
    // Neutraliza injeção de fórmulas ao abrir em folhas de cálculo.
    const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);
    const csv = exportCsv(cards.map((c) => ({ front: safe(c.front), back: safe(c.back) })));
    return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="baralho.csv"`, "cache-control": "private, no-store" } });
    void deck;
  } catch (e) {
    if (e instanceof NotFoundError) return new NextResponse("Not found", { status: 404 });
    throw e;
  }
}
