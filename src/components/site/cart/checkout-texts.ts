import type { FulfillmentMode, PaymentMethod } from "@/lib/cart";
import { feeRangeText, type FeeRange } from "@/lib/delivery-text";
import type { StoreKind } from "@/lib/verticals";
import { normalize } from "@/lib/utils";

/** O que fica guardado depois do pedido. Com conta, o endereço da entrega entra nos endereços salvos dela */
export const keptDataText = (loggedIn: boolean, mode: FulfillmentMode | null) =>
  loggedIn && mode === "DELIVERY"
    ? "Seu nome e WhatsApp ficam neste aparelho, e o endereço fica guardado na sua conta. Você apaga quando quiser no Perfil."
    : "Guardamos esses dados só neste aparelho para o próximo pedido.";

/** Embaixo de "Pagamento": quando se paga, na forma escolhida */
export const payHint = (store: { kind: StoreKind; pixEnabled?: boolean }, payment: PaymentMethod | null) =>
  `Pago direto para a loja, ${payment === "PIX" && store.pixEnabled ? "pelo app" : store.kind === "service" ? "no atendimento" : "na entrega ou retirada"}.`;

type City = { name: string; uf: string };
const sameCity = (store: { city: string; state: string }, c: City) => store.state.trim().toUpperCase() === c.uf && normalize(store.city.trim()) === normalize(c.name);

/**
 * Cidade da entrega, em cima da rua. O pedido vai para a cidade da loja, e o endereço guardado no aparelho
 * pode ser da cidade que a pessoa está vendo no app (`showcase`): a mesma rua existe nas duas.
 * `address`: a cidade da rua guardada, quando se sabe (null = aparelho antigo ou campo vazio)
 */
export function deliveryCityNote(store: { city: string; state: string; kind: StoreKind }, showcase: City, address: City | null = null): { text: string; warn: boolean } {
  const city = store.city.trim();
  const uf = store.state.trim().toUpperCase();
  const service = store.kind === "service";
  if (address && !sameCity(store, address))
    return {
      text: `Esta loja ${service ? "atende" : "entrega"} em ${city}, e o endereço abaixo é de ${address.name}. Troque a rua se ${service ? "o atendimento" : "a entrega"} for em ${city}.`,
      warn: true,
    };
  if (address || sameCity(store, showcase)) return { text: `${service ? "Atendimento" : "Entrega"} em ${city}, ${uf}`, warn: false };
  return { text: `Esta loja ${service ? "atende" : "entrega"} em ${city}. Confira se o endereço é de lá.`, warn: true };
}

/** Cidade embaixo do endereço no texto do pedido: a loja vê na hora quando não é a dela ("" = não se sabe) */
export function sentCity(store: { city: string; state: string }, showcase: City, address: City | null): string {
  const c = address ?? (sameCity(store, showcase) ? showcase : null);
  return c ? `${c.name}, ${c.uf}` : "";
}

/** O que a sacola diz no lugar da taxa enquanto falta o bairro: "Grátis a R$ 7,00" */
export function pendingFeeText(range: FeeRange): string {
  if (range.max == null) return "conforme o bairro";
  return range.max === 0 ? "Grátis" : feeRangeText(range);
}

/** O aparelho só recebe os cupons que valem agora: código que não existe, vencido e esgotado chegam aqui iguais */
export const COUPON_NOT_FOUND = "Cupom não encontrado, já vencido ou esgotado.";
