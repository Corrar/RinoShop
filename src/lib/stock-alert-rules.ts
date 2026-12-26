/**
 * "Avise-me quando voltar": regras puras (texto do aviso e limites), usadas no servidor e nos testes.
 */
import type { PushPayload } from "./push";

/** um aparelho espera no máximo este número de produtos; o mais antigo sai quando passa */
export const STOCK_ALERTS_PER_DEVICE = 30;
/** pedido de aviso esquecido (o produto nunca voltou) some depois deste tempo */
export const STOCK_ALERT_MAX_AGE_MS = 90 * 86_400_000;

/**
 * Aviso de que o produto voltou. Farmácia e saúde: a tela bloqueada não mostra produto nem loja
 * (mesma regra do lembrete de sacola, lib/cart-reminder-rules.ts).
 */
export function stockAlertPush(a: { productId: string; productName: string; storeName: string; storeSlug: string; discreet: boolean }): PushPayload {
  return {
    title: a.discreet ? "Um produto que você esperava voltou" : `${a.productName} voltou!`,
    // sem artigo antes do nome: "na Mercado São José" soaria errado
    body: a.discreet ? "Toque para ver e pedir." : `${a.storeName}: já dá para pedir.`,
    url: `/loja/${a.storeSlug}?produto=${encodeURIComponent(a.productId)}`,
    tag: `volta-${a.productId}`,
    quiet: true,
  };
}
