"use server";

import { z } from "zod";
import { MAX_PHOTO_URL, PHOTOS_PER_TURN } from "@/components/painel/link/limits";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { takeLinkPhotos } from "@/lib/link-photos";
import { bringPhoto } from "@/lib/link-read/bring";
import { nameIndex } from "@/lib/product-photo/names";
import { revalidatePath } from "@/lib/public-cache";
import { deleteUpload } from "@/lib/storage";

const photoRows = z.array(z.object({ name: z.string().max(200), section: z.string().max(200), url: z.string().min(1).max(MAX_PHOTO_URL) })).min(1).max(PHOTOS_PER_TURN);
export type BringResult = { ok: true; /** fotos que entraram */ brought: number; /** não abriram no site */ missed: number } | { ok: false; message: string };

/**
 * Traz da página as fotos de alguns itens já gravados, uma parte por chamada. Só entra em item da própria loja e que
 * ainda não tem foto: a que a pessoa colocou nesse meio tempo fica.
 */
export async function bringProductPhotos(input: unknown): Promise<BringResult> {
  const { store } = await requireMerchant();
  const rows = photoRows.safeParse(input);
  if (!rows.success) return { ok: false, message: "Não consegui trazer essas fotos." };
  const products = await db.product.findMany({ where: { storeId: store.id }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true, section: true, imageUrl: true } });
  // a mesma regra que gravou a lista diz em qual produto cada linha entrou
  const index = nameIndex(products);
  const wanted = new Map<string, string>();
  for (const r of rows.data) {
    const p = index.place(r).match;
    if (p && !p.imageUrl && !wanted.has(p.id)) wanted.set(p.id, r.url);
  }
  if (!wanted.size) return { ok: true, brought: 0, missed: 0 };
  const no = await takeLinkPhotos(store, "fotos", wanted.size);
  if (no) return { ok: false, message: no };

  const done = await Promise.all([...wanted].map(([id, url]) => bringOne(store.id, id, url)));
  const brought = done.filter((d) => d === "in").length;
  if (brought) {
    revalidatePath("/painel/produtos");
    revalidatePath(`/loja/${store.slug}`);
  }
  return { ok: true, brought, missed: done.filter((d) => d === "missed").length };
}

async function bringOne(storeId: string, id: string, from: string): Promise<"in" | "missed" | "had"> {
  const url = await bringPhoto(from).catch(() => null);
  if (!url) return "missed";
  // sem foto ainda? confere de novo na hora de gravar
  const saved = await db.product.updateMany({ where: { id, storeId, OR: [{ imageUrl: null }, { imageUrl: "" }] }, data: { imageUrl: url } }).catch(async (e) => {
    await deleteUpload(url);
    throw e;
  });
  if (saved.count) return "in";
  await deleteUpload(url);
  return "had";
}
