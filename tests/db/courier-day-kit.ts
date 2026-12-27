/** Combinado já fechado, gravado direto no banco: os testes do dia, do acerto, dos casos e das avaliações partem daqui. */
import { randomUUID } from "node:crypto";
import type { CourierProfile, Prisma, Store } from "@prisma/client";
import { db } from "@/lib/db";
import { toDealTerms } from "@/lib/courier/terms";
import type { JobTerms } from "@/lib/courier/types";
import type { TestUser } from "./courier-fixtures";

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const later = (from: Date, ms: number) => new Date(from.getTime() + ms);

export type Shop = { owner: TestUser; store: Store };
export type Rider = { user: TestUser; profile: CourierProfile };
export const shopSide = (s: Shop) => ({ userId: s.owner.id, side: "STORE" as const });
export const riderSide = (r: Rider) => ({ userId: r.user.id, side: "COURIER" as const });

/** R$ 80 de diária + R$ 6 por entrega, R$ 10 fora da cidade; paga no fim do dia; R$ 30 se a loja desmarcar em cima da hora */
export const TERMS: Omit<JobTerms, "days"> = {
  v: 1, tz: "America/Sao_Paulo", pay: "BOTH", dailyCents: 8_000, perCents: 600, farCents: 1_000, minCents: null, fuel: "COURIER", fuelCents: null, payWhen: "SAME_DAY",
  bike: "COURIER", storeBike: null, area: "Rinópolis", lateCents: 3_000, needsBag: false, cardMachine: false, cash: false, cashMaxCents: null, snack: false, note: "",
};
export const STORE_BIKE = { model: "Honda Pop", plate: "DEF2E34", docOk: "YES", redPlate: "NO", inspection: "UNKNOWN", insurance: "UNKNOWN" } as const;

type DayData = Partial<Omit<Prisma.CourierDayUncheckedCreateInput, "startsAt" | "endsAt" | "dealId">>;
/** um dia de 5 horas; os outros campos são o que já aconteceu nele */
export type KitDay = { start: Date; end?: Date } & DayData;

export async function closedDeal(
  shop: Shop,
  rider: Rider,
  days: KitDay[],
  more: { terms?: Partial<JobTerms>; deal?: Partial<Prisma.CourierDealUncheckedCreateInput> } = {},
) {
  const list = days.map(({ start, end, ...data }) => ({ start, end: end ?? later(start, 5 * HOUR), data }));
  const job: JobTerms = { ...TERMS, ...more.terms, days: list.map((d) => ({ start: d.start.toISOString(), end: d.end.toISOString() })) };
  const terms = toDealTerms(job, job.bike === "STORE" ? "STORE" : "COURIER");
  const deal = await db.courierDeal.create({
    data: {
      idemKey: randomUUID(), storeId: shop.store.id, profileId: rider.profile.id, waitingFor: "COURIER", status: "ACCEPTED", terms, termsHash: "h", expiresAt: list[0].start,
      modelVersion: "minuta-1", contractSealed: "v1.teste", contractHash: "h", storeName: shop.store.name, courierName: rider.profile.publicName,
      acceptedAt: later(list[0].start, -10 * DAY), lastDayAt: list.at(-1)!.end, ...more.deal,
      days: { create: list.map((d) => ({ profileId: rider.profile.id, startsAt: d.start, endsAt: d.end, ...d.data })) },
    },
    include: { days: { orderBy: { startsAt: "asc" } } },
  });
  return { deal, terms, days: deal.days, day: deal.days[0] };
}

export const dayOf = (id: string) => db.courierDay.findUniqueOrThrow({ where: { id } });
export const dealOf = (id: string) => db.courierDeal.findUniqueOrThrow({ where: { id } });

/** entrega do app no nome desta pessoa */
export const delivery = (storeId: string, staffId: string | null, more: Partial<Prisma.OrderUncheckedCreateInput> = {}) =>
  db.order.create({
    data: {
      storeId, courierId: staffId, status: "ACCEPTED", channel: "APP", mode: "DELIVERY", customerName: "Cliente", customerPhone: "18900000003", address: "Rua B, 2", items: [], itemCount: 1, total: 5_000, subtotal: 5_000, ...more,
    },
  });
