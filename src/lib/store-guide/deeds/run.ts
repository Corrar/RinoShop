import "server-only";
import { Prisma } from "@prisma/client";
import { STORE_BUSY, STORE_TX } from "@/lib/addons-server";
import { conflictsOf, loadStore, MAX_FUTURE_BLOCKS } from "@/lib/agenda-blocks";
import { openIntervals, parseBooking, timeBookingOn, type Busy } from "@/lib/booking";
import { addDays, dayTitle, diffDays, weekdayOf, windowOf } from "@/lib/calendar-grid";
import { chargeTrade } from "@/lib/charge-mode";
import { db } from "@/lib/db";
import { parseHours } from "@/lib/hours";
import { itemDigest } from "@/lib/item-check/digest";
import { OK, draftOf } from "@/lib/item-check/types";
import { isTooBusy } from "@/lib/lock-retry";
import { parseOptionGroups } from "@/lib/cart";
import { PACK_GROUP, buildPacks, packUnits, readPacks } from "@/lib/charge-mode";
import { packName } from "@/lib/item-check/build";
import { buildMonthly, readMonthly, type Months } from "@/lib/monthly";
import { slotDay } from "@/lib/preferred-slot";
import { importSection } from "@/lib/product-import";
import { inOtherCombo, isReward } from "@/lib/product-guards";
import { lockProducts, lockStore } from "@/lib/product-import-save";
import { storeZone } from "@/lib/store-zone";
import { packOf } from "@/lib/trade-packs";
import { normalize } from "@/lib/utils";
import { isFashion } from "@/lib/variants";
import { storeKindOf } from "@/lib/verticals";
import { isPharmacy } from "../words";
import { AGENDA_HREF, DEED_KEEP, applyDeed, checkDeed, deedItem, lineOf, spanTitle, undoOf, upper, weekdayName, withDay } from "./check";
import { orderExamples, readyDeeds, readyRows, type OrderExample, type ReadyRow } from "./ready";
import type { Deed, DeedAsk, DeedPlace, DeedReply } from "./types";

/* ==========================================================================
   Grava as ordens do Assistente. Quem chama já conferiu a loja da sessão.
   Tudo numa transação com a loja travada: a loja é lida de novo ali dentro, e
   só muda o que ainda está como a pessoa viu.
   ========================================================================== */

type Client = Prisma.TransactionClient | typeof db;
const storeSelect = {
  name: true, tagline: true, description: true, tags: true, trade: true, categoryOther: true, serviceKind: true, offersServices: true, sellsVehicles: true, state: true, openingHours: true, booking: true, clientsTermsAt: true, loyaltyEnabled: true, loyaltyRewardType: true, loyaltyRewardProductId: true,
  category: { select: { slug: true } },
} as const satisfies Prisma.StoreSelect;
const itemSelect = { id: true, name: true, price: true, promoPrice: true, priceType: true, durationMin: true, returnDays: true, available: true, stock: true, options: true, measure: true, course: true, comboItems: true, build: true, monthly: true, section: true } as const satisfies Prisma.ProductSelect;

async function load(tx: Client, storeId: string, now: Date) {
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: storeSelect });
  const products = await tx.product.findMany({ where: { storeId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: itemSelect });
  const about = { ...store, categorySlug: store.category.slug };
  const timed = timeBookingOn(parseBooking(store.booking), store.openingHours);
  const place: DeedPlace = {
    items: products.map(deedItem),
    hours: parseHours(store.openingHours),
    today: slotDay(now, 0, storeZone(store.state)),
    serves: storeKindOf(about) === "service",
    agenda: timed || store.clientsTermsAt != null,
    timed,
    about: store.description,
    pharmacy: isPharmacy(store.category.slug),
    trade: chargeTrade(about),
    clothes: chargeTrade(about) === "fashion",
  };
  return { about, place };
}

/** O que as ordens leem da loja: para readDeeds e aiDeeds, na rota do Assistente */
export const loadDeedPlace = async (storeId: string, now = new Date()): Promise<DeedPlace> => (await load(db, storeId, now)).place;

/** O que já dá para trazer pronto ao abrir. `rows` é o que a tela mostra; `deeds` volta em doReady; `examples` são pedidos que esta loja pode fazer; `agendaOn`: o cliente já marca horário */
export async function loadReady(storeId: string, now = new Date()): Promise<{ deeds: Deed[]; rows: ReadyRow[]; examples: OrderExample[]; agendaOn: boolean }> {
  const { about, place } = await load(db, storeId, now);
  const deeds = readyDeeds(place, packOf(about));
  return { deeds, rows: readyRows(deeds, place), examples: orderExamples(place), agendaOn: place.timed };
}

const CHANGED = "Isso mudou depois. Deixei como está.";
/** o horário da semana muda para sempre: daqui a três meses quem marcou ainda dá tempo de avisar */
const WEEKS_AHEAD = 13;
/** O pedaço do dia da semana que deixa de atender, nas próximas semanas */
function closing(place: DeedPlace, weekday: number, to: DeedPlace["hours"]): Busy[] {
  const open = (h: DeedPlace["hours"]) => openIntervals(JSON.stringify(h), weekday);
  const gone = open(to).reduce(
    (left, [a, b]) => left.flatMap(([x, y]) => ([[x, Math.min(y, a)], [Math.max(x, b), y]] as [number, number][]).filter(([p, q]) => q > p)),
    open(place.hours),
  );
  const first = addDays(place.today, (weekday - weekdayOf(place.today) + 7) % 7);
  return Array.from({ length: WEEKS_AHEAD }, (_, i) => addDays(first, i * 7)).flatMap((day) => gone.map(([start, end]) => ({ day, start, end, pro: null })));
}

/** Só a conta de quantos: quem é e o que vai fazer fica na agenda */
function bookedAsk(deed: Extract<Deed, { kind: "close" | "hours" }>, days: string[]): DeedAsk {
  const n = days.length;
  const title = deed.kind === "close" ? spanTitle(deed.day, deed.endDay) : upper(weekdayName(deed.weekday));
  return {
    question: `${title}: tem ${n} ${n === 1 ? "pessoa marcada" : "pessoas marcadas"} nesse horário${deed.kind === "hours" ? `, a primeira em ${dayTitle(days[0]).toLocaleLowerCase("pt-BR")}` : ""}.`,
    why: "Eu não desmarco ninguém. Se fechar, combine com quem está marcado.",
    options: [{ label: deed.kind === "close" ? "Fechar mesmo assim" : "Mudar mesmo assim", deeds: [{ ...deed, sure: true }] }, { label: "Ver a agenda", href: AGENDA_HREF }, { label: DEED_KEEP, deeds: [] }],
  };
}

type Limits = { max: number | null; full: string };
/** O que mudou, para quem chamou atualizar as páginas certas */
export type Ran = DeedReply & { touched: { items: string[]; back: string[]; store: boolean; agenda: boolean } };

/** `pick`: escolhe as ordens com a loja já travada (doReady refaz a lista ali) */
export async function runDeeds(storeId: string, pick: readonly Deed[] | ((about: Parameters<typeof packOf>[0], place: DeedPlace) => Deed[]), limits: Limits, now = new Date()): Promise<Ran> {
  const empty = (): Ran => ({ done: null, asks: [], problems: [], touched: { items: [], back: [], store: false, agenda: false } });
  try {
    return await db.$transaction(async (tx) => {
      await lockStore(tx, storeId);
      await lockProducts(tx, storeId);
      const { about, place: start } = await load(tx, storeId, now);
      let place = start;
      const out = empty();
      const { touched } = out;
      for (const wanted of typeof pick === "function" ? pick(about, start) : pick) {
        const seen = checkDeed(wanted, place);
        if (!seen.ok) {
          if ("ask" in seen) out.asks.push(seen.ask);
          else out.problems.push("already" in seen ? seen.already : seen.problem);
          continue;
        }
        const { deed } = seen;
        const wrote = await write(tx, storeId, deed, place, about, limits, now);
        if ("ask" in wrote) out.asks.push(wrote.ask);
        if ("problem" in wrote) out.problems.push(wrote.problem);
        if (!("made" in wrote)) continue;
        out.done ??= { lines: [], undo: [] };
        out.done.lines.push(lineOf(deed, place));
        // desfazer anda de trás para a frente: a última ordem volta primeiro
        const back = undoOf(deed, wrote.made, place);
        if (back) out.done.undo.unshift(back);
        place = applyDeed(place, deed, wrote.made ?? "");
        if (deed.kind === "close" || deed.kind === "open") touched.agenda = true;
        else if (deed.kind === "hours" || deed.kind === "about") touched.store = true;
        else {
          const id = deed.kind === "add" ? wrote.made! : deed.id;
          touched.items.push(...(["price", "months", "packs", "time", "name"].includes(deed.kind) ? [id] : []));
          if (deed.kind === "show" && deed.to) touched.back.push(id);
        }
      }
      out.problems = [...new Set(out.problems)];
      touched.items = [...new Set(touched.items)];
      return out;
    }, STORE_TX);
  } catch (e) {
    if (isTooBusy(e)) return { ...empty(), problems: [STORE_BUSY] };
    throw e;
  }
}

type Wrote = { made: string | null } | { ask: DeedAsk } | { problem: string };
/** Uma ordem já conferida. A loja e os itens estão travados */
async function write(tx: Prisma.TransactionClient, storeId: string, deed: Deed, place: DeedPlace, about: Awaited<ReturnType<typeof load>>["about"], limits: Limits, now: Date): Promise<Wrote> {
  const change = async (id: string, data: Prisma.ProductUpdateManyMutationInput): Promise<Wrote> => ((await tx.product.updateMany({ where: { id, storeId }, data })).count ? { made: null } : { problem: CHANGED });
  const booked = async (busy: Busy[]) => (await conflictsOf(tx, (await loadStore(tx, storeId, now)).ctx, busy)).map((i) => i.day);
  switch (deed.kind) {
    case "price": return change(deed.id, { price: deed.to });
    case "time": return change(deed.id, { durationMin: deed.to });
    case "return": return change(deed.id, { returnDays: deed.to });
    case "name": return change(deed.id, { name: deed.to });
    case "months": {
      // quantas por mês e as outras opções do item continuam
      const old = await tx.product.findFirst({ where: { id: deed.id, storeId }, select: { price: true, options: true, monthly: true } });
      const form = old && readMonthly(old);
      const next = form && buildMonthly({ ...form, prices: Object.fromEntries(deed.to.map((m) => [m.months as Months, m.price])) });
      return next ? change(deed.id, { price: next.price, options: next.options }) : { problem: CHANGED };
    }
    case "packs": {
      const old = await tx.product.findFirst({ where: { id: deed.id, storeId }, select: { price: true, options: true } });
      if (!old) return { problem: CHANGED };
      const form = readPacks(old);
      // de preço fixo para quantidade: a mesma trava do cadastro, senão o combo sai de venda e o prêmio para de valer
      if (!form && !(deed.to.length === 1 && deed.to[0].units === 1)) {
        if (isReward(about, deed.id)) return { problem: "Este produto é o prêmio do cartão fidelidade. Escolha outro prêmio antes de vender por quantidade." };
        if (await inOtherCombo(storeId, deed.id, tx)) return { problem: "Este produto faz parte de um combo. Tire ele do combo antes de vender por quantidade." };
      }
      const rest = parseOptionGroups(old.options).filter((g) => !g.role);
      if (deed.to.length === 1 && deed.to[0].units === 1) return change(deed.id, { price: deed.to[0].price, options: rest });
      // a quantidade que já existia mantém o código dela: quem está com o item na sacola não perde a escolha
      const idOf = (units: number) => form?.packs.find((p) => packUnits(p) === units)?.id ?? `qtd_${units}`;
      const next = buildPacks({ id: form?.id ?? "quantidade", name: form?.name ?? PACK_GROUP, packs: deed.to.map((p) => ({ id: idOf(p.units), name: packName(p.units), units: p.units, price: p.price })), flavor: null, rest });
      return next ? change(deed.id, next) : { problem: CHANGED };
    }
    case "show": {
      const wrote = await change(deed.id, { available: deed.to });
      // roupa: a volta fica com data, como no botão "À venda" (product-availability.ts)
      if (deed.to && isFashion(about)) await tx.pieceMove.create({ data: { storeId, productId: deed.id, qty: 1, kind: "BACK" } });
      return wrote;
    }
    case "about": case "hours": {
      if (deed.kind === "about") {
        await tx.store.update({ where: { id: storeId }, data: { description: deed.to } });
        return { made: null };
      }
      const next = withDay(place.hours, deed.weekday, deed.to, deed.blank);
      const days = deed.sure ? [] : await booked(closing(place, deed.weekday, next));
      if (days.length) return { ask: bookedAsk(deed, days) };
      await tx.store.update({ where: { id: storeId }, data: { openingHours: JSON.stringify(next) } });
      return { made: null };
    }
    case "close": {
      const { day, endDay, start, end } = deed;
      if (await tx.agendaBlock.count({ where: { storeId, proId: null, day: { lte: day }, endDay: { gte: endDay }, start: { lte: start }, end: { gte: end } } })) return { problem: `${spanTitle(day, endDay)}: já está fechado na agenda.` };
      if ((await tx.agendaBlock.count({ where: { storeId, endDay: { gte: place.today } } })) >= MAX_FUTURE_BLOCKS) return { problem: `Você já tem ${MAX_FUTURE_BLOCKS} bloqueios. Tire algum na Agenda antes de fazer outro.` };
      const days = deed.sure ? [] : await booked(windowOf(day, diffDays(day, endDay) + 1).map((d) => ({ day: d, start, end, pro: null })));
      if (days.length) return { ask: bookedAsk(deed, days) };
      return { made: (await tx.agendaBlock.create({ data: { storeId, day, endDay, start, end, proId: null, note: "" }, select: { id: true } })).id };
    }
    case "open": {
      const { block, day, endDay, start, end } = deed;
      return (await tx.agendaBlock.deleteMany({ where: { id: block, storeId, day, endDay, start, end } })).count ? { made: null } : { problem: CHANGED };
    }
    case "add": {
      const rows = await tx.product.findMany({ where: { storeId }, select: { section: true, sortOrder: true } });
      if (limits.max != null && rows.length >= limits.max) return { problem: limits.full };
      const month = deed.months && buildMonthly({ prices: Object.fromEntries(deed.months.map((m) => [m.months as Months, m.price])), visits: null, rest: [] });
      if (deed.months && !month) return { problem: "Confira o preço de cada duração." };
      const section = importSection(storeKindOf(about));
      const made = await tx.product.create({
        data: {
          storeId,
          name: deed.name,
          price: month?.price ?? deed.price,
          priceType: deed.priceType,
          ...(month ? { options: month.options, monthly: month.monthly } : {}),
          durationMin: deed.minutes,
          returnDays: deed.returnDays,
          // "consultas" entra na seção "Consultas" que a loja já tem
          section: rows.find((r) => normalize(r.section) === normalize(section))?.section ?? section,
          sortOrder: rows.reduce((m, r) => Math.max(m, r.sortOrder), -1) + 1,
        },
      });
      await tx.itemCheck.create({ data: { productId: made.id, digest: itemDigest(draftOf(made, chargeTrade(about))), verdict: OK } });
      return { made: made.id };
    }
  }
}
