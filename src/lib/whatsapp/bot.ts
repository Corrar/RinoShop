import { orderNumber } from "@/lib/constants";

/** saudação no máximo uma vez a cada 12 h por cliente */
export const BOT_GREETING_EVERY_MS = 12 * 3_600_000;
/** o lojista respondeu pelo celular: o robô sai da conversa por 2 h */
export const MERCHANT_PAUSE_MS = 2 * 3_600_000;
export const GREETING_MAX = 300;

export type BotContact = { lastBotReplyAt: Date | null; pausedUntil: Date | null };

/** O que o robô responde a uma mensagem do cliente (null = fica quieto) */
export function botDecision(o: { contact: BotContact; now: Date; autoReply: boolean; orderRef: number | null }): "order-ack" | "greeting" | null {
  if (o.contact.pausedUntil && o.contact.pausedUntil > o.now) return null;
  if (o.orderRef != null) return "order-ack";
  if (!o.autoReply) return null;
  if (o.contact.lastBotReplyAt && o.now.getTime() - o.contact.lastBotReplyAt.getTime() < BOT_GREETING_EVERY_MS) return null;
  return "greeting";
}

/** número do pedido na mensagem que o Vitraa monta ("*Pedido #0052 — Loja*") */
export function orderRefFromText(text: string): number | null {
  const m = /pedido\s*#\s*0*(\d{1,7})\b/i.exec(text);
  return m ? Number(m[1]) : null;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0]?.slice(0, 30) ?? "";

export function greetingText(o: { storeName: string; customerName: string; custom: string; openLabel: string; open: boolean | null; link: string }) {
  const name = firstName(o.customerName);
  const hello = o.custom.trim() || `Olá${name ? `, ${name}` : ""}! Aqui é a ${o.storeName}.`;
  const when = o.open === null ? "" : o.open ? "Estamos abertos agora." : `Estamos fechados agora.${o.openLabel ? ` ${o.openLabel.replace(/\.?$/, ".")}` : ""}`;
  return `${hello}\n\n${when ? `${when} ` : ""}Veja o cardápio e faça seu pedido por aqui:\n${o.link}\n\nSe preferir, é só responder esta conversa que a gente te atende.`;
}

export function orderAckText(o: { number: number; storeName: string; link: string }) {
  return `Recebemos seu pedido ${orderNumber(o.number)} na ${o.storeName}. Avisamos por aqui quando ele andar.\n\nAcompanhe: ${o.link}`;
}

export function statusText(o: { title: string; body: string; number: number | null; link: string }) {
  const ref = o.number ? ` (pedido ${orderNumber(o.number)})` : "";
  return `*${o.title}*${ref}\n${o.body}\n\nAcompanhe: ${o.link}`;
}

/** texto livre do lojista: sem caracteres de controle (menos a quebra de linha) e no máximo GREETING_MAX */
export function cleanGreeting(raw: unknown) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, GREETING_MAX);
}

/** lastError da loja quando a Meta bloqueou os envios da conta (a ligação continua de pé) */
export const SEND_BLOCKED = "SEND_BLOCKED";
export const sendBlocked = (lastError: string | null | undefined) => Boolean(lastError?.startsWith(SEND_BLOCKED));
