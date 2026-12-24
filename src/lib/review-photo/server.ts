import "server-only";
import { db } from "@/lib/db";
import { notifyAdmins } from "@/lib/push";
import { rateLimit } from "@/lib/rate-limit";
import { deleteUpload } from "@/lib/storage";
import { photoLooksFine, reviewPhotoAi } from "./agent";

/** teto de gasto com a IA; acabou o dia, a foto espera a equipe */
const AI_PER_DAY = 200;

/**
 * Foto recém-enviada: a IA libera as tranquilas e o resto avisa a equipe (Admin › Denúncias).
 * Até lá só quem enviou vê a foto. Só mexe se a foto ainda for a mesma.
 */
export async function reviewPhotoCheck(reviewId: string, photoUrl: string, raw: Uint8Array, looksFine: (raw: Uint8Array, beauty: boolean) => Promise<boolean> = askAi): Promise<"OK" | "PENDING"> {
  const shop = await db.review.findUnique({ where: { id: reviewId }, select: { store: { select: { offersServices: true, serviceKind: true, category: { select: { slug: true } } } } } });
  if (await looksFine(raw, Boolean(shop && isBeauty(shop.store)))) {
    const { count } = await db.review.updateMany({ where: { id: reviewId, photoUrl, photoStatus: "PENDING" }, data: { photoStatus: "OK" } });
    if (count) return "OK";
  }
  const row = await db.review.findFirst({ where: { id: reviewId, photoUrl, photoStatus: "PENDING" }, select: { store: { select: { name: true } } } });
  if (row)
    await notifyAdmins(
      { title: "Foto de avaliação para conferir", body: `Um cliente enviou uma foto na avaliação de ${row.store.name}. Ela só aparece depois do seu OK.`, url: "/admin/denuncias", tag: "review-photo" },
      "Aviso automático das fotos de avaliação do Vitraa.",
    );
  return "PENDING";
}

/** barbearia ou salão, pela categoria ou pelo ramo que a loja escolheu */
const isBeauty = (s: { offersServices: boolean; serviceKind: string | null; category: { slug: string } | null }) =>
  s.category?.slug === "beleza" || (s.offersServices && s.serviceKind === "beauty");

async function askAi(raw: Uint8Array, beauty: boolean) {
  return reviewPhotoAi() && (await rateLimit("review-photo:day", AI_PER_DAY, 24 * 60 * 60)).ok && (await photoLooksFine(raw, beauty));
}

/** Fila do admin: fotos esperando alguém olhar (a avaliação em si já está no ar) */
export const listPendingPhotos = () =>
  db.review.findMany({
    where: { photoStatus: "PENDING", photoUrl: { not: null }, hiddenAt: null },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, rating: true, comment: true, photoUrl: true, createdAt: true, user: { select: { name: true } }, store: { select: { id: true, name: true } } },
  });

/**
 * Decisão da equipe sobre a foto que ela viu na tela (`photoUrl`): se o cliente trocou depois,
 * nada acontece. Só publica a que ainda espera; tirar vale também para a que a IA já liberou.
 * Recusada: sai da avaliação e o arquivo é apagado; a nota e o texto ficam.
 */
export async function decideReviewPhoto(reviewId: string, photoUrl: string, publish: boolean): Promise<{ slug: string } | null> {
  const r = await db.review.findFirst({ where: { id: reviewId, photoUrl }, select: { store: { select: { slug: true } } } });
  if (!r) return null;
  const { count } = await db.review.updateMany({
    where: { id: reviewId, photoUrl, ...(publish ? { photoStatus: "PENDING" } : {}) },
    data: publish ? { photoStatus: "OK" } : { photoUrl: null, photoStatus: null },
  });
  if (!count) return null;
  if (!publish) await deleteUpload(photoUrl);
  return { slug: r.store.slug };
}
