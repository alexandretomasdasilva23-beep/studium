import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

/** Armazenamento de ficheiros atrás de uma interface simples (disco local em dev; trocar por S3 compatível em produção). */
const root = () => path.resolve(process.env.FILES_DIR || path.join(process.cwd(), ".data", "files"));
export async function putFile(orgId: string, bytes: Uint8Array): Promise<{ key: string; sha256: string }> {
  const key = `${orgId}/${randomUUID()}`;
  const full = path.join(root(), key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes, { flag: "wx" });
  return { key, sha256: createHash("sha256").update(bytes).digest("hex") };
}
export async function getFile(key: string): Promise<Buffer> {
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(key)) throw new Error("bad key"); // nunca compor caminhos arbitrários
  return readFile(path.join(root(), key));
}
export async function removeFile(key: string): Promise<void> {
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(key)) return;
  const { rm } = await import("node:fs/promises");
  await rm(path.join(root(), key), { force: true });
}
