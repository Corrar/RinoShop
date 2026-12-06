"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { visibleStoreWhere } from "@/lib/billing";
import { trackEvent } from "@/lib/analytics";
import { parseSource } from "@/lib/queries/public";

async function findVisibleStore(storeId: string) {
  const visible = await visibleStoreWhere();
  return db.store.findFirst({ where: { AND: [visible, { id: storeId }] }, select: { id: true, slug: true, ownerId: true } });
}

export type FavoriteResult = { ok: boolean; favorited?: boolean; needLogin?: boolean; message?: string };

export async function toggleFavorite(storeId: string, source?: string): Promise<FavoriteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, needLogin: true };
  if (typeof storeId !== "string" || storeId.length > 40) return { ok: false, message: "Loja inválida." };
  const store = await findVisibleStore(storeId);
  if (!store) return { ok: false, message: "Loja não encontrada." };

  const key = { userId_storeId: { userId: user.id, storeId } };
  const existing = await db.favorite.findUnique({ where: key });
  if (existing) {
    await db.favorite.delete({ where: key });
  } else {
    await db.favorite.create({ data: { userId: user.id, storeId } });
    await trackEvent(storeId, "FAVORITE", parseSource(source));
  }
  revalidatePath("/favoritos");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, favorited: !existing };
}

export type ReviewState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;

const reviewSchema = z.object({
  storeId: z.string().min(8).max(40),
  rating: z.coerce.number().int().min(1, "Escolha de 1 a 5 estrelas").max(5, "Escolha de 1 a 5 estrelas"),
  comment: z.string().trim().max(600, "Máximo de 600 caracteres").default(""),
});

export async function submitReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Entre na sua conta para avaliar." };

  const parsed = reviewSchema.safeParse({
    storeId: formData.get("storeId"),
    rating: formData.get("rating") ?? 0,
    comment: formData.get("comment") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, message: "Confira a avaliação.", errors: z.flattenError(parsed.error).fieldErrors };
  }
  const { storeId, rating, comment } = parsed.data;
  const store = await findVisibleStore(storeId);
  if (!store) return { ok: false, message: "Loja não encontrada." };
  if (store.ownerId === user.id) return { ok: false, message: "Você não pode avaliar a sua própria loja." };

  await db.$transaction(async (tx) => {
    await tx.review.upsert({
      where: { storeId_userId: { storeId, userId: user.id } },
      create: { storeId, userId: user.id, rating, comment },
      update: { rating, comment, createdAt: new Date() },
    });
    const agg = await tx.review.aggregate({ where: { storeId }, _avg: { rating: true }, _count: { _all: true } });
    await tx.store.update({
      where: { id: storeId },
      data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count._all },
    });
  });

  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, message: "Avaliação publicada. Obrigado por ajudar a cidade!" };
}
