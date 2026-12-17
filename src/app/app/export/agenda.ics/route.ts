import { NextResponse } from "next/server";
import { getUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { agenda, toIcs } from "@/server/services/calendar";

export async function GET() {
  const user = await getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const now = Date.now();
  const items = await agenda(await getDb(), actorOf(user), new Date(now - 30 * 86400_000), new Date(now + 365 * 86400_000));
  return new NextResponse(toIcs(items), { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="agenda.ics"', "cache-control": "private, no-store" } });
}
