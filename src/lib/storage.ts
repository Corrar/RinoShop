import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { del, put } from "@vercel/blob";
import sharp from "sharp";
import { db } from "./db";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_TEXT } from "./upload-limits";

// Arquivos enviados (logos, capas, produtos, banners):
// - com BLOB_READ_WRITE_TOKEN (Vercel Blob ligado ao projeto) → Vercel Blob, URL pública;
// - em produção sem Blob (Render etc.) → tabela Upload no Postgres;
// - em desenvolvimento → disco em storage/uploads.
// Os dois últimos são servidos por /api/uploads/[file]. UPLOAD_STORAGE=db|disk força um deles.
function driver(): "blob" | "db" | "disk" {
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  const forced = process.env.UPLOAD_STORAGE;
  if (forced === "db" || forced === "disk") return forced;
  return process.env.NODE_ENV === "production" ? "db" : "disk";
}
export const UPLOAD_DIR = path.join(process.cwd(), "storage", "uploads");
export const ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

export class UploadError extends Error {}

/** lado maior das fotos guardadas (capa em tela cheia no desktop ainda fica nítida) */
export const MAX_IMAGE_SIDE = 1600;
/** pontos que uma imagem pode ter ao abrir (num GIF, a soma dos quadros): arquivo pequeno não vira gigabytes na memória */
const MAX_PIXELS = 50_000_000;

/**
 * Reduz e converte a foto para WebP antes de guardar: foto de celular de 4 MB vira
 * ~150 KB, e os metadados (EXIF com localização GPS do aparelho) são descartados.
 * GIF é regravado e continua animado. Se a imagem não abrir, recusa o envio.
 */
async function optimizeImage(bytes: Uint8Array, type: string): Promise<{ bytes: Uint8Array; type: string }> {
  if (type === "image/gif") {
    // GIF é regravado quadro a quadro (continua animado): o que vier escondido depois da imagem fica para trás
    try {
      // só lê o cabeçalho: a animação comprida é um arquivo bom, e "tente outra foto" não diz o que mudar
      const m = await sharp(bytes, { animated: true, limitInputPixels: false }).metadata();
      if (m.width * (m.pageHeight ?? m.height) * (m.pages ?? 1) > MAX_PIXELS)
        throw new UploadError("Esta animação é longa demais. Use um GIF mais curto ou menor, ou envie uma foto.");
      const out = await sharp(bytes, { animated: true, limitInputPixels: MAX_PIXELS })
        .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: "inside", withoutEnlargement: true })
        .gif()
        .toBuffer();
      return { bytes: new Uint8Array(out), type };
    } catch (e) {
      if (e instanceof UploadError) throw e;
      throw new UploadError("Não conseguimos abrir esta imagem. Tente outra foto.");
    }
  }
  try {
    const out = await sharp(bytes, { limitInputPixels: MAX_PIXELS })
      .rotate() // aplica a orientação do EXIF antes de descartá-lo
      .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    return { bytes: new Uint8Array(out), type: "image/webp" };
  } catch {
    throw new UploadError("Não conseguimos abrir esta imagem. Tente outra foto.");
  }
}

/** Descobre o formato real pelos primeiros bytes (não confia na extensão nem no tipo do navegador). */
export function sniffImageType(b: Uint8Array): string | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  )
    return "image/webp";
  return null;
}

export async function saveUpload(file: File): Promise<string> {
  if (file.size === 0) throw new UploadError("O arquivo está vazio.");
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError(`Imagem muito grande (máx. ${MAX_UPLOAD_TEXT}).`);
  return saveImageBytes(new Uint8Array(await file.arrayBuffer()));
}

/**
 * Confere e otimiza uma imagem sem guardar: tudo que saveUpload e saveImageBytes guardam é público,
 * então foto privada (pedido de orçamento) usa só esta parte e fica na tabela dela.
 */
export async function prepareImage(raw: Uint8Array): Promise<{ bytes: Uint8Array; type: string }> {
  if (raw.length === 0) throw new UploadError("O arquivo está vazio.");
  if (raw.length > MAX_UPLOAD_BYTES) throw new UploadError(`Imagem muito grande (máx. ${MAX_UPLOAD_TEXT}).`);
  const sniffed = sniffImageType(raw);
  if (!sniffed || !ALLOWED_TYPES[sniffed]) throw new UploadError("Formato não suportado. Use PNG, JPG, WEBP ou GIF.");
  return optimizeImage(raw, sniffed);
}

/** Guarda uma imagem já baixada (ex.: foto de post do Instagram), com a mesma conferência e otimização do envio */
export async function saveImageBytes(raw: Uint8Array): Promise<string> {
  const { bytes, type } = await prepareImage(raw);
  const ext = ALLOWED_TYPES[type];
  const name = `${randomUUID()}.${ext}`;
  const mode = driver();
  if (mode === "db") {
    await db.upload.create({ data: { id: name, type, size: bytes.length, data: Buffer.from(bytes) } });
    return `/api/uploads/${name}`;
  }
  if (mode === "blob") {
    const blob = await put(`uploads/${name}`, Buffer.from(bytes), {
      access: "public",
      contentType: type,
      addRandomSuffix: false,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
    });
    return blob.url;
  }
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, name), bytes);
  return `/api/uploads/${name}`;
}

/** Apaga um arquivo enviado (foto recusada, trocada ou de conta excluída). Falha não atrapalha quem chamou. */
export async function deleteUpload(url: string): Promise<void> {
  try {
    const local = /^\/api\/uploads\/([a-f0-9-]{36}\.(?:png|jpg|webp|gif))$/.exec(url)?.[1];
    if (!local) {
      if (driver() === "blob") await del(url);
    } else if (driver() === "disk") await unlink(path.join(UPLOAD_DIR, local));
    else await db.upload.deleteMany({ where: { id: local } });
  } catch (e) {
    console.error("[storage] arquivo não apagado", e instanceof Error ? e.message : e);
  }
}

export async function readUpload(name: string) {
  if (!/^[a-f0-9-]{36}\.(png|jpg|webp|gif)$/.test(name)) return null;
  if (driver() !== "disk") {
    const row = await db.upload.findUnique({ where: { id: name }, select: { data: true, type: true } }).catch(() => null);
    if (row) return { data: Buffer.from(row.data), type: row.type };
  }
  try {
    const data = await readFile(path.join(UPLOAD_DIR, name));
    const ext = name.split(".").pop()!;
    const type = Object.entries(ALLOWED_TYPES).find(([, e]) => e === ext)?.[0] ?? "application/octet-stream";
    return { data, type };
  } catch {
    return null;
  }
}
