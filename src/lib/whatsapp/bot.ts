import { orderNumber } from "@/lib/constants";
import { catalogWord, type StoreKind } from "@/lib/verticals";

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

/** Aqui e no aviso de pedido recebido, o nome da loja vai sem artigo: "Aqui é a Mercado São José" soaria errado */
export function greetingText(o: {
  storeName: string;
  customerName: string;
  custom: string;
  openLabel: string;
  open: boolean | null;
  link: string;
  kind: StoreKind;
  /** garagem sem produtos: a página mostra veículos e não tem sacola */
  garage?: boolean;
  /** false = pedidos pelo app pausados; `resume` é o "volta às 14:40" da pausa com hora marcada */
  accepting?: boolean;
  resume?: string | null;
}) {
  const name = firstName(o.customerName);
  const hello = o.custom.trim() || `Olá${name ? `, ${name}` : ""}! Você está falando com ${o.storeName}.`;
  const paused = !o.garage && o.accepting === false;
  const when =
    o.open === false
      ? `Estamos fechados agora.${o.openLabel ? ` ${o.openLabel.replace(/\.?$/, ".")}` : ""}`
      : paused
        ? `Os pedidos pelo app estão pausados agora${o.resume ? ` (${o.resume})` : ""}.`
        : o.open
          ? "Estamos abertos agora."
          : "";
  // com a pausa a sacola não fecha o pedido: convida só a olhar
  const invite = o.garage ? "Veja os veículos por aqui:" : `Veja o ${catalogWord(o.kind)}${paused ? "" : " e faça seu pedido"} por aqui:`;
  return `${hello}\n\n${when ? `${when} ` : ""}${invite}\n${o.link}\n\nSe preferir, é só responder esta conversa que a gente te atende.`;
}

/** só promete avisar se a loja deixou os avisos de status ligados */
export function orderAckText(o: { number: number; storeName: string; link: string; statusUpdates: boolean }) {
  return `${o.storeName}: recebemos seu pedido ${orderNumber(o.number)}.${o.statusUpdates ? " Avisamos por aqui quando ele andar." : ""}\n\nAcompanhe: ${o.link}`;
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
