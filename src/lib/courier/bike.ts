import "server-only";
import type { Prisma } from "@prisma/client";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { bikeAlert, careOf, careValue, CARES, EVERY_MAX, EVERY_MIN, fuelPerKm, isCareKind, isKm, KM_MAX, type BikeView } from "./bike-text";
import { zoneOf } from "./earnings";
import type { Fail, Result } from "./types";

/** Minha moto: só a dona da conta lê e escreve. Nenhuma tela da loja ou do admin usa este arquivo */

const FUEL_DAYS = 90;
const keyOf = (d: Date) => d.toISOString().slice(0, 10);
const dateOf = (key: string) => new Date(`${key}T00:00:00Z`);
const no = (message: string): Fail => ({ ok: false, message });
const KM_WRONG = `Escreva os km com números, de 0 a ${KM_MAX.toLocaleString("pt-BR")}.`;

export async function bikeView(userId: string, now: Date): Promise<BikeView> {
  const today = localDayKey(now, await zoneOf(userId));
  const [bike, fuel] = await Promise.all([
    db.riderBike.findUnique({ where: { userId } }),
    db.courierEntry.findMany({ where: { userId, kind: "FUEL", day: { gte: new Date(dateOf(today).getTime() - FUEL_DAYS * 86_400_000) } }, orderBy: [{ day: "asc" }, { createdAt: "asc" }], select: { day: true, cents: true, km: true } }),
  ]);
  return { km: bike?.km ?? null, kmDay: bike?.kmDay ? keyOf(bike.kmDay) : null, perKm: fuelPerKm(fuel.map((f) => ({ ...f, day: keyOf(f.day) }))), care: careOf(bike?.care), today };
}

/** O aviso do Início; null = nada perto */
export async function riderBikeAlert(userId: string, now: Date): Promise<string | null> {
  const bike = await db.riderBike.findUnique({ where: { userId } });
  if (!bike) return null;
  const care = careOf(bike.care);
  return Object.keys(care).length ? bikeAlert(care, bike.km, localDayKey(now, await zoneOf(userId))) : null;
}

/** A linha da moto, travada até o fim da transação: dois salvos juntos não se apagam */
async function locked(tx: Prisma.TransactionClient, userId: string) {
  await tx.riderBike.createMany({ data: [{ userId }], skipDuplicates: true });
  await tx.$queryRaw`SELECT 1 FROM "RiderBike" WHERE "userId" = ${userId} FOR UPDATE`;
  return tx.riderBike.findUniqueOrThrow({ where: { userId } });
}

export async function setKm(userId: string, km: number, now: Date): Promise<Result> {
  if (!isKm(km)) return no(KM_WRONG);
  const data = { km, kmDay: dateOf(localDayKey(now, await zoneOf(userId))) };
  await db.riderBike.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return { ok: true, message: "Km anotados." };
}

/** Km que veio junto de um gasto: só anda para a frente. Para voltar, a pessoa corrige em Minha moto */
export async function kmFromEntry(tx: Prisma.TransactionClient, userId: string, km: number, day: Date): Promise<void> {
  const bike = await locked(tx, userId);
  if (bike.km === null || km > bike.km) await tx.riderBike.update({ where: { userId }, data: { km, kmDay: day } });
}

export async function saveCare(userId: string, kind: unknown, input: unknown, now: Date): Promise<Result> {
  if (!isCareKind(kind)) return no("Escolha o lembrete.");
  const value = careValue(kind, input);
  if (!value) return no(CARES[kind].by === "date" ? "Escolha a data." : `Confira os números. O intervalo vai de ${EVERY_MIN} a ${EVERY_MAX.toLocaleString("pt-BR")} km.`);
  const day = dateOf(localDayKey(now, await zoneOf(userId)));
  await db.$transaction(async (tx) => {
    const bike = await locked(tx, userId);
    const ahead = "last" in value && (bike.km === null || value.last > bike.km);
    await tx.riderBike.update({ where: { userId }, data: { care: { ...careOf(bike.care), [kind]: value }, ...(ahead && { km: value.last, kmDay: day }) } });
  });
  return { ok: true, message: "Lembrete salvo." };
}

export async function removeCare(userId: string, kind: unknown): Promise<Result> {
  if (!isCareKind(kind)) return no("Escolha o lembrete.");
  await db.$transaction(async (tx) => {
    const care = careOf((await locked(tx, userId)).care);
    delete care[kind];
    await tx.riderBike.update({ where: { userId }, data: { care } });
  });
  return { ok: true, message: "Lembrete tirado." };
}
