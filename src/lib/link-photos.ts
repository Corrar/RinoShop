import "server-only";
import sharp from "sharp";
import { PHOTOS_PER_HOUR, THUMBS_PER_HOUR } from "@/components/painel/link/limits";
import { storeCanUseAi } from "@/lib/ai-budget-server";
import { fetchPublic } from "@/lib/link-read/fetch";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";
import { sniffImageType } from "@/lib/storage";
import { MAX_UPLOAD_BYTES, PENDING_UPLOADS, PENDING_UPLOADS_S, PENDING_UPLOADS_TEXT, pendingUploadsKey } from "@/lib/upload-limits";

const HOUR: Record<"fotos" | "miniaturas", number> = { fotos: PHOTOS_PER_HOUR, miniaturas: THUMBS_PER_HOUR };

/** Gasta `n` da cota da loja nesta hora; devolve o que dizer quando não pode */
export async function takeLinkPhotos(store: { id: string; status: string }, what: keyof typeof HOUR, n: number): Promise<string | null> {
  if (!productPhotoEnabled() || !storeCanUseAi(store.status)) return "Não dá para trazer fotos agora.";
  const { ok } = await rateLimit(`link-${what}:${store.id}`, HOUR[what], 3600, n);
  if (!ok) return "Muitas fotos nesta hora. Continue mais tarde.";
  // em análise vale o mesmo teto do envio comum (api/upload). Miniatura não é guardada
  if (what === "fotos" && store.status === "PENDING" && !(await rateLimit(pendingUploadsKey(store.id), PENDING_UPLOADS, PENDING_UPLOADS_S, n)).ok) {
    // a parte que não coube não gasta a vez de uma foto só
    await giveBackRateLimit(pendingUploadsKey(store.id), n);
    return PENDING_UPLOADS_TEXT;
  }
  return null;
}

const SIDE = 300;
/** ícone e risquinho do site não são foto de trabalho */
const TOO_SMALL = 120;
/**
 * Miniatura de uma foto de fora, para a pessoa escolher: a página não pode mostrar imagem de outro site, e guardar
 * todas encheria o armazenamento de fotos que ninguém marcou. null = não abriu, ou não é foto.
 */
export async function linkThumb(url: string): Promise<string | null> {
  const got = await fetchPublic(url, { accept: "image/webp,image/jpeg,image/png,image/gif;q=0.8", max: MAX_UPLOAD_BYTES, signal: AbortSignal.timeout(10_000) });
  if ("code" in got || !sniffImageType(got.bytes)) return null;
  try {
    const image = sharp(got.bytes, { limitInputPixels: 50_000_000 });
    const { width = 0, height = 0 } = await image.metadata();
    if (Math.min(width, height) < TOO_SMALL) return null;
    const small = await image.rotate().resize({ width: SIDE, height: SIDE, fit: "cover" }).webp({ quality: 62 }).toBuffer();
    return `data:image/webp;base64,${small.toString("base64")}`;
  } catch {
    return null;
  }
}
