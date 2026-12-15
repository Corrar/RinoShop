import "server-only";
import { isOwnImage } from "@/lib/images";
import { readUpload, sniffImageType } from "@/lib/storage";

/**
 * Fotos da loja (logo, capa e algumas de produto) para o agente olhar. Só imagens enviadas
 * pelo próprio app (nosso Blob ou /api/uploads): lidas aqui e mandadas em base64, assim a
 * API não precisa buscar nada no nosso domínio (que pode pedir verificação de navegador).
 */

export type StoreImage = { label: string; mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; data: string };

const MAX_BYTES = 4 * 1024 * 1024;
const MEDIA = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

async function load(url: string): Promise<Uint8Array | null> {
  if (!isOwnImage(url)) return null;
  if (url.startsWith("/api/uploads/")) {
    const found = await readUpload(url.slice("/api/uploads/".length));
    return found ? new Uint8Array(found.data) : null;
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.byteLength <= MAX_BYTES ? buf : null;
  } catch {
    return null;
  }
}

export async function loadStoreImages(items: { label: string; url: string | null }[], max = 4): Promise<StoreImage[]> {
  const wanted = items.filter((i): i is { label: string; url: string } => Boolean(i.url)).slice(0, max);
  const loaded = await Promise.all(
    wanted.map(async ({ label, url }) => {
      const bytes = await load(url);
      if (!bytes || bytes.byteLength > MAX_BYTES) return null;
      const type = sniffImageType(bytes);
      if (!type || !MEDIA.has(type)) return null;
      return { label, mediaType: type as StoreImage["mediaType"], data: Buffer.from(bytes).toString("base64") };
    }),
  );
  return loaded.filter((i): i is StoreImage => i !== null);
}
