import "server-only";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

/**
 * Armazenamento de ficheiros atrás de uma interface simples.
 *  - Com S3_BUCKET: armazenamento de objetos compatível com S3 (AWS S3, Cloudflare R2, Supabase Storage, Backblaze B2…).
 *    Variáveis: S3_BUCKET, S3_REGION (ou "auto"), S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_ENDPOINT (opcional).
 *    O bucket deve ser PRIVADO: os ficheiros só saem por rotas que validam a autorização.
 *  - Sem S3_BUCKET: disco local (desenvolvimento). Em produção é recusado, salvo ALLOW_LOCAL_FILES=true.
 */
const KEY_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
const s3Enabled = () => !!process.env.S3_BUCKET;
const root = () => path.resolve(process.env.FILES_DIR || path.join(process.cwd(), ".data", "files"));

let client: Promise<{ s3: import("@aws-sdk/client-s3").S3Client; mod: typeof import("@aws-sdk/client-s3") }> | undefined;
function s3() {
  client ??= (async () => {
    const mod = await import("@aws-sdk/client-s3");
    const endpoint = process.env.S3_ENDPOINT || undefined;
    return { mod, s3: new mod.S3Client({ region: process.env.S3_REGION || "auto", endpoint, forcePathStyle: !!endpoint, credentials: process.env.S3_ACCESS_KEY_ID ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" } : undefined }) };
  })();
  return client;
}
function guardLocal() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_FILES !== "true") throw new Error("Armazenamento de ficheiros não configurado (define S3_BUCKET).");
}

export async function putFile(orgId: string, bytes: Uint8Array): Promise<{ key: string; sha256: string }> {
  const key = `${orgId}/${randomUUID()}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (s3Enabled()) {
    const { s3: c, mod } = await s3();
    await c.send(new mod.PutObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key, Body: bytes, ContentType: "application/octet-stream", ServerSideEncryption: undefined }));
    return { key, sha256 };
  }
  guardLocal();
  const full = path.join(root(), key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes, { flag: "wx" });
  return { key, sha256 };
}
export async function getFile(key: string): Promise<Buffer> {
  if (!KEY_RE.test(key)) throw new Error("bad key"); // nunca compor caminhos arbitrários
  if (s3Enabled()) {
    const { s3: c, mod } = await s3();
    const r = await c.send(new mod.GetObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  guardLocal();
  return readFile(path.join(root(), key));
}
export async function removeFile(key: string): Promise<void> {
  if (!KEY_RE.test(key)) return;
  if (s3Enabled()) {
    const { s3: c, mod } = await s3();
    await c.send(new mod.DeleteObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key }));
    return;
  }
  await rm(path.join(root(), key), { force: true });
}
