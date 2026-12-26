/** Regras da venda de destaques: quem pode comprar, quantos cabem por dia, quem disputa a mesma vaga e a próxima data livre. */
import type { Prisma } from "@prisma/client";
import { date } from "./format";

const DAY = 86_400_000;
/** Máximo de dias numa compra */
export const AD_MAX_DAYS = 60;

export type AdSpan = { startsAt: Date; endsAt: Date };
export type AdStore = { city: string; state: string; categoryId: string };

/** Por que a loja ainda não pode comprar destaque; null = pode. A tela avisa antes de montar o anúncio e a compra confere de novo */
export function adBlocked(status: string): { title: string; text: string } | null {
  if (status === "ACTIVE") return null;
  if (status === "PENDING") return { title: "Sua loja ainda está em análise", text: "Assim que for aprovada, você pode comprar destaques." };
  if (status === "REJECTED") return { title: "O cadastro da sua loja não foi aprovado", text: "Sem isso não dá para comprar destaques. Fale com o suporte do Vitraa." };
  return { title: "Lojas suspensas não podem comprar destaques", text: "Fale com o suporte do Vitraa." };
}

/** Convite do primeiro destaque: fala do banner da página inicial e mostra o preço dele. Sem o banner à venda, fala dos lugares em geral */
export function firstAdOffer(ads: { type: string; pricePerDay: number }[]): { hero: true; price: number } | { hero: false; price: number | null } {
  const hero = ads.find((a) => a.type === "HOME_HERO");
  if (hero) return { hero: true, price: hero.pricePerDay };
  return { hero: false, price: ads.length ? Math.min(...ads.map((a) => a.pricePerDay)) : null };
}

/** Quantos anúncios o app mostra em cada lugar (a busca mostra todos): vender mais deixaria um pago sem aparecer */
export const AD_SHOWN: Partial<Record<string, number>> = { HOME_HERO: 8, HOME_FEATURED: 8, CATEGORY_TOP: 2 };

/** Vagas à venda em cada cidade (no topo da categoria, em cada categoria da cidade) */
export const adPlaces = (ad: { type: string; maxActive: number }) => Math.min(ad.maxActive, AD_SHOWN[ad.type] ?? ad.maxActive);

/** O topo da categoria só disputa vaga dentro da categoria principal da loja; os outros lugares são da cidade toda */
const byCategory = (type: string) => type === "CATEGORY_TOP";

/**
 * Lojas que disputam a mesma vaga: as que o cliente veria juntas (mesma regra de cidade de cityStoreWhere).
 * Loja excluída não aparece mais e loja de teste nunca aparece: nenhuma das duas segura vaga.
 */
export const adPlaceWhere = (type: string, store: AdStore): Prisma.StoreWhereInput => ({
  deletedAt: null,
  isTest: false,
  city: { equals: store.city, mode: "insensitive" },
  state: store.state,
  ...(byCategory(type) ? { categoryId: store.categoryId } : {}),
});

/** "Rinópolis" ou, no topo da categoria, "Pizzarias em Rinópolis" */
export const adPlaceName = (type: string, store: { city: string; category: { name: string } }) =>
  byCategory(type) ? `${store.category.name} em ${store.city}` : store.city;

/** Lugar mais cheio entre as lojas com anúncio no ar (admin). null = nenhum anúncio */
export function fullestPlace<S extends AdStore>(type: string, stores: S[]): { store: S; used: number } | null {
  const places = new Map<string, { store: S; used: number }>();
  for (const s of stores) {
    const key = `${s.city.toLocaleLowerCase("pt-BR")}|${s.state}|${byCategory(type) ? s.categoryId : ""}`;
    const place = places.get(key);
    if (place) place.used++;
    else places.set(key, { store: s, used: 1 });
  }
  return [...places.values()].sort((a, b) => b.used - a.used)[0] ?? null;
}

/**
 * Vagas livres no momento mais cheio do período [start, end). O número só sobe quando um destaque
 * começa, então basta olhar esses instantes: um que acaba na hora em que o outro começa usa a mesma
 * vaga, a qualquer hora do dia em que o período comece.
 */
export function remainingSlots(spans: AdSpan[], maxActive: number, start: Date, end: Date) {
  const from = start.getTime();
  const until = end.getTime();
  const instants = [from, ...spans.map((p) => p.startsAt.getTime()).filter((t) => t > from && t < until)];
  const peak = Math.max(...instants.map((t) => spans.filter((p) => p.startsAt.getTime() <= t && p.endsAt.getTime() > t).length));
  return Math.max(0, maxActive - peak);
}

/**
 * Primeiro início (a partir de `from`, de dia em dia, até `maxAheadDays` à
 * frente) em que há vaga em todos os `days` dias. null = lotado até o limite.
 */
export function nextFreeStart(spans: AdSpan[], maxActive: number, from: Date, days: number, maxAheadDays: number) {
  for (let i = 0; i <= maxAheadDays; i++) {
    const start = new Date(from.getTime() + i * DAY);
    if (remainingSlots(spans, maxActive, start, new Date(start.getTime() + days * DAY)) > 0) return start;
  }
  return null;
}

/** Dias digitados. Vazio ou "0" é null: a pessoa ainda está digitando. Acima do máximo vale o máximo. */
export function parseDays(text: string): number | null {
  const n = Math.floor(Number(text));
  return n >= 1 ? Math.min(AD_MAX_DAYS, n) : null;
}

/** Para mostrar "até quando": endsAt é a meia-noite depois do último dia */
export const lastDay = (endsAt: Date) => new Date(endsAt.getTime() - 1);

/** Cupom que dá para ligar a um anúncio, com os dias ("2027-01-10") em que ele vale; until null = sem fim */
export type AdCoupon = { id: string; code: string; title: string; from: string; until: string | null };

/** O cupom não vale em algum dia do anúncio: o texto diz qual, para o cliente não chegar com um código recusado */
export function adCouponIssue(coupon: Pick<AdCoupon, "code" | "from" | "until">, first: string, last: string): string | null {
  // o mês curto já vem com ponto ("jan."): sem ele, a frase não termina com dois
  const day = (key: string) => date(`${key}T12:00:00Z`, { day: "2-digit", month: "short" }).replace(/\.$/, "");
  if (coupon.from > first)
    return `O cupom ${coupon.code} só começa em ${day(coupon.from)}, e o anúncio começa em ${day(first)}. Mude a data ou troque o cupom em “Seu anúncio”.`;
  if (coupon.until && coupon.until < last)
    return `O cupom ${coupon.code} vale até ${day(coupon.until)}, e o anúncio vai até ${day(last)}. Escolha menos dias ou troque o cupom em “Seu anúncio”.`;
  return null;
}
