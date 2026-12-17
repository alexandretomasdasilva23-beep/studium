import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";
/** Verificação de saúde para a plataforma de alojamento: confirma que a base de dados responde. Sem dados sensíveis. */
export async function GET() {
  try { await (await getDb()).query("select 1"); return Response.json({ ok: true }); }
  catch { return Response.json({ ok: false }, { status: 503 }); }
}
