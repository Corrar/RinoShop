import type { LoginLimit } from "./login-limits";
import { waitText } from "./rate-limit";

export type OrderSender = { userId: string | null; ip: string; /** só números */ phone: string; storeId: string };
/** person: a própria pessoa mandou demais; network: outras pessoas da mesma internet também contam */
export type OrderLimit = LoginLimit & { reason: "person" | "network" };

const HOUR = 60 * 60;

/**
 * Limites do pedido, por hora. Só pedido novo e aceito conta: recusa (loja fechada, item esgotado) e reenvio do mesmo
 * pedido devolvem a vaga. Com conta: 30 pela conta, sem olhar a internet. Sem conta, três tetos juntos:
 * - 12 por WhatsApp + internet: o número que já existia, só que antes valia para todo mundo do mesmo Wi-Fi. Vai com a
 *   internet para ninguém travar o WhatsApp de outra pessoa mandando pedidos com o número dela;
 * - 60 por internet + loja: um por minuto. Loja de cidade pequena não recebe isso de quem não tem conta, e trocar de
 *   WhatsApp a cada pedido falso não enche o painel dela;
 * - 240 por internet, em todas as lojas: a operadora põe uma cidade inteira atrás do mesmo endereço, e são 4 pedidos
 *   por minuto durante uma hora.
 */
export function orderLimits({ userId, ip, phone, storeId }: OrderSender): OrderLimit[] {
  if (userId) return [{ key: `order:u:${userId}`, limit: 30, windowSec: HOUR, reason: "person" }];
  return [
    { key: `order:tel:${ip}:${phone}`, limit: 12, windowSec: HOUR, reason: "person" },
    { key: `order:loja:${ip}:${storeId}`, limit: 60, windowSec: HOUR, reason: "network" },
    { key: `order:ip:${ip}`, limit: 240, windowSec: HOUR, reason: "network" },
  ];
}

/**
 * Pedido recusado porque o WhatsApp digitado já usou o cupom: não volta para a conta e ainda pesa por 5 pedidos.
 * Quem errou tira o cupom e envia; ninguém fica testando o WhatsApp dos outros.
 */
export const PHONE_REFUSAL_WEIGHT = 5;

/**
 * Tentativas por minuto de uma conta ou internet, aceitas ou não: como a recusa não conta acima, é o que segura um
 * robô. Fica na memória do servidor (não grava no banco) e é bem mais do que uma cidade toca no botão de enviar.
 */
export const ORDER_TRIES = { limit: 60, windowSec: 60 };

export function orderLimitText(reason: OrderLimit["reason"], retryAfterSec: number) {
  const wait = waitText(retryAfterSec);
  return reason === "person"
    ? `Muitos pedidos seguidos. Tente de novo ${wait}.`
    : `Muitos pedidos sem conta saíram desta mesma internet. Entre na sua conta para enviar agora, ou tente de novo ${wait}.`;
}
