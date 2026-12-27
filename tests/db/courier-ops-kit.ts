/** Vaga, combinado e dia já prontos, para os testes de avisos, fila e faxina da rede de motoboys. */
import { randomUUID } from "node:crypto";
import type { CourierJobKind, Prisma } from "@prisma/client";
import type { DealTerms, JobTerms } from "@/lib/courier/types";
import { db } from "@/lib/db";

const HOUR = 3_600_000;

/** R$ 80 a diária + R$ 6 por entrega, moto do motoboy */
export const terms = (start: Date, more: Partial<JobTerms> = {}): DealTerms =>
  ({
    v: 1, tz: "America/Sao_Paulo", days: [{ start: start.toISOString(), end: new Date(start.getTime() + 5 * HOUR).toISOString() }], pay: "BOTH",
    dailyCents: 8000, perCents: 600, farCents: null, minCents: null, fuel: "COURIER", fuelCents: null, payWhen: "SAME_DAY", bike: "COURIER", storeBike: null,
    area: "Rinópolis", lateCents: 3000, needsBag: false, cardMachine: false, cash: false, cashMaxCents: null, snack: false, note: "", ...more,
  }) as DealTerms;

export const subscribe = (userId: string) =>
  db.pushSubscription.create({ data: { userId, endpoint: `https://fcm.googleapis.com/fcm/send/${userId}`, p256dh: "k", auth: "a" } });

export async function makeJob(storeId: string, start: Date, kind: CourierJobKind = "OPEN", more: Partial<Prisma.CourierJobUncheckedCreateInput> = {}) {
  return db.courierJob.create({
    data: { code: randomUUID().slice(0, 8), idemKey: randomUUID(), storeId, kind, terms: terms(start), firstAt: start, lastAt: new Date(start.getTime() + 5 * HOUR), ...more },
  });
}

type DealMore = Partial<Omit<Prisma.CourierDealUncheckedCreateInput, "days" | "signatures" | "reviews">>;
/** Contrato fechado (ou outra situação em `more`), sem dias */
export async function makeDeal(storeId: string | null, profileId: string | null, start: Date, more: DealMore = {}) {
  return db.courierDeal.create({
    data: {
      idemKey: randomUUID(), storeId, profileId, status: "ACCEPTED", waitingFor: "COURIER", terms: terms(start), termsHash: "t", expiresAt: new Date(start.getTime() - HOUR),
      modelVersion: "minuta-1", contractSealed: "v1.texto", contractHash: "c0d1g0", storeName: "Pizzaria X", courierName: "João", acceptedAt: new Date(start.getTime() - 48 * HOUR),
      lastDayAt: new Date(start.getTime() + 5 * HOUR), ...more,
    },
  });
}
export const makeDay = (deal: { id: string; profileId: string | null }, start: Date, more: Partial<Prisma.CourierDayUncheckedCreateInput> = {}) =>
  db.courierDay.create({ data: { dealId: deal.id, profileId: deal.profileId, startsAt: start, endsAt: new Date(start.getTime() + 5 * HOUR), ...more } });
/** proposta ainda sem contrato */
export const PROPOSAL = { status: "PROPOSED", contractSealed: null, contractHash: null, acceptedAt: null, lastDayAt: null } as const;
