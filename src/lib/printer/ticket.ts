import type { BoardOrder } from "@/lib/orders";
import { changeShort } from "@/lib/change-for";
import { discountLabel, groupLabel, isComboPart, orderDeliveryText, orderDiscounts, optionsText } from "@/lib/cart";
import { splitChoiceNote } from "@/lib/choice-ask";
import { isMeasurePart, needsWeighing } from "@/lib/measure";
import { orderNumber } from "@/lib/constants";
import { NO_CHOICE, byGroup, unitParts, unitTitle } from "@/lib/order-units";
import { date, money } from "@/lib/format";
import { etaDate, etaText, isDaysEta, leadBadge } from "@/lib/made-to-order";
import { isTimedSlot, orderSlotDateText } from "@/lib/preferred-slot";
import { cleanPriceType, estimateText, itemPriceText, orderTotalText, priceEstimate, showsSubtotal } from "@/lib/price-type";
import { isScheduled } from "@/lib/scheduled-order";
import { answerLabel } from "@/lib/service-questions";
import { groupToSay } from "@/lib/variant-bag";
import { byWeight } from "@/lib/weigh-view";
import { COPY_KINDS, type CopyKind, type PrinterConfig } from "./config";

/**
 * O que sai em cada via, linha por linha, sem se importar com o tamanho do papel (quem ajusta é o
 * layout.ts). A comanda impressa pelo sistema (order-ticket.tsx) usa estas mesmas linhas.
 */

/** `mg`: entre o md e o lg, para sabor e adicional na cozinha */
export type RowSize = "xs" | "sm" | "md" | "mg" | "lg" | "xl";
type Base = {
  /** pode sair fora quando a etiqueta é pequena demais (nunca item, sabor ou observação); "first" sai antes: logo, CNPJ, rodapé */
  extra?: true | "first";
  /** nome da unidade ("Açaí 1") em cima das escolhas dela: não fica sozinho no fim da etiqueta */
  head?: true;
  /** de qual unidade é esta escolha: a etiqueta de continuação repete o nome */
  unit?: string;
};
/** recuo: 1 = embaixo do nome do item (depois da quantidade), 2 = um pouco mais para dentro */
type Indent = { in?: 1 | 2; /** letras do sinal ou da quantidade do começo: as linhas seguintes alinham depois delas */ hang?: number };
/** letra esticada para cima: números e títulos que se leem de longe */
type Tall = { tall?: boolean };
export type Row =
  | (Base & { k: "logo" })
  | (Base & Indent & Tall & { k: "text"; t: string; s: RowSize; b?: boolean; center?: boolean })
  /** `inv`: o lado esquerdo sai em branco numa faixa preta */
  | (Base & Indent & Tall & { k: "pair"; l: string; r: string; s: RowSize; b?: boolean; inv?: boolean })
  /** item do pedido: a quantidade tem coluna própria e o nome fica sempre alinhado */
  | (Base & { k: "item"; q: string; t: string; r?: string; s: RowSize })
  /** faixa preta com letra branca: o que não pode passar batido. `fit`: só do tamanho do texto */
  | (Base & Tall & { k: "band"; t: string; s: RowSize; fit?: boolean })
  /** observação do cliente: branco no preto, linha por linha, alinhada com o nome do item */
  | (Base & { k: "note"; t: string; s: RowSize })
  /** `soft`: na etiqueta apertada vira só um espaço */
  | (Base & { k: "rule"; soft?: true })
  /** `air`: respiro pequeno, só no rolo (na etiqueta não ocupa nada) */
  | (Base & { k: "gap"; air?: true });

/** Uma impressão: a via e, quando não couber numa etiqueta, o que repetir no alto das próximas (`alert` em faixa preta) */
export type Ticket = { kind: CopyKind; title: string; alert?: string; rows: Row[] };

export type TicketStore = { name: string; service: boolean; logoUrl?: string | null; cnpj?: string | null };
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
  | "dealTitle"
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
  | "customerOrders"
  | "etaMinutes"
  | "acceptedAt"
  | "courier"
  | "createdAt"
  | "tz"
>;

const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
const phoneText = (p: string | null) => (p ?? "").replace(/^(?:55)?(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
/** na coluna de valor o "R$" só ocupa lugar, e o "≈" quase some no papel */
const plain = (text: string) => text.replace(/R\$\s?/g, "").replace(/≈\s?/g, "aprox.\u00a0");
const amount = (cents: number) => plain(money(cents));

/** Só CNPJ (14 dígitos) vai para o papel. CPF é dado da pessoa: nunca. */
export function cnpjText(raw: string | null | undefined): string {
  const d = (raw ?? "").replace(/\D/g, "");
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : "";
}

export function modeText(o: Pick<TicketOrder, "mode">, service: boolean) {
  if (o.mode === "DELIVERY") return service ? "No endereço do cliente" : "Entrega";
  if (o.mode === "PICKUP") return service ? "No local" : "Retirada";
  return "Combinar com o cliente";
}
const modeRow = (o: TicketOrder, store: TicketStore): Row => ({ k: "text", t: modeText(o, store.service).toLocaleUpperCase("pt-BR"), s: "lg", center: true, tall: true });

/** Blocos separados por linha tracejada; bloco vazio não deixa linha sobrando. `cut`: a linha fica até na etiqueta apertada */
const blocks = (...list: (Row[] | { cut: Row[] })[]): Row[] =>
  list
    .map((b) => (Array.isArray(b) ? { rows: b, rule: { k: "rule", extra: true } satisfies Row } : { rows: b.cut, rule: { k: "rule" } satisfies Row }))
    .filter((b) => b.rows.length)
    // só enfeite de um lado (logo, rodapé): a linha sai junto com ele
    .flatMap((b, i, all) => [...(i ? [all[i - 1].rows.every((r) => r.extra === "first") || b.rows.every((r) => r.extra === "first") ? ({ k: "rule", extra: "first" } satisfies Row) : b.rule] : []), ...b.rows]);

function slotRow(o: TicketOrder): Row[] {
  // sempre com a data: "amanhã" no papel engana quem lê no dia seguinte
  const text = orderSlotDateText(o).replace(/às (?=\d)/, "às\u00a0").replace(/ · /g, "\u00a0·\u00a0");
  if (!text) return [];
  const label = isScheduled(o) ? "Agendado para" : isTimedSlot(o.preferredSlot) ? "Marcado" : "Prefere";
  return [{ k: "band", t: `${label}: ${text}`, s: "md" }];
}

/** quem vai atender, quando a faixa da hora marcada ainda não disse */
const professionalRow = (o: TicketOrder): Row[] =>
  o.professionalName && !orderSlotDateText(o).includes(o.professionalName.trim()) ? [{ k: "text", t: `Com ${o.professionalName}`, s: "sm", center: true }] : [];

type Item = TicketOrder["items"][number];
type Option = Item["options"][number];

/** O grupo da escolha, quando diz algo ("Molho"; no combo antigo, de qual unidade é). "Adicionais" sozinho e o que vem no combo só ocupam papel. */
function groupOf(o: Option): string {
  // o nome da unidade já está em cima
  const group = groupToSay({ name: o.name, group: groupLabel(o.group, o.unit) });
  return isComboPart(o.id) || /^(adiciona(l|is)|extras?|acr[eé]scimos?)$/i.test(group.trim()) ? "" : group;
}
/** "Molho: Alho" */
const optionText = (o: Option) => (groupOf(o) ? `${groupOf(o)}: ${o.name}` : o.name);
/** escolha cobrada: "1 Bacon" ou "1 Bacon (X-Burguer 2: Adicionais)" */
const pricedText = (o: Option, qty: number) => {
  // dentro da unidade é 1 em cada copo: "2 Nutella" pareceria dobrado
  const more = [groupOf(o), o.unit && qty > 1 ? `${qty} x ${amount(o.price)}` : ""].filter(Boolean).join(", ");
  return `${o.unit ? 1 : qty} ${o.name}${more ? ` (${more})` : ""}`;
};

/** falta fechar parte do valor: item "a partir de", sob orçamento ou sem pesar, ou a taxa de entrega */
const openPrice = (o: TicketOrder) => o.items.some((i) => i.priceType) || (o.mode === "DELIVERY" && o.deliveryCharged === null);
/** só falta a balança ou a medição: não há o que combinar, o total certo sai ao pesar */
const onlyWeight = (o: TicketOrder) => openPrice(o) && needsWeighing(o.items) && o.items.every((i) => !i.priceType || i.priceType === "ABOUT") && !(o.mode === "DELIVERY" && o.deliveryCharged === null);
const weighVerb = (o: TicketOrder) => (byWeight(o.items) ? "pesar" : "medir");
const isCancelled = (o: TicketOrder) => o.status === "CANCELLED";
const isPaid = (o: TicketOrder) => o.pix?.state === "PAID";
const isDone = (o: TicketOrder) => o.status === "COMPLETED";

/** adicional com valor próprio. O preço do sabor e da quantidade (cento, tamanho) é o do item; o que soma por kg já está no valor pesado */
const isExtra = (it: Item, o: Option) => o.price > 0 && !it.measure && !o.per && !o.role;

/**
 * Valor do item sem os adicionais (a coluna continua fechando com o total). null = não dá para separar:
 * preço em aberto, por kg ou medida, ou o preço de verdade está no tamanho e o item sozinho sairia de graça.
 */
function itemBase(it: Item): number | null {
  const base = it.unitPrice - it.options.reduce((n, o) => n + (isExtra(it, o) ? o.price : 0), 0);
  return cleanPriceType(it.priceType) === "FIXED" && it.options.some((o) => isExtra(it, o)) && base > 0 ? base : null;
}

/** sabores, adicionais, respostas e a observação de um item (o que a produção precisa ler) */
function itemDetails(it: Item, s: RowSize, how: "make" | "text" | "split"): Row[] {
  const { choices, rest } = splitChoiceNote(it.note);
  const { general, units } = unitParts(it);
  const answers = (it.answers ?? []).map((a): Row => ({ k: "text", t: `${answerLabel(a.q)} ${a.a}`, s, in: 2, b: how === "make" }));
  const option = (o: Option): Row =>
    // quanto é (cento, por kg ou medida) não é adicional: sai em destaque, sem o "+"
    isMeasurePart(o.id) || o.role === "pack"
      ? { k: "text", t: optionText(o), s, in: 1, b: true }
      : how === "split" && isExtra(it, o)
      ? { k: "pair", l: pricedText(o, it.qty), r: amount(o.price * it.qty), s, in: 2, hang: String(it.qty).length + 1 }
      : how === "make"
        ? { k: "text", t: `+ ${optionText(o)}`, s, in: 2, hang: 2, b: true }
        : { k: "text", t: optionText(o), s, in: 2, b: /sabor/i.test(o.group) };
  // na unidade, as do mesmo grupo saem numa linha: "Complementos: Granola, Paçoca". As cobradas e as sem grupo, uma a uma
  const alone = (o: Option) => !groupOf(o) || isMeasurePart(o.id) || o.role === "pack" || (how === "split" && isExtra(it, o));
  const ofUnit = (options: Option[]) =>
    byGroup(options, (o) => (alone(o) ? `\u0000${o.id}${o.name}` : groupOf(o))).flatMap((g) => (alone(g.options[0]) ? g.options.map(option) : [option({ ...g.options[0], name: optionsText(g.options) })]));
  return [
    ...(it.leadDays ? [{ k: "text", t: leadBadge(it.leadDays), s, in: 1, b: true } satisfies Row] : []),
    ...choices.map((c): Row => ({ k: "text", t: `${c.key}: ${c.value}`, s, in: 1, b: true })),
    ...general.map(option),
    // o que é do item inteiro vem antes das unidades: embaixo da última, pareceria só dela
    ...answers,
    ...units.flatMap((u): Row[] => [
      // para quem monta, o nome sai em branco numa faixa preta
      how === "make" ? { k: "pair", l: unitTitle(u.name, it.qty), r: "", s, in: 1, b: true, inv: true, head: true } : { k: "text", t: unitTitle(u.name, it.qty), s, in: 1, b: true, head: true },
      ...(u.options.length ? ofUnit(u.options) : [{ k: "text", t: NO_CHOICE, s, in: 2 } satisfies Row]).map((r): Row => ({ ...r, unit: u.name })),
    ]),
    ...(rest ? [{ k: "note", t: `Obs.: ${rest}`, s } satisfies Row] : []),
  ];
}

/** "Destaques" é a seção de quem não organizou o cardápio: como título não diz nada */
const sectionOf = (it: Item) => {
  const name = it.section?.trim() ?? "";
  return /^destaques$/i.test(name) ? "" : name;
};

/** "Monte & Saboreie" em cima de "Monte & Saboreie - Base" é a mesma informação duas vezes */
const saysSection = (name: string, section: string) => {
  const plainText = (t: string) => t.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return `${plainText(name)} `.startsWith(`${plainText(section)} `);
};

const itemRows = (o: TicketOrder, prices: boolean, s: RowSize, detail: RowSize): Row[] =>
  o.items.flatMap((it, i): Row[] => {
    const section = sectionOf(it);
    const above = i ? sectionOf(o.items[i - 1]) : "";
    // o título sai em cima do primeiro item cujo nome não diz a seção: "Queijo" sozinho não conta que é pastel
    let first = i;
    while (section && first > 0 && sectionOf(o.items[first - 1]) === section) first--;
    const says = (x: Item) => saysSection(x.name, section);
    const titled = Boolean(section) && !says(it) && o.items.slice(first, i).every(says);
    const base = prices ? itemBase(it) : null;
    return [
      // sem título próprio, a linha tracejada mostra que não é da seção de cima
      ...(i ? [(above && section !== above && !titled ? { k: "rule", ...(section ? { soft: true } : {}) } : { k: "gap" }) satisfies Row] : []),
      ...(titled ? [{ k: "text", t: `* ${section} *`, s: detail, extra: true } satisfies Row] : []),
      { k: "item", q: `${it.qty}x`, t: it.name, ...(prices ? { r: plain(base === null ? itemPriceText(it) : money(base * it.qty)) } : {}), s },
      ...itemDetails(it, detail, !prices ? "make" : base === null ? "text" : "split"),
    ];
  });

const units = (o: TicketOrder) => o.items.reduce((n, i) => n + i.qty, 0);
const unitsRow = (o: TicketOrder, small = false): Row => ({ k: "pair", l: "Quantidade de itens:", r: String(units(o)), s: small ? "sm" : "md", tall: !small, extra: true });

/** Como o cliente paga e o troco que alguém tem de separar */
function paymentRows(o: TicketOrder): Row[] {
  const how = o.payment ? (PAY[o.payment] ?? o.payment) : "A combinar";
  // o "já pago" sai na faixa logo ao lado; o cancelado não tem faixa, e a loja precisa saber que o dinheiro entrou
  const rows: Row[] = [isPaid(o) && isCancelled(o) ? { k: "pair", l: "Pagamento:", r: "Pix (já pago)", s: "sm" } : { k: "pair", l: "Forma de pagamento:", r: how, s: "sm" }];
  // nada a cobrar: falar de troco faria alguém levar dinheiro à toa
  if (o.payment !== "CASH" || (o.total <= 0 && !openPrice(o))) return rows;
  if (!o.changeFor) return [...rows, { k: "pair", l: "Troco:", r: "sem troco", s: "sm" }];
  // o peso passou do que o cliente ia entregar: ele ainda quer troco, só que para outra nota
  if (changeShort(o)) return [...rows, { k: "pair", l: "Troco:", r: `a combinar (pediu para ${amount(o.changeFor)})`, s: "sm" }];
  rows.push({ k: "pair", l: "Troco para:", r: amount(o.changeFor), s: "sm" });
  const back = o.changeFor - o.total;
  if (back > 0 && !openPrice(o) && !isCancelled(o) && !isDone(o)) rows.push({ k: "text", t: `${o.mode === "DELIVERY" ? "Levar" : "Separar"} ${amount(back)} de troco`, s: "md", b: true });
  return rows;
}

/** valor que ainda vai mudar: "Até agora" (falta combinar) ou "Total aproximado" (falta pesar) */
const openTotal = (o: TicketOrder, b = false): Row => ({ k: "pair", ...(onlyWeight(o) ? { l: "Total aproximado", r: amount(o.total) } : { l: "Até agora", r: plain(orderTotalText(o)) }), s: "sm", ...(b ? { b } : {}) });

/** o mesmo nome que o cliente vê no pedido */
const feeName = (service: boolean) => (service ? "Deslocamento" : "Entrega");

function moneyRows(o: TicketOrder, service: boolean): Row[] {
  const off = orderDiscounts(o);
  const estimate = priceEstimate(o.items.map((i) => i.priceType));
  // valor em aberto e nada somado aos itens: "Até agora" já diz o mesmo número
  // e, sem desconto, os itens que já dão o total também não se repetem
  const same = o.subtotal === o.total && (Boolean(estimate) || off.items + off.loyalty === 0);
  const rows: Row[] = showsSubtotal(o.subtotal, estimate) && !same ? [{ k: "pair", l: "Total dos itens", r: plain(estimateText(o.subtotal, estimate)), s: "sm" }] : [];
  if (off.items > 0) rows.push({ k: "pair", l: o.dealTitle ? discountLabel(o) : `Desconto${o.couponCode ? ` ${o.couponCode}` : ""}`, r: `-${amount(off.items)}`, s: "sm" });
  if (off.loyalty > 0) rows.push({ k: "pair", l: "Prêmio do cartão fidelidade", r: `-${amount(off.loyalty)}`, s: "sm" });
  if (o.mode === "DELIVERY") rows.push({ k: "pair", l: feeName(service), r: plain(orderDeliveryText(o, off.delivery, o.couponCode)), s: "sm" });
  // com algo por combinar, "TOTAL" passaria por valor fechado
  if (openPrice(o)) rows.push(openTotal(o, true));
  else rows.push(...(rows.length ? [{ k: "gap", air: true } satisfies Row] : []), { k: "pair", l: "TOTAL", r: amount(o.total), s: "lg", b: true, tall: true });
  return rows;
}

const chargeWhere = (o: TicketOrder, service: boolean) =>
  service && o.mode ? "COBRAR NO ATENDIMENTO" : o.mode === "DELIVERY" ? "COBRAR NA ENTREGA" : o.mode === "PICKUP" ? "COBRAR NA RETIRADA" : "COBRAR DO CLIENTE";

/**
 * A situação do pagamento, em faixa. Só manda cobrar com o valor fechado e ainda não pago.
 * `courier`: quem lê está na rua e confirma com a loja; `value`: a loja pode esconder os preços.
 */
function chargeRows(o: TicketOrder, service: boolean, { courier = false, value = true } = {}): Row[] {
  const band = (t: string): Row => ({ k: "band", t, s: "md", fit: true });
  const big = (t: string): Row => ({ k: "text", t, s: "lg", b: true, center: true, tall: true });
  const hint = (t: string): Row => ({ k: "text", t, s: "sm", b: true, center: true });
  if (isCancelled(o)) return [];
  if (isPaid(o)) return [band("JÁ PAGO"), big("Não cobrar")];
  // reimpressão de pedido já entregue: ninguém cobra outra vez
  if (isDone(o) && o.payment !== "PIX") return [band("PEDIDO CONCLUÍDO")];
  if (onlyWeight(o)) return [band("VALOR APROXIMADO"), hint(courier ? "Confirme o valor com a loja antes de cobrar." : `O total certo sai ao ${weighVerb(o)}.`)];
  if (openPrice(o)) return [band("VALOR A CONFIRMAR"), hint(courier ? "Confirme o valor com a loja antes de cobrar." : "Combine o valor com o cliente.")];
  if (o.total <= 0) return [band("NADA A COBRAR")];
  // o cliente costuma pagar no app depois que este papel já saiu
  if (o.payment === "PIX")
    return [band("PIX A CONFERIR"), hint(courier ? "Confirme com a loja se já caiu antes de cobrar." : "Veja se já caiu antes de cobrar."), ...(value ? [hint(`Se não caiu: ${amount(o.total)}`)] : [])];
  return [band(chargeWhere(o, service)), ...(value ? [big(`Cobrar: ${amount(o.total)}`)] : [])];
}

const giftRow = (o: TicketOrder): Row[] => (o.gift ? [{ k: "gap" }, { k: "band", t: `Brinde: ${o.gift}`, s: "sm" }] : []);
const cancelled = (o: TicketOrder): Row[] => (isCancelled(o) ? [{ k: "band", t: "CANCELADO", s: "lg", tall: true }] : []);
/** "28/12/2026 20:04:05", no relógio da cidade da loja */
const stamp = (at: string | Date, tz: TicketOrder["tz"]) =>
  date(at, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: tz }).replace(",", "");
const clock = (at: string | Date, tz: TicketOrder["tz"]) => date(at, { hour: "2-digit", minute: "2-digit", timeZone: tz });

/** Prazo que a loja informou ao aceitar (minutos a partir do aceite). Sem ele, o papel não promete hora nenhuma */
function etaRow(o: TicketOrder): Row[] {
  const at = etaDate(o.acceptedAt, o.etaMinutes);
  if (!at || isCancelled(o)) return [];
  // "cerca de" como na tela do cliente: a loja informa um prazo só, não uma faixa de horário
  return [...(o.mode === "DELIVERY" ? [{ k: "gap", air: true } satisfies Row] : []), { k: "text", t: `Previsão: ${isDaysEta(o.etaMinutes) ? etaText(o.acceptedAt, o.etaMinutes, o.tz) : `cerca de ${clock(at, o.tz)}`}`, s: "sm", b: true }];
}

const addressRows = (o: TicketOrder, s: RowSize): Row[] =>
  o.mode === "DELIVERY"
    ? [
        ...(o.address ? [{ k: "text", t: o.address, s, b: true } satisfies Row] : []),
        ...(o.reference ? [{ k: "text", t: `Ref.: ${o.reference}`, s: "sm" } satisfies Row] : []),
      ]
    : [];

function customerRows(o: TicketOrder, phone: boolean): Row[] {
  const n = o.customerOrders ?? 0;
  return [
    ...(o.customerName ? [{ k: "text", t: `Cliente: ${o.customerName}`, s: "sm", b: true } satisfies Row] : []),
    ...(n > 0 ? [{ k: "text", t: n === 1 ? "Primeiro pedido nesta loja" : `Total de pedidos: ${n}`, s: "sm", extra: true } satisfies Row] : []),
    ...(phone && o.customerPhone ? [{ k: "text", t: `Telefone: ${phoneText(o.customerPhone)}`, s: "sm" } satisfies Row] : []),
  ];
}

const courierRows = (o: TicketOrder): Row[] => [
  ...(o.mode === "DELIVERY" && o.courier?.name ? [{ k: "text", t: `Entregador: ${o.courier.name}`, s: "sm", extra: true } satisfies Row] : []),
];

function full(o: TicketOrder, c: PrinterConfig, store: TicketStore, now: Date): Row[] {
  const { show } = c;
  const cnpj = show.cnpj ? cnpjText(store.cnpj) : "";
  const pay: Row[] = show.payment ? paymentRows(o) : [];
  // sem a forma de pagamento, o aviso de valor em aberto continua junto dos preços
  // no rolo o TOTAL está logo acima; a etiqueta pode continuar em outra, e lá a cobrança precisa do valor
  const charge: Row[] = show.payment || (show.prices && openPrice(o)) ? chargeRows(o, store.service, { value: show.prices && c.kind === "label" }) : [];
  return [
    ...blocks(
      [...(show.logo && store.logoUrl ? [{ k: "logo", extra: "first" } satisfies Row] : []), { k: "text", t: "CUPOM NÃO FISCAL", s: "sm", center: true, extra: "first" }],
      [
        ...(show.store ? [{ k: "text", t: store.name.toLocaleUpperCase("pt-BR"), s: "lg", b: true, center: true, tall: true, extra: true } satisfies Row] : []),
        ...(cnpj ? [{ k: "text", t: `CNPJ: ${cnpj}`, s: "sm", center: true, extra: "first" } satisfies Row] : []),
      ],
      [
        modeRow(o, store),
        { k: "band", t: orderNumber(o.number), s: "xl", fit: true, tall: true },
        ...cancelled(o),
        ...slotRow(o),
        ...professionalRow(o),
        ...(show.date ? [{ k: "gap", extra: true }, { k: "pair", l: "Criado em:", r: stamp(o.createdAt, o.tz), s: "sm", extra: true }] satisfies Row[] : []),
      ],
      [{ k: "pair", l: "Qt. Descrição", r: show.prices ? "Valor" : "", s: "sm", extra: true }],
      { cut: [...itemRows(o, show.prices, "sm", "sm"), ...giftRow(o)] },
      [unitsRow(o)],
      { cut: show.prices ? moneyRows(o, store.service) : [] },
      pay,
    ),
    ...(charge.length ? [{ k: "gap" } satisfies Row, ...charge] : []),
    { k: "rule" },
    ...blocks(
      customerRows(o, show.phone),
      courierRows(o),
      [...(show.address ? addressRows(o, "md") : []), ...etaRow(o)],
      c.footer.trim() ? [{ k: "text", t: c.footer.trim(), s: "sm", center: true, extra: "first" }] : [],
      [
        ...(show.date ? [{ k: "text", t: `Impresso em: ${stamp(now, o.tz)}`, s: "sm", center: true, extra: "first" } satisfies Row] : []),
        { k: "text", t: "Vitraa · vitraa.com.br", s: "sm", center: true, extra: "first" },
      ],
    ),
  ];
}

/** Cozinha: letra grande, nada de preço, telefone ou endereço */
const kitchen = (o: TicketOrder, store: TicketStore): Row[] =>
  blocks(
    [
      { k: "pair", l: orderNumber(o.number), r: clock(o.createdAt, o.tz), s: "xl", b: true, tall: true, inv: true },
      ...cancelled(o),
      modeRow(o, store),
      ...slotRow(o),
      ...professionalRow(o),
    ],
    { cut: [...itemRows(o, false, "lg", "mg"), ...giftRow(o)] },
    [unitsRow(o, true), ...(o.customerName ? [{ k: "text", t: `Cliente: ${o.customerName}`, s: "sm", extra: true } satisfies Row] : [])],
  );

/** Entregador: para onde vai, com quem falar e quanto receber */
const delivery = (o: TicketOrder, c: PrinterConfig, store: TicketStore): Row[] => [
  ...blocks(
    [
      ...(c.show.store ? [{ k: "text", t: store.name.toLocaleUpperCase("pt-BR"), s: "sm", center: true, extra: true } satisfies Row] : []),
      { k: "pair", l: orderNumber(o.number), r: units(o) === 1 ? "1 item" : `${units(o)} itens`, s: "lg", b: true, tall: true, inv: true },
      ...cancelled(o),
      ...slotRow(o),
    ],
    {
      cut: [
        ...addressRows(o, "lg"),
        ...etaRow(o),
        { k: "gap" },
        ...(o.customerName ? [{ k: "text", t: `Cliente: ${o.customerName}`, s: "md", b: true } satisfies Row] : []),
        ...(o.customerPhone ? [{ k: "text", t: `Telefone: ${phoneText(o.customerPhone)}`, s: "md" } satisfies Row] : []),
        ...giftRow(o),
      ],
    },
    { cut: isCancelled(o) ? [] : [...chargeRows(o, store.service, { courier: true }), ...openRows(o, store.service), { k: "gap" }, ...paymentRows(o)] },
    o.courier?.name ? [{ k: "text", t: `Entregador: ${o.courier.name}`, s: "sm", extra: true }] : [],
  ),
];

/** valor ainda por combinar: o entregador vê até onde já se sabe, sem parecer o total */
function openRows(o: TicketOrder, service: boolean): Row[] {
  if (!openPrice(o) || isPaid(o)) return [];
  return [...(o.deliveryCharged === null ? [{ k: "pair", l: feeName(service), r: "a combinar", s: "sm" } satisfies Row] : []), openTotal(o)];
}

/** Uma etiqueta por unidade, para colar no pacote. Passou do limite, uma por item, com a quantidade. */
function perItem(o: TicketOrder, c: PrinterConfig, store: TicketStore): Ticket[] {
  const each = units(o) + (o.gift ? 1 : 0) <= UNITS_MAX;
  const labels: { name: string; rows: Row[] }[] = [
    ...o.items.flatMap((it) => {
      const name = each ? it.name : `${it.qty}x ${it.name}`;
      const rows: Row[] = [{ k: "text", t: name, s: "md", b: true }, ...itemDetails(each ? { ...it, qty: 1 } : it, "sm", "make")];
      return Array.from({ length: each ? it.qty : 1 }, () => ({ name, rows }));
    }),
    ...(o.gift ? [{ name: `Brinde: ${o.gift}`, rows: [{ k: "band", t: "Brinde", s: "sm" }, { k: "text", t: o.gift, s: "md", b: true }] satisfies Row[] }] : []),
  ];
  return labels.map(({ name, rows }, i) => ({
    kind: "item",
    // a continuação diz de qual unidade e de qual produto ela é
    title: `${orderNumber(o.number)} · ${i + 1}/${labels.length} · ${name}`,
    rows: [
      { k: "pair", l: orderNumber(o.number), r: `${i + 1}/${labels.length}`, s: "lg", b: true, inv: true },
      ...cancelled(o),
      ...rows,
      { k: "rule", extra: true },
      { k: "text", t: [o.customerName, modeText(o, store.service)].filter(Boolean).join(" · "), s: "sm" },
      ...slotRow(o),
      ...(c.show.store ? [{ k: "text", t: store.name, s: "xs", extra: "first" } satisfies Row] : []),
    ],
  }));
}

/** "150 g", "2 litros" e "apto 34" não quebram no meio, o "·" não começa linha e o 1️⃣ (que sumiria no preto) vira 1 */
const glue = (t: string) =>
  t
    .replace(/([0-9#*])\uFE0F?\u20E3/g, "$1")
    .replace(/(\d) +(?=(?:[km]?g|ml|l|lts?|litros?|un|unid|unidades?|fatias?|[cmk]?m)(?![\p{L}\d]))/giu, "$1\u00a0")
    .replace(/(?<![\p{L}\d])(apto\.?|ap\.?|sala|bloco|km|nº) +(?=\d)/giu, "$1\u00a0")
    .replace(/ · /g, "\u00a0· ");
const glued = (r: Row): Row => (r.k === "pair" ? { ...r, l: glue(r.l) } : "t" in r ? { ...r, t: glue(r.t) } : r);

/** pedido de 200 salgados não vira 200 etiquetas */
export const UNITS_MAX = 30;

/** Todas as impressões de um pedido, na ordem: cozinha, etiquetas, completa e entregador */
export function orderTickets(o: TicketOrder, c: PrinterConfig, store: TicketStore, only?: CopyKind, now = new Date()): Ticket[] {
  const build: Record<CopyKind, () => Ticket[]> = {
    kitchen: () => [{ kind: "kitchen", title: orderNumber(o.number), rows: kitchen(o, store) }],
    item: () => perItem(o, c, store),
    full: () => [{ kind: "full", title: orderNumber(o.number), rows: full(o, c, store, now) }],
    // só o pedido de entrega tem via do entregador
    delivery: () => (o.mode === "DELIVERY" ? [{ kind: "delivery", title: orderNumber(o.number), rows: delivery(o, c, store) }] : []),
  };
  const make = (k: CopyKind) => build[k]().map((t): Ticket => ({ ...t, ...(isCancelled(o) ? { alert: "CANCELADO" } : {}), rows: t.rows.map(glued) }));
  if (only) return make(only);
  const order: CopyKind[] = ["kitchen", "item", "full", "delivery"];
  return order.flatMap((k) => Array.from({ length: c.copies[k] }, () => make(k)).flat());
}

/** Nenhuma via escolhida = nada sairia: a tela avisa */
export const hasCopies = (c: Pick<PrinterConfig, "copies">) => COPY_KINDS.some((k) => c.copies[k] > 0);
