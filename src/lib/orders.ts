import "server-only";
import { DEFAULT_ZONE, storeZone, type StoreZone } from "./store-zone";
import { allMadeToOrder, cleanLeadDays, orderLeadDays } from "./made-to-order";
import { TERMS_VERSION } from "./legal";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { discreetSelect, discreetStore } from "./discreet-store";
import { payChangeOf, type BoardPayChange } from "./door-payment-text";
import { boardHandoff, boardHandoffSelect, closeHandoff, openHandoff, type ConfirmedBy } from "./handoff";
import type { BoardHandoff } from "./handoff-text";
import { closeTrack, orderTrackView, trackSelect } from "./track";
import { boardOffer, closeOffer, leftWithOrder, offerSelect } from "./courier/offer";
import { recordRide } from "./courier/rides";
import { GO_BACK, boardFail, closeFail, customerFail, failSelect } from "./delivery-fail";
import type { BoardFail } from "./delivery-fail-text";
import type { BoardOffer } from "./courier/offer-text";
import { troubleIn } from "./courier/trouble-text";
import type { OrderTrackView } from "./track-text";
import { OPEN_ORDER_STATUS, ORDER_NEXT, type OrderStatus } from "@/lib/constants";
import { orderPixAmount, orderPixView, type OrderPixView } from "@/lib/order-pix";
import { autoConfirms, changeOpen, MAX_OPEN_SLOTS, slotChange, type SlotChange } from "@/lib/slot-change";
import { money } from "@/lib/format";
import { mobileForms, onlyDigits, phoneDigits } from "@/lib/utils";
import { retryLockConflict } from "@/lib/lock-retry";
import { STAFF_GRACE_H } from "@/lib/store-team";
import { containsPlain } from "@/lib/accents";
import { productsOutsidePlan, visibleStoreWhere } from "@/lib/billing";
import { activeCouponWhere } from "@/lib/queries/public";
import { neverOpens, openState, parseHours } from "@/lib/hours";
import { canSchedule, isScheduled, isScheduleTime, slotInstant, takesEta } from "@/lib/scheduled-order";
import { parseComboItems, saleRowSelect, saleView, type ComboPart, type SaleRow } from "@/lib/combo";
import { onSaleAt, saleText } from "@/lib/sale-hours";
import { parseMonthly } from "@/lib/monthly";
import { orderTotalText } from "@/lib/price-type";
import { loyaltyRules, type LoyaltyRules, type RewardProduct } from "@/lib/loyalty";
import { BOOKING_DAYS_AHEAD, cleanSlot, isTimedSlot, parseSlot, slotDay, slotPassed } from "@/lib/preferred-slot";
import { catalogWord, storeKindOf } from "@/lib/verticals";
import { ANSWER_MAX, cleanAnswers, parseQuestions, type Answered } from "@/lib/service-questions";
import { hasAgenda, parseAgenda, slotRefusal, type Agenda } from "@/lib/service-agenda";
import { closedPeriods, countSlots } from "@/lib/service-agenda-server";
import {
  BOOKING_GONE_MESSAGE,
  BOOKING_MISSING_MESSAGE,
  BOOKING_TAKEN_MESSAGE,
  bookingMinutes,
  serviceMinutes,
  parseBooking,
  pickProfessional,
  timeBookingOn,
  type Booking,
} from "@/lib/booking";
import { busyBlocks } from "@/lib/booking-server";
import { autoLinkLater, orderGoneLater } from "@/lib/clients/auto-link";
import { dropWaiting } from "@/lib/clients/intake";
import { packsOf } from "@/lib/clients/pack-visits";
import { alertBackInStockLater } from "@/lib/stock-alert";
import { sayAxes, soldNotice } from "@/lib/variant-bag";
import { orderVariant, returnVariants, soldOutText, withVariants } from "@/lib/variant-order";
import type { VariantKey } from "@/lib/variants";
import { VariantError, takeVariants } from "@/lib/variants-server";
import { acceptingNow } from "@/lib/order-pause";
import { buyerOf, erasedCouponUse } from "@/lib/coupon-past";
import { rewardReferral } from "@/lib/referral";
import { awardStamp, getRewardProduct, loyaltyStoreSelect, refundReward, spendReward } from "@/lib/loyalty-server";
import { inBackground, syncWalletCard, syncWalletCardOf } from "@/lib/google-wallet-sync";
import {
  CHANGE_FOR_MAX,
  CHANGE_FOR_WRONG,
  MAX_LINES,
  MAX_QTY,
  NOTE_MAX,
  TOO_MANY_LINES,
  cleanNote,
  computeTotals,
  deliveryQuote,
  parseZones,
  findCoupon,
  FIRST_ORDER_ONLY_MESSAGE,
  hoodKey,
  answersKey,
  cleanLineAnswers,
  lineKey,
  normalizeCode,
  MAX_LINE_OPTIONS,
  OPTION_ID_MAX,
  isComboPart,
  resolveLines,
  resolveOptions,
  cleanOptionMinutes,
  currentIds,
  goneNames,
  settleBag,
  quoteOnly,
  PAYMENT_MISSING,
  parsePayments,
  paymentRefused,
  type CartCoupon,
  type CartLine,
  type ChosenOption,
  type OptionRole,
  type CartProduct,
  type FulfillmentMode,
} from "@/lib/cart";
import { changeShort } from "@/lib/change-for";
import { reachableOrders } from "@/lib/whatsapp/reach";
import type { OrderReach } from "@/lib/order-reach";
import { touchReach } from "@/lib/order-touch";
import { dealAsks, dealCond, dealLiveFor, inDeal, parseDeal, tierNow, type Deal } from "@/lib/deal";
import {
  AMOUNT_MAX, MEASURE_UNITS, amountText, isMeasurePart, needsWeighing, readItemMeasure, validAmount, weighsTooLittle, weighsTooMuch,
  type ItemMeasure, type MeasureUnit,
} from "@/lib/measure";
import {
  ORDER_VALUE_MAX,
  WEIGHT_MAX,
  readAgreedOff,
  repriceOrder,
  soldByText,
  weighItem,
  type AgreedOff,
} from "@/lib/weigh-order";

/* ==========================================================================
   Pedidos (histórico de quem está logado). Os preços nunca vêm do navegador:
   o servidor recalcula tudo com o catálogo e os cupons atuais da loja.
   ========================================================================== */

export const orderInputSchema = z.object({
  storeId: z.string().min(8).max(40),
  lines: z
    .array(
      z.object({
        productId: z.string().min(8).max(40),
        qty: z.number().int().min(1).max(MAX_QTY),
        /** por kg ou medida: quanto, em milésimos da unidade (a `qty` vai em 1) */
        amount: z.number().int().min(1).max(AMOUNT_MAX).optional(),
        /** a medida em que o cliente escolheu (tela antiga não manda): 300 de "100 g" não são 300 de kg */
        unit: z.enum(MEASURE_UNITS).optional(),
        note: z.string().max(NOTE_MAX).default(""),
        /** ids das opções escolhidas (adicionais/variações) */
        options: z.array(z.string().max(OPTION_ID_MAX)).max(MAX_LINE_OPTIONS).optional(),
        /** serviço: respostas às perguntas (id da pergunta → resposta) */
        answers: z.record(z.string().max(24), z.string().max(ANSWER_MAX * 2)).optional(),
        /** quantos havia para montar na tela do cliente: a loja pode ter mudado com a página aberta */
        steps: z.number().int().min(1).max(1000).optional(),
      }),
    )
    .min(1)
    .max(MAX_LINES, TOO_MANY_LINES),
  mode: z.enum(["DELIVERY", "PICKUP"]).nullable(),
  coupon: z.string().max(40).nullable(),
  /** bairro de entrega (define a taxa quando a loja cobra por bairro) */
  neighborhood: z.string().trim().max(60).optional(),
  /** usar 1 prêmio do cartão fidelidade (só com conta; não soma com cupom) */
  useReward: z.boolean().optional(),
});
export type OrderInput = z.infer<typeof orderInputSchema>;

export type OrderItem = {
  productId: string;
  name: string;
  /** seção do cardápio na hora do pedido, para agrupar a comanda (pedido antigo não tem) */
  section?: string;
  qty: number;
  /** preço unitário já com os adicionais */
  unitPrice: number;
  note: string;
  options: ChosenOption[];
  /** item que vem mais de um: o nome de todas as unidades, só quando o cliente deixou alguma sem escolha (lib/order-units.ts) */
  units?: string[];
  /** sob encomenda: prazo (dias) do produto na hora do pedido */
  leadDays?: number | null;
  /** "a partir de" ou sob orçamento: o valor final a loja combina; ABOUT: falta a loja pesar (ausente = preço fechado) */
  priceType?: "FROM" | "QUOTE" | "ABOUT";
  /** por kg ou medida: quanto o cliente pediu e quanto vale agora (a `qty` é 1) */
  measure?: ItemMeasure;
  /** serviço: perguntas e respostas do cliente */
  answers?: Answered[];
  /** serviço: duração aproximada (minutos) na hora do pedido */
  durationMin?: number | null;
  /** por mês: quantas consultas ou aulas por mês a pessoa comprou (0 = sem número; pedido antigo não tem) */
  monthVisits?: number;
  /**
   * o pedido baixou o estoque deste produto (gravado no JSON do pedido, nunca vai para a tela).
   * Cancelar devolve só o que foi baixado: o controle pode ter sido ligado depois do pedido.
   */
  stocked?: boolean;
  /** roupa: o tamanho e a cor que o pedido baixou, para o cancelamento devolver os mesmos (só no JSON gravado; readOrderItems não devolve) */
  variant?: VariantKey;
  /** combo: os produtos que vieram nele (gravado no JSON para o estoque; na tela eles aparecem em `options`) */
  parts?: (ComboPart & { stocked?: boolean })[];
  /** pedido com item a pesar: o desconto combinado (gravado no JSON do primeiro item que pesa; readOrderItems não devolve) */
  off?: AgreedOff;
};

export class OrderError extends Error {}
/** Cupom recusado pelo WhatsApp digitado (e não pela conta): conta mais no limite de pedidos, ver PHONE_REFUSAL_WEIGHT */
export class PhoneCouponError extends OrderError {}

/**
 * Sem conta (nome e WhatsApp digitados, fáceis de inventar), um pedido baixa no máximo isto de
 * cada produto com controle de estoque: um visitante não esgota a vitrine da loja com pedidos falsos.
 */
export const GUEST_STOCK_MAX = 10;

/** Monta o pedido com preços do servidor (sem gravar) */
export async function priceOrder(input: OrderInput & { preferredSlot?: string | null; expectedTotal?: number; payment?: "PIX" | "CARD" | "CASH" | null }, userId: string | null = null) {
  const visible = await visibleStoreWhere();
  const store = await db.store.findFirst({
    where: { AND: [visible, { id: input.storeId }] },
    select: {
      id: true,
      deliveryFee: true,
      deliveryZones: true,
      deliveryZonesOnly: true,
      deliveryAvailable: true,
      pickupAvailable: true,
      acceptingOrders: true,
      pausedUntil: true,
      acceptsScheduled: true,
      openingHours: true,
      state: true,
      offersServices: true,
      serviceAgenda: true,
      booking: true,
      clientsTermsAt: true,
      pixKey: true,
      payments: true,
      category: { select: { slug: true } },
      ...loyaltyStoreSelect,
    },
  });
  if (!store) throw new OrderError("Esta loja não está mais disponível no app.");
  // agenda só vale para quem presta serviço (a loja pode ter desligado a chave)
  const kind = storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices });
  const isService = kind === "service";
  const agenda: Agenda = isService ? parseAgenda(store.serviceAgenda) : {};
  // horário marcado: também só para quem presta serviço
  const booking: Booking = parseBooking(isService ? store.booking : null);

  // prêmio do cartão fidelidade: precisa de conta e de prêmio no cartão (o dono não usa na própria loja)
  const wantsReward = Boolean(input.useReward);
  const hasReward =
    wantsReward && userId && userId !== store.ownerId
      ? ((await db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId: store.id, userId } }, select: { rewards: true } }))?.rewards ?? 0) > 0
      : false;
  const rules = loyaltyRules(store);
  // prêmio de produto: o produto como está agora (preço de hoje; apagado ou indisponível = não vale)
  const rewardProduct = hasReward && rules.rewardType === "PRODUCT" ? await getRewardProduct(store.id, rules.rewardProductId) : null;

  const ids = [...new Set(input.lines.map((l) => l.productId))];
  const [found, outside] = await Promise.all([
    db.product.findMany({ where: { storeId: store.id, id: { in: ids } }, select: { ...saleRowSelect, durationMin: true, section: true } }),
    productsOutsidePlan([store.id]),
  ]);
  // além do limite do plano: a página da loja não mostra, então também não vende
  const products = await withVariants(found.filter((p) => !outside.has(p.id)));
  // combo: os itens dele também contam (escolhas, estoque e horário vêm de cada um)
  const rows = new Map<string, SaleRow>(products.map((p) => [p.id, p]));
  const partIds = products.flatMap((p) => parseComboItems(p.comboItems).map((i) => i.productId)).filter((id) => !rows.has(id));
  if (partIds.length)
    for (const p of await db.product.findMany({ where: { storeId: store.id, id: { in: [...new Set(partIds)] } }, select: saleRowSelect })) rows.set(p.id, p);
  const views = new Map(products.map((p) => [p.id, saleView(p, rows, kind)]));
  // remédio de venda sob prescrição não é vendido pelo app (RDC 44/2009 e política da Play):
  // a ficha manda falar com a farmácia; aqui o pedido é recusado mesmo que chegue (sacola antiga, "pedir de novo")
  const rx = products.find((p) => p.requiresPrescription);
  if (rx) throw new OrderError(`${rx.name} precisa de receita e não é vendido pelo app. Tire da sacola e fale com a farmácia pelo WhatsApp.`);
  // curso é mensalidade: a matrícula tem o próprio pedido (lib/enrollments.ts)
  if (products.some((p) => p.course != null)) throw new OrderError("Curso não vai na sacola: peça a matrícula na página da loja.");
  const sectionById = new Map(products.map((p) => [p.id, cleanSection(p.section)]));
  const leadById = new Map(products.map((p) => [p.id, cleanLeadDays(p.leadTimeDays)]));
  const byId = new Map<string, CartProduct>(
    products.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        price: p.price,
        promoPrice: p.promoPrice,
        priceType: p.priceType,
        measure: views.get(p.id)!.measure,
        available: views.get(p.id)!.available,
        leadTimeDays: p.leadTimeDays,
        durationMin: isService ? serviceMinutes(p) : p.durationMin,
        options: views.get(p.id)!.options,
        gone: views.get(p.id)!.gone,
        questions: parseQuestions(p.questions),
        asks: views.get(p.id)!.asks,
        windows: views.get(p.id)!.windows,
        section: p.section,
        variants: p.variants,
        monthly: parseMonthly(p.monthly) ?? undefined,
      },
    ]),
  );
  const optionsById = new Map(products.map((p) => [p.id, p.options]));
  const bag = input.lines.map((l) => {
    const note = cleanNote(l.note);
    const options = l.options ?? [];
    const answers = cleanLineAnswers(l.answers);
    return {
      key: lineKey(l.productId, note, options, answersKey(answers)),
      productId: l.productId,
      qty: l.qty,
      note,
      options,
      ...(answers ? { answers } : {}),
      ...(l.amount ? { amount: l.amount, ...(l.unit ? { unit: l.unit } : {}) } : {}),
      ...(l.steps ? { steps: l.steps } : {}),
    };
  });
  const lines = resolveLines(bag, byId);
  // adicional que acabou: o mesmo texto que a sacola mostra ao se acertar sozinha
  if (bag.some((l) => goneNames(byId.get(l.productId), l.options).length)) throw new OrderError(settleBag(bag, byId)!.text);
  // roupa: o tamanho (ou a cor) acabou depois de entrar na sacola
  for (const l of bag) {
    const p = byId.get(l.productId);
    const said = p && soldNotice(p, l.options);
    if (said) throw new OrderError(said);
  }
  // opções que não batem mais com o cardápio: melhor avisar do que cobrar diferente
  for (const l of input.lines) {
    const p = byId.get(l.productId);
    // o item passou a ser (ou deixou de ser) por kg ou medida com a página aberta: nunca chuta a quantidade
    const wrong = p?.available ? amountError(p, l) : null;
    if (wrong) throw new OrderError(wrong);
    if (p?.available && !resolveOptions(p.options ?? [], l.options).ok)
      throw new OrderError(`As opções de ${p.name} mudaram. Tire da sacola e escolha de novo.`);
    // serviço: resposta obrigatória faltando (ou escolha que não existe mais)
    if (p?.available && !cleanAnswers(p.questions ?? [], cleanLineAnswers(l.answers)).ok)
      throw new OrderError(`Responda as perguntas de ${p.name} antes de enviar. Se elas não aparecem, atualize a página.`);
  }
  // a loja mudou quantos vêm: as escolhas servem, mas falta montar o que entrou
  const rebuilt = lines.find((l) => l.needsOptions);
  if (rebuilt) throw new OrderError(`O jeito de montar ${rebuilt.name} mudou. Atualize a página e escolha de novo.`);
  // sabor, cor… que a loja não teria como adivinhar (sacola antiga, "pedir de novo", página desatualizada)
  const undecided = lines.find((l) => l.needsChoice);
  if (undecided) throw new OrderError(`Falta uma escolha em ${undecided.name}: ${undecided.needsChoice} Escolha na sacola. Se a pergunta não aparece, atualize a página.`);
  if (!lines.length) throw new OrderError("Nenhum item do pedido está disponível agora.");
  // item que acabou ou saiu do cardápio: nunca some do pedido calado (o cliente acha que vem)
  const gone = input.lines.filter((l) => !byId.get(l.productId)?.available);
  if (gone.length) {
    const name = byId.get(gone[0].productId)?.name;
    throw new OrderError(
      name
        ? `${name} acabou ou saiu do ${catalogWord(kind)}. Tire da sacola e envie de novo.`
        : `Um item da sacola saiu do ${catalogWord(kind)}. Atualize a página e envie de novo.`,
    );
  }

  // visitante: quanto de cada produto com estoque o pedido baixaria
  let guestTooMany: string | null = null;
  if (!userId)
    for (const p of rows.values()) {
      // por medida não usa estoque
      if (views.get(p.id)?.measure) continue;
      const qty = lines.reduce(
        (n, l) => n + (l.productId === p.id ? l.qty : 0) + (views.get(l.productId)?.parts.find((x) => x.productId === p.id)?.qty ?? 0) * l.qty,
        0,
      );
      if (p.stock != null && qty > GUEST_STOCK_MAX) {
        guestTooMany = p.name;
        break;
      }
    }

  const mode: FulfillmentMode | null =
    input.mode === "DELIVERY" && store.deliveryAvailable
      ? "DELIVERY"
      : input.mode === "PICKUP" && store.pickupAvailable
        ? "PICKUP"
        : null;
  let coupon: CartCoupon | null = null;
  // com o prêmio valendo, o cupom não entra (não acumulam); computeTotals decide
  if (input.coupon) {
    const coupons = await db.coupon.findMany({
      where: { storeId: store.id, ...activeCouponWhere(new Date(), userId) },
      select: { id: true, code: true, title: true, discountType: true, discountValue: true, minOrder: true, oncePerCustomer: true, firstOrderOnly: true },
    });
    coupon = findCoupon(coupons, input.coupon);
  }
  // cupom de boas-vindas: o cliente já tem pedido (não cancelado) nesta loja, também com uma conta que apagou?
  const returning = coupon?.firstOrderOnly && userId ? await couponUsedBy(db, { ...coupon, oncePerCustomer: false, firstOrderOnly: true }, store.id, { userId }) : false;
  const neighborhood = mode === "DELIVERY" ? (input.neighborhood ?? "").replace(/\s+/g, " ").trim().slice(0, 60) : "";
  const quote = deliveryQuote(
    { deliveryFee: store.deliveryFee, deliveryZones: parseZones(store.deliveryZones), deliveryZonesOnly: store.deliveryZonesOnly },
    neighborhood,
  );
  const items: OrderItem[] = lines.map((l) => ({
    productId: l.productId,
    name: l.name,
    qty: l.qty,
    unitPrice: l.unitPrice,
    note: l.note,
    options: sayAxes(byId.get(l.productId)?.options, l.chosen),
    ...(l.units ? { units: l.units } : {}),
    ...(sectionById.get(l.productId) ? { section: sectionById.get(l.productId) } : {}),
    ...(leadById.get(l.productId) ? { leadDays: leadById.get(l.productId) } : {}),
    ...(l.priceType && l.priceType !== "FIXED" ? { priceType: l.priceType } : {}),
    ...(l.measure ? { measure: l.measure } : {}),
    ...(l.answered?.length ? { answers: l.answered } : {}),
    ...(l.durationMin ? { durationMin: l.durationMin } : {}),
    ...(l.monthly ? { monthVisits: l.monthly.visits ?? 0 } : {}),
    ...orderVariant(optionsById.get(l.productId), l.chosen),
    ...(views.get(l.productId)?.parts.length ? { parts: views.get(l.productId)!.parts } : {}),
  }));
  // promoção do dia: vale pela hora do pedido (ou a marcada), no relógio da loja
  const tz = storeZone(store.state);
  const slot = dealSlot(input.preferredSlot, { isService, items, tz, timeMode: timeBookingOn(booking, store.openingHours) });
  const now = new Date();
  const storeDeals = await db.storeDeal.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "asc" } });
  const isLive = (r: (typeof storeDeals)[number]) => r.active && dealLiveFor(parseDeal(r), slot, now, tz, store.openingHours);
  const deals = storeDeals.filter(isLive).map(parseDeal);
  // promoção só no Pix (ou só na retirada): vale a escolha que vai gravada no pedido, nunca a que a sacola disse que contou
  const accepted = parsePayments(store.payments);
  const payment = input.payment && accepted.includes(input.payment) ? input.payment : null;
  const priceWith = (list: readonly Deal[], c: CartCoupon | null) =>
    computeTotals({ deals: list, payment, lines, mode, deliveryFee: quote.fee, coupon: c, reward: hasReward ? { rules, product: rewardProduct } : null, guest: !userId, returning });
  // cupom de uso único que a conta já gastou: a sacola não o conta, e a promoção entra no lugar dele
  const spent = deals.length > 0 && coupon?.oncePerCustomer && userId ? await couponUsedBy(db, { id: coupon.id, oncePerCustomer: true, firstOrderOnly: false }, store.id, { userId }) : false;
  const noCoupon = spent ? priceWith(deals, null) : null;
  const totals = noCoupon?.deal ? noCoupon : priceWith(deals, coupon);
  // a sacola contou com uma promoção que não vale (mais): a recusa diz o nome dela, em vez de "os preços mudaram"
  const missed = input.expectedTotal != null && input.expectedTotal !== totals.total;
  const over = missed ? storeDeals.find((d) => !isLive(d) && priceWith([parseDeal(d)], coupon).total === input.expectedTotal) : undefined;
  // a que pede outra forma de pagar ou de receber: a recusa diz qual
  const needs = missed && !over ? deals.find((d) => dealAsks(d, { payment, mode }).length && priceWith([{ ...d, payWith: [], receive: "" }], coupon).total === input.expectedTotal) : undefined;
  // por medida, preço alto × quantidade grande passaria do que o banco guarda
  if (totals.subtotal > ORDER_VALUE_MAX || totals.total > ORDER_VALUE_MAX)
    throw new OrderError("O valor passou do máximo de um pedido pelo app. Diminua a quantidade ou combine direto com a loja.");
  return {
    storeId: store.id,
    /** chave Pix da loja (o pedido com Pix guarda uma cópia) */
    pixKey: store.pixKey,
    /** formas de pagamento que a loja aceita agora */
    accepted,
    acceptingOrders: acceptingNow(store),
    openingHours: store.openingHours,
    /** fuso da cidade da loja: "hoje", aberta e horários são no relógio dela */
    tz,
    /** com a loja fechada, dá para agendar esta sacola */
    schedulable: canSchedule({ kind, acceptsScheduled: store.acceptsScheduled, hasMadeToOrder: orderLeadDays(items) !== null }),
    /** dias e horários de venda de cada item (só os que têm regra) */
    windows: lines.flatMap((l) => (l.windows ? [{ name: l.name, windows: l.windows }] : [])),
    /** serviço usa a agenda dele; nas outras lojas a hora escolhida é um pedido agendado */
    isService,
    agenda,
    files: store.clientsTermsAt !== null,
    booking,
    items,
    /** falta pesar algum item: o desconto combinado, para refazer a conta depois (null = nada a guardar) */
    off: needsWeighing(items) ? agreedOff(totals, coupon, { rules, product: rewardProduct }, deals.find((d) => d.id === totals.deal?.id), lines) : null,
    /** encomenda: maior prazo entre os itens (vai gravado no pedido) */
    leadTimeDays: orderLeadDays(items),
    itemCount: totals.count,
    subtotal: totals.subtotal,
    discount: totals.discount + totals.deliveryDiscount + totals.loyaltyDiscount,
    loyaltyDiscount: totals.loyaltyDiscount,
    deliveryCharged: totals.deliveryCharged,
    total: totals.total,
    mode,
    /** o cliente escolheu entrega/retirada, mas a loja desligou esse modo (a sacola estava aberta) */
    modeGone: input.mode != null && mode !== input.mode,
    /** sem modo escolhido, mas a loja oferece algum */
    modeMissing: input.mode == null && (store.deliveryAvailable || store.pickupAvailable),
    neighborhood,
    /** false = a loja só entrega em alguns bairros e este não está na lista */
    served: mode !== "DELIVERY" || quote.served,
    couponCode: totals.coupon?.valid && coupon ? coupon.code : null,
    couponId: totals.coupon?.valid && coupon ? coupon.id : null,
    /** promoção do dia que entrou: o nome vai copiado no pedido */
    dealId: totals.deal?.id ?? null,
    dealTitle: totals.deal?.title ?? null,
    /** promoção que a sacola mostrava e não entrou: acabou, foi pausada ou não vale no dia escolhido */
    dealOver: over ? { title: over.title, otherDay: slot !== null } : null,
    /** promoção que a sacola mostrava e pede outra forma de pagar ou de receber */
    dealNeeds: needs ? { title: needs.title, cond: dealCond(needs, kind) } : null,
    /** cupom de brinde: o que a loja prometeu, copiado para o pedido (apagar o cupom depois não tira) */
    giftTitle: totals.coupon?.valid ? totals.coupon.gift : null,
    /** pediu um cupom que não existe mais (esgotou, venceu ou foi pausado) */
    couponGone: Boolean(input.coupon) && !coupon && totals.rewardStatus !== "OK" && !totals.deal,
    /** cupom de uso único pedido sem conta (o WhatsApp digitado é fácil de trocar) */
    couponNeedsLogin: Boolean(totals.coupon?.needsLogin),
    /** o motivo dito na sacola (boas-vindas e uso único têm textos diferentes) */
    couponLoginReason: totals.coupon?.needsLogin ? totals.coupon.reason : null,
    couponNotFirst: Boolean(totals.coupon?.notFirst),
    /** pediu o prêmio do cartão, mas não tem mais (usou em outro pedido) */
    rewardGone: wantsReward && !hasReward,
    /** prêmio pedido e guardado: OK, falta o produto na sacola ou produto indisponível (null = sem prêmio) */
    rewardStatus: totals.rewardStatus,
    /** nome do produto do prêmio (para "Adicione 1 … na sacola") */
    rewardProductName: rewardProduct?.name ?? null,
    /** sem conta, passou do limite de um produto com estoque (nome do produto) */
    guestTooMany,
    /** a loja cobra por bairro: o endereço tem de dizer o mesmo bairro da taxa */
    hasZones: parseZones(store.deliveryZones).length > 0,
  };
}

/** O dia ou a hora que o pedido vai mesmo guardar (as regras de placeNew): fora do prazo, ou sem agenda para ocupar, a promoção vale por agora */
function dealSlot(raw: string | null | undefined, o: { isService: boolean; timeMode: boolean; items: OrderItem[]; tz: StoreZone }): string | null {
  const s = parseSlot(raw);
  if (!s) return null;
  if (s.time ? o.isService && bookingMinutes(o.items) === 0 : !o.isService) return null;
  return cleanSlot(raw, undefined, o.tz, o.timeMode && s.time ? BOOKING_DAYS_AHEAD : undefined);
}

/** A quantidade pedida combina com o jeito que o item é vendido agora? null = combina */
function amountError(p: CartProduct, l: { qty: number; amount?: number; unit?: MeasureUnit }): string | null {
  if (!p.measure) return l.amount == null ? null : `${p.name}: a loja mudou o jeito de vender este item. Tire da sacola e escolha de novo.`;
  if (l.amount == null || l.qty !== 1) return `${p.name}: este item agora é vendido ${soldByText(p.measure.unit)}. Abra o item e escolha a quantidade.`;
  // o mesmo número noutra medida é outra quantidade (300 g virariam 3 kg)
  if (l.unit && l.unit !== p.measure.unit) return `${p.name}: este item mudou desde que você abriu a sacola e agora é vendido ${soldByText(p.measure.unit)}. Atualize a página e confira a quantidade.`;
  if (validAmount(p.measure, l.amount)) return null;
  return `${p.name}: a loja mudou as quantidades deste item (a partir de ${amountText(p.measure.unit, p.measure.min)}). Atualize a página e escolha de novo.`;
}

/** O desconto que valeu nos itens, como regra: de porcentagem é refeito com o peso certo; de valor fixo continua o mesmo */
function agreedOff(
  t: { discount: number; loyaltyDiscount: number },
  coupon: Pick<CartCoupon, "discountType" | "discountValue"> | null,
  reward: { rules: LoyaltyRules; product: RewardProduct | null },
  deal: Deal | undefined,
  lines: readonly CartLine[],
): AgreedOff | null {
  if (t.loyaltyDiscount > 0) {
    const { rewardType, rewardPercent, maxDiscount, rewardAmount } = reward.rules;
    if (rewardType === "PERCENT") return { pct: rewardPercent, ...(maxDiscount != null ? { max: maxDiscount } : {}) };
    return { pct: 100, max: rewardType === "FIXED" ? (rewardAmount ?? 0) : (reward.product?.price ?? 0) };
  }
  if (deal) {
    // entrega grátis: nada saiu dos itens, e a entrega não muda com o peso (repriceOrder)
    if (deal.discountType === "DELIVERY") return null;
    // em %, é refeita com o peso certo (até o teto dela): o que não participa fica fora da conta. Se só parte do que
    // falta pesar participa (ou nada), e nas promoções em reais, leve e pague, compre e leve e preço especial, continua
    // o valor combinado. Nas faixas vale a que o pedido alcançou
    const tier = deal.discountType === "TIERS" ? tierNow(deal, lines).tier : null;
    const pct = deal.discountType === "PERCENT" ? deal.discountValue : tier?.kind === "PERCENT" ? tier.value : 0;
    const others = lines.filter((l) => !inDeal(deal, l));
    if (pct > 0 && !needsWeighing(others)) {
      const except = others.reduce((sum, l) => sum + l.lineTotal, 0);
      return { pct: Math.min(100, pct), ...(deal.maxOff > 0 ? { max: deal.maxOff } : {}), ...(except ? { except } : {}) };
    }
    return { pct: 100, max: t.discount };
  }
  if (t.discount <= 0 || !coupon) return null;
  return coupon.discountType === "PERCENT" ? { pct: Math.max(0, Math.min(100, coupon.discountValue)) } : { pct: 100, max: coupon.discountValue };
}

/** Opções gravadas no pedido (pedidos antigos não têm) */
function readChosen(raw: unknown): ChosenOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
    .filter((x) => typeof x.name === "string")
    .map((x) => ({
      id: typeof x.id === "string" ? x.id : "",
      group: typeof x.group === "string" ? x.group : "",
      name: String(x.name),
      price: typeof x.price === "number" ? x.price : 0,
      ...(cleanOptionMinutes(x.minutes) ? { minutes: x.minutes as number } : {}),
      ...(x.per === true ? { per: true as const } : {}),
      ...(x.role === "pack" || x.role === "flavor" ? { role: x.role as OptionRole } : {}),
      ...(typeof x.unit === "string" && x.unit ? { unit: x.unit } : {}),
    }));
}

function readAnswered(raw: unknown): Answered[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof (x as Record<string, unknown>).q === "string")
    .map((x) => ({ q: String(x.q), a: typeof x.a === "string" ? x.a : "" }))
    .filter((x) => x.a);
}

const SECTION_MAX = 60;
/** Seção em uma linha só, sem caractere de controle, no tamanho que cabe na comanda */
const cleanSection = (raw: unknown) =>
  typeof raw === "string" ? [...raw.replace(/[\p{Cc}\s]+/gu, " ").trim()].slice(0, SECTION_MAX).join("").trim() : "";

/** Um item gravado; null = não dá para ler (fica de fora) */
function readOrderItem(r: unknown): OrderItem | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  if (typeof o.productId !== "string" || typeof o.name !== "string") return null;
  const measure = readItemMeasure(o.measure);
  // o "≈" sai da medida que falta pesar, não do texto gravado: nunca sobra um item aproximado que ninguém consegue fechar
  const priceType = needsWeighing([{ measure }]) ? "ABOUT" : o.priceType === "FROM" || o.priceType === "QUOTE" ? o.priceType : null;
  const answers = readAnswered(o.answers);
  const section = cleanSection(o.section);
  const units = Array.isArray(o.units) ? o.units.filter((u): u is string => typeof u === "string" && Boolean(u.trim())) : [];
  return {
    productId: o.productId,
    name: o.name,
    qty: typeof o.qty === "number" ? o.qty : 1,
    unitPrice: typeof o.unitPrice === "number" ? o.unitPrice : 0,
    note: typeof o.note === "string" ? o.note : "",
    options: readChosen(o.options),
    ...(units.length ? { units } : {}),
    ...(section ? { section } : {}),
    ...(typeof o.leadDays === "number" && o.leadDays > 0 ? { leadDays: o.leadDays } : {}),
    ...(priceType ? { priceType } : {}),
    ...(measure ? { measure } : {}),
    ...(answers.length ? { answers } : {}),
    ...(typeof o.durationMin === "number" && o.durationMin > 0 ? { durationMin: o.durationMin } : {}),
    ...(typeof o.monthVisits === "number" && o.monthVisits >= 0 ? { monthVisits: o.monthVisits } : {}),
  };
}

/** Lê os itens gravados (JSON) com segurança */
export function readOrderItems(raw: unknown): OrderItem[] {
  return Array.isArray(raw) ? raw.flatMap((r) => readOrderItem(r) ?? []) : [];
}

export const ORDER_HISTORY_LIMIT = 60;

/* ==========================================================================
   Pedido pelo app (entra no painel da loja com status)
   ========================================================================== */

/** WhatsApp do cliente: só dígitos, sem o 55 nem o zero do DDD */
export const phoneField = z
  .string()
  .max(30)
  .transform((v) => phoneDigits(v))
  .refine((d) => d.length >= 10 && d.length <= 11, "Informe seu WhatsApp com DDD.");

export const checkoutSchema = orderInputSchema.extend({
  idemKey: z.string().min(16).max(64).regex(/^[\w-]+$/),
  customer: z.object({
    name: z.string().trim().min(2, "Informe seu nome.").max(80),
    phone: phoneField,
    address: z.string().trim().max(200).default(""),
    reference: z.string().trim().max(140).default(""),
  }),
  /** null só no pedido só de orçamento (o servidor confere: com item de preço, é obrigatório) */
  payment: z.enum(["PIX", "CARD", "CASH"]).nullable(),
  changeFor: z.number().int().min(0).max(CHANGE_FOR_MAX, CHANGE_FOR_WRONG).nullable().default(null),
  /** total que o cliente viu na sacola: se o servidor chegar a outro valor, o pedido não entra */
  expectedTotal: z.number().int().min(0).max(1_000_000_00).optional(),
  /** tempo de atendimento que a sacola mostrou (horário marcado) */
  expectedMinutes: z.number().int().min(0).max(10_000).optional(),
  /** por mês: quantas consultas por mês a sacola mostrou, somando os itens */
  expectedVisits: z.number().int().min(0).max(10_000).optional(),
  /** serviço: dia e período em que o cliente prefere ser atendido ("AAAA-MM-DD|PERÍODO") */
  preferredSlot: z.string().max(24).nullable().optional(),
  /** horário marcado: profissional escolhida (null = sem preferência) */
  professionalId: z.string().max(40).nullable().optional(),
  /** entrega com conta: partes do endereço, para guardar na conta (endereços salvos) */
  addressParts: z
    .object({
      street: z.string().max(120),
      number: z.string().max(12).default(""),
      neighborhood: z.string().max(60).default(""),
      reference: z.string().max(140).default(""),
    })
    .optional()
    // só servem para guardar o endereço na conta: fora do formato, o pedido segue sem elas
    .catch(undefined),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

/**
 * Segredo do link de acompanhamento. Sai do idemKey (gerado no aparelho a cada envio)
 * assinado com o AUTH_SECRET: o mesmo envio repetido recebe o mesmo link, e o banco
 * guarda só o hash (vazar o banco não entrega os links).
 */
export const orderToken = (idemKey: string) =>
  createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`order-link:${idemKey}`).digest("base64url").slice(0, 24);
export const hashOrderToken = (raw: string) => createHash("sha256").update(raw).digest("hex");

export type PlacedOrder = {
  id: string;
  number: number;
  token: string;
  total: number;
  status: OrderStatus;
  /** o pedido está na conta do cliente? (a sessão pode ter acabado com a página aberta, ou o login veio depois) */
  linked: boolean;
  /** reenvio com a mesma chave, mas com a sacola ou os dados mudados: este é o pedido que já tinha chegado */
  changed?: boolean;
  /** este envio não criou pedido: a chave já tinha um */
  resent?: true;
};

const submissionSelect = {
  id: true,
  number: true,
  tokenHash: true,
  storeId: true,
  subtotal: true,
  discount: true,
  loyaltyDiscount: true,
  deliveryCharged: true,
  total: true,
  couponCode: true,
  dealTitle: true,
  status: true,
  userId: true,
  items: true,
  mode: true,
  address: true,
  reference: true,
  payment: true,
  changeFor: true,
  payChangedAt: true,
  customerPhone: true,
  preferredSlot: true,
  slotMinutes: true,
  professionalId: true,
  createdAt: true,
  store: { select: { state: true, offersServices: true, category: { select: { slug: true } } } },
} satisfies Prisma.OrderSelect;
type SavedSubmission = Prisma.OrderGetPayload<{ select: typeof submissionSelect }>;

type SentLine = { productId: string; qty: number; amount?: number; note: string; options: string[]; answers: string[] };
/** produto, observação e opções da linha (sem as respostas) */
const lineBase = (l: SentLine) => [l.productId, cleanNote(l.note), [...new Set(l.options)].sort().join(",")].join("|");

/** itens comparáveis: produto, observação, opções e respostas, somando as quantidades (e as medidas) das linhas iguais */
function linesKey(lines: SentLine[]) {
  const sum = new Map<string, { qty: number; amount: number }>();
  for (const l of lines) {
    const k = `${lineBase(l)}|${JSON.stringify([...l.answers].sort())}`;
    const had = sum.get(k);
    sum.set(k, { qty: (had?.qty ?? 0) + l.qty, amount: (had?.amount ?? 0) + (l.amount ?? 0) });
  }
  return [...sum].map(([k, v]) => `${k}x${v.qty}@${v.amount}`).sort().join(";");
}

/** o que entra sozinho nas opções do pedido (itens do combo, quantidade por medida): o aparelho não manda */
const isAddedPart = (optionId: string) => isComboPart(optionId) || isMeasurePart(optionId);

/** Os valores do pedido como ele entrou: a loja pode já ter pesado quando o reenvio chega */
function askedMoney(saved: SavedSubmission, items: OrderItem[]) {
  if (!items.some((i) => i.measure?.done)) return { subtotal: saved.subtotal, total: saved.total };
  const subtotal = items.reduce((s, i) => s + i.qty * (i.measure ? weighItem({ options: i.options, measure: i.measure }, i.measure.asked).unitPrice : i.unitPrice), 0);
  return repriceOrder(saved, subtotal, savedOff(saved.items));
}
const savedOff = (raw: unknown) => (Array.isArray(raw) ? raw.reduce<AgreedOff | null>((off, i) => off ?? readAgreedOff((i as { off?: unknown } | null)?.off), null) : null);

/**
 * As respostas gravadas são as enviadas? As de perguntas que ainda existem têm de estar todas lá; as de
 * perguntas que a loja apagou só explicam o que sobrou (podem ter sido apagadas antes ou depois do envio).
 */
function answersExplained(saved: string[], live: string[], stale: string[]) {
  const rest = [...saved];
  for (const a of live) {
    const at = rest.indexOf(a);
    if (at < 0) return false;
    rest.splice(at, 1);
  }
  const old = [...stale];
  return rest.every((a) => {
    const at = old.indexOf(a);
    if (at >= 0) old.splice(at, 1);
    return at >= 0;
  });
}

/** O cupom do reenvio é o do pedido gravado? O que muda o total já aparece no total; aqui importa o brinde. */
async function sameCoupon(saved: Pick<SavedSubmission, "couponCode" | "storeId" | "subtotal">, input: CheckoutInput) {
  const sent = normalizeCode(input.coupon);
  if (saved.couponCode) return normalizeCode(saved.couponCode) === sent;
  // com o prêmio do cartão o cupom não entra
  if (!sent || input.useReward) return true;
  // gravado sem cupom: só é mudança se ele teria valido no pedido. Abaixo do mínimo o servidor já ignorava.
  const gifts = await db.coupon.findMany({ where: { storeId: saved.storeId, discountType: "GIFT" }, select: { code: true, minOrder: true } });
  const gift = findCoupon(gifts, sent);
  return !gift || saved.subtotal <= 0 || saved.subtotal < (gift.minOrder ?? 0);
}

/** O horário pedido é o que está gravado? Compara o escolhido, não o que ainda vale agora (a hora pode ter passado). */
function sameSlot(saved: SavedSubmission, items: OrderItem[], raw: CheckoutInput["preferredSlot"]) {
  const key = (v: string | null | undefined) => {
    const s = parseSlot(v);
    return s && `${s.day}|${s.time ?? s.period}`;
  };
  const sent = key(raw);
  if (saved.preferredSlot || !sent) return key(saved.preferredSlot) === sent;
  // gravado sem horário e o reenvio traz um: só é mudança se o servidor teria guardado o horário na hora do
  // pedido. Dia fora do prazo e hora marcada numa sacola só de produtos (não ocupa a agenda) viram "sem horário".
  const timed = storeKindOf({ categorySlug: saved.store.category?.slug, offersServices: saved.store.offersServices }) === "service" && parseSlot(raw)?.time !== undefined;
  if (!cleanSlot(raw, saved.createdAt, storeZone(saved.store.state), timed ? BOOKING_DAYS_AHEAD : undefined)) return true;
  return timed && bookingMinutes(items) === 0;
}

/** Traduz as escolhas de uma linha para os ids de agora: o grupo pode ter virado da loja entre um envio e o outro */
async function choiceIdsNow(saved: Pick<SavedSubmission, "storeId" | "store">, productIds: string[]): Promise<<T extends SentLine>(l: T) => T> {
  const load = (ids: string[]) => (ids.length ? db.product.findMany({ where: { storeId: saved.storeId, id: { in: [...new Set(ids)] } }, select: saleRowSelect }) : []);
  const products = await load(productIds);
  const rows = new Map<string, SaleRow>([...(await load(products.flatMap((p) => parseComboItems(p.comboItems).map((i) => i.productId)))), ...products].map((p) => [p.id, p]));
  const kind = storeKindOf({ categorySlug: saved.store.category?.slug, offersServices: saved.store.offersServices });
  const groups = new Map(
    products.map((p) => {
      const v = saleView(p, rows, kind);
      return [p.id, [...v.options, { choices: v.gone }]] as const;
    }),
  );
  return (l) => ({ ...l, options: currentIds(groups.get(l.productId) ?? [], l.options) });
}

/** O reenvio é o mesmo pedido que já está gravado? (itens, respostas, horário, entrega, contato, pagamento, total e cupom) */
async function sameSubmission(saved: SavedSubmission, input: CheckoutInput) {
  const items = readOrderItems(saved.items);
  const asWas = askedMoney(saved, items);
  // pedidos de antes: ao pesar, o troco que deixava de cobrir o total era apagado
  const changeDropped = saved.changeFor === null && items.some((i) => i.measure?.done);
  // trocada na porta, a forma gravada já não é a que o aparelho mandou
  const doorChanged = saved.payChangedAt !== null;
  const savedLines = items.map((i) => ({
    productId: i.productId,
    qty: i.qty,
    amount: i.measure?.asked,
    note: i.note,
    options: i.options.map((o) => o.id).filter((o) => !isAddedPart(o)),
    answers: (i.answers ?? []).map((a) => a.a),
  }));
  // o pedido guarda pergunta e resposta; o aparelho manda o id da pergunta, que a loja pode ter apagado
  const asked = input.lines.filter((l) => cleanLineAnswers(l.answers)).map((l) => l.productId);
  const products = asked.length ? await db.product.findMany({ where: { id: { in: asked } }, select: { id: true, questions: true } }) : [];
  const questions = new Map(products.map((p) => [p.id, new Set(parseQuestions(p.questions).map((q) => q.id))]));
  const sentLines = input.lines.map((l, i) => {
    const given = Object.entries(cleanLineAnswers(l.answers) ?? {});
    const alive = (id: string) => questions.get(l.productId)?.has(id) ?? false;
    const live = given.filter(([id]) => alive(id)).map(([, a]) => a);
    const stale = given.filter(([id]) => !alive(id)).map(([, a]) => a);
    const line = { productId: l.productId, qty: l.qty, amount: l.amount, note: l.note, options: (l.options ?? []).filter((o) => !isAddedPart(o)), answers: live };
    // o reenvio igual traz as linhas na mesma ordem: a da mesma posição vem primeiro
    const own = [...savedLines.slice(i, i + 1), ...savedLines].find((s) => lineBase(s) === lineBase(line) && answersExplained(s.answers, live, stale));
    return own ? { ...line, answers: own.answers } : line;
  });
  const professional = input.professionalId?.trim();
  const same = (a: SentLine[], b: SentLine[]) => linesKey(a) === linesKey(b);
  if (!same(savedLines, sentLines)) {
    const now = await choiceIdsNow(saved, input.lines.map((l) => l.productId));
    if (!same(savedLines.map(now), sentLines.map(now))) return false;
  }
  return (
    saved.mode === input.mode &&
    (input.mode !== "DELIVERY" || (saved.address === input.customer.address && saved.reference === input.customer.reference)) &&
    saved.customerPhone === input.customer.phone &&
    (doorChanged || saved.payment === input.payment) &&
    // troco só vale no dinheiro (0 = sem troco)
    (input.payment !== "CASH" || changeDropped || doorChanged || (saved.changeFor || null) === (input.changeFor || null)) &&
    sameSlot(saved, items, input.preferredSlot) &&
    // "sem preferência": quem atende foi escolhido pelo servidor
    (!professional || !saved.slotMinutes || saved.professionalId === professional) &&
    (input.expectedTotal == null || asWas.total === input.expectedTotal) &&
    (await sameCoupon({ ...saved, subtotal: asWas.subtotal }, input))
  );
}

/** O pedido já gravado com esta chave (null = a chave é nova), com `changed` se o reenvio mudou alguma coisa */
export async function placedBefore(input: CheckoutInput, userId: string | null): Promise<PlacedOrder | null> {
  const saved = await db.order.findUnique({ where: { idemKey: input.idemKey }, select: submissionSelect });
  if (!saved) return null;
  const token = orderToken(input.idemKey);
  // a chave nasce no aparelho: quem a tem fez o pedido. Pedido sem conta que se perdeu e o
  // cliente entrou na conta antes de reenviar: é o mesmo pedido (antes virava um segundo).
  // Pedido de uma conta continua fechado para outra.
  if ((saved.userId !== null && saved.userId !== userId) || !saved.number || !tokenMatches(saved.tokenHash, token))
    throw new OrderError("Pedido inválido.");
  return {
    id: saved.id,
    number: saved.number,
    token,
    total: saved.total,
    status: saved.status,
    linked: saved.userId !== null,
    resent: true,
    ...((await sameSubmission(saved, input)) ? {} : { changed: true }),
  };
}

/**
 * Grava o pedido (com ou sem conta). Recalcula preços e cupom no servidor, numera
 * na sequência da loja e devolve o link secreto de acompanhamento. Repetir o mesmo
 * `idemKey` (dois toques, rede instável) devolve o pedido já criado; se a sacola mudou
 * entre um envio e outro, ele vem com `changed` (o aparelho não pode mostrar a sacola nova).
 */
export async function createAppOrder(input: CheckoutInput, userId: string | null): Promise<PlacedOrder> {
  const existing = await placedBefore(input, userId);
  if (existing) return existing;
  let refusal: unknown = new OrderError("Não deu para confirmar o pedido. Toque em enviar de novo.");
  try {
    const created = await placeNew(input, userId);
    if (created) return created;
  } catch (e) {
    if (!(e instanceof OrderError) && (e as { code?: string }).code !== "P2002") throw e;
    refusal = e;
  }
  // o outro envio com a mesma chave pode ter entrado no meio: a recusa ("esgotou", "cupom já usado",
  // "horário ocupado") seria pelo próprio pedido do cliente. Devolve ele, com a conferência do reenvio.
  const again = await placedBefore(input, userId);
  if (again) return again;
  throw refusal;
}

/** Horário marcado só vale para quem presta serviço: a loja pode ter desligado a chave com a agenda gravada */
export const bookingOf = (s: { offersServices: boolean; booking: unknown; category: { slug: string } | null }): Booking =>
  parseBooking(storeKindOf({ categorySlug: s.category?.slug, offersServices: s.offersServices }) === "service" ? s.booking : null);

/** Confere e grava um pedido novo. null = outro envio com a mesma chave já gravou (nada foi escrito aqui). */
async function placeNew(input: CheckoutInput, userId: string | null): Promise<PlacedOrder | null> {
  const priced = await priceOrder(input, userId);
  if (!priced.acceptingOrders) throw new OrderError("A loja pausou os pedidos pelo app por enquanto.");
  const { tz } = priced;
  // dia e período (ou hora marcada) do atendimento
  const asked = parseSlot(input.preferredSlot);
  // horário marcado: liga com o funcionamento cadastrado, e só os itens com duração ocupam a agenda
  const timeMode = timeBookingOn(priced.booking, priced.openingHours);
  let slot = cleanSlot(input.preferredSlot, undefined, tz, timeMode && asked?.time ? BOOKING_DAYS_AHEAD : undefined);
  // sacola aberta desde cedo: o período de hoje acabou no meio do caminho (não vira "sem preferência" calado)
  // ou o dia inteiro passou (página aberta depois da meia-noite)
  if (asked && !slot && slotPassed(asked, undefined, tz))
    throw new OrderError(
      asked.day < slotDay(new Date(), 0, tz)
        ? "Esse dia já passou. Escolha outro dia ou horário."
        : asked.time
          ? "Esse horário de hoje já passou. Escolha outro."
          : "Esse período de hoje já passou. Escolha outro dia ou horário.",
    );
  const slotMinutes = timeMode ? bookingMinutes(priced.items) : 0;
  const chosen = parseSlot(slot);
  // loja que não é de serviço: a hora escolhida é um pedido agendado
  const scheduled = !priced.isService && chosen?.time !== undefined;
  if (scheduled && !priced.schedulable) throw new OrderError("A loja não está recebendo pedido agendado para estes itens. Atualize a página.");
  // item vendido só em alguns horários: vale a hora marcada ou, sem agendar, agora
  const sells = (at: Date) => priced.windows.every((w) => onSaleAt(w.windows, at, tz));
  if (scheduled && !isScheduleTime(priced.openingHours, slot, new Date(), sells, tz) && isScheduleTime(priced.openingHours, slot, undefined, undefined, tz)) {
    const off = priced.windows.find((w) => !onSaleAt(w.windows, slotInstant(slot, tz)!, tz))!;
    throw new OrderError(`${off.name}: a loja só vende ${saleText(off.windows)}. Escolha outro horário.`);
  }
  if (scheduled && !isScheduleTime(priced.openingHours, slot, new Date(), sells, tz)) throw new OrderError("A loja não atende mais nesse horário. Escolha outro.");
  if (!scheduled && chosen?.time !== undefined && slotMinutes === 0) {
    // só produtos na sacola: a hora não ocupa nada. Loja que não usa mais horário marcado: a página estava velha
    if (timeMode) slot = null;
    else throw new OrderError("A agenda da loja mudou. Atualize a página e escolha de novo o dia e o horário.");
  }
  const timed = slotMinutes > 0 && chosen?.time !== undefined ? { day: chosen.day, time: chosen.time } : null;
  if (slotMinutes > 0 && !timed) throw new OrderError(BOOKING_MISSING_MESSAGE);
  // a loja mudou o tempo do serviço com a página aberta: o cliente escolheu o horário vendo outra duração
  if (timed && input.expectedMinutes != null && input.expectedMinutes !== slotMinutes)
    throw new OrderError("O tempo do atendimento mudou desde que você abriu a página. Atualize a página e escolha o horário de novo.");
  const monthly = priced.items.filter((i) => i.monthVisits !== undefined);
  if (input.expectedVisits != null && input.expectedVisits !== monthly.reduce((n, i) => n + i.monthVisits!, 0))
    throw new OrderError("O número de consultas por mês mudou desde que você abriu a página. Atualize a página e confira antes de enviar.");
  // cada pacote vira um acompanhamento na ficha, com o começo e a contagem dele
  if (priced.files && monthly.length > 1) throw new OrderError("Cada pacote por mês vai num pedido. Deixe um na sacola e envie; depois, peça o outro.");
  const professionalId = timed ? input.professionalId?.trim() || null : null;
  if (professionalId && !priced.booking.pros.some((p) => p.id === professionalId))
    throw new OrderError("Essa profissional não está mais na agenda da loja. Atualize a página e escolha de novo.");
  // agenda por período: só quando a loja não usa horário marcado
  const periodAgenda = !timeMode && hasAgenda(priced.agenda);
  // só encomenda (todos os itens) ou horário marcado: entra mesmo fora do horário; a loja confirma
  // quando abrir. A pausa do painel ("Recebendo pedidos" desligado) continua valendo para tudo.
  const closed = storeClosedMessage(priced.openingHours, undefined, tz);
  // pedido só de orçamento também: é um pedido de proposta, a loja responde quando abrir
  if (closed && (neverOpens(priced.openingHours) || !allMadeToOrder(priced.items)) && !timed && !scheduled && !quoteOnly(priced.items)) throw new OrderError(closed);
  const off = scheduled ? undefined : priced.windows.find((w) => !onSaleAt(w.windows, new Date(), tz));
  if (off) throw new OrderError(`${off.name}: a loja só vende ${saleText(off.windows)}. Tire da sacola e envie de novo.`);
  // nunca cobra sem o desconto que o cliente viu na sacola
  if (priced.couponGone)
    throw new OrderError("Este cupom não está mais disponível (esgotou ou venceu). Tire o cupom da sacola e envie de novo.");
  if (priced.couponNeedsLogin)
    throw new OrderError(
      priced.couponLoginReason
        ? `${priced.couponLoginReason} Ou tire o cupom e envie de novo.`
        : "Este cupom vale uma vez por cliente. Entre na sua conta para usar, ou tire o cupom e envie de novo.",
    );
  if (priced.couponNotFirst) throw new OrderError(`${FIRST_ORDER_ONLY_MESSAGE} Tire o cupom e envie de novo.`);
  // entrega virando retirada (ou "a combinar") calada: o cliente esperaria em casa e a loja nem teria o endereço
  if (priced.modeGone)
    throw new OrderError(
      `A loja não está mais fazendo ${input.mode === "DELIVERY" ? "entrega" : "retirada"} agora. Atualize a página e escolha outra forma de receber.`,
    );
  if (priced.modeMissing) throw new OrderError("Escolha entrega ou retirada antes de enviar.");
  if (priced.guestTooMany)
    throw new OrderError(`Sem conta, dá para pedir até ${GUEST_STOCK_MAX} unidades de ${priced.guestTooMany}. Entre na sua conta para pedir mais.`);
  // prêmio já usado (outra aba, pedido anterior nesta página): diz isso antes de falar em preço
  if (priced.rewardGone)
    throw new OrderError(
      userId
        ? "O prêmio do cartão fidelidade não está mais disponível. Confira a sacola e envie de novo."
        : "Entre na sua conta para usar o prêmio do cartão fidelidade.",
    );
  // prêmio que não vale neste pedido: recusa antes da transação, o prêmio continua guardado
  if (priced.rewardStatus === "NEEDS_PRODUCT")
    throw new OrderError(`Adicione 1 ${priced.rewardProductName} na sacola para usar o prêmio.`);
  if (priced.rewardStatus === "UNAVAILABLE")
    throw new OrderError("O prêmio desta loja está indisponível no momento. Envie o pedido sem o prêmio.");
  if (priced.dealOver)
    throw new OrderError(
      `A promoção ${priced.dealOver.title} ${priced.dealOver.otherDay ? "não vale no dia ou horário escolhido" : "não está mais valendo"}: agora o total é ${orderTotalText(priced)}. Confira a sacola e envie de novo.`,
    );
  if (priced.dealNeeds)
    throw new OrderError(`A promoção ${priced.dealNeeds.title} só vale ${priced.dealNeeds.cond}: agora o total é ${orderTotalText(priced)}. Confira a sacola e envie de novo.`);
  // preço, taxa ou cupom mudaram entre a sacola e o envio: avisa em vez de cobrar outro valor
  if (input.expectedTotal != null && input.expectedTotal !== priced.total)
    throw new OrderError(`Os preços da loja mudaram: agora o total é ${orderTotalText(priced)}. Confira a sacola e envie de novo.`);
  // sem forma de pagamento só quando nada tem preço (pedido só de orçamento). Depois da conferência
  // de preço: serviço que deixou de ser "a combinar" avisa da mudança, não pede um pagamento escondido
  if (!input.payment && !quoteOnly(priced.items)) throw new OrderError(PAYMENT_MISSING);
  if (input.payment && !priced.accepted.includes(input.payment)) throw new OrderError(paymentRefused(priced.accepted));
  if (priced.mode === "DELIVERY" && input.customer.address.length < 5) throw new OrderError("Informe o endereço de entrega.");
  // ", s/n — Centro": número ou bairro sem a rua não é endereço que a loja encontre
  if (priced.mode === "DELIVERY" && !/^[\p{L}\p{N}]/u.test(input.customer.address)) throw new OrderError("Informe a rua do endereço de entrega.");
  if (!priced.served)
    throw new OrderError(
      priced.neighborhood
        ? `A loja não entrega no bairro ${priced.neighborhood}. Escolha retirada ou outro endereço.`
        : "Escolha o bairro da entrega.",
    );
  const address = priced.mode === "DELIVERY" ? deliveryAddress(input.customer.address, priced.neighborhood, priced.hasZones) : "";
  if (address === null) throw new OrderError("O bairro escolhido não é o mesmo do endereço. Confira o bairro da entrega e envie de novo.");
  const changeFor =
    input.payment === "CASH" && input.changeFor && input.changeFor > 0
      ? input.changeFor < priced.total
        ? (() => {
            throw new OrderError("O troco precisa ser para um valor maior que o total do pedido.");
          })()
        : input.changeFor
      : null;

  const { acceptingOrders: _a, openingHours: _h, tz: _tz, couponGone: _g, served: _s, rewardGone: _r, couponNeedsLogin: _l, couponNotFirst: _f, couponLoginReason: _lr, modeGone: _mg, modeMissing: _mm, guestTooMany: _gt, hasZones: _hz, rewardStatus: _rs, rewardProductName: _rn, agenda, files, booking, schedulable: _sc, isService: _is, windows: _w, accepted: _ac, off: agreed, dealOver: _do, dealNeeds: _dn, ...data } = priced;
  void _do;
  void _dn;
  void _ac;
  void _w;
  void _tz;
  void _sc;
  void _is;
  void _rs;
  void _rn;
  void _gt;
  void _hz;
  void _f;
  void _lr;
  void _mg;
  void _mm;
  // loja com agenda: sem dia e período o pedido passaria por fora das vagas
  if (periodAgenda && !slot) throw new OrderError("Escolha o dia e o período do atendimento antes de enviar.");
  void _l;
  void _r;
  void _s;
  void _a;
  void _h;
  void _g;
  // horário livre, preço certo e nada a combinar: já nasce aceito
  const confirmed = autoConfirms({ booking, timed: timed !== null, mode: priced.mode, leadTimeDays: priced.leadTimeDays, items: priced.items });
  const token = orderToken(input.idemKey);
  // o que baixa do estoque: por medida não usa, mesmo que o produto ainda tenha um número gravado de antes;
  // o combo baixa o dele (se tiver) e o de cada produto que vem nele
  const taking = [
    ...data.items.filter((i) => !i.measure).map((i) => ({ productId: i.productId, qty: i.qty, name: i.name, key: i.variant ?? null })),
    ...data.items.flatMap((i) => (i.parts ?? []).map((p) => ({ productId: p.productId, qty: p.qty * i.qty, name: `${p.name} (${i.name})`, key: null }))),
  ];
  const created = await retryLockConflict(() => db.$transaction(async (tx) => {
    // Ordem das travas, a mesma em todo pedido: loja, cupom, cartão fidelidade, produtos (por id).
    // A loja vem primeiro porque o número do pedido (orderSeq) precisa dela de qualquer jeito, e
    // "Organizar cardápio" e a importação também travam a loja antes dos produtos. Com ordens
    // diferentes, dois envios juntos se esperavam para sempre e o banco derrubava um (deadlock).
    // Também garante que dois envios juntos não pegam a mesma última vaga da agenda.
    // Antes de todas, a conta: quem está apagando a dele (eraseAccount) espera este pedido entrar, ou este não entra.
    if (userId) {
      const [account] = await tx.$queryRaw<{ active: boolean }[]>`SELECT "active" FROM "User" WHERE "id" = ${userId} FOR KEY SHARE`;
      if (!account?.active) throw new OrderError("Esta conta não está mais ativa. Atualize a página e envie de novo.");
    }
    await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${priced.storeId} FOR UPDATE`;
    // reenvio que esperou a trava enquanto o primeiro gravava: sai antes de gastar cupom, prêmio, vaga ou estoque
    if (await tx.order.findUnique({ where: { idemKey: input.idemKey }, select: { id: true } })) return null;
    if (data.couponId) await consumeCoupon(tx, data.couponId, priced.storeId, userId);
    // a loja apagou ou pausou a promoção enquanto o pedido entrava
    if (data.dealId && !(await tx.$queryRaw<unknown[]>`SELECT 1 FROM "StoreDeal" WHERE "id" = ${data.dealId} AND "active" FOR SHARE`).length)
      throw new OrderError(`A promoção ${data.dealTitle} não está mais valendo. Confira a sacola e envie de novo.`);
    if (data.loyaltyDiscount > 0 && !(userId && (await spendReward(tx, priced.storeId, userId))))
      throw new OrderError("O prêmio do cartão fidelidade acabou de ser usado em outro pedido. Confira a sacola e envie de novo.");
    // agenda do prestador: o período pode ter lotado enquanto a sacola estava aberta
    if (periodAgenda || (slot && !timed)) {
      const closed = await closedPeriods(tx, { id: priced.storeId, openingHours: priced.openingHours, byHour: priced.isService && (timeMode || files) }, undefined, tz);
      const refusal = slotRefusal(periodAgenda ? agenda : {}, periodAgenda ? await countSlots(tx, priced.storeId, undefined, tz) : {}, slot, undefined, tz, closed);
      if (refusal) throw new OrderError(refusal);
    }
    // horário marcado: confere de novo com a loja travada (outro cliente pode ter pego o horário)
    const slotQuery = timed
      ? { ...timed, openingHours: priced.openingHours, step: priced.booking.step, minutes: slotMinutes, pros: priced.booking.pros, pro: professionalId, tz }
      : null;
    // fora do funcionamento, do passo, da folga de 30 min ou do dia da profissional: nunca esteve livre
    if (slotQuery && !pickProfessional({ ...slotQuery, busy: [] })) throw new OrderError(BOOKING_GONE_MESSAGE);
    const who = slotQuery ? pickProfessional({ ...slotQuery, busy: await busyBlocks(tx, priced.storeId, undefined, tz) }) : null;
    if (slotQuery && !who) throw new OrderError(BOOKING_TAKEN_MESSAGE);
    const pro = who && who !== "none" ? who : null;
    // a loja não confere um por um: uma pessoa só não pode encher a agenda
    if (timed && booking.auto && (await openSlots(tx, priced.storeId, input.customer.phone, userId, tz)) >= MAX_OPEN_SLOTS)
      throw new OrderError(`Você já tem ${MAX_OPEN_SLOTS} horários marcados nesta loja. Para marcar mais, fale com ela pelo WhatsApp.`);
    // roupa: baixa o tamanho e a cor de cada linha; as outras peças seguem pelo estoque comum
    const sized = await takeVariants(tx, priced.storeId, taking);
    const plain = await reserveStock(tx, priced.storeId, taking.filter((t) => !sized.has(t.productId)));
    const stocked = new Set([...sized, ...plain]);
    // por último, com tudo o mais certo: assim a resposta sobre o WhatsApp só sai para um pedido que entraria
    if (data.couponId) await checkCouponPhone(tx, data.couponId, priced.storeId, input.customer.phone);
    const toWeigh = data.items.findIndex((i) => needsWeighing([i]));
    const items = data.items.map((i, n) => ({
      ...i,
      stocked: !i.measure && stocked.has(i.productId),
      ...(agreed && n === toWeigh ? { off: agreed } : {}),
      ...(i.parts ? { parts: i.parts.map((p) => ({ ...p, stocked: stocked.has(p.productId) })) } : {}),
    }));
    const seq = await tx.store.update({
      where: { id: priced.storeId },
      data: { orderSeq: { increment: 1 } },
      select: { orderSeq: true },
    });
    const order = await tx.order.create({
      data: {
        ...data,
        items,
        userId,
        channel: "APP",
        // o cliente concorda com os termos ao enviar (aviso acima do botão da sacola)
        termsVersion: TERMS_VERSION,
        number: seq.orderSeq,
        status: confirmed ? "ACCEPTED" : "NEW",
        acceptedAt: confirmed ? new Date() : null,
        tokenHash: hashOrderToken(token),
        idemKey: input.idemKey,
        customerName: input.customer.name,
        customerPhone: input.customer.phone,
        address,
        reference: priced.mode === "DELIVERY" ? input.customer.reference : "",
        payment: input.payment,
        changeFor,
        // Pix pelo app: a chave fica congelada no pedido (trocar a chave depois não muda este pedido)
        pixKey: input.payment === "PIX" ? priced.pixKey : null,
        // preferência do cliente (dia fora do prazo ou texto estranho vira "sem preferência")
        preferredSlot: slot,
        slotMinutes: timed ? slotMinutes : null,
        professionalId: pro?.id ?? null,
        professionalName: pro?.name ?? null,
        lines: {
          create: data.items.map((i) => ({
            productId: i.productId,
            name: i.name,
            qty: i.qty,
            unitPrice: i.unitPrice,
            note: i.note,
            options: i.options,
          })),
        },
      },
      select: { id: true, number: true, total: true, status: true },
    });
    // cada produto conta para o "Mais pedidos" da loja
    const productIds = [...new Set(data.items.map((i) => i.productId))].slice(0, 20);
    if (productIds.length)
      await tx.storeEvent.createMany({
        data: productIds.map((refId) => ({ storeId: priced.storeId, type: "PRODUCT_ORDER", source: "DIRECT", refId })),
      });
    return { id: order.id, number: order.number!, token, total: order.total, status: order.status, linked: userId !== null };
  })).catch(async (e) => {
    throw e instanceof VariantError ? new OrderError(await soldOutText(taking, e.message)) : e;
  });
  // nasceu confirmado: vale como o aceite da loja
  if (created?.status === "ACCEPTED") autoLinkLater(created.id);
  // prêmio gasto: o cartão na Carteira do Google mostra um prêmio a menos
  if (created && data.loyaltyDiscount > 0 && userId) {
    const uid = userId;
    inBackground(() => syncWalletCardOf(priced.storeId, uid));
  }
  return created;
}

/** Horários que ainda vão acontecer desta pessoa na loja (pela conta ou pelo WhatsApp, com e sem o nono dígito) */
async function openSlots(tx: Prisma.TransactionClient, storeId: string, phone: string, userId: string | null, tz: StoreZone): Promise<number> {
  const rows = await tx.order.findMany({
    where: {
      storeId,
      status: { in: OPEN_ORDER_STATUS },
      slotMinutes: { not: null },
      preferredSlot: { gte: slotDay(new Date(), 0, tz) },
      OR: [{ customerPhone: { in: mobileForms(phone) } }, ...(userId ? [{ userId }] : [])],
    },
    select: { preferredSlot: true },
  });
  return rows.filter((r) => {
    const s = parseSlot(r.preferredSlot);
    return s && !slotPassed(s, undefined, tz);
  }).length;
}

/**
 * Fora do horário cadastrado a loja não recebe pedido. Loja sem horário cadastrado
 * continua valendo só a chave "Recebendo pedidos" do painel.
 */
export function storeClosedMessage(openingHours: string, at = new Date(), tz: StoreZone = DEFAULT_ZONE): string | null {
  if (Object.keys(parseHours(openingHours)).length === 0) return null;
  const state = openState(openingHours, at, tz);
  if (state.open) return null;
  const when = ` ${state.label.replace(/^Abre/, "Ela abre")}.`;
  return `A loja está fechada agora.${when} Seu carrinho fica guardado.`;
}

/**
 * Gasta uma unidade do cupom dentro da transação do pedido. Recusa se esgotou no meio do
 * caminho, se o cupom é de uso único e o cliente está sem conta, ou se esta conta já usou o
 * cupom. O WhatsApp é conferido no fim da transação (checkCouponPhone).
 */
async function consumeCoupon(tx: Prisma.TransactionClient, couponId: string, storeId: string, userId: string | null) {
  // A loja já chega travada (createAppOrder): ela pode ter dois cupons de boas-vindas, e só a trava
  // de cada cupom deixaria dois "primeiros pedidos" (um com cada) passarem juntos.
  // Trava a linha do cupom: dois pedidos ao mesmo tempo com cupom de uso único não passam juntos.
  await tx.$queryRaw`SELECT 1 FROM "Coupon" WHERE "id" = ${couponId} FOR UPDATE`;
  const coupon = await tx.coupon.findUnique({ where: { id: couponId }, select: { oncePerCustomer: true, firstOrderOnly: true, userId: true } });
  // cupom pessoal (indicação): só a conta que ganhou
  if (!coupon || (coupon.userId && coupon.userId !== userId)) throw new OrderError("Este cupom não está mais disponível. Tire o cupom e envie de novo.");
  // sem conta o limite seria só o WhatsApp digitado, fácil de trocar a cada pedido
  if (coupon.firstOrderOnly && !userId)
    throw new OrderError("Este cupom é para o primeiro pedido na loja. Entre na sua conta para usar.");
  if (coupon.oncePerCustomer && !userId)
    throw new OrderError("Este cupom vale uma vez por cliente. Entre na sua conta para usar.");
  // boas-vindas: nenhum pedido anterior (não cancelado) desta conta nesta loja.
  // Conferido aqui, com o cupom travado, para dois "primeiros pedidos" juntos não passarem.
  if (userId && (await couponUsedBy(tx, { id: couponId, ...coupon }, storeId, { userId }))) throw new OrderError(couponUsedText(coupon));
  const res = await tx.coupon.updateMany({
    where: { id: couponId, OR: [{ maxUses: null }, { uses: { lt: tx.coupon.fields.maxUses } }] },
    data: { uses: { increment: 1 } },
  });
  if (res.count === 0) throw new OrderError("Este cupom acabou de esgotar. Tire o cupom e envie de novo.");
}

const couponUsedText = (c: { firstOrderOnly: boolean }) =>
  c.firstOrderOnly ? `${FIRST_ORDER_ONLY_MESSAGE} Tire o cupom e envie de novo.` : "Você já usou este cupom. Tire o cupom e envie de novo.";

/**
 * Este cliente (conta ou WhatsApp) já gastou a vez dele neste cupom? Pedido cancelado não conta. Vale também o que ele
 * usou com uma conta que apagou: pela conta, os dados dela (buyerOf); pelo pedido, o WhatsApp digitado.
 */
async function couponUsedBy(
  tx: Prisma.TransactionClient,
  coupon: { id: string; oncePerCustomer: boolean; firstOrderOnly: boolean },
  storeId: string,
  who: { userId: string } | { customerPhone: string },
) {
  const status = { not: "CANCELLED" } as const;
  if (coupon.firstOrderOnly && (await tx.order.count({ where: { storeId, status, ...who } }))) return true;
  if (coupon.oncePerCustomer && (await tx.order.count({ where: { couponId: coupon.id, status, ...who } }))) return true;
  if (!coupon.firstOrderOnly && !coupon.oncePerCustomer) return false;
  if ("customerPhone" in who) return erasedCouponUse(tx, coupon, storeId, { phones: [who.customerPhone] });
  return erasedCouponUse(tx, coupon, storeId, await buyerOf(tx, who.userId));
}

/** O WhatsApp do pedido já usou o cupom (com outra conta ou sem conta)? A trava do cupom é a de consumeCoupon */
async function checkCouponPhone(tx: Prisma.TransactionClient, couponId: string, storeId: string, phone: string) {
  const coupon = await tx.coupon.findUniqueOrThrow({ where: { id: couponId }, select: { id: true, oncePerCustomer: true, firstOrderOnly: true } });
  if (await couponUsedBy(tx, coupon, storeId, { customerPhone: phone })) throw new PhoneCouponError(couponUsedText(coupon));
}

/**
 * Endereço que vai para a loja, sempre com o bairro da taxa cobrada no fim ("Rua A, 10 — Centro").
 * null = o endereço diz um bairro e a taxa foi calculada com outro. Loja sem taxa por bairro: fica como veio.
 */
export function deliveryAddress(address: string, neighborhood: string, hasZones: boolean): string | null {
  if (!hasZones) return address;
  const hood = hoodKey(neighborhood);
  if (hood && hoodKey(address).endsWith(` — ${hood}`)) return address;
  // outro bairro no fim do endereço
  if (address.includes(" — ")) return null;
  return hood ? `${address} — ${neighborhood}` : address;
}

/**
 * Baixa o estoque dos produtos com controle (stock != null) dentro da transação do
 * pedido. A condição "stock >= qty" no próprio UPDATE evita vender a mesma última
 * unidade para dois clientes; chegando a 0 o produto sai de venda.
 */
async function reserveStock(tx: Prisma.TransactionClient, storeId: string, items: { productId: string; qty: number; name: string }[]) {
  /** produtos que tiveram o estoque baixado */
  const stocked = new Set<string>();
  const need = new Map<string, { qty: number; name: string }>();
  for (const i of items) {
    const cur = need.get(i.productId);
    need.set(i.productId, { qty: (cur?.qty ?? 0) + i.qty, name: i.name });
  }
  // sempre na ordem do id: duas sacolas [A, B] e [B, A] não travam uma à outra
  for (const [productId, { qty, name }] of [...need].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
    const done = await tx.$executeRaw`
      UPDATE "Product" SET "stock" = "stock" - ${qty}, "available" = ("stock" - ${qty}) > 0, "updatedAt" = now()
      WHERE "id" = ${productId} AND "storeId" = ${storeId} AND "stock" IS NOT NULL AND "stock" >= ${qty}`;
    if (done) {
      stocked.add(productId);
      continue;
    }
    const p = await tx.product.findUnique({ where: { id: productId }, select: { stock: true } });
    if (p?.stock == null) continue; // sem controle de estoque
    throw new OrderError(
      p.stock <= 0
        ? `${name} acabou de esgotar. Tire da sacola e envie de novo.`
        : `Só ${p.stock === 1 ? "resta 1 unidade" : `restam ${p.stock} unidades`} de ${name}. Ajuste a quantidade na sacola.`,
    );
  }
  return stocked;
}

/**
 * Pedido cancelado devolve o estoque que ele baixou (e volta à venda o que tinha esgotado por
 * isso). Pedido antigo, sem a marca `stocked` nos itens, devolve todas as linhas, como antes.
 */
async function releaseStock(tx: Prisma.TransactionClient, orderId: string, rawItems: unknown) {
  const marked = Array.isArray(rawItems) && rawItems.some((i) => i && typeof i === "object" && typeof (i as { stocked?: unknown }).stocked === "boolean");
  const lines = marked
    ? (rawItems as Record<string, unknown>[])
        // os produtos de um combo também voltam (quantidade do combo × quantos vêm nele)
        .flatMap((i) => [i, ...(Array.isArray(i?.parts) ? i.parts.map((p) => ({ ...p, qty: Number(p?.qty) * Number(i.qty) })) : [])] as Record<string, unknown>[])
        .filter((i) => i?.stocked === true && typeof i.productId === "string" && typeof i.qty === "number")
        .map((i) => ({ productId: i.productId as string, qty: i.qty as number, variant: i.variant }))
    : (await tx.orderItem.findMany({ where: { orderId, productId: { not: null } }, select: { productId: true, qty: true } })).map((l) => ({ ...l, productId: l.productId! }));
  const back = new Map<string, number>();
  // roupa volta no tamanho e na cor que saiu; o que sobra volta no estoque da peça
  for (const l of await returnVariants(tx, lines)) back.set(l.productId, (back.get(l.productId) ?? 0) + l.qty);
  // na ordem do id, igual ao pedido
  for (const [productId, qty] of [...back].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)))
    await tx.$executeRaw`
      UPDATE "Product" SET "available" = CASE WHEN "stock" <= 0 THEN true ELSE "available" END,
        "stock" = "stock" + ${qty}, "updatedAt" = now()
      WHERE "id" = ${productId} AND "stock" IS NOT NULL`;
}

/** Pedido cancelado devolve a unidade do cupom */
async function releaseCoupon(tx: Prisma.TransactionClient, couponId: string | null) {
  if (couponId) await tx.coupon.updateMany({ where: { id: couponId, uses: { gt: 0 } }, data: { uses: { decrement: 1 } } });
}

/** Pedido cancelado sai do "Mais pedidos": apaga a marca que ele deixou em cada produto */
async function dropOrderEvents(tx: Prisma.TransactionClient, storeId: string, createdAt: Date, productIds: string[]) {
  for (const refId of productIds) {
    const ev = await tx.storeEvent.findFirst({
      where: {
        storeId,
        type: "PRODUCT_ORDER",
        refId,
        createdAt: { gte: new Date(createdAt.getTime() - 60_000), lte: new Date(createdAt.getTime() + 60_000) },
      },
      select: { id: true },
    });
    if (ev) await tx.storeEvent.delete({ where: { id: ev.id } });
  }
}

const undoSelect = { id: true, storeId: true, clientId: true, userId: true, loyaltyDiscount: true, couponId: true, createdAt: true, items: true } as const;
type Undoable = Prisma.OrderGetPayload<{ select: typeof undoSelect }>;
type Undone = { restocked: string[]; rewardBack: { storeId: string; userId: string } | null; client: Parameters<typeof orderGoneLater>[0] | null };

/** Desfaz o que o pedido gastou (cupom, prêmio do cartão, estoque, "Mais pedidos"), dentro da transação */
async function undoOrder(tx: Prisma.TransactionClient, o: Undoable): Promise<Undone> {
  await releaseCoupon(tx, o.couponId);
  await refundReward(o.id, tx);
  await releaseStock(tx, o.id, o.items);
  // todos os produtos do pedido saem do "Mais pedidos", com ou sem controle de estoque
  const lines = await tx.orderItem.findMany({ where: { orderId: o.id, productId: { not: null } }, select: { productId: true } });
  const ordered = [...new Set(lines.map((l) => l.productId!))];
  await dropOrderEvents(tx, o.storeId, o.createdAt, ordered);
  // item de combo que voltou ao estoque também avisa quem estava esperando
  const inCombos = (Array.isArray(o.items) ? (o.items as { parts?: ComboPart[] }[]) : []).flatMap((i) => (i?.parts ?? []).map((p) => p.productId));
  const restocked = [...new Set([...ordered, ...inCombos])];
  return { restocked, rewardBack: o.loyaltyDiscount > 0 && o.userId ? { storeId: o.storeId, userId: o.userId } : null, client: o.clientId ? { id: o.id, storeId: o.storeId, clientId: o.clientId } : null };
}

/** Depois da transação: o prêmio que voltou aparece na Carteira; quem esperava o produto é avisado; o acompanhamento e a ficha vazia que nasceram do pedido saem */
function afterUndo(undone: Undone | null) {
  if (!undone) return;
  const back = undone.rewardBack;
  if (back) inBackground(() => syncWalletCardOf(back.storeId, back.userId));
  alertBackInStockLater(undone.restocked);
  if (undone.client) orderGoneLater(undone.client);
}

/**
 * Cancela e desfaz tudo o que o pedido gastou (cupom, prêmio do cartão, estoque, "Mais pedidos")
 * numa transação só: ou fica tudo certo, ou nada muda e dá para tentar de novo.
 */
export async function cancelOrderWhere(where: Prisma.OrderWhereInput, data: Prisma.OrderUpdateManyMutationInput) {
  let undone: Undone | null = null;
  const done = await db.$transaction(async (tx) => {
    undone = null;
    const o = await tx.order.findFirst({ where, select: undoSelect });
    if (!o) return false;
    const res = await tx.order.updateMany({ where: { ...where, id: o.id }, data: { ...data, status: "CANCELLED", cancelledAt: new Date() } });
    if (!res.count) return false;
    await closeTrack(tx, { orderId: o.id });
    await closeOffer(tx, { orderId: o.id });
    await closeFail(tx, { orderId: o.id });
    await dropWaiting(tx, [o.storeId], [o.id]);
    undone = await undoOrder(tx, o);
    return true;
  });
  if (done) afterUndo(undone);
  return done;
}

/**
 * A loja apaga o pedido de vez (para limpar pedidos de teste): some do painel, do histórico
 * e dos relatórios. O que ele ainda segurava (cupom, prêmio, estoque, "Mais pedidos") volta
 * antes; pedido cancelado já devolveu tudo no cancelamento. Selo de fidelidade já dado fica.
 * Devolve o pedido apagado (para tirar da agenda do Google) ou null se não era desta loja.
 */
export async function deleteOrderByStore(storeId: string, orderId: string) {
  let undone: Undone | null = null;
  const deleted = await db.$transaction(async (tx) => {
    undone = null;
    const o = await tx.order.findFirst({ where: { id: orderId, storeId }, select: { ...undoSelect, status: true, preferredSlot: true } });
    if (!o) return null;
    if (o.status !== "CANCELLED") undone = await undoOrder(tx, o);
    // a falta cancela o pedido sem encerrar o acompanhamento: apagado, ele acaba também
    else if (o.clientId) undone = { restocked: [], rewardBack: null, client: { id: o.id, storeId, clientId: o.clientId, keep: true } };
    // o concluído já foi atendido e pago: o acompanhamento segue sem o pedido, com as consultas que faltam
    if (o.status === "COMPLETED") {
      const born = { storeId, orderId: o.id };
      if (parseSlot(o.preferredSlot)) await tx.clientPlan.updateMany({ where: { ...born, visits: { gt: 1 } }, data: { visits: { decrement: 1 } } });
      await tx.clientPlan.updateMany({ where: born, data: { orderId: null } });
    }
    // o status não mudou no meio do caminho (senão desfaria duas vezes)
    const res = await tx.order.deleteMany({ where: { id: o.id, storeId, status: o.status } });
    if (!res.count) throw new OrderError("O pedido acabou de mudar. Tente apagar de novo.");
    await dropWaiting(tx, [storeId], [o.id]);
    return { id: o.id, storeId: o.storeId, preferredSlot: o.preferredSlot };
  });
  if (deleted) afterUndo(undone);
  return deleted;
}

/** Confere o token do link contra o hash salvo, sem vazar tempo de comparação */
export function tokenMatches(expectedHash: string | null, given: string | null | undefined) {
  if (!expectedHash || !given || given.length > 200) return false;
  const a = Buffer.from(expectedHash);
  const b = Buffer.from(hashOrderToken(given));
  return a.length === b.length && timingSafeEqual(a, b);
}

const trackingSelect = {
  id: true,
  storeId: true,
  clientId: true,
  userId: true,
  tokenHash: true,
  number: true,
  status: true,
  channel: true,
  items: true,
  itemCount: true,
  subtotal: true,
  discount: true,
  deliveryCharged: true,
  total: true,
  mode: true,
  couponCode: true,
  dealTitle: true,
  loyaltyDiscount: true,
  customerName: true,
  address: true,
  reference: true,
  payment: true,
  changeFor: true,
  payFrom: true,
  payChangedAt: true,
  pixKey: true,
  pixClaimedAt: true,
  paidAt: true,
  etaMinutes: true,
  leadTimeDays: true,
  preferredSlot: true,
  slotMinutes: true,
  slotMoves: true,
  professionalName: true,
  acceptedAt: true,
  readyAt: true,
  completedAt: true,
  cancelledAt: true,
  cancelledBy: true,
  cancelReason: true,
  storeRemindedAt: true,
  createdAt: true,
  updatedAt: true,
  handoff: { select: { code: true, leftWith: true } },
  courierId: true,
  track: { select: trackSelect },
  fail: { select: failSelect },
  store: {
    select: { id: true, slug: true, name: true, city: true, state: true, logoUrl: true, brandColor: true, whatsapp: true, phone: true, address: true, openingHours: true, offersServices: true, booking: true, category: { select: { slug: true } } },
  },
} satisfies Prisma.OrderSelect;

/**
 * Pedido para a tela de acompanhamento: quem fez (logado) ou quem tem o link.
 * Nunca devolve o token nem o telefone do cliente.
 */
export async function getTrackedOrder(id: string, token: string | null | undefined, viewerId: string | null) {
  if (typeof id !== "string" || id.length > 40) return null;
  const o = await db.order.findUnique({ where: { id }, select: trackingSelect });
  if (!o || o.channel !== "APP") return null;
  const allowed = (viewerId && o.userId === viewerId) || tokenMatches(o.tokenHash, token);
  if (!allowed) return null;
  const { tokenHash: _t, userId: _u, pixKey: _k, pixClaimedAt: _c, paidAt: _p, slotMoves: _m, courierId: _w, payFrom: _f, payChangedAt: _a, storeId: _s, clientId: _l, ...rest } = o;
  const { booking: _b, ...store } = o.store;
  void [_t, _u, _k, _c, _p, _m, _b, _w, _f, _a, _s, _l];
  const tz = storeZone(o.store.state);
  // quem está vendo pode avaliar a loja por este pedido: ele é sem conta (liga à conta ao confirmar) ou é seu
  const claimable = o.userId === null || (!!viewerId && o.userId === viewerId);
  const items = readOrderItems(o.items);
  // Pix da loja: o que a tela mostra (a chave crua não sai daqui; vai só dentro do copia-e-cola)
  const pix = orderPixView({ ...o, items });
  // até quando quem pediu troca ou cancela o horário sozinho (null = só falando com a loja)
  const change: SlotChange | null = slotChange({ ...o, tz }, bookingOf(o.store));
  // as consultas que a loja marcou pelo pacote: só para quem pediu (a chave de um pedido que já é de uma conta não basta)
  const pack = claimable ? ((await packsOf([o])).get(o.id) ?? null) : null;
  return { ...rest, store, tz, claimable, items, pix, change, pack, payChange: payChangeOf(o), track: orderTrackView(o), fail: customerFail(o) };
}
/** Só a posição da entrega, com a mesma permissão de getTrackedOrder. null = sem acesso. `viewer` só é lido se o link não bastar */
export async function readOrderTrack(id: string, token: string | null, viewer: () => Promise<string | null>) {
  const o = await db.order.findUnique({ where: { id }, select: { channel: true, userId: true, tokenHash: true, status: true, mode: true, courierId: true, track: { select: trackSelect } } });
  if (!o || o.channel !== "APP") return null;
  if (!tokenMatches(o.tokenHash, token) && (!o.userId || o.userId !== (await viewer()))) return null;
  return { track: orderTrackView(o) };
}

export type TrackedOrder = NonNullable<Awaited<ReturnType<typeof getTrackedOrder>>>;

/** Cliente pede aviso no celular quando o pedido mudar (só enquanto está em andamento) */
export async function watchOrder(
  orderId: string,
  token: string | null,
  viewerId: string | null,
  sub: { endpoint: string; p256dh: string; auth: string },
) {
  const o = await db.order.findUnique({ where: { id: orderId }, select: { id: true, userId: true, tokenHash: true, status: true, channel: true } });
  if (!o || o.channel !== "APP" || !((viewerId && o.userId === viewerId) || tokenMatches(o.tokenHash, token)))
    throw new OrderError("Pedido não encontrado.");
  if (!OPEN_ORDER_STATUS.includes(o.status)) throw new OrderError("Este pedido já terminou.");
  const already = await isWatchingOrder(o.id, sub.endpoint);
  await db.orderWatch.upsert({
    where: { orderId_endpoint: { orderId: o.id, endpoint: sub.endpoint } },
    update: { p256dh: sub.p256dh, auth: sub.auth },
    create: { orderId: o.id, ...sub },
  });
  if (!already) await touchReach({ id: o.id });
  // poucos aparelhos por pedido: mantém os 5 mais recentes
  const extra = await db.orderWatch.findMany({ where: { orderId: o.id }, orderBy: { createdAt: "desc" }, skip: 5, select: { id: true } });
  if (extra.length) await db.orderWatch.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
}

/** Este aparelho já pediu aviso deste pedido? */
export const isWatchingOrder = (orderId: string, endpoint: string) =>
  db.orderWatch.count({ where: { orderId, endpoint } }).then((n) => n > 0);

export async function unwatchOrder(orderId: string, endpoint: string) {
  if ((await db.orderWatch.deleteMany({ where: { orderId, endpoint } })).count) await touchReach({ id: orderId });
}


/** Dados que mudam (para a tela de acompanhamento atualizar sozinha) */
export function trackingSnapshot(o: TrackedOrder) {
  return {
    status: o.status,
    mode: o.mode,
    etaMinutes: o.etaMinutes,
    /** encomenda: prazo em dias (null = pronta entrega) */
    leadTimeDays: o.leadTimeDays,
    /** pedido agendado: dia e hora combinados (null = para agora) */
    scheduledSlot: isScheduled(o) ? o.preferredSlot : null,
    /** serviço com hora marcada na agenda */
    bookedSlot: isTimedSlot(o.preferredSlot) && !isScheduled(o) ? o.preferredSlot : null,
    /** remarcar ou cancelar o horário pela tela (null = só falando com a loja) */
    change: o.change,
    acceptedAt: o.acceptedAt?.toISOString() ?? null,
    readyAt: o.readyAt?.toISOString() ?? null,
    completedAt: o.completedAt?.toISOString() ?? null,
    cancelledAt: o.cancelledAt?.toISOString() ?? null,
    cancelledBy: o.cancelledBy,
    cancelReason: o.cancelReason,
    /** a loja já foi lembrada deste pedido parado */
    storeReminded: o.storeRemindedAt !== null,
    /** a forma pode mudar na porta: a tela aberta precisa da atual */
    payment: o.payment,
    changeFor: o.changeFor,
    /** a troca feita na entrega (null = não houve), sem dizer quem mudou */
    payChange: o.payChange,
    /** Pix da loja pelo app (null = este pedido não tem) */
    pix: o.pix,
    /** código que o cliente diz a quem entrega (null = este pedido não tem, ou já terminou) */
    code: o.status === "ACCEPTED" || o.status === "READY" ? (o.handoff?.code ?? null) : null,
    /** entregue a outra pessoa: com quem ficou */
    leftWith: o.status === "COMPLETED" ? (o.handoff?.leftWith ?? null) : null,
    /** "Estou chegando" e onde está a entrega (null = nada a mostrar). A posição nova não muda updatedAt */
    track: o.track,
    /** quem entrega não conseguiu, ou o pedido voltou para a loja (null = nada a mostrar) */
    fail: o.fail,
    /** as consultas do pacote deste pedido (null = não tem). Mudam sem mexer no updatedAt */
    pack: o.pack,
    /** fuso da cidade da loja: as horas do pedido são no relógio dela */
    tz: o.tz,
    updatedAt: o.updatedAt.toISOString(),
  };
}

/** Para o HTML da página: o aparelho guarda a página por dias para abrir sem internet, e a posição de quem entrega não pode ficar nela */
export function pageSnapshot(o: TrackedOrder) {
  const snap = trackingSnapshot(o);
  return { ...snap, track: snap.track?.spot ? { ...snap.track, spot: null, later: true } : snap.track };
}

/* ------------------------------ mudanças de status ------------------------------ */

const STAMP: Partial<Record<OrderStatus, "acceptedAt" | "readyAt" | "completedAt">> = {
  ACCEPTED: "acceptedAt",
  READY: "readyAt",
  COMPLETED: "completedAt",
};

/**
 * Loja avança o pedido um passo (NEW→ACCEPTED→READY→COMPLETED). A troca é
 * condicional ao status atual: dois aparelhos da loja clicando juntos não pulam etapas.
 * `courierId`: só avança se o pedido ainda estiver com este entregador.
 * `by`: quem confirmou a entrega e como (fica gravado ao concluir).
 * `seen`: o horário e a profissional que a tela mostrava; o cliente pode ter trocado com o quadro aberto. Tela antiga não manda.
 */
export async function advanceOrder(
  storeId: string,
  orderId: string,
  from: OrderStatus,
  etaMinutes?: number | null,
  courierId?: string | null,
  by?: ConfirmedBy,
  seen?: { slot: string | null; pro: string | null },
) {
  return moveOrder(storeId, orderId, [from], { etaMinutes, courierId, by, seen });
}

/** Do aceito direto ao concluído, tudo ou nada. Com alguém para levar não vale: a entrega termina com o código do cliente */
export const finishOrder = (storeId: string, orderId: string, by: ConfirmedBy, seen?: { slot: string | null; pro: string | null }) => moveOrder(storeId, orderId, ["ACCEPTED", "READY"], { by, seen, alone: true });
export const WITH_COURIER = "Este pedido está com quem entrega. Avise quando sair e conclua depois.";

/** `steps`: a situação de onde sai cada passo. `alone`: só se ninguém foi escolhido para levar */
async function moveOrder(storeId: string, orderId: string, steps: readonly OrderStatus[], { etaMinutes, courierId, by, seen, alone }: { etaMinutes?: number | null; courierId?: string | null; by?: ConfirmedBy; seen?: { slot: string | null; pro: string | null }; alone?: boolean }) {
  const to = ORDER_NEXT[steps[steps.length - 1]];
  if (!to) throw new OrderError("Este pedido já foi finalizado.");
  // o valor só fecha na balança: sem pesar, o pedido não segue (o peso confirmado leva o pedido para Pronto em weighOrder)
  if (to !== "ACCEPTED") {
    const o = await db.order.findFirst({ where: { id: orderId, storeId, channel: "APP" }, select: { items: true } });
    const missing = o ? toWeighNames(readOrderItems(o.items)) : null;
    if (missing) throw new OrderError(`Falta pesar ou medir: ${missing}. A loja confirma a quantidade antes de o pedido seguir.`);
  }
  // com hora marcada ou para outro dia, "cerca de 30 min" contradiz o combinado: a previsão não é gravada
  if (to === "ACCEPTED" && etaMinutes) {
    const o = await db.order.findFirst({ where: { id: orderId, storeId }, select: { preferredSlot: true, slotMinutes: true, leadTimeDays: true, store: { select: { state: true } } } });
    if (o && !takesEta({ ...o, tz: storeZone(o.store.state) })) etaMinutes = null;
  }
  const step = async (tx: Prisma.TransactionClient, from: OrderStatus) => {
    const to = ORDER_NEXT[from]!;
    const stamp = STAMP[to]!;
    const res = await tx.order.updateMany({
      // previsão em dias só vale para pedido sob encomenda
      where: { id: orderId, storeId, channel: "APP", status: from, ...(alone ? { courierId: null } : {}), ...(seen ? { preferredSlot: seen.slot, professionalName: seen.pro } : {}), ...(courierId ? { courierId } : {}), ...(etaMinutes && etaMinutes > 240 ? { leadTimeDays: { not: null } } : {}) },
      data: {
        status: to,
        [stamp]: new Date(),
        ...(to === "ACCEPTED" && etaMinutes ? { etaMinutes } : {}),
      },
    });
    if (!res.count) {
      const o = (seen || alone) && (await tx.order.findFirst({ where: { id: orderId, storeId, channel: "APP" }, select: { preferredSlot: true, professionalName: true, courierId: true } }));
      if (o && alone && o.courierId) throw new OrderError(WITH_COURIER);
      if (o && seen && (o.preferredSlot !== seen.slot || o.professionalName !== seen.pro)) throw new OrderError("O cliente trocou o horário. Confira o novo antes de continuar.");
      throw new OrderError(MOVED);
    }
    // com o pedido já travado: a loja pode ter mandado voltar neste instante
    if (courierId && to === "COMPLETED" && (await tx.deliveryFail.count({ where: { orderId, answer: "RETURN" } }))) throw new OrderError(GO_BACK);
    // no aceite; e ao sair, para o pedido aceito antes de o código existir
    if (to !== "COMPLETED") {
      await openHandoff(tx, orderId);
      if (to === "READY") {
        await leftWithOrder(tx, orderId);
        await closeFail(tx, { orderId });
      }
    } else {
      if (by) await closeHandoff(tx, orderId, by);
      await recordRide(tx, orderId);
      await closeTrack(tx, { orderId });
      await closeOffer(tx, { orderId });
      await closeFail(tx, { orderId });
    }
  };
  await db.$transaction(async (tx) => {
    for (const from of steps) await step(tx, from);
  });
  if (to === "ACCEPTED") autoLinkLater(orderId);
  // pedido entregue: selo no cartão fidelidade do cliente (erro aqui não desfaz a conclusão)
  if (to === "COMPLETED") {
    const r = await awardStamp(orderId).catch((e) => {
      console.error(JSON.stringify({ level: "error", event: "loyalty_stamp", orderId, message: String(e) }));
      return null;
    });
    // cartão na Carteira do Google: atualiza (e avisa) depois da resposta, fora da transação
    if (r) inBackground(() => syncWalletCard(r.cardId, r.earned ? "REWARD" : r.stamped ? "STAMP" : undefined));
    // primeiro pedido de um amigo indicado: quem indicou ganha o cupom
    await rewardReferral(orderId).catch((e) => console.error(JSON.stringify({ level: "error", event: "referral", orderId, message: String(e) })));
  }
  return to;
}

/** Nomes do que falta pesar ("Bolo de chocolate, Torta"); null = nada */
function toWeighNames(items: readonly OrderItem[]): string | null {
  const names = [...new Set(items.filter((i) => needsWeighing([i])).map((i) => i.name))];
  return names.length ? names.join(", ") : null;
}

export type WeighResult =
  | {
      ok: true;
      total: number;
      status: OrderStatus;
      /** este toque mudou alguma coisa? (o segundo toque igual não avisa o cliente de novo) */
      changed: boolean;
      /** corrigiu um pedido que já estava Pronto */
      corrected: boolean;
      /** o cliente pediu troco para este valor, que ficou menor que o total: a loja combina de novo */
      changeShort: number | null;
    }
  | { ok: false; code: "TOO_MUCH" | "PAID" | "CHANGED" | "INVALID"; message: string };

const MOVED = "O pedido mudou enquanto você olhava. A lista foi atualizada.";

/**
 * A loja informa quanto pesou (ou mediu) cada item. Aceito: grava e, quando não falta mais nada, o pedido
 * vai para Pronto junto. Pronto e sem Pix pago ou avisado: só corrige. `index` é a posição em `items`.
 * O pedido fica travado do começo ao fim: dois toques, o "já paguei" do cliente e o cancelamento entram
 * antes ou depois, nunca no meio. `from`: a etapa que a tela mostrava, para uma tela velha não corrigir
 * sem querer o que outro aparelho acabou de pesar.
 */
export async function weighOrder(
  storeId: string,
  orderId: string,
  weights: readonly { index: number; amount: number }[],
  opts: { confirmed?: boolean; from?: OrderStatus } = {},
): Promise<WeighResult> {
  // TOO_MUCH: muito mais ou muito menos que o pedido; a tela pergunta de novo e manda `confirmed`
  const no = (code: "TOO_MUCH" | "PAID" | "CHANGED" | "INVALID", message: string): WeighResult => ({ ok: false, code, message });
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
    const o = await tx.order.findFirst({
      where: { id: orderId, storeId, channel: "APP" },
      select: { status: true, items: true, subtotal: true, discount: true, loyaltyDiscount: true, deliveryCharged: true, total: true, changeFor: true, paidAt: true, pixClaimedAt: true },
    });
    if (!o) return no("INVALID", "Pedido não encontrado.");
    if (o.status === "NEW") return no("INVALID", "Aceite o pedido antes de informar o peso.");
    if (o.status !== "ACCEPTED" && o.status !== "READY") return no("CHANGED", MOVED);

    // o JSON inteiro volta para o banco: `rows` guarda o que a leitura não mostra (estoque, desconto combinado)
    const rows: unknown[] = Array.isArray(o.items) ? o.items : [];
    const at = rows.flatMap((r, i) => (readOrderItem(r) ? [i] : []));
    const items = readOrderItems(rows);
    const news = new Map<number, number>();
    for (const w of weights) {
      const m = Number.isInteger(w.index) ? items[w.index]?.measure : undefined;
      if (!m?.weigh || news.has(w.index)) return no("INVALID", "Confira os itens e informe o peso de novo.");
      if (!Number.isInteger(w.amount) || w.amount < 1 || w.amount > WEIGHT_MAX) return no("INVALID", `Confira a quantidade de ${items[w.index].name}.`);
      news.set(w.index, w.amount);
    }
    if (!news.size) return no("INVALID", "Informe quanto pesou.");

    // só o que muda de verdade: o segundo toque igual acha tudo gravado
    const edits = [...news].filter(([i, amount]) => !items[i].measure!.done || items[i].measure!.amount !== amount);
    if (!edits.length) return { ok: true, total: o.total, status: o.status, changed: false, corrected: false, changeShort: null };
    if (opts.from && opts.from !== o.status) return no("CHANGED", MOVED);
    if (o.status === "READY" && (o.paidAt || o.pixClaimedAt))
      return no("PAID", o.paidAt ? "Este pedido já foi pago. Combine a diferença direto com o cliente." : "O cliente já avisou que pagou o Pix. Combine a diferença direto com ele.");
    const said = ([i, amount]: [number, number]) => `${items[i].name}: deu ${amountText(items[i].measure!.unit, amount)} e o cliente pediu ${amountText(items[i].measure!.unit, items[i].measure!.asked)}.`;
    const over = edits.find(([i, amount]) => weighsTooMuch(items[i].measure!.asked, amount));
    if (over && !opts.confirmed) return no("TOO_MUCH", `${said(over)} Combine com ele antes e confirme de novo.`);
    // a tela pede o mesmo segundo toque: sem ele, 0,2 no lugar de 2 cobraria um décimo
    const under = edits.find(([i, amount]) => weighsTooLittle(items[i].measure!.asked, amount));
    if (under && !opts.confirmed) return no("TOO_MUCH", `${said(under)} É bem menos que o pedido. Confira o número e confirme de novo.`);

    const next = items.map((i) => ({ ...i }));
    const saved = [...rows] as Record<string, unknown>[];
    for (const [i, amount] of edits) {
      const w = weighItem({ options: items[i].options, measure: items[i].measure! }, amount);
      Object.assign(next[i], w);
      const { priceType, ...rest } = saved[at[i]];
      saved[at[i]] = { ...rest, ...(priceType === "FROM" || priceType === "QUOTE" ? { priceType } : {}), ...w };
    }
    const money = repriceOrder(o, next.reduce((s, i) => s + i.qty * i.unitPrice, 0), savedOff(rows));
    if (money.subtotal > ORDER_VALUE_MAX || money.total > ORDER_VALUE_MAX) return no("INVALID", "O valor passou do máximo de um pedido pelo app. Confira a quantidade.");
    // (com item "a partir de" junto o total ainda não fechou, mas já passou do troco)
    // o pedido de troco fica gravado: as telas dizem "a combinar", nunca "sem troco"
    const short = changeShort({ changeFor: o.changeFor, total: money.total }) ? o.changeFor : null;
    const ready = o.status === "ACCEPTED" && !needsWeighing(next);

    // as mesmas linhas da tabela de itens (relatórios): iguais entre si, tanto faz qual recebe o peso
    const lines = await tx.orderItem.findMany({ where: { orderId }, select: { id: true, name: true, unitPrice: true, options: true } });
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    for (const [i] of edits) {
      const was = rows[at[i]] as { options?: unknown };
      const k = lines.findIndex((l) => l.name === items[i].name && l.unitPrice === items[i].unitPrice && same(l.options, was.options ?? []));
      if (k < 0) continue;
      const [line] = lines.splice(k, 1);
      await tx.orderItem.update({ where: { id: line.id }, data: { unitPrice: next[i].unitPrice, options: next[i].options } });
    }
    await tx.order.update({
      where: { id: orderId },
      data: {
        ...money,
        items: saved as Prisma.InputJsonValue,
        ...(ready ? { status: "READY" as const, readyAt: new Date() } : {}),
      },
    });
    if (ready) {
      await openHandoff(tx, orderId);
      await leftWithOrder(tx, orderId);
    }
    return { ok: true, total: money.total, status: ready ? "READY" : o.status, changed: true, corrected: o.status === "READY", changeShort: short };
  });
}

export async function cancelOrderByStore(storeId: string, orderId: string, reason: string) {
  const done = await cancelOrderWhere(
    { id: orderId, storeId, channel: "APP", status: { in: OPEN_ORDER_STATUS } },
    { cancelledBy: "STORE", cancelReason: reason },
  );
  if (!done) throw new OrderError("Este pedido já foi finalizado.");
}

/**
 * O cliente cancela enquanto a loja não aceitou. Com horário marcado já aceito, ainda cancela até o prazo da loja,
 * sem Pix pago nem avisado (dinheiro no meio se resolve com ela).
 */
export async function cancelOrderByCustomer(orderId: string, token: string | null, viewerId: string | null, now = new Date()) {
  const o = await db.order.findUnique({ where: { id: orderId }, select: { id: true, userId: true, tokenHash: true, channel: true } });
  if (!o || o.channel !== "APP" || !((viewerId && o.userId === viewerId) || tokenMatches(o.tokenHash, token)))
    throw new OrderError("Pedido não encontrado.");
  const data = { cancelledBy: "CUSTOMER", cancelReason: "Cancelado pelo cliente" };
  if (await cancelOrderWhere({ id: o.id, status: "NEW" }, data)) return;
  // lido agora: a loja (ou o confirmar sozinho) pode ter aceito com a tela aberta
  const at = await db.order.findUniqueOrThrow({
    where: { id: o.id },
    select: {
      status: true,
      preferredSlot: true,
      slotMinutes: true,
      slotMoves: true,
      pixClaimedAt: true,
      paidAt: true,
      store: { select: { state: true, offersServices: true, booking: true, category: { select: { slug: true } } } },
    },
  });
  const accepted = "A loja já aceitou o pedido. Para cancelar, fale com ela pelo WhatsApp.";
  if (at.status !== "ACCEPTED") throw new OrderError(["COMPLETED", "CANCELLED"].includes(at.status) ? "Este pedido já foi finalizado." : accepted);
  const change = slotChange({ ...at, tz: storeZone(at.store.state) }, bookingOf(at.store));
  if (!change) throw new OrderError(accepted);
  if (!changeOpen(change, now)) throw new OrderError(`O horário só podia ser cancelado por aqui até ${change.hours} horas antes. Fale com a loja pelo WhatsApp.`);
  // o Pix avisado ou o horário trocado no meio do caminho mudam a resposta
  const same = { id: o.id, status: "ACCEPTED" as const, pixClaimedAt: null, paidAt: null, preferredSlot: at.preferredSlot };
  if (!(await cancelOrderWhere(same, data))) throw new OrderError("O pedido mudou agora há pouco. Atualize a página e tente de novo.");
}

/* ------------------------------ Pix da loja no pedido ------------------------------ */

/** Status em que o código Pix aparece para o cliente (depois do aceite) */
const PIX_PAYABLE: OrderStatus[] = ["ACCEPTED", "READY", "COMPLETED"];

/**
 * Cliente tocou "Já paguei": grava o aviso uma vez só (não confirma nada; quem confirma é a loja).
 * `first` diz se este toque é o primeiro, para avisar a loja uma vez.
 * `seen` é o valor que estava na tela (null = "a combinar"): se a loja corrigiu o peso no meio, o cliente pagou
 * outro valor e precisa ver o certo. Tela antiga não manda.
 */
export async function claimOrderPix(orderId: string, token: string | null, viewerId: string | null, seen?: number | null): Promise<{ first: boolean }> {
  const o = await db.order.findUnique({
    where: { id: orderId },
    select: { id: true, userId: true, tokenHash: true, status: true, channel: true, pixKey: true, pixClaimedAt: true, paidAt: true, items: true, total: true, mode: true, deliveryCharged: true },
  });
  if (!o || o.channel !== "APP" || !((viewerId && o.userId === viewerId) || tokenMatches(o.tokenHash, token)))
    throw new OrderError("Pedido não encontrado.");
  if (!o.pixKey) throw new OrderError("Este pedido não tem Pix pelo app.");
  if (!PIX_PAYABLE.includes(o.status)) throw new OrderError("O Pix aparece depois que a loja aceitar o pedido.");
  if (o.paidAt) throw new OrderError("A loja já confirmou este pagamento.");
  // falta pesar: o cliente ainda não viu código nenhum
  const items = readOrderItems(o.items);
  if (toWeighNames(items)) throw new OrderError("O Pix aparece depois que a loja pesar o pedido e fechar o valor.");
  const amount = orderPixAmount({ ...o, items });
  if (seen !== undefined && !o.pixClaimedAt && seen !== amount)
    throw new OrderError(amount === null ? "O valor do pedido mudou. Combine com a loja antes de pagar." : `O valor mudou para ${money(amount)}. Confira antes de avisar que pagou.`);
  const res = await db.order.updateMany({
    // o total de agora há pouco: corrigido entre a leitura e a gravação, não vale
    where: { id: o.id, pixKey: o.pixKey, pixClaimedAt: null, paidAt: null, status: { in: PIX_PAYABLE }, ...(seen === undefined ? {} : { total: o.total }) },
    data: { pixClaimedAt: new Date() },
  });
  if (!res.count) {
    const now = await db.order.findUnique({ where: { id: o.id }, select: { total: true, pixClaimedAt: true, paidAt: true, pixKey: true } });
    // quem entrega trocou a forma no meio
    if (now && now.pixKey !== o.pixKey) throw new OrderError("A forma de pagamento mudou. Confira antes de avisar que pagou.");
    if (seen !== undefined && now && !now.pixClaimedAt && !now.paidAt && now.total !== o.total) throw new OrderError(`O valor mudou para ${money(now.total)}. Confira antes de avisar que pagou.`);
  }
  return { first: res.count > 0 };
}

/** Loja confirma (ou desfaz) que o Pix caiu na conta. Só a loja do pedido, só pedido com Pix pelo app. */
export async function setOrderPixPaid(storeId: string, orderId: string, paid: boolean): Promise<void> {
  if (paid) {
    const o = await db.order.findFirst({ where: { id: orderId, storeId, channel: "APP" }, select: { items: true } });
    const missing = o ? toWeighNames(readOrderItems(o.items)) : null;
    if (missing) throw new OrderError(`Falta pesar ou medir: ${missing}. O valor do Pix só fecha depois disso.`);
  }
  const res = await db.order.updateMany({
    where: { id: orderId, storeId, channel: "APP", pixKey: { not: null }, status: { not: "CANCELLED" } },
    data: { paidAt: paid ? new Date() : null },
  });
  if (!res.count) {
    const moved = await db.order.count({ where: { id: orderId, storeId, channel: "APP", pixKey: null, payChangedAt: { not: null }, status: { not: "CANCELLED" } } });
    throw new OrderError(moved ? "O cliente mudou a forma de pagamento. A lista foi atualizada." : "Pedido não encontrado.");
  }
}

/* -------------------------------- quadro da loja -------------------------------- */

const boardSelect = {
  id: true,
  number: true,
  status: true,
  items: true,
  itemCount: true,
  subtotal: true,
  discount: true,
  deliveryCharged: true,
  total: true,
  mode: true,
  couponCode: true,
  dealTitle: true,
  couponId: true,
  giftTitle: true,
  loyaltyDiscount: true,
  customerName: true,
  customerPhone: true,
  address: true,
  reference: true,
  payment: true,
  changeFor: true,
  payFrom: true,
  payChangedAt: true,
  payChangedById: true,
  pixKey: true,
  pixClaimedAt: true,
  paidAt: true,
  etaMinutes: true,
  leadTimeDays: true,
  preferredSlot: true,
  slotMinutes: true,
  slotMoves: true,
  updatedAt: true,
  professionalName: true,
  courierId: true,
  courier: { select: { name: true, role: true, userId: true, removedAt: true, endsAt: true, user: { select: { riderTrouble: true } } } },
  handoff: { select: boardHandoffSelect },
  track: { select: trackSelect },
  offer: { select: offerSelect },
  fail: { select: failSelect },
  acceptedAt: true,
  readyAt: true,
  completedAt: true,
  cancelledAt: true,
  cancelledBy: true,
  cancelReason: true,
  createdAt: true,
  userId: true,
  storeId: true,
  whatsappTo: true,
  idemKey: true,
  store: { select: { state: true, ...discreetSelect } },
} satisfies Prisma.OrderSelect;

export type BoardOrder = Omit<Prisma.OrderGetPayload<{ select: typeof boardSelect }>, "items" | "storeId" | "whatsappTo" | "idemKey" | "userId" | "couponId" | "giftTitle" | "pixKey" | "slotMoves" | "store" | "courier" | "handoff" | "track" | "offer" | "fail" | "payFrom" | "payChangedById" | `${string}At`> & {
  /** quem leva. `access`: "ending" = o prazo acabou, mas ele ainda termina esta entrega; "gone" = não entra mais. Sem nada, está na equipe */
  courier: { name: string; access?: "ending" | "gone"; /** "o pneu furou": avisou de um problema com este pedido na mão */ trouble?: string } | null;
  /** confirmação da entrega; null = este pedido não pede código. O código não vem: só o cliente vê */
  handoff: BoardHandoff | null;
  /** "Estou chegando" e a última posição (null = nada a mostrar); a janela do pedido consulta as seguintes */
  track: OrderTrackView | null;
  /** quem foi escolhido já respondeu? null = nada a mostrar */
  offer: BoardOffer | null;
  /** quem leva não conseguiu entregar, ou o pedido voltou (null = nada a mostrar) */
  fail: BoardFail | null;
  /** fuso da cidade da loja */
  tz: StoreZone;
  /** loja de saúde: o botão do Google Agenda não leva respostas, observação nem WhatsApp do cliente */
  discreet: boolean;
  items: OrderItem[];
  /** o desconto combinado nos itens, para a tela "Quanto pesou?" mostrar o total certo (null = nenhum) */
  off: AgreedOff | null;
  /** Pix da loja pelo app: estado para o selo e os botões (sem o copia-e-cola) */
  pix: OrderPixView | null;
  /** o cliente mudou a forma na entrega: a de antes, quem trocou e quando (null = não houve) */
  payChange: BoardPayChange | null;
  /** cupom de brinde usado: o que a loja tem de entregar junto (ex.: "Ganhe uma coxinha") */
  gift: string | null;
  hasAccount: boolean;
  /** pedido aberto: por onde o cliente é avisado sozinho até o Pronto (no que já está pronto, por onde foi). null = não chega nada */
  reach: OrderReach;
  /** o link do cliente para acompanhar ("/pedido/<id>?t=<token>"), o mesmo da mensagem do pedido; null = pedido sem link */
  trackPath: string | null;
  /** pedidos deste cliente nesta loja, contando este (ver customerOrderCounts); null = não dá para dizer */
  customerOrders?: number | null;
  createdAt: string;
  /** o cliente remarcou e espera o aceite de novo: desde quando */
  movedAt: string | null;
  acceptedAt: string | null;
  readyAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
};

type BoardRow = Prisma.OrderGetPayload<{ select: typeof boardSelect }>;

/**
 * Títulos dos cupons de brinde usados nos pedidos (o valor do desconto é 0, então só o título diz o que entregar).
 * Só para pedidos antigos: os novos guardam o brinde em `giftTitle`.
 */
async function giftTitles(couponIds: (string | null)[]) {
  const ids = [...new Set(couponIds.filter((x): x is string => Boolean(x)))];
  if (!ids.length) return new Map<string, string>();
  const rows = await db.coupon.findMany({ where: { id: { in: ids }, discountType: "GIFT" }, select: { id: true, title: true } });
  return new Map(rows.map((c) => [c.id, c.title]));
}

/**
 * Quantos pedidos cada telefone já fez na loja, numa consulta só e só para os telefones da tela.
 * O cliente é o WhatsApp do pedido (nem todo pedido tem conta). Cancelado não conta. Os antigos do
 * canal WHATSAPP também não: eram só a mensagem aberta, sem a loja confirmar.
 */
async function customerOrderCounts(storeId: string, phones: string[]) {
  const list = [...new Set(phones.filter(Boolean))];
  if (!list.length) return new Map<string, number>();
  const rows = await db.order.groupBy({
    by: ["customerPhone"],
    where: { storeId, channel: "APP", status: { not: "CANCELLED" }, customerPhone: { in: list } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.customerPhone, r._count._all]));
}

/** `countIn`: loja em que contar os pedidos de cada cliente (a busca do histórico não mostra, então não conta) */
async function toBoardList(rows: BoardRow[], countIn?: string) {
  // quem disse que não pode, ou trocou o pagamento, pode já não estar no pedido: o nome vem à parte
  const away = [...new Set(rows.flatMap((r) => [...(r.offer?.refusedAt && !r.courierId ? [r.offer.staffId] : []), ...(r.payChangedById ? [r.payChangedById] : [])]))];
  const [gifts, counts, names] = await Promise.all([
    giftTitles(rows.map((r) => (r.giftTitle ? null : r.couponId))),
    countIn ? customerOrderCounts(countIn, rows.map((r) => r.customerPhone)) : null,
    away.length ? db.storeStaff.findMany({ where: { id: { in: away } }, select: { id: true, name: true } }).then((s) => new Map(s.map((x) => [x.id, x.name]))) : new Map<string, string>(),
  ]);
  const reach = await reachableOrders(rows[0]?.storeId ?? "", rows.filter((r) => OPEN_ORDER_STATUS.includes(r.status)));
  return rows.map((r) => ({
    ...toBoard(r, gifts, reach.get(r.id) ?? null, names),
    // pedido cancelado não está na conta: "primeiro pedido" nele seria mentira
    customerOrders: r.status === "CANCELLED" ? null : (counts?.get(r.customerPhone) ?? null),
  }));
}

/** O acesso de quem leva, com a mesma regra de store-team.ts: depois do prazo, só termina o que já foi aceito */
function courierAccess(c: NonNullable<BoardRow["courier"]>, status: string, now = Date.now()): { access?: "ending" | "gone" } {
  if (c.removedAt || !c.userId || c.role !== "COURIER") return { access: "gone" };
  if (!c.endsAt || c.endsAt.getTime() > now) return {};
  const finishing = (status === "ACCEPTED" || status === "READY") && c.endsAt.getTime() > now - STAFF_GRACE_H * 3_600_000;
  return { access: finishing ? "ending" : "gone" };
}

function courierTrouble(c: NonNullable<BoardRow["courier"]>, o: { id: string; status: string }): { trouble?: string } {
  const trouble = o.status === "ACCEPTED" || o.status === "READY" ? troubleIn(c.user?.riderTrouble, o.id, new Date()) : null;
  return trouble ? { trouble } : {};
}

function toBoard(o: BoardRow, gifts: Map<string, string>, reach: OrderReach, names: Map<string, string>): BoardOrder {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- a tela não precisa destes
  const { userId, storeId, whatsappTo, idemKey, items, couponId, giftTitle, createdAt, updatedAt, slotMoves, acceptedAt, readyAt, completedAt, cancelledAt, pixKey, pixClaimedAt, paidAt, store, courier, handoff, track, offer, fail, payFrom, payChangedAt, payChangedById, ...rest } = o;
  const payChange = payChangeOf({ payFrom, payChangedAt });
  const lines = readOrderItems(items);
  const pix = orderPixView({ ...o, items: lines, pixKey, pixClaimedAt, paidAt, acceptedAt, slotMoves, store: { name: "", city: "" } });
  return {
    ...rest,
    courier: courier && { name: courier.name, ...courierAccess(courier, o.status), ...courierTrouble(courier, o) },
    handoff: boardHandoff(handoff),
    track: orderTrackView({ ...o, track }),
    offer: boardOffer({ ...o, offer }, (id) => names.get(id)),
    fail: boardFail({ ...o, fail }),
    tz: storeZone(store.state),
    discreet: discreetStore(store),
    items: lines,
    off: savedOff(items),
    pix: pix && { ...pix, payload: null },
    payChange: payChange && { ...payChange, by: (payChangedById && names.get(payChangedById)) || "o entregador" },
    gift: giftTitle ?? (couponId ? (gifts.get(couponId) ?? null) : null),
    hasAccount: Boolean(userId),
    reach,
    trackPath: idemKey ? `/pedido/${o.id}?t=${encodeURIComponent(orderToken(idemKey))}` : null,
    createdAt: createdAt.toISOString(),
    movedAt: slotMoves && o.status === "NEW" ? updatedAt.toISOString() : null,
    acceptedAt: acceptedAt?.toISOString() ?? null,
    readyAt: readyAt?.toISOString() ?? null,
    completedAt: completedAt?.toISOString() ?? null,
    cancelledAt: cancelledAt?.toISOString() ?? null,
  };
}

/**
 * Pix num pedido já concluído: o que o cliente avisou, e o que virou Pix na porta (lá quase ninguém toca em
 * "Já paguei"). A loja tem 7 dias para conferir no quadro
 */
export const donePixToCheck = (now: Date) => {
  const week = { gte: new Date(now.getTime() - 7 * 86_400_000) };
  return { status: "COMPLETED", paidAt: null, OR: [{ pixClaimedAt: week }, { payment: "PIX", pixKey: { not: null }, payChangedAt: week }] } satisfies Prisma.OrderWhereInput;
};

/** Em andamento + finalizados nas últimas 12 horas + concluídos com Pix para conferir */
export async function getOrderBoard(storeId: string) {
  const now = new Date();
  // pelas datas da etapa, não por updatedAt: limpar o histórico ou ligar o pedido à conta também mexe nele
  const recent = { gte: new Date(now.getTime() - 12 * 3_600_000) };
  const list = (where: Prisma.OrderWhereInput, orderBy: Prisma.OrderOrderByWithRelationInput = { createdAt: "desc" }) =>
    db.order.findMany({ where: { storeId, channel: "APP", ...where }, orderBy, take: 150, select: boardSelect });
  // o dia de ontem cobre qualquer fuso; o horário passado e não concluído fica com os pedidos comuns
  const day = slotDay(now, -1);
  // cada parte com o seu limite: muito Pix por conferir não pode tirar do quadro um pedido por fazer, nem uma agenda
  // cheia de horários lá na frente (o cliente marca com até 60 dias) o atendimento de hoje, marcado há semanas
  const [open, booked, done] = await Promise.all([
    list({ status: { in: OPEN_ORDER_STATUS }, OR: [{ status: { not: "ACCEPTED" } }, { slotMinutes: null }, { slotMinutes: { lte: 0 } }, { preferredSlot: null }, { preferredSlot: { lt: day } }] }),
    list({ status: "ACCEPTED", slotMinutes: { gt: 0 }, preferredSlot: { gte: day } }, { preferredSlot: "asc" }),
    list({ status: { notIn: OPEN_ORDER_STATUS }, OR: [{ completedAt: recent }, { cancelledAt: recent }, { paidAt: recent }, donePixToCheck(now)] }),
  ]);
  return toBoardList([...open, ...booked, ...done].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()), storeId);
}

export async function getBoardOrder(storeId: string, orderId: string) {
  const o = await db.order.findFirst({ where: { id: orderId, storeId, channel: "APP" }, select: boardSelect });
  return o ? (await toBoardList([o], storeId))[0] : null;
}

/** Busca no histórico de pedidos da loja (por número, nome ou telefone) */
export async function searchStoreOrders(storeId: string, q: string, take = 50) {
  const term = q.trim().replace(/^#/, "");
  let digits = onlyDigits(term);
  // "+55 18 99111-2222": o telefone fica gravado sem o 55 do país
  if (/^\s*\+?55/.test(term) && digits.length >= 12) digits = digits.slice(2);
  const where: Prisma.OrderWhereInput = { storeId, channel: "APP" };
  if (term) {
    const byName = await db.$queryRaw<{ id: string }[]>`
      select id from "Order" where "storeId" = ${storeId} and channel = 'APP' and ${containsPlain(Prisma.sql`"customerName"`, term)}
      order by "createdAt" desc limit ${take}`;
    where.OR = [
      ...(digits && digits.length <= 6 ? [{ number: Number(digits) }] : []),
      ...(digits.length >= 4 ? [{ customerPhone: { contains: digits } }] : []),
      { customerName: { contains: term, mode: "insensitive" as const } },
      { id: { in: byName.map((o) => o.id) } },
    ];
  }
  const rows = await db.order.findMany({ where, orderBy: { createdAt: "desc" }, take, select: boardSelect });
  return toBoardList(rows);
}

export const countNewOrders = (storeId: string) => db.order.count({ where: { storeId, channel: "APP", status: "NEW" } });

/** Histórico do usuário (mais recentes primeiro) com os dados da loja para o cartão */
export async function getUserOrders(userId: string) {
  const rows = await db.order.findMany({
    where: { userId, hiddenAt: null },
    orderBy: { createdAt: "desc" },
    take: ORDER_HISTORY_LIMIT,
    include: {
      store: {
        select: { id: true, slug: true, name: true, logoUrl: true, brandColor: true, status: true, whatsapp: true, state: true, offersServices: true, category: { select: { slug: true } } },
      },
    },
  });
  return rows.map((o) => ({ ...o, tz: storeZone(o.store.state), items: readOrderItems(o.items) }));
}
