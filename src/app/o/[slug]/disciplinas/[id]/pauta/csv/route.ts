import { NextResponse } from "next/server";
import { getUser, actorOf } from "@/server/session";
import { getDb } from "@/server/db/client";
import { gradebook, gradebookCsv } from "@/server/services/gradebook";
import { ForbiddenError, NotFoundError } from "@/server/errors";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const user = await getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;
  try {
    const csv = gradebookCsv(await gradebook(await getDb(), actorOf(user), id, new URL(req.url).searchParams.get("p")));
    return new NextResponse("\ufeff" + csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="pauta.csv"', "cache-control": "private, no-store" } });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) return new NextResponse("Not found", { status: 404 });
    throw e;
  }
}
