/**
 * Pedido de orçamento ("O que você precisa?"): regras e textos usados na loja, na tela do cliente,
 * no painel e nos testes. Puro (sem servidor). Não confundir com o item "sob orçamento" do catálogo
 * (price-type.ts), que entra na sacola e vira um pedido comum.
 */
import { isDiscreetStore } from "./cart-reminder-rules";
import { cutText } from "./cut-text";
import { money } from "./format";
import { tradeOf, type KitStore } from "./trade-kits";
import type { StoreKind } from "./verticals";

export const QUOTE_TEXT_MIN = 5;
export const QUOTE_TEXT_MAX = 1200;
export const QUOTE_WISH_MAX = 80;
export const QUOTE_PHOTOS_MAX = 3;
/** cada foto já reduzida no navegador: as três juntas cabem no corpo de uma requisição da Vercel (4,5 MB) */
export const QUOTE_PHOTO_BYTES = 1_300_000;
export const QUOTE_TERM_MAX = 80;
export const QUOTE_ANSWER_MAX = 600;
export const QUOTE_REASON_MAX = 160;

export type QuoteStatus = "NEW" | "ANSWERED" | "ACCEPTED" | "DECLINED" | "REFUSED" | "CANCELLED";
/** ainda pode mudar: a loja responde ou o cliente decide */
export const OPEN_QUOTE_STATUS: QuoteStatus[] = ["NEW", "ANSWERED"];
export const isOpenQuote = (s: QuoteStatus) => OPEN_QUOTE_STATUS.includes(s);

/** Situação como o cliente lê */
export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  NEW: "Esperando a loja",
  ANSWERED: "A loja respondeu",
  ACCEPTED: "Orçamento aceito",
  DECLINED: "Você recusou",
  REFUSED: "A loja não vai atender",
  CANCELLED: "Pedido cancelado",
};

/** Situação como a loja lê */
export const QUOTE_STATUS_STORE: Record<QuoteStatus, string> = {
  NEW: "Esperando sua resposta",
  ANSWERED: "Esperando o cliente",
  ACCEPTED: "Cliente aceitou",
  DECLINED: "Cliente recusou",
  REFUSED: "Você recusou",
  CANCELLED: "Cliente desistiu",
};

/**
 * A loja recebe pedido de orçamento? Prestador de serviço ou loja sem nada cadastrado (com
 * tudo esgotado não: ela vende produtos, só está sem agora). Nunca saúde nem farmácia: texto livre com
 * foto traria receita e dado de saúde. Salão e banho e tosa com todos os preços fechados ficam só com o
 * agendamento. `priceTypes`: os itens à venda agora.
 */
export function acceptsQuotes(s: {
  kind: StoreKind;
  categorySlug: string;
  extraCategorySlug: string | null;
  serviceKind: string | null;
  catalogOnRequest: boolean;
  sellsVehicles: boolean;
  priceTypes: readonly (string | null | undefined)[];
  /** tem produto cadastrado, à venda ou não */
  hasProducts?: boolean;
} & Pick<KitStore, "trade" | "name" | "categoryOther">): boolean {
  if (isDiscreetStore(s) || tradeOf(s) !== null || s.catalogOnRequest) return false;
  if (s.priceTypes.length === 0) return !s.sellsVehicles && (s.kind === "service" || !s.hasProducts);
  if (s.kind !== "service") return false;
  const booked = s.serviceKind === "beauty" || s.serviceKind === "pet";
  return !booked || s.priceTypes.some((t) => t === "FROM" || t === "QUOTE");
}

/** "R$ 150,00", "R$ 150,00 a R$ 200,00" ou "A combinar" */
export function quotePriceText(q: { priceMin: number | null; priceMax: number | null }): string {
  if (q.priceMin == null) return "A combinar";
  return q.priceMax != null && q.priceMax > q.priceMin ? `${money(q.priceMin)} a ${money(q.priceMax)}` : money(q.priceMin);
}

export const photosText = (n: number) => (n === 1 ? "1 foto" : `${n} fotos`);

/** Abre o orçamento no painel. Começa em /painel/pedidos: o aviso do atendente troca por /equipe/<loja> (push.ts) */
export const quotePanelUrl = (id: string) => `/painel/pedidos/orcamentos?orcamento=${encodeURIComponent(id)}`;
/** Link do pedido no WhatsApp da loja: abre no painel do dono ou na tela do atendente, conforme quem toca */
export const quoteDeskUrl = (id: string) => `/equipe/responder/${encodeURIComponent(id)}`;
export const quoteHref = (id: string, token: string | null) => `/orcamento/${encodeURIComponent(id)}${token ? `?t=${encodeURIComponent(token)}` : ""}`;

/** Texto digitado não vira negrito no WhatsApp, e "Pedido #12" não parece um pedido da loja para o robô */
const plain = (s: string) => s.replace(/\*/g, "∗").replace(/_/g, "ˍ").replace(/~/g, "∼").replace(/`/g, "ˋ").replace(/#/g, "nº ");
/** Sem links: endereço inteiro sai, e "site.com" vira "site. com", que o WhatsApp não abre */
const noLinks = (s: string) =>
  s
    .replace(/(?:[a-z][a-z\d+.-]*:\/\/|www\.)\S*/gi, "")
    .replace(/(?:[\p{L}\d-]+\.)+\p{L}{2,}\/\S*/gu, "")
    .replace(/([\p{L}\d-])\.(?=\p{L}{2})/gu, "$1. ");
const cut = (s: string, max: number) => (s.length > max ? `${cutText(s, max - 1).trimEnd()}…` : s);

type MessageQuote = { id: string; storeName: string; customerName: string; text: string; wishDate: string; photos: number; origin: string };

/**
 * Cliente → loja, depois de enviar. Leva o link da equipe (que pede login), nunca o do cliente:
 * com ele a loja poderia aceitar no lugar da pessoa.
 */
export function quoteRequestMessage(q: MessageQuote): string {
  return [
    `*Pedido de orçamento* para ${plain(q.storeName)}`,
    "",
    cut(plain(q.text), 500),
    ...(q.wishDate ? ["", `Para quando: ${plain(q.wishDate)}`] : []),
    ...(q.photos ? [`Mandei ${photosText(q.photos)} pelo Vitraa.`] : []),
    "",
    `Nome: ${plain(q.customerName)}`,
    "",
    `Responder pelo Vitraa: ${q.origin}${quoteDeskUrl(q.id)}`,
  ].join("\n");
}

type AnsweredQuote = MessageQuote & { price: string; term: string };
/** O texto do cliente fica numa linha só e entre aspas: "Valor:" escrito por ele não se confunde com o da loja */
const about = (q: AnsweredQuote) => {
  const text = q.text.replace(/\s+/g, " ").replace(/"/g, "'").trim();
  return [...(text ? [`Orçamento: "${cut(plain(text), 160)}"`] : []), `Valor: ${q.price}`, ...(q.term ? [`Prazo: ${plain(q.term)}`] : [])];
};

/** Cliente → loja, ao aceitar: combinar o resto na conversa */
export function quoteAcceptedMessage(q: AnsweredQuote): string {
  return [`Oi! Aceitei o orçamento de ${plain(q.storeName)} no Vitraa.`, "", ...about(q), "", "Como fazemos para combinar?", `Nome: ${plain(q.customerName)}`].join("\n");
}

/**
 * Loja → cliente: avisa que respondeu. Sem o link com segredo; a lista de pedidos do aparelho leva à
 * resposta. E sem link escrito no pedido: o telefone pode ser de outra pessoa.
 */
export function quoteReplyMessage(q: AnsweredQuote): string {
  const first = noLinks(q.customerName).trim().split(/\s+/)[0];
  return [
    `Oi${first ? `, ${plain(first)}` : ""}! Aqui é ${plain(q.storeName)}. Respondi seu pedido de orçamento no Vitraa.`,
    "",
    ...about({ ...q, text: noLinks(q.text) }),
    "",
    `Para aceitar, abra seus pedidos no mesmo celular: ${q.origin}/pedidos`,
  ].join("\n");
}

/** O que muda na tela do cliente enquanto ela está aberta */
export type QuoteSnapshot = {
  status: QuoteStatus;
  priceMin: number | null;
  priceMax: number | null;
  term: string;
  answer: string;
  reason: string;
  answeredAt: string | null;
  decidedAt: string | null;
  updatedAt: string;
};

/** Orçamento na lista do painel (datas em ISO) */
export type BoardQuote = QuoteSnapshot & {
  id: string;
  text: string;
  wishDate: string;
  customerName: string;
  customerPhone: string;
  createdAt: string;
  photos: { id: string }[];
};
