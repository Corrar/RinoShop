import type { BoardOrder } from "@/lib/orders";
import { changePair } from "@/lib/change-for";
import { isComboPart, orderDeliveryText, orderDiscounts } from "@/lib/cart";
import { splitChoiceNote } from "@/lib/choice-ask";
import { isMeasurePart } from "@/lib/measure";
import { orderNumber } from "@/lib/constants";
import { date, money } from "@/lib/format";
import { leadBadge } from "@/lib/made-to-order";
import { isTimedSlot, orderSlotDateText } from "@/lib/preferred-slot";
import { itemPriceText, orderTotalText, priceEstimate, showsSubtotal } from "@/lib/price-type";
import { isScheduled } from "@/lib/scheduled-order";
import { answerLabel } from "@/lib/service-questions";
import { COPY_KINDS, type CopyKind, type PrinterConfig } from "./config";

/**
 * O que sai em cada via, linha por linha, sem se importar com o tamanho do papel
 * (quem ajusta é o layout.ts). Usa os mesmos textos do quadro de pedidos.
 */

export type RowSize = "xs" | "sm" | "md" | "lg" | "xl";
type Base = {
  /** pode sair fora quando a etiqueta é pequena demais (nunca item, sabor ou observação) */
  extra?: boolean;
};
export type Row =
  | (Base & { k: "text"; t: string; s: RowSize; b?: boolean; center?: boolean; indent?: boolean })
  | (Base & { k: "pair"; l: string; r: string; s: RowSize; b?: boolean })
  /** faixa preta com letra branca: o que não pode passar batido */
  | (Base & { k: "band"; t: string; s: RowSize })
  | (Base & { k: "rule" })
  | (Base & { k: "gap" });

/** Uma impressão: a via e, quando não couber numa etiqueta, o que repetir no alto das próximas */
export type Ticket = { kind: CopyKind; title: string; rows: Row[] };

export type TicketStore = { name: string; service: boolean };
export type TicketOrder = Pick<
  BoardOrder,
  | "number"
  | "status"
  | "items"
  | "subtotal"
  | "discount"
  | "deliveryCharged"
  | "total"
  | "mode"
  | "couponCode"
  | "gift"
  | "loyaltyDiscount"
  | "customerName"
  | "customerPhone"
  | "address"
  | "reference"
  | "payment"
  | "changeFor"
  | "pix"
  | "preferredSlot"
  | "slotMinutes"
  | "professionalName"
  | "createdAt"
  | "tz"
>;

const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
const phoneText = (p: string | null) => (p ?? "").replace(/^(?:55)?(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

export function modeText(o: Pick<TicketOrder, "mode">, service: boolean) {
  if (o.mode === "DELIVERY") return service ? "No endereço do cliente" : "Entrega";
  if (o.mode === "PICKUP") return service ? "No local" : "Retirada";
  return "Combinar com o cliente";
}

function slotRow(o: TicketOrder): Row[] {
  // sempre com a data: "amanhã" no papel engana quem lê no dia seguinte
  const text = orderSlotDateText(o);
  if (!text) return [];
  const label = isScheduled(o) ? "Agendado para" : isTimedSlot(o.preferredSlot) ? "Marcado" : "Prefere";
  return [{ k: "band", t: `${label}: ${text}`, s: "md" }];
}

type Item = TicketOrder["items"][number];

/** "Adicionais: Bacon"; no combo, o grupo diz de qual unidade é. O que vem no combo sai sem grupo. */
export const optionText = (o: Item["options"][number]) => (o.group && !isComboPart(o.id) ? `${o.group}: ${o.name}` : o.name);

/** falta fechar parte do valor: item "a partir de", sob orçamento ou sem pesar, ou a taxa de entrega */
const openPrice = (o: TicketOrder) => o.items.some((i) => i.priceType) || (o.mode === "DELIVERY" && o.deliveryCharged === null);

/** sabores, adicionais, respostas e a observação de um item (o que a produção precisa ler) */
function itemDetails(it: Item, s: RowSize): Row[] {
  const { choices, rest } = splitChoiceNote(it.note);
  return [
    ...(it.leadDays ? [{ k: "text", t: leadBadge(it.leadDays), s, indent: true, b: true } satisfies Row] : []),
    // quanto é (por kg ou medida) não é adicional: sai em destaque, sem o "+"
    ...it.options.map((o): Row => (isMeasurePart(o.id) ? { k: "text", t: optionText(o), s, indent: true, b: true } : { k: "text", t: `+ ${optionText(o)}`, s, indent: true })),
    ...(it.answers ?? []).map((a): Row => ({ k: "text", t: `${answerLabel(a.q)} ${a.a}`, s, indent: true })),
    ...choices.map((c): Row => ({ k: "text", t: `${c.key}: ${c.value}`, s, indent: true, b: true })),
    ...(rest ? [{ k: "text", t: `OBS: ${rest}`, s, indent: true, b: true } satisfies Row] : []),
  ];
}

const itemRows = (o: TicketOrder, prices: boolean, s: RowSize, detail: RowSize): Row[] =>
  o.items.flatMap((it, i): Row[] => [
    ...(i ? [{ k: "gap" } satisfies Row] : []),
    prices ? { k: "pair", l: `${it.qty}x ${it.name}`, r: itemPriceText(it), s, b: true } : { k: "text", t: `${it.qty}x ${it.name}`, s, b: true },
    ...itemDetails(it, detail),
  ]);

/** Como o cliente paga, já com o que o entregador precisa saber (troco, Pix já recebido) */
function paymentRows(o: TicketOrder): Row[] {
  const paid = o.pix?.state === "PAID";
  const how = o.payment ? (PAY[o.payment] ?? o.payment) : "A combinar";
  return [
    { k: "pair", l: "Pagamento", r: paid ? "Pix (já pago)" : how, s: "sm", b: true },
    ...(o.payment === "CASH" ? [{ k: "pair", l: changePair(o)[0], r: changePair(o)[1], s: "sm" } satisfies Row] : []),
  ];
}

function moneyRows(o: TicketOrder): Row[] {
  const off = orderDiscounts(o);
  const estimate = priceEstimate(o.items.map((i) => i.priceType));
  const rows: Row[] = showsSubtotal(o.subtotal, estimate) ? [{ k: "pair", l: "Subtotal", r: money(o.subtotal), s: "sm" }] : [];
  if (off.items > 0) rows.push({ k: "pair", l: `Desconto${o.couponCode ? ` ${o.couponCode}` : ""}`, r: `-${money(off.items)}`, s: "sm" });
  if (off.loyalty > 0) rows.push({ k: "pair", l: "Prêmio do cartão fidelidade", r: `-${money(off.loyalty)}`, s: "sm" });
  if (o.mode === "DELIVERY") rows.push({ k: "pair", l: "Entrega", r: orderDeliveryText(o, off.delivery, o.couponCode), s: "sm" });
  rows.push({ k: "pair", l: "TOTAL", r: orderTotalText(o), s: "lg", b: true });
  // só falta a balança: não há o que combinar, o valor sai ao pesar
  const onlyWeight = estimate === "ABOUT" && !(o.mode === "DELIVERY" && o.deliveryCharged === null);
  if (openPrice(o)) rows.push({ k: "text", t: onlyWeight ? "Valor aproximado: o total certo sai ao pesar." : "Valor em aberto: combine o valor final com o cliente.", s: "sm", b: true });
  return rows;
}

const giftRow = (o: TicketOrder): Row[] => (o.gift ? [{ k: "band", t: `Brinde: ${o.gift}`, s: "sm" }] : []);
const cancelled = (o: TicketOrder): Row[] => (o.status === "CANCELLED" ? [{ k: "band", t: "CANCELADO", s: "lg" }] : []);
const when = (o: TicketOrder) => date(o.createdAt, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: o.tz });

const addressRows = (o: TicketOrder, s: RowSize): Row[] =>
  o.mode === "DELIVERY"
    ? [
        ...(o.address ? [{ k: "text", t: o.address, s, b: true } satisfies Row] : []),
        ...(o.reference ? [{ k: "text", t: `Ref.: ${o.reference}`, s: "sm" } satisfies Row] : []),
      ]
    : [];

function full(o: TicketOrder, c: PrinterConfig, store: TicketStore): Row[] {
  const { show } = c;
  const who: Row[] = [
    ...(o.customerName ? [{ k: "text", t: o.customerName, s: "md", b: true } satisfies Row] : []),
    ...(show.phone && o.customerPhone ? [{ k: "text", t: phoneText(o.customerPhone), s: "sm" } satisfies Row] : []),
    ...(show.address ? addressRows(o, "md") : []),
  ];
  const cash: Row[] = [...(show.prices ? moneyRows(o) : []), ...(show.payment ? paymentRows(o) : [])];
  return [
    ...(show.store ? [{ k: "text", t: store.name, s: "md", b: true, center: true, extra: true } satisfies Row] : []),
    { k: "text", t: orderNumber(o.number), s: "xl", b: true, center: true },
    ...(show.date ? [{ k: "text", t: when(o), s: "sm", center: true, extra: true } satisfies Row] : []),
    { k: "band", t: modeText(o, store.service), s: "md" },
    ...cancelled(o),
    ...slotRow(o),
    ...(o.professionalName ? [{ k: "text", t: `Com ${o.professionalName}`, s: "sm", center: true } satisfies Row] : []),
    { k: "gap" },
    ...itemRows(o, show.prices, "md", "sm"),
    ...giftRow(o),
    ...(cash.length ? [{ k: "rule" } satisfies Row, ...cash] : []),
    ...(who.length ? [{ k: "rule" } satisfies Row, ...who] : []),
    ...(c.footer.trim() ? [{ k: "rule", extra: true } satisfies Row, { k: "text", t: c.footer.trim(), s: "sm", center: true, extra: true } satisfies Row] : []),
  ];
}

/** Cozinha: letra grande, nada de preço, telefone ou endereço */
const kitchen = (o: TicketOrder, c: PrinterConfig, store: TicketStore): Row[] => [
  { k: "pair", l: orderNumber(o.number), r: date(o.createdAt, { hour: "2-digit", minute: "2-digit", timeZone: o.tz }), s: "xl", b: true },
  { k: "band", t: modeText(o, store.service), s: "md" },
  ...cancelled(o),
  ...slotRow(o),
  { k: "gap" },
  ...itemRows(o, false, "lg", "md"),
  ...giftRow(o),
  ...(o.customerName ? [{ k: "rule", extra: true } satisfies Row, { k: "text", t: o.customerName, s: "md", extra: true } satisfies Row] : []),
];

/** Entregador: para onde vai, com quem falar e quanto receber */
const delivery = (o: TicketOrder, c: PrinterConfig, store: TicketStore): Row[] => [
  ...(c.show.store ? [{ k: "text", t: store.name, s: "sm", center: true, extra: true } satisfies Row] : []),
  { k: "pair", l: orderNumber(o.number), r: `${o.items.reduce((n, i) => n + i.qty, 0)} itens`.replace(/^1 itens$/, "1 item"), s: "lg", b: true },
  ...cancelled(o),
  ...slotRow(o),
  ...(o.customerName ? [{ k: "text", t: o.customerName, s: "lg", b: true } satisfies Row] : []),
  ...addressRows(o, "lg"),
  ...(o.customerPhone ? [{ k: "text", t: phoneText(o.customerPhone), s: "md" } satisfies Row] : []),
  { k: "rule" },
  ...giftRow(o),
  ...charge(o),
  ...paymentRows(o),
];

/** quanto o entregador recebe: só manda cobrar quando o valor está fechado e ainda não foi pago */
function charge(o: TicketOrder): Row[] {
  if (o.pix?.state === "PAID") return [{ k: "pair", l: "TOTAL (pago)", r: orderTotalText(o), s: "lg", b: true }];
  if (openPrice(o))
    return [
      { k: "band", t: "Valor a confirmar com a loja", s: "md" },
      ...(o.deliveryCharged === null ? [{ k: "pair", l: "Entrega", r: "a combinar", s: "sm" } satisfies Row] : []),
      { k: "pair", l: "Até agora", r: orderTotalText(o), s: "sm" },
    ];
  if (o.payment === "PIX")
    return [
      { k: "pair", l: "TOTAL", r: orderTotalText(o), s: "lg", b: true },
      // o cliente costuma pagar no app depois que este papel já saiu
      { k: "text", t: "Pix: confirme com a loja se já caiu antes de cobrar.", s: "sm", b: true },
    ];
  return [{ k: "pair", l: "RECEBER", r: orderTotalText(o), s: "lg", b: true }];
}

/** Uma etiqueta por unidade, para colar no pacote. Passou do limite, uma por item, com a quantidade. */
function perItem(o: TicketOrder, c: PrinterConfig, store: TicketStore): Ticket[] {
  const units = o.items.reduce((n, i) => n + i.qty, 0);
  const each = units + (o.gift ? 1 : 0) <= UNITS_MAX;
  const labels: Row[][] = [
    ...o.items.flatMap((it) => {
      const rows: Row[] = [{ k: "text", t: each ? it.name : `${it.qty}x ${it.name}`, s: "md", b: true }, ...itemDetails(it, "sm")];
      return Array.from({ length: each ? it.qty : 1 }, () => rows);
    }),
    ...(o.gift ? [[{ k: "band", t: "Brinde", s: "sm" }, { k: "text", t: o.gift, s: "md", b: true }] satisfies Row[]] : []),
  ];
  return labels.map((rows, i) => ({
    kind: "item",
    title: orderNumber(o.number),
    rows: [
      { k: "pair", l: orderNumber(o.number), r: `${i + 1}/${labels.length}`, s: "lg", b: true },
      ...cancelled(o),
      ...rows,
      { k: "rule", extra: true },
      { k: "text", t: [o.customerName, modeText(o, store.service)].filter(Boolean).join(" · "), s: "sm" },
      ...slotRow(o),
      ...(c.show.store ? [{ k: "text", t: store.name, s: "xs", extra: true } satisfies Row] : []),
    ],
  }));
}

/** pedido de 200 salgados não vira 200 etiquetas */
export const UNITS_MAX = 30;

/** Todas as impressões de um pedido, na ordem: cozinha, etiquetas, completa e entregador */
export function orderTickets(o: TicketOrder, c: PrinterConfig, store: TicketStore, only?: CopyKind): Ticket[] {
  const build: Record<CopyKind, () => Ticket[]> = {
    kitchen: () => [{ kind: "kitchen", title: orderNumber(o.number), rows: kitchen(o, c, store) }],
    item: () => perItem(o, c, store),
    full: () => [{ kind: "full", title: orderNumber(o.number), rows: full(o, c, store) }],
    // só o pedido de entrega tem via do entregador
    delivery: () => (o.mode === "DELIVERY" ? [{ kind: "delivery", title: orderNumber(o.number), rows: delivery(o, c, store) }] : []),
  };
  if (only) return build[only]();
  const order: CopyKind[] = ["kitchen", "item", "full", "delivery"];
  return order.flatMap((k) => Array.from({ length: c.copies[k] }, () => build[k]()).flat());
}

/** Nenhuma via escolhida = nada sairia: a tela avisa */
export const hasCopies = (c: Pick<PrinterConfig, "copies">) => COPY_KINDS.some((k) => c.copies[k] > 0);
