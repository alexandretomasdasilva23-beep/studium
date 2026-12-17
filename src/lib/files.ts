import { ValidationError } from "@/server/errors";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
// Lista de permissão: nada de HTML/SVG/JS/executáveis (evita XSS armazenado e malware óbvio).
export const ALLOWED: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  txt: "text/plain", md: "text/plain", csv: "text/csv",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odt: "application/vnd.oasis.opendocument.text", zip: "application/zip",
};
const MAGIC: Record<string, number[]> = { pdf: [0x25, 0x50, 0x44, 0x46], png: [0x89, 0x50, 0x4e, 0x47], jpg: [0xff, 0xd8, 0xff], jpeg: [0xff, 0xd8, 0xff], gif: [0x47, 0x49, 0x46], zip: [0x50, 0x4b], docx: [0x50, 0x4b], pptx: [0x50, 0x4b], xlsx: [0x50, 0x4b] };

export function safeName(name: string): string {
  const base = name.replace(/[\\/]/g, "_").replace(/[\u0000-\u001f"<>|:*?]/g, "").trim().slice(-120);
  return base || "ficheiro";
}
export function validateUpload(name: string, bytes: Uint8Array): { ext: string; mime: string } {
  if (bytes.length === 0) throw new ValidationError("file_empty", "file");
  if (bytes.length > MAX_FILE_BYTES) throw new ValidationError("file_too_large", "file");
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  const mime = ALLOWED[ext];
  if (!mime) throw new ValidationError("file_type", "file");
  const magic = MAGIC[ext];
  if (magic && !magic.every((b, i) => bytes[i] === b)) throw new ValidationError("file_type", "file"); // conteúdo não corresponde à extensão
  return { ext, mime };
}
