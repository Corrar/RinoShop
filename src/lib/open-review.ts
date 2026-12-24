import { storeKindOf } from "./verticals";

/**
 * Avaliação sem pedido em loja de serviço (barbearia, salão, oficina...): quase todo atendimento é
 * combinado fora do app, então esperar um pedido deixaria a loja sem nota para sempre.
 * Fica em `visitKey` com este prefixo, para não passar por quem leu o QR code do balcão.
 */
const PREFIX = "livre:";

export const openReviewKey = (storeId: string, userId: string) => `${PREFIX}${storeId}:${userId}`;

/** início das chaves, para as consultas que contam só o QR code */
export const OPEN_REVIEW_PREFIX = PREFIX;

/** a avaliação veio mesmo do QR code do balcão? */
export const cameFromCounterQr = (visitKey: string | null) => Boolean(visitKey) && !visitKey!.startsWith(PREFIX);

/** loja em que qualquer cliente com conta avalia, sem pedido */
export const acceptsOpenReviews = (s: { offersServices: boolean; category: { slug: string } | null }) =>
  storeKindOf({ categorySlug: s.category?.slug, offersServices: s.offersServices }) === "service";
