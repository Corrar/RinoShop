import "server-only";
import { after } from "next/server";
import sharp from "sharp";
import { db } from "@/lib/db";
import { isOwnImage } from "@/lib/images";
import { memoryRateLimit, rateLimit } from "@/lib/rate-limit";
import { askLooks } from "./agent";

/*
 * Lê as fotos novas da vitrine, cada uma uma vez só, depois da resposta da página. Enquanto a foto não foi
 * lida (ou sem a IA) ela conta como limpa: a vitrine só fica na ordem de sempre.
 */

/** fotos por chamada */
export const LOOK_BATCH = 8;
/** fotos por vez; a próxima visita continua */
const TURN_MAX = 24;
const TURN_SEC = 45;
const DAY_MAX = 600;
/** tamanho em que ainda dá para ver se há texto por cima */
const SIDE = 512;

/** null = a foto não existe mais (fica anotado); erro de rede é tentado de novo outra vez */
async function loadPhoto(url: string): Promise<string | null> {
  // só o nosso armazenamento
  if (!url.startsWith("https://") || !isOwnImage(url)) return null;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) return null;
  const small = await sharp(Buffer.from(await res.arrayBuffer())).resize(SIDE, SIDE, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 78 }).toBuffer();
  return small.toString("base64");
}

type Deps = { load: (url: string) => Promise<string | null>; ask: (photos: readonly string[]) => Promise<boolean[] | null> };

/** Quantas fotos ganharam resposta. A vez é uma só para todos os servidores: visitas juntas não repetem a leitura. */
export async function readNewLooks(urls: readonly string[], deps: Deps = { load: loadPhoto, ask: askLooks }): Promise<number> {
  const all = [...new Set(urls)];
  const known = new Set((await db.photoLook.findMany({ where: { url: { in: all } }, select: { url: true } })).map((r) => r.url));
  // sorteadas: uma foto que a IA recuse não prende sempre a mesma leva
  const fresh = all.filter((u) => !known.has(u)).sort(() => Math.random() - 0.5).slice(0, TURN_MAX);
  if (!fresh.length) return 0;
  if (!(await rateLimit("photo-look:turn", 1, TURN_SEC)).ok) return 0;
  if (!(await rateLimit("photo-look:day", DAY_MAX, 86_400, fresh.length)).ok) return 0;

  const batches = Array.from({ length: Math.ceil(fresh.length / LOOK_BATCH) }, (_, i) => fresh.slice(i * LOOK_BATCH, (i + 1) * LOOK_BATCH));
  const read = await Promise.all(
    batches.map(async (batch) => {
      const photos = await Promise.all(batch.map(async (url) => ({ url, data: await deps.load(url).catch(() => undefined) })));
      const good = photos.filter((p): p is { url: string; data: string } => typeof p.data === "string");
      const looks = await deps.ask(good.map((p) => p.data));
      // sem resposta da IA nada é gravado: outra visita tenta de novo
      if (!looks) return 0;
      const broken = photos.filter((p) => p.data === null).map((p) => ({ url: p.url, flyer: null }));
      await db.photoLook.createMany({ data: [...good.map((p, i) => ({ url: p.url, flyer: looks[i] })), ...broken], skipDuplicates: true });
      return good.length;
    }),
  );
  return read.reduce((a, b) => a + b, 0);
}

const enabled = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

/** Depois da resposta da página: lê as fotos que ainda não têm leitura. Nunca derruba nem atrasa a página. */
export function readNewLooksLater(photos: readonly { imageUrl: string | null; seen?: boolean }[]) {
  if (!enabled()) return;
  const urls = photos.flatMap((p) => (p.imageUrl?.startsWith("https://") && p.seen === false ? [p.imageUrl] : []));
  // no mesmo servidor, nem consulta o banco antes da próxima vez
  if (!urls.length || !memoryRateLimit("photo-look:turn", 1, TURN_SEC).ok) return;
  after(() => readNewLooks(urls).then(() => {}, (e) => console.error("[photo-look] leitura", e)));
}
