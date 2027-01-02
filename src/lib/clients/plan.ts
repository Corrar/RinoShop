import "server-only";
import { Prisma, type ClientPlan } from "@prisma/client";
import { isDay } from "@/lib/agenda-blocks";
import { BLOCK_DAYS_AHEAD } from "@/lib/agenda-board";
import { addDays } from "@/lib/calendar-grid";
import { db } from "@/lib/db";
import { cleanMonths, MAX_MONTH_VISITS, orderedMonths, parseMonthly, readMonthly, type MonthlyKit } from "@/lib/monthly";
import { wasNoShow } from "@/lib/order-details";
import { readOrderItems } from "@/lib/orders";
import { parseSlot, slotDay, slotPassed } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { bookVisit, setVisitStatus } from "@/lib/visits";
import { leftBy, leftMark, readMark, REAL_PLAN, restMark } from "./plan-mark";
import { currentPlan, ENDED_DAYS, endingPlan, endingText, endsOn, nextDays, tally, used, type Consult, type LeftVisits, type LeftWhy, type Marked, type PlanView, type Slotted } from "./plan-rules";
import { cleanName, planMinutes } from "./plan-time";
import { suggestReturn, type ReturnSlot } from "./return-slot";
import { askedAlready, lockClient, quiet, type SaveResult } from "./server";
import type { ClientRow } from "./types";

/**
 * Acompanhamento por mês (ClientPlan): nasce do pedido aceito ou é criado na ficha, conta as consultas do período,
 * marca as próximas e diz quem está acabando. Tudo pela loja de quem está logado; o dia é o da cidade dela.
 */
const GONE = { ok: false, error: "Não achei esse acompanhamento." } as const;

/* ------------------------------- pelo pedido ------------------------------- */

/** O começo mudou: o período inteiro vai junto. A consulta marcada que ficou fora dele não some da conta calada: a ficha pergunta */
async function shift(tx: Prisma.TransactionClient, p: ClientPlan, startsOn: string, now: Date): Promise<void> {
  const end = endsOn(startsOn, p.months);
  await tx.clientPlan.update({ where: { id: p.id }, data: { startsOn, endsOn: end } });
  const booked = await tx.storeVisit.findMany({ where: { storeId: p.storeId, clientId: p.clientId, status: "BOOKED", slot: { gte: p.startsOn, lt: addDays(p.endsOn, 1) }, createdAt: { gte: p.createdAt } }, select: { slot: true } });
  if (booked.some(({ slot }) => slot < startsOn || slot >= addDays(end, 1))) await keepRest(tx, p, p.startsOn, now);
}

/** Guarda o acompanhamento como era, encerrado agora, para leftVisits achar as consultas que ele deixou de contar */
async function keepRest(tx: Prisma.TransactionClient, { storeId, clientId, name, months, visits, startsOn, endsOn, createdAt, id }: ClientPlan, cut: string, now: Date): Promise<void> {
  const was = { storeId, clientId, name, months, visits, startsOn, endsOn, createdAt, endedAt: now };
  const orderId = restMark(id, cut);
  await tx.clientPlan.upsert({ where: { orderId }, create: { ...was, orderId }, update: was });
}

/**
 * O pedido foi aceito, ligado, trocado de ficha, desligado dela ou mudou de dia: o acompanhamento fica igual a ele. Pode
 * chamar quantas vezes quiser. Quem chama passa por `never` ou `quiet`: falha aqui não impede o aceite. Devolve o id; null = não tem.
 */
export async function createFromOrder(storeId: string, orderId: string, now = new Date()): Promise<string | null> {
  return quiet("criar o acompanhamento", () =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} AND "storeId" = ${storeId} FOR UPDATE`;
      const o = await tx.order.findFirst({ where: { id: orderId, storeId }, select: { status: true, cancelledBy: true, cancelReason: true, clientId: true, items: true, preferredSlot: true, acceptedAt: true, store: { select: { state: true } } } });
      if (!o) return null;
      const { clientId } = o;
      const first = parseSlot(o.preferredSlot)?.day;
      const accepted = ["ACCEPTED", "READY", "COMPLETED"].includes(o.status);
      let has = await tx.clientPlan.findUnique({ where: { orderId } });
      if (has && has.clientId !== clientId) {
        // saiu desta ficha: fica nela encerrado, porque as consultas marcadas por ele também ficam (leftVisits pergunta)
        await tx.clientPlan.update({ where: { id: has.id }, data: { orderId: leftMark(orderId, has.clientId, has.endedAt !== null), endedAt: has.endedAt ?? now } });
        has = null;
      }
      if (!clientId) return null;
      if (!has && (o.status !== "CANCELLED" || wasNoShow(o))) {
        // já foi desta ficha: volta o mesmo, com o que ela tinha mudado nele
        const back = await tx.clientPlan.findFirst({ where: { storeId, clientId, orderId: { in: [leftMark(orderId, clientId), leftMark(orderId, clientId, true)] } } });
        const mark = readMark(back?.orderId ?? null);
        if (back) has = await tx.clientPlan.update({ where: { id: back.id }, data: { orderId, ...(mark?.kind === "left" && !mark.wasEnded && { endedAt: null }) } });
      }
      if (has) {
        // a primeira consulta mudou de dia: ninguém perde dias do que pagou
        if (accepted && first && has.startsOn !== first) await shift(tx, has, first, now);
        return has.id;
      }
      if (!accepted) return null;
      const deal = (await tx.clientPlan.findFirst({ where: { storeId, orderId: leftBy(orderId) }, orderBy: { endedAt: "desc" }, select: { name: true, months: true, visits: true } })) ?? (await soldIn(tx, storeId, o.items));
      if (!deal) return null;
      const startsOn = first ?? slotDay(o.acceptedAt ?? now, 0, storeZone(o.store.state));
      return (await tx.clientPlan.create({ data: { storeId, clientId, orderId, ...deal, startsOn, endsOn: endsOn(startsOn, deal.months) }, select: { id: true } })).id;
    }),
  );
}

/** O pacote que veio nos itens do pedido; null = nenhum item por mês */
async function soldIn(tx: Prisma.TransactionClient, storeId: string, raw: Prisma.JsonValue): Promise<{ name: string; months: number; visits: number | null } | null> {
  const items = readOrderItems(raw).flatMap((i) => {
    const months = orderedMonths(i);
    return months ? [{ ...i, months }] : [];
  });
  const products = items.length ? await tx.product.findMany({ where: { storeId, id: { in: items.map((i) => i.productId) } }, select: { id: true, monthly: true } }) : [];
  for (const { productId, name, months, monthVisits } of items) {
    const monthly = parseMonthly(products.find((p) => p.id === productId)?.monthly);
    // vale o que a pessoa comprou, mesmo que a loja tenha mudado o serviço depois
    const visits = monthVisits === undefined ? monthly?.visits : monthVisits || null;
    if (monthly || monthVisits !== undefined) return { name: cleanName(name), months, visits: visits ? visits * months : null };
  }
  return null;
}

/** O pedido foi cancelado ou apagado: encerra o que nasceu dele. A falta também cancela o pedido, mas o pacote continua */
export async function endFromOrder(storeId: string, orderId: string, now = new Date()): Promise<void> {
  await quiet("encerrar o acompanhamento", async () => {
    const o = await db.order.findUnique({ where: { id: orderId }, select: { status: true, cancelledBy: true, cancelReason: true } });
    if (o && (o.status !== "CANCELLED" || wasNoShow(o))) return;
    await db.clientPlan.updateMany({ where: { storeId, orderId, endedAt: null }, data: { endedAt: now } });
  });
}

/* --------------------------------- na ficha -------------------------------- */

/**
 * `visits`: do período inteiro. Sem `startsOn`: hoje ou, renovando, o dia seguinte ao fim do que ainda tem consulta.
 * `renews`: o acompanhamento que estava na tela, para o segundo toque no mesmo botão não valer por outra renovação
 */
export type PlanInput = { name: string; months: number; visits: number | null; startsOn?: string; renews?: string | null };

const DOUBLE_TAP_MS = 30_000;
/** até onde dá para renovar, contando de hoje: 3 anos */
const RENEW_DAYS = 1100;
const okTotal = (visits: number | null, months: number) => visits === null || (Number.isInteger(visits) && visits >= 1 && visits <= months * MAX_MONTH_VISITS);
const BAD_TOTAL = { ok: false, error: "Confira quantas consultas vêm no pacote." } as const;

export async function createPlan(storeId: string, clientId: string, input: PlanInput, now = new Date()): Promise<SaveResult> {
  const months = cleanMonths(input.months);
  if (!months) return { ok: false, error: "Escolha 1, 3, 6 ou 12 meses." };
  const { visits } = input;
  if (!okTotal(visits, months)) return BAD_TOTAL;
  if (input.startsOn !== undefined && !isDay(input.startsOn)) return { ok: false, error: "Confira o dia em que começa." };
  const { today, list } = await quiet("ver o acompanhamento", () => people(storeId, { id: clientId }, now));
  // já usou todas: a próxima consulta tem que caber no novo, que começa hoje
  const over = new Set(list[0]?.plans.filter(used).map((p) => p.id));
  return quiet("criar o acompanhamento", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      const client = await lockClient(tx, storeId, clientId);
      if (!client) return { ok: false, error: "Não achei essa ficha." };
      if (client.archivedAt) return { ok: false, error: "Esta ficha está arquivada. Tire do arquivo primeiro." };
      const open = await tx.clientPlan.findMany({ where: { storeId, clientId, endedAt: null, endsOn: { gte: today } }, orderBy: { endsOn: "desc" } });
      const last = open.find((p) => !over.has(p.id));
      const startsOn = input.startsOn ?? (last ? addDays(last.endsOn, 1) : today);
      // o dia escrito pode ser engano; o que segue o fim do outro, não: um pacote de 1 ano que ainda vai começar já passa de 1 ano
      if (input.startsOn && startsOn > addDays(today, 366)) return { ok: false, error: "Confira o dia em que começa." };
      if (last && startsOn > addDays(today, RENEW_DAYS)) return { ok: false, error: `Já está renovado até ${last.endsOn.split("-").reverse().join("/")}. Dá para renovar mais perto do fim.` };
      const end = endsOn(startsOn, months);
      if (end < today) return { ok: false, error: "Esse período já acabou. Confira o dia em que começa." };
      // o segundo toque no mesmo botão não renova o que acabou de nascer
      const old = input.renews ? await tx.clientPlan.findFirst({ where: { id: input.renews, storeId, clientId }, select: { id: true, createdAt: true } }) : null;
      const fresh = (p: ClientPlan) => now.getTime() - p.createdAt.getTime() < DOUBLE_TAP_MS && (!old || (p.id !== old.id && p.createdAt > old.createdAt));
      const same = open.find((p) => !p.orderId && p.months === months && (input.startsOn ? p.startsOn === startsOn : fresh(p)));
      if (same) return same.visits === visits ? { ok: true, id: same.id } : { ok: false, error: "Já existe um acompanhamento neste período. Encerre o outro para criar de novo." };
      const { id } = await tx.clientPlan.create({ data: { storeId, clientId, name: cleanName(input.name), months, visits, startsOn, endsOn: end, createdAt: now }, select: { id: true } });
      return { ok: true, id };
    }),
  );
}

/**
 * Um toque na duração: nome e consultas do último acompanhamento da pessoa; sem nenhum, do serviço por mês da loja (quando
 * há um só com esta duração) ou da profissão (`kit`).
 */
export async function startPlan(storeId: string, clientId: string, months: number, kit: Pick<MonthlyKit, "name" | "visits"> | null, renews: string | null = null, now = new Date()): Promise<SaveResult> {
  const n = cleanMonths(months);
  if (!n) return { ok: false, error: "Escolha 1, 3, 6 ou 12 meses." };
  const each = await quiet("ver o acompanhamento", async () => {
    const last = await db.clientPlan.findFirst({ where: { storeId, clientId, ...REAL_PLAN }, orderBy: { createdAt: "desc" }, select: { name: true, months: true, visits: true } });
    if (last) return { name: last.name, visits: last.visits && last.visits / last.months };
    const products = await db.product.findMany({ where: { storeId, available: true, monthly: { not: Prisma.DbNull } }, select: { name: true, price: true, options: true, monthly: true } });
    const own = products.flatMap((p) => {
      const form = readMonthly(p);
      return form && n in form.prices ? [{ name: p.name, visits: form.visits }] : [];
    });
    return own.length === 1 ? own[0] : { name: kit?.name ?? "", visits: kit?.visits ?? null };
  });
  return createPlan(storeId, clientId, { name: each.name, months: n, visits: each.visits && Math.max(1, Math.round(each.visits * n)), renews }, now);
}

/**
 * Muda quantas consultas vêm no período inteiro (null = sem número). As já feitas e marcadas ficam; se passam do número
 * novo, a ficha pergunta das que sobraram (leftVisits). `was`: para desfazer
 */
export async function setPlanVisits(storeId: string, id: string, visits: number | null, now = new Date()): Promise<{ ok: true; was: number | null } | { ok: false; error: string }> {
  return quiet("mudar as consultas do pacote", async () => {
    const plan = await db.clientPlan.findFirst({ where: { id, storeId, endedAt: null } });
    if (!plan) return GONE;
    if (!okTotal(visits, plan.months)) return BAD_TOTAL;
    // quantas caberiam nele, sem o teto do número
    const { list } = await people(storeId, { id: plan.clientId }, now);
    const all = list[0] && tally(list[0].plans.map((p) => (p.id === id ? { ...p, visits: null } : p)), list[0].consults).find((p) => p.id === id);
    const over = visits !== null && Boolean(all && all.done + all.booked > visits);
    await db.$transaction(async (tx) => {
      await tx.clientPlan.updateMany({ where: { id, storeId }, data: { visits } });
      if (!over) await tx.clientPlan.deleteMany({ where: { storeId, orderId: restMark(id, "n") } });
      // a que já estava na agenda antes do pacote também contava nele. Aumentar o número não pergunta de novo
      else if (plan.visits === null || visits < plan.visits) await keepRest(tx, { ...plan, createdAt: new Date(0) }, "n", now);
    });
    return { ok: true, was: plan.visits };
  });
}

/** Encerra antes do fim ou desfaz. As consultas ficam como estão. O que acabou com o pedido cancelado não volta */
export async function setPlanEnded(storeId: string, id: string, ended: boolean, now = new Date()): Promise<SaveResult> {
  return quiet("encerrar o acompanhamento", async (): Promise<SaveResult> => {
    const plan = await db.clientPlan.findFirst({ where: { id, storeId }, select: { orderId: true } });
    if (!plan || readMark(plan.orderId)) return GONE;
    const o = !ended && plan.orderId ? await db.order.findFirst({ where: { id: plan.orderId, storeId }, select: { status: true, cancelledBy: true, cancelReason: true } }) : null;
    if (o?.status === "CANCELLED" && !wasNoShow(o)) return { ok: false, error: "O pedido deste acompanhamento foi cancelado. Crie outro." };
    await db.clientPlan.updateMany({ where: { id, storeId }, data: { endedAt: ended ? now : null } });
    return { ok: true, id };
  });
}

/* ---------------------------------- contas --------------------------------- */

/** O último dia em que a agenda deixa marcar */
const lastDay = (today: string) => addDays(today, BLOCK_DAYS_AHEAD);

type Person = { client: ClientRow; consults: Consult[]; plans: PlanView[] };

/** As pessoas da loja com acompanhamento valendo ou acabado há pouco, com as consultas já contadas */
async function people(storeId: string, which: Prisma.StoreClientWhereInput, now: Date): Promise<{ today: string; list: Person[] }> {
  const store = await db.store.findUnique({ where: { id: storeId }, select: { state: true } });
  const tz = storeZone(store?.state);
  const today = slotDay(now, 0, tz);
  const plans = { endedAt: null, endsOn: { gte: addDays(today, -ENDED_DAYS) } };
  // o mais longo dura um ano
  const slot = { gte: addDays(today, -ENDED_DAYS - 370) };
  const rows = await db.storeClient.findMany({
    where: { AND: [which], storeId, light: false, plans: { some: plans } },
    select: {
      id: true, name: true, phone: true, returnOn: true, lastSeenOn: true, calledOn: true, archivedAt: true,
      plans: { where: plans, orderBy: { createdAt: "asc" } },
      visits: { where: { status: { in: ["BOOKED", "DONE"] }, slot }, select: { slot: true, status: true } },
      orders: { where: { status: { not: "CANCELLED" }, preferredSlot: slot }, select: { id: true, preferredSlot: true, status: true } },
    },
  });
  const consult = (raw: string | null, done: boolean, orderId?: string): Consult[] => {
    const s = parseSlot(raw);
    // passou e ninguém anotou falta: veio
    return s ? [{ day: s.day, done: done || slotPassed(s, now, tz), orderId, slot: raw! }] : [];
  };
  return {
    today,
    list: rows.map(({ plans: own, visits, orders, archivedAt, ...c }) => {
      const consults = [
        ...visits.flatMap((v) => consult(v.slot, v.status === "DONE")),
        // sem resposta da loja, a hora ainda não está combinada
        ...orders.flatMap((o) => consult(o.preferredSlot, o.status === "COMPLETED", o.id).map((c) => (o.status === "NEW" ? { ...c, slot: undefined } : c))),
      ];
      return { client: { ...c, archived: archivedAt !== null }, consults, plans: tally(own, consults) };
    }),
  };
}

export type ClientPlanView = PlanView & {
  /** os dias certos das que "Marcar as próximas" vai procurar */
  next: string[];
  /** as que caem depois de até onde a agenda abre */
  far: number;
  /** perto do fim, acabou ou sem consulta sobrando, e sem renovação */
  ending: boolean;
  /** já renovado: até que dia vai o outro */
  after: string | null;
  /** dia e hora das que vêm, quando a loja já marcou alguma: é o que a pessoa ainda não viu em lugar nenhum */
  ahead: string[];
};

/** O que a ficha mostra; null = sem acompanhamento */
export async function clientPlan(storeId: string, clientId: string, now = new Date()): Promise<ClientPlanView | null> {
  return quiet("ver o acompanhamento", async () => {
    const { today, list } = await people(storeId, { id: clientId }, now);
    const plans = list[0]?.plans ?? [];
    const plan = currentPlan(plans, today);
    if (!plan) return null;
    const days = nextDays(plan, plan.days, today);
    const next = days.filter((d) => d <= lastDay(today));
    const after = plans.filter((p) => p.endsOn > plan.endsOn && !used(p)).at(-1)?.endsOn ?? null;
    const mine = list[0].consults.filter((c) => !c.done && plan.days.includes(c.day));
    const ahead = mine.some((c) => !c.orderId) ? mine.flatMap((c) => c.slot ?? []).sort() : [];
    return { ...plan, next, far: days.length - next.length, ending: endingPlan(plans, today)?.id === plan.id, after, ahead };
  });
}

/** Quem ainda tem consulta para marcar no pacote que vale hoje, e quanto ela dura (null = a loja não disse) */
export async function plansOpen(storeId: string, now = new Date()): Promise<Map<string, number | null>> {
  return quiet("ver os acompanhamentos", async () => {
    const { today, list } = await people(storeId, { archivedAt: null }, now);
    const open = list.flatMap(({ client, plans }) => {
      const plan = currentPlan(plans, today);
      return plan && plan.endsOn >= today && plan.left !== 0 ? [{ ...plan, clientId: client.id }] : [];
    });
    const minutes = await planMinutes(storeId, open);
    return new Map(open.map((p) => [p.clientId, minutes.get(p.id) ?? null]));
  });
}

/** O horário para a pessoa voltar (suggestReturn). Cabendo no pacote dela, é uma consulta dele, com o tempo dele */
export async function suggestNext(storeId: string, client: { id: string; returnOn: string | null }, now = new Date()): Promise<ReturnSlot | null> {
  if (!client.returnOn) return null;
  const { today, list } = await quiet("ver o acompanhamento", () => people(storeId, { id: client.id }, now));
  const day = [client.returnOn, today].sort()[1];
  const plan = list[0]?.plans.find((p) => p.startsOn <= day && day <= p.endsOn && p.left !== 0);
  if (plan) {
    const minutes = (await planMinutes(storeId, [{ ...plan, clientId: client.id }])).get(plan.id);
    const s = await suggestReturn(storeId, client, now, minutes);
    // sem horário até o fim, a consulta já não é do pacote
    if (s && s.day <= plan.endsOn) return { ...s, kind: "PLAN" };
  }
  return suggestReturn(storeId, client, now);
}

/** Os encerrados desta ficha, juntos por acompanhamento: ele e as cópias que ele deixou (plan-mark.ts). O encerrado por último vem antes */
async function endedPlans(storeId: string, clientId: string, today = ""): Promise<ClientPlan[][]> {
  const rows = await db.clientPlan.findMany({ where: { storeId, clientId, endedAt: { not: null }, endsOn: { gte: today } }, orderBy: [{ endedAt: "desc" }, { id: "asc" }] });
  const groups = new Map<string, ClientPlan[]>();
  for (const p of rows) {
    const mark = readMark(p.orderId);
    const key = mark?.kind === "rest" ? mark.planId : p.id;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.values()];
}

/** Por que as consultas ficaram sem pacote */
async function whyLeft(storeId: string, { orderId }: ClientPlan): Promise<LeftWhy> {
  const mark = readMark(orderId);
  if (mark) return mark.kind === "left" ? "moved" : mark.cut === "n" ? "extra" : "outside";
  const o = orderId ? await db.order.findFirst({ where: { id: orderId, storeId }, select: { status: true, cancelledBy: true, cancelReason: true } }) : null;
  return orderId && (!o || (o.status === "CANCELLED" && !wasNoShow(o))) ? "cancelled" : "ended";
}

/**
 * O pacote acabou antes do fim, saiu da ficha, mudou de período ou diminuiu, e ainda há consulta marcada que ele não conta
 * mais. Nada sai da agenda sozinho: a ficha pergunta. Fica de fora a que já existia antes do pacote, a que outro pacote
 * conta e a que ela mexeu depois do fim.
 */
export async function leftVisits(storeId: string, clientId: string, now = new Date()): Promise<LeftVisits | null> {
  return quiet("ver as consultas do pacote encerrado", async () => {
    const store = await db.store.findUnique({ where: { id: storeId }, select: { state: true } });
    const tz = storeZone(store?.state);
    const today = slotDay(now, 0, tz);
    const groups = await endedPlans(storeId, clientId, today);
    if (!groups.length) return null;
    const { list } = await people(storeId, { id: clientId }, now);
    const counted = new Set(list[0]?.plans.flatMap((p) => p.days));
    const rows = await db.storeVisit.findMany({ where: { storeId, clientId, status: "BOOKED", slot: { gte: today } }, orderBy: { slot: "asc" }, select: { id: true, slot: true, createdAt: true, updatedAt: true } });
    const ahead = rows.map((v) => ({ ...v, day: v.slot.slice(0, 10) })).filter((v) => !counted.has(v.day) && !slotPassed(parseSlot(v.slot)!, now, tz));
    for (const plans of groups) {
      const its = (p: ClientPlan) => ahead.filter((v) => p.startsOn <= v.day && v.day <= p.endsOn && v.createdAt >= p.createdAt && v.updatedAt <= p.endedAt!);
      const from = plans.find((p) => its(p).length > 0);
      if (!from) continue;
      const mine = new Set(plans.flatMap((p) => its(p).map((v) => v.id)));
      return { planId: from.id, why: await whyLeft(storeId, plans.find((p) => readMark(p.orderId)?.kind !== "rest") ?? from), booked: ahead.filter((v) => mine.has(v.id)).map(({ id, slot }) => ({ id, slot })) };
    }
    return null;
  });
}

/** O pedido saiu de uma ficha e deixou nela consulta marcada? Quem corrigiu a ligação pela agenda precisa saber */
export async function leftBehind(storeId: string, orderId: string, now = new Date()): Promise<boolean> {
  const from = await quiet("ver a ficha de antes", () => db.clientPlan.findMany({ where: { storeId, orderId: leftBy(orderId) }, select: { clientId: true } }));
  for (const { clientId } of from) if ((await leftVisits(storeId, clientId, now))?.why === "moved") return true;
  return false;
}

/** Chamado, sai da fila por estes dias, como no retorno (server.ts) */
const CALL_PAUSE = 7;

/** Quem está acabando, para "Para voltar". Cada linha serve em callQueue; quem também tem retorno aparece nas duas listas */
export async function plansEnding(storeId: string, now = new Date()): Promise<(ClientRow & { plan: { id: string; endsOn: string; text: string; months: number } })[]> {
  return quiet("ver quem está acabando", async () => {
    const { today, list } = await people(storeId, { archivedAt: null }, now);
    const asked = await askedAlready(storeId, today);
    const called = addDays(today, -CALL_PAUSE);
    return list
      .flatMap(({ client, consults, plans }) => {
        const plan = endingPlan(plans, today);
        if (!plan || (client.calledOn && client.calledOn >= called)) return [];
        // já pediu horário e espera a loja, como no retorno
        if (asked(client)) return [];
        // já marcou para depois do fim
        if (consults.some((c) => !c.done && c.day > plan.endsOn)) return [];
        return [{ ...client, plan: { id: plan.id, endsOn: plan.endsOn, text: endingText(plan, today), months: plan.months } }];
      })
      .sort((a, b) => a.plan.endsOn.localeCompare(b.plan.endsOn) || a.name.localeCompare(b.name, "pt-BR"));
  });
}

/* ---------------------------- marcar as próximas --------------------------- */

/** Cada consulta procura horário e trava a loja: num toque só vão estas, e a resposta diz quantas ficaram */
const PER_TAP = 12;
/** dias certos que um toque procura: com a agenda fechada no começo, ainda chega nos dias abertos */
const MAX_SEARCH = 40;
/** quantas vezes procurar outro horário para o mesmo dia certo */
const TRIES = 6;

type Booked = ({ ok: true } & Marked) | { ok: false; error: string };

/**
 * Marca as que faltam, cada uma perto do dia certo, na hora da última consulta e com quem já atende (suggestReturn).
 * Nenhuma cai depois do fim, nem num dia em que a pessoa já vem. O que não coube volta em `missed`, `short` e `later`.
 */
export async function bookPlan(storeId: string, planId: string, now = new Date()): Promise<Booked> {
  // dois toques ou dois aparelhos: o segundo espera o primeiro acabar e vê o que ele marcou
  return quiet("marcar as próximas", () =>
    db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`acompanhamento:${planId}`}))`;
        return bookNext(storeId, planId, now);
      },
      { timeout: 60_000, maxWait: 10_000 },
    ),
  );
}

async function bookNext(storeId: string, planId: string, now: Date): Promise<Booked> {
  const { today, list } = await people(storeId, { plans: { some: { id: planId } } }, now);
  const person = list[0];
  const plan = person?.plans.find((p) => p.id === planId);
  if (!person || !plan) return GONE;
  if (plan.endsOn < today) return { ok: false, error: "Esse acompanhamento já acabou. Comece outro para marcar." };
  if (person.client.archived) return { ok: false, error: "Esta ficha está arquivada. Tire do arquivo para marcar." };
  if (plan.left === null) return { ok: false, error: "Diga quantas consultas vêm no pacote para marcar as próximas." };

  const all = nextDays(plan, plan.days, today);
  // nem perto do último dia a busca passa de até onde a agenda abre
  const end = [plan.endsOn, lastDay(today)].sort()[0];
  const days = all.filter((d) => d <= end);
  const out: Marked = { booked: [], missed: [], short: plan.left - all.length, far: all.length - days.length, later: 0 };
  const taken = new Set(person.consults.map((c) => c.day));
  // a hora de sempre sai da última que aconteceu; se a primeira do pacote ainda vai acontecer, sai dela
  const ahead = plan.days.some((d) => d <= today) ? undefined : plan.days[0];
  const minutes = (await planMinutes(storeId, [{ ...plan, clientId: person.client.id }])).get(plan.id);
  const free = async (day: string): Promise<ReturnSlot | null> => {
    let at = day;
    let limit = day;
    for (let i = 0; i < TRIES && at > today && at >= plan.startsOn; i++) {
      const s = await suggestReturn(storeId, { id: person.client.id, returnOn: at }, ahead && at > ahead ? new Date(`${ahead}T12:00:00-03:00`) : now, minutes);
      if (!s || s.day <= today || s.day < plan.startsOn) return null;
      if (s.day <= end && !taken.has(s.day)) return s;
      // passou do fim: procura mais cedo. Já vem nesse dia: procura do seguinte em diante
      if (s.day < end && at >= limit) at = addDays(s.day, 1);
      else at = limit = addDays(limit, -4);
    }
    return null;
  };
  const mark = async (day: string) => {
    const s = await free(day);
    const saved = s && (await bookVisit(storeId, { ...s, clientId: person.client.id, kind: "PLAN", planId: plan.id }, now));
    if (!s || !saved?.ok) return void out.missed.push(day);
    out.booked.push({ id: saved.id, slot: `${s.day}|${s.time}`, minutes: s.minutes });
    taken.add(s.day);
  };
  let i = 0;
  try {
    while (i < days.length && i < MAX_SEARCH && out.booked.length < PER_TAP) {
      await mark(days[i]);
      i++;
    }
  } catch (e) {
    // o banco caiu no meio: as que já estão marcadas voltam na resposta, para ter Desfazer
    if (!out.booked.length) throw e;
  }
  out.later = days.length - i;
  return { ok: true, ...out };
}

/** o pacote de quem está logado, encerrado ou não, com as consultas que a tela mandou */
async function hers(storeId: string, planId: string, booked: readonly Slotted[]): Promise<Prisma.StoreVisitWhereInput | null> {
  const plan = booked.length ? await db.clientPlan.findFirst({ where: { id: planId, storeId }, select: { clientId: true } }) : null;
  return plan && { storeId, clientId: plan.clientId, OR: booked.map(({ id, slot }) => ({ id, slot })) };
}

/** Desmarca estas (as que "Marcar as próximas" acabou de marcar, ou as que sobraram de um pacote encerrado), se ninguém mudou depois. Devolve quantas saíram */
export async function undoBooked(storeId: string, planId: string, booked: readonly Slotted[]): Promise<number> {
  return quiet("desmarcar as consultas", async () => {
    const which = await hers(storeId, planId, booked);
    return which ? (await db.storeVisit.updateMany({ where: { ...which, status: "BOOKED" }, data: { status: "CANCELLED" } })).count : 0;
  });
}

/** Desfaz o desmarcar, uma por uma: o horário pode já ser de outra pessoa. As que voltam ficam como antes do toque, e a ficha pergunta delas de novo. Devolve quantas voltaram */
export async function rebook(storeId: string, planId: string, booked: readonly Slotted[]): Promise<number> {
  const which = await quiet("ver as consultas", () => hers(storeId, planId, booked));
  const rows = which ? await quiet("ver as consultas", () => db.storeVisit.findMany({ where: { ...which, status: "CANCELLED" }, select: { id: true } })) : [];
  const back: string[] = [];
  for (const { id } of rows) if ((await setVisitStatus(storeId, id, "BOOKED")).ok) back.push(id);
  if (back.length)
    await quiet("voltar a pergunta das consultas", async () => {
      const plan = await db.clientPlan.findFirst({ where: { id: planId, storeId }, select: { clientId: true } });
      const ended = plan && (await endedPlans(storeId, plan.clientId)).find((g) => g.some((p) => p.id === planId))?.at(-1)?.endedAt;
      if (ended) await db.storeVisit.updateMany({ where: { storeId, id: { in: back } }, data: { updatedAt: ended } });
    });
  return back.length;
}

/** O pacote acabou, mas estas consultas ficam: mexidas depois do fim (por isso o +1), leftVisits não pergunta mais delas */
export async function keepBooked(storeId: string, planId: string, booked: readonly Slotted[], now = new Date()): Promise<number> {
  return quiet("manter as consultas", async () => {
    const which = await hers(storeId, planId, booked);
    return which ? (await db.storeVisit.updateMany({ where: { ...which, status: "BOOKED" }, data: { updatedAt: new Date(now.getTime() + 1) } })).count : 0;
  });
}
