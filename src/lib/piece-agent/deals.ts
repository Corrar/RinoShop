import "server-only";
import { db } from "@/lib/db";
import { dealLive, dealWorks, inDeal, inGift, nextDealDay, parseDeal } from "@/lib/deal";
import { storeZone } from "@/lib/store-zone";

/**
 * Quais peças da loja já têm desconto de uma promoção do dia: baixar o preço delas somaria os dois. Conta a que está
 * ligada e ainda vai valer algum dia, mesmo que não seja hoje; sem peça nem seção escolhida, é a loja toda. Pausada,
 * terminada ou sem desconto não conta, nem a de entrega grátis, que não mexe no preço da peça.
 */
export async function dealtPieces(storeId: string, now = new Date()): Promise<(p: { id: string; section: string }) => boolean> {
  const rows = await db.storeDeal.findMany({ where: { storeId, active: true }, include: { store: { select: { state: true, openingHours: true } } } });
  const deals = rows.flatMap(({ store, ...r }) => {
    const [deal, tz] = [parseDeal(r), storeZone(store.state)];
    const lasts = nextDealDay(deal, now, tz) !== null || dealLive(deal, now, tz, store.openingHours);
    // "5% no Pix" na loja toda vale o ano inteiro: contada, nenhuma peça poderia baixar nunca
    const onlySome = !deal.sections.length && !deal.productIds.length && (deal.payWith.length > 0 || deal.receive !== "");
    return lasts && dealWorks(deal) && deal.discountType !== "DELIVERY" && !onlySome ? [deal] : [];
  });
  return ({ id, section }) => {
    const item = { productId: id, section };
    return deals.some((d) => inDeal(d, item) || inGift(d, item));
  };
}
