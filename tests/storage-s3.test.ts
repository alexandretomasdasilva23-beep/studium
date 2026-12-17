import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";

describe("armazenamento S3 (servidor falso)", () => {
  const objs = new Map<string, Buffer>(); let srv: http.Server; let port = 0;
  beforeAll(async () => {
    srv = http.createServer((req, res) => {
      const chunks: Buffer[] = []; req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const key = decodeURIComponent((req.url ?? "").split("?")[0] ?? "");
        if (req.method === "PUT") { objs.set(key, Buffer.concat(chunks)); res.writeHead(200, { ETag: '"x"' }).end(); }
        else if (req.method === "GET") { const b = objs.get(key); if (!b) return void res.writeHead(404).end(); res.writeHead(200, { "content-length": b.length }).end(b); }
        else if (req.method === "DELETE") { objs.delete(key); res.writeHead(204).end(); }
        else res.writeHead(405).end();
      });
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); port = (srv.address() as { port: number }).port;
    Object.assign(process.env, { S3_BUCKET: "bkt", S3_ENDPOINT: `http://127.0.0.1:${port}`, S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s", S3_REGION: "auto" });
  });
  afterAll(() => { srv.close(); delete process.env.S3_BUCKET; delete process.env.S3_ENDPOINT; });
  it("grava, lê e apaga; rejeita chaves inválidas", async () => {
    const { putFile, getFile, removeFile } = await import("@/server/storage");
    const org = "11111111-1111-1111-1111-111111111111";
    const { key, sha256 } = await putFile(org, Buffer.from("olá"));
    expect(sha256).toHaveLength(64); expect(objs.has(`/bkt/${key}`)).toBe(true);
    expect((await getFile(key)).toString()).toBe("olá");
    await expect(getFile("../../etc/passwd")).rejects.toThrow();
    await removeFile(key); expect(objs.size).toBe(0);
  });
});
