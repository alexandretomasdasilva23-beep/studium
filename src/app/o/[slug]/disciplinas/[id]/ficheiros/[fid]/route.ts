import { NextResponse } from "next/server";
import { getDb } from "@/server/db/client";
import { getUser, actorOf } from "@/server/session";
import { fileForDownload } from "@/server/services/collab";
import { getFile } from "@/server/storage";
import { getOrgBySlug } from "@/server/services/orgs";
import { NotFoundError, ForbiddenError } from "@/server/errors";
import { q1 } from "@/server/db/util";

export async function GET(_: Request, { params }: { params: Promise<{ slug: string; id: string; fid: string }> }) {
  const { slug, id, fid } = await params;
  const user = await getUser(); if (!user) return new NextResponse("Not found", { status: 404 });
  const db = await getDb(); const actor = actorOf(user);
  try {
    const org = await getOrgBySlug(db, actor, slug);
    const f = await fileForDownload(db, actor, fid);
    const own = await q1<{ orgId: string }>(db, "select org_id from subjects where id=$1", [f.subjectId]);
    if (f.subjectId !== id || own?.orgId !== org.id) throw new NotFoundError();
    const bytes = await getFile(f.storageKey);
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": f.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'", "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) return new NextResponse("Not found", { status: 404 });
    throw e;
  }
}
