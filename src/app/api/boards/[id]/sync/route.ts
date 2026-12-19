import { NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { getDb } from "@/server/db/client";
import { getUser, actorOf } from "@/server/session";
import { syncBoard, saveView } from "@/server/services/boards";
import { ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "@/server/errors";
import { LIMITS } from "@/lib/board/types";
import { appUrl } from "@/server/services/security";

export const dynamic = "force-dynamic";

/** Pedidos que alteram dados só são aceites do próprio site (defesa CSRF adicional ao SameSite do cookie). */
async function sameOrigin(): Promise<boolean> {
  const h = await headers(); const origin = h.get("origin"); const host = h.get("host");
  if (!origin) return false; // fetch POST do browser envia sempre Origin
  try { const u = new URL(origin); return u.host === host || u.origin === new URL(appUrl()).origin; } catch { return false; }
}
const fail = (status: number, code: string) => NextResponse.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  void (await cookies());
  if (!(await sameOrigin())) return fail(403, "origin");
  const user = await getUser(); if (!user) return fail(401, "auth");
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > LIMITS.bodyBytes) return fail(413, "too_large");
  const text = await req.text(); if (text.length > LIMITS.bodyBytes) return fail(413, "too_large");
  let body: { view?: unknown } & Record<string, unknown>; try { body = JSON.parse(text); } catch { return fail(400, "invalid"); }
  const { id } = await ctx.params, db = await getDb(), actor = actorOf(user);
  try {
    const out = await syncBoard(db, actor, id, body);
    if (body.view) await saveView(db, actor, id, body.view as { x: number; y: number; k: number });
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof NotFoundError) return fail(404, "not_found");
    if (e instanceof ForbiddenError) return fail(403, "forbidden");
    if (e instanceof ValidationError) return fail(400, "invalid");
    if (e instanceof RateLimitError) return fail(429, "rate_limited");
    console.error("[board.sync]", e instanceof Error ? e.message : "erro"); return fail(500, "server");
  }
}
