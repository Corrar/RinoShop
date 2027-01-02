"use server";

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { MAX_PHOTO_URL, PHOTOS_PER_TURN, THUMBS_PER_TURN } from "@/components/painel/link/limits";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { linkThumb, takeLinkPhotos } from "@/lib/link-photos";
import { bringPhoto } from "@/lib/link-read/bring";
import { PORTFOLIO_MAX_ITEMS, PORTFOLIO_MAX_PHOTOS, portfolioInput } from "@/lib/portfolio";
import { lockStore } from "@/lib/product-import-save";
import { revalidatePath } from "@/lib/public-cache";
import { deleteUpload } from "@/lib/storage";

const address = z.string().min(1).max(MAX_PHOTO_URL);
const thumbs = z.array(address).min(1).max(THUMBS_PER_TURN);
const work = z.object({ id: z.string().max(40).nullish(), /** a mesma enquanto as fotos e o nome forem os mesmos: a segunda tentativa acha o que a primeira gravou */ key: z.uuid().optional(), title: z.string().max(200), urls: z.array(address).min(1).max(PHOTOS_PER_TURN) });

/** Miniaturas para escolher, na ordem pedida. Nada fica guardado */
export async function linkThumbs(input: unknown): Promise<{ ok: true; list: (string | null)[] } | { ok: false; message: string }> {
  const { store } = await requireMerchant();
  const urls = thumbs.safeParse(input);
  if (!urls.success) return { ok: false, message: "Não consegui mostrar essas fotos." };
  const no = await takeLinkPhotos(store, "miniaturas", urls.data.length);
  if (no) return { ok: false, message: no };
  return { ok: true, list: await Promise.all(urls.data.map((u) => linkThumb(u).catch(() => null))) };
}

/** O trabalho que a primeira tentativa já gravou com esta chave, nesta loja */
async function savedWork(tx: Pick<Prisma.TransactionClient, "portfolioItem">, storeId: string, key: string): Promise<WorkResult | null> {
  const made = await tx.portfolioItem.findUnique({ where: { id: key }, select: { storeId: true, images: true } });
  // a chave nasce no aparelho: a de outra loja não diz nada dela
  if (made && made.storeId !== storeId) return { ok: false, message: "Não deu para salvar. Tente de novo." };
  return made && { ok: true, id: key, photos: Array.isArray(made.images) ? made.images.length : 0 };
}

export type WorkResult = { ok: true; /** null = nenhuma foto abriu, e o trabalho ainda não existe */ id: string | null; /** fotos que entraram agora */ photos: number } | { ok: false; message: string };

/**
 * Um trabalho com as fotos da página, uma parte por chamada: a primeira cria a galeria, e as outras (com o `id`) entram
 * nela. Sempre galeria, que serve também para a loja de saúde. Foto trazida e não usada é apagada.
 */
export async function saveLinkWork(input: unknown): Promise<WorkResult> {
  const { store } = await requireMerchant();
  const sent = work.safeParse(input);
  if (!sent.success) return { ok: false, message: "Não consegui salvar. Marque as fotos de novo." };
  const { id, key, urls } = sent.data;
  const title = portfolioInput.shape.title.safeParse(sent.data.title);
  if (!id && !title.success) return { ok: false, message: title.error.issues[0].message };
  const again = !id && key ? await savedWork(db, store.id, key) : null;
  if (again) return again;
  const no = await takeLinkPhotos(store, "fotos", urls.length);
  if (no) return { ok: false, message: no };

  const brought = (await Promise.all(urls.map((u) => bringPhoto(u).catch(() => null)))).filter((u) => u != null);
  if (!brought.length) return { ok: true, id: id ?? null, photos: 0 };
  let used: string[] = [];
  try {
    const r = await db.$transaction(async (tx): Promise<WorkResult> => {
      await lockStore(tx, store.id);
      if (id) {
        const now = await tx.portfolioItem.findFirst({ where: { id, storeId: store.id, kind: "GALLERY" }, select: { images: true } });
        if (!now) return { ok: false, message: "Esse trabalho não existe mais." };
        const old = Array.isArray(now.images) ? now.images.filter((u): u is string => typeof u === "string") : [];
        used = brought.slice(0, Math.max(0, PORTFOLIO_MAX_PHOTOS - old.length));
        await tx.portfolioItem.updateMany({ where: { id, storeId: store.id }, data: { images: [...old, ...used] } });
        return { ok: true, id, photos: used.length };
      }
      const twin = key ? await savedWork(tx, store.id, key) : null;
      if (twin) return twin;
      if ((await tx.portfolioItem.count({ where: { storeId: store.id } })) >= PORTFOLIO_MAX_ITEMS) return { ok: false, message: `Você chegou ao limite de ${PORTFOLIO_MAX_ITEMS} trabalhos.` };
      const last = await tx.portfolioItem.aggregate({ where: { storeId: store.id }, _max: { sortOrder: true } });
      used = brought;
      const made = await tx.portfolioItem.create({ data: { ...(key && { id: key }), storeId: store.id, kind: "GALLERY", title: title.data!, images: used, sortOrder: (last._max.sortOrder ?? -1) + 1 }, select: { id: true } });
      return { ok: true, id: made.id, photos: used.length };
    });
    if (r.ok) {
      revalidatePath("/painel/trabalhos");
      revalidatePath(`/loja/${store.slug}`);
    }
    return r;
  } catch (e) {
    used = [];
    throw e;
  } finally {
    await Promise.all(brought.filter((u) => !used.includes(u)).map((u) => deleteUpload(u)));
  }
}
