import { NextResponse } from "next/server";
import { getDb } from "@/server/db/client";
import { getUser, actorOf } from "@/server/session";
import { submissionFileForDownload, getAssignment } from "@/server/services/assignments";
import { getFile } from "@/server/storage";
import { NotFoundError, ForbiddenError } from "@/server/errors";

export async function GET(_: Request, { params }: { params: Promise<{ slug: string; id: string; aid: string; fid: string }> }) {
  const { id, aid, fid } = await params;
  const user = await getUser(); if (!user) return new NextResponse("Not found", { status: 404 });
  const db = await getDb(); const actor = actorOf(user);
  try {
    const { assignment } = await getAssignment(db, actor, aid);
    if (assignment.subjectId !== id) throw new NotFoundError();
    const f = await submissionFileForDownload(db, actor, fid);
    const bytes = await getFile(f.storageKey);
    return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": f.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'", "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) return new NextResponse("Not found", { status: 404 });
    throw e;
  }
}
