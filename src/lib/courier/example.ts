import "server-only";
import type { RiderDay } from "@/components/motoboy-app/jobs/days";
import type { JobsData } from "@/components/motoboy-app/jobs/screen";
import { dayStart, localDayKey } from "@/lib/dates";
import { DEFAULT_CITY } from "@/lib/served-cities";
import { DEFAULT_ZONE } from "@/lib/store-zone";
import type { RiderBoard, StoreDeliveries } from "./app-deliveries";
import { itemViews, termsView, type DealView } from "./deal-view";
import { addDays, periodRange, type DueLine, type EarningLine, type EarningsView } from "./earnings-text";
import type { CourierProfilePage } from "./queries-courier";
import { courierView, missingOf, missingText, whenText } from "./rules";
import type { Items, JobTerms } from "./types";
import { WEEK_CODES } from "./week";

/** Dados inventados para o dono ver o app do motoboy (/motoboy/exemplo). Não lê o banco, e nada aqui é de pessoa ou loja de verdade */

export const EXAMPLE_STATES = [["novo", "Pedido novo"], ["entregando", "Entregando"], ["livre", "Sem pedido"]] as const;
export type ExampleState = (typeof EXAMPLE_STATES)[number][0];

const HOUR = 3_600_000;
const tz = DEFAULT_ZONE;
const STORE = "Loja Exemplo";
const city = DEFAULT_CITY;
const near = (lat: number, lng: number) => ({ lat: city.center.lat + lat, lng: city.center.lng + lng });
const shopPoint = near(0.001, -0.002);
/** `days` dias à frente, às `hour` no relógio da loja */
const at = (now: Date, days: number, hour: number) => new Date(dayStart(addDays(localDayKey(now, tz), days), tz).getTime() + hour * HOUR).toISOString();

type Open = StoreDeliveries["open"][number];
const order = (n: number, more: Partial<Open>, ask: Partial<NonNullable<Open["ask"]>>): Open => ({
  id: `exemplo-${n}`, number: n, status: "ACCEPTED", customerName: "Cliente Exemplo", customerPhone: "", address: "Rua Exemplo, 123", neighborhood: "Centro", reference: "Portão branco",
  payment: "PIX", changeFor: null, pays: null, total: 4500, openPrice: false, paid: true, preferredSlot: null, slotMinutes: null, tz, handoff: { triesLeft: 5, asked: null }, track: null, fail: null,
  itemCount: 2, items: [{ qty: 1, name: "Pizza grande" }, { qty: 1, name: "Refrigerante 2 litros" }],
  ask: { accepted: true, cents: 700, from: false, store: shopPoint, door: near(-0.006, 0.005), km: 1.1, ...ask },
  ...more,
});

export function exampleBoard(state: ExampleState, now: Date): RiderBoard {
  const open: Record<ExampleState, Open[]> = {
    novo: [order(101, {}, { accepted: false })],
    entregando: [
      order(102, { status: "READY", track: { arriving: false, sharing: false } }, {}),
      order(103, { status: "READY", address: "Avenida Modelo, 45", neighborhood: "Vila Exemplo", reference: "", payment: "CASH", changeFor: 5000, paid: false, total: 3800, itemCount: 1, items: [{ qty: 1, name: "Lanche da casa" }], track: { arriving: false, sharing: false } }, { door: near(0.007, 0.006), km: 1.3 }),
    ],
    livre: [],
  };
  return {
    stores: [{
      store: { slug: "loja-exemplo", name: STORE, logoUrl: null, brandColor: "#1f2937", city: city.name, state: city.uf, phone: null, address: "Rua da Loja, 10", neighborhood: "Centro", point: shopPoint },
      open: open[state],
      done: [{ id: "exemplo-99", number: 99, neighborhood: "Centro", completedAt: new Date(now.getTime() - HOUR).toISOString(), tz }],
    }],
    days: [], now: now.toISOString(), center: city.center, earnedCents: 8700, cashCents: 0, available: true, pause: null, trouble: null, bike: state === "livre" ? "Troca de óleo: faltam 80 km" : null,
  };
}

export function exampleEarnings(now: Date): EarningsView {
  const today = localDayKey(now, tz);
  const range = periodRange("semana", today);
  // no começo da semana, o que seria da semana passada cai no primeiro dia dela
  const ago = (n: number) => [addDays(today, -n), range.from].sort()[1];
  const entry = (id: string, n: number, kind: "FUEL" | "MAINTENANCE" | "INCOME", cents: number, note: string): EarningLine => ({ type: "ENTRY", id, day: ago(n), cents, kind, note });
  const paid = (id: string, n: number, cents: number): EarningLine => ({ type: "RECEIVED", id, day: ago(n), cents, inssCents: 0, store: STORE, dealId: "exemplo", workDay: ago(n), cancelFee: false });
  const lines = [paid("r1", 0, 8700), entry("e1", 0, "FUEL", 3000, "Posto"), paid("r2", 1, 11500), entry("e2", 1, "INCOME", 2000, "Entrega avulsa"), entry("e3", 2, "MAINTENANCE", 4500, "Troca de óleo"), paid("r3", 2, 9400)].sort((a, b) => b.day.localeCompare(a.day));
  const due: DueLine[] = [{ id: "d1", dealId: "exemplo", store: STORE, cents: 9000, inssCents: 0, workDay: today, cancelFee: false, dueDay: addDays(today, 1), late: false, storeSaysPaid: false, complained: false }];
  const byKind = { FUEL: 0, MAINTENANCE: 0, OTHER: 0, INCOME: 0 };
  let receivedCents = 0;
  for (const l of lines) {
    if (l.type === "ENTRY") byKind[l.kind] += l.cents;
    else receivedCents += l.cents;
  }
  const expenseCents = byKind.FUEL + byKind.MAINTENANCE + byKind.OTHER;
  return {
    period: "semana", range, today, firstDay: addDays(today, -365), tz, receivedCents, incomeCents: byKind.INCOME, expenseCents, byKind, profitCents: receivedCents + byKind.INCOME - expenseCents,
    dueCents: due.reduce((n, d) => n + d.cents, 0), lateCents: 0, due, toSettle: 0, deliveries: 14, lines,
  };
}

// os trabalhos do exemplo são à noite: qualquer dia combina
const EXAMPLE_WEEK = WEEK_CODES.filter((c) => c.endsWith("N"));

const terms = (days: JobTerms["days"], more: Partial<JobTerms> = {}): JobTerms => ({
  v: 1, tz, days, pay: "BOTH", dailyCents: 6000, perCents: 500, farCents: null, minCents: null, fuel: "COURIER", fuelCents: null, payWhen: "SAME_DAY", bike: "COURIER", storeBike: null, area: city.name,
  lateCents: null, needsBag: true, cardMachine: false, cash: false, cashMaxCents: null, snack: true, note: "", ...more,
});

export function exampleJobs(now: Date): JobsData {
  const shift = (days: number) => ({ start: at(now, days, 18), end: at(now, days, 23) });
  const agenda = (n: number): RiderDay => ({
    ...shift(n), id: `dia-${n}`, when: whenText([shift(n)], tz), stage: "BOOKED", open: true, goingAt: now.toISOString(), arrivedAt: null, doorOkAt: null, endedAt: null, openOrders: 0, courierGone: false, bike: null, settle: null, pay: null, unpaid: null, noShow: null, cancelled: null, replaceAsked: null,
    can: { going: false, askReplace: false, arrive: false, door: false, reopen: false, worked: false, bike: false, end: false, settle: false, agree: false, paid: false, received: false, unpaid: false, answerUnpaid: false, noShow: false, answerNoShow: false, cancel: true },
    dealId: "exemplo", storeName: STORE, address: "Rua da Loja, 10, Centro", route: null, phone: null, slug: "loja-exemplo", tz,
  });
  const invite: DealView = {
    ...termsView(terms([shift(3)]), false), id: "convite", number: 2, jobId: null, kind: "INVITE", state: "ANSWER", version: 1, termsHash: "", countered: false, canCounter: false, canWithdraw: false,
    createdAt: now.toISOString(), expiresAt: at(now, 1, 12), acceptedAt: null, lastDayAt: null, undoUntil: null, endedBy: null, storeName: "Pizzaria Exemplo", courierName: "Motoboy Exemplo",
  };
  const job = shift(5);
  return {
    deals: { waiting: [{ ...invite, next: null, last: null }], booked: [], past: [] },
    days: [agenda(1), agenda(2)],
    open: {
      cities: [city.name], canApply: true, message: null,
      jobs: [{ ...termsView(terms([job], { pay: "DAILY", dailyCents: 9000, perCents: null }), false), code: "exemplo", kind: "OPEN", storeName: "Mercado Exemplo", city: city.name, until: at(now, 4, 18), days: [{ ...job, when: whenText([job], tz), free: true, busy: false }], deal: null, fits: true }],
    },
    s: { key: "APPROVED", title: "Na rede", text: "", canAccept: true }, mode: "ON", abroad: false, pushKey: null, now: now.toISOString(), week: EXAMPLE_WEEK,
  };
}

export function exampleProfile(now: Date): CourierProfilePage {
  const items: Items = { cpf: "CHECKED", cnh: "CHECKED", face: "CHECKED", phone: "CHECKED", catA: "CHECKED", ear: "CHECKED", plate: "CHECKED", course: "NO", redPlate: "NO", inspection: "NO" };
  const missing = missingOf(items, { hasBike: true, bike: "COURIER" });
  const checkedAt = new Date(now.getTime() - 240 * HOUR);
  const cnhExpires = new Date(now.getTime() + 900 * 24 * HOUR);
  return {
    id: "exemplo", name: "Motoboy Exemplo", photo: null,
    situation: { ...courierView({ status: "APPROVED", statusReason: "", statusUntil: null, cnhExpires, checkedAt, citySlug: city.slug }, now), soon: false, answered: false },
    check: null, asks: [], selfieCode: null, canAskPerson: false, checking: false, changeAnswer: null, city: city.name, alsoServes: [], week: EXAMPLE_WEEK, available: true, awayUntil: null, checkedAt: checkedAt.toISOString(), cnhExpires: localDayKey(cnhExpires, tz),
    items: itemViews({ items, hasBike: true }), missing, missingText: missingText(items, missing), hasBike: true, bikeModel: "Moto 160", plate: "ABC1D23", hasBag: true, dailyFrom: 6000, deliveryFrom: 500,
    pixSet: true, pixChangedAt: null, record: { days: 12, stores: 2, reviewed: 5, again: 5, noShows: 0 }, absences: [],
  };
}
