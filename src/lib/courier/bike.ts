import "server-only";
import type { Prisma, RiderBike } from "@prisma/client";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { addMark, bikeAlert, careOf, careValue, CARES, EVERY_MAX, EVERY_MIN, fuelPerKm, isCareKind, isKm, KM_MAX, marksOf, nearCares, odoNow, type BikeView, type CareKind, type Odo } from "./bike-text";
import { zoneOf } from "./earnings";
import type { Fail, Result } from "./types";

/** Minha moto: só a dona da conta lê e escreve. Nenhuma tela da loja ou do admin usa este arquivo */

const FUEL_DAYS = 90;
const keyOf = (d: Date) => d.toISOString().slice(0, 10);
const dateOf = (key: string) => new Date(`${key}T00:00:00Z`);
const no = (message: string): Fail => ({ ok: false, message });
const KM_WRONG = `Escreva os km com números, de 0 a ${KM_MAX.toLocaleString("pt-BR")}.`;

/** Os km da moto em `day`. O que a pessoa anotou vale mais que uma conta menor */
function odoOf(bike: Pick<RiderBike, "km" | "marks"> | null, day: string): Odo {
  const odo = odoNow(marksOf(bike?.marks), day);
  return bike && bike.km !== null && (odo.km === null || bike.km > odo.km) ? { km: bike.km, guess: false, pace: odo.pace } : odo;
}

export async function bikeView(userId: string, now: Date): Promise<BikeView> {
  const today = localDayKey(now, await zoneOf(userId));
  const [bike, fuel] = await Promise.all([
    db.riderBike.findUnique({ where: { userId } }),
    db.courierEntry.findMany({ where: { userId, kind: "FUEL", day: { gte: new Date(dateOf(today).getTime() - FUEL_DAYS * 86_400_000) } }, orderBy: [{ day: "asc" }, { createdAt: "asc" }], select: { day: true, cents: true, km: true } }),
  ]);
  return { km: bike?.km ?? null, now: odoOf(bike, today), kmDay: bike?.kmDay ? keyOf(bike.kmDay) : null, perKm: fuelPerKm(fuel.map((f) => ({ ...f, day: keyOf(f.day) }))), care: careOf(bike?.care), today };
}

/** O aviso do Início; null = nada perto */
export async function riderBikeAlert(userId: string, now: Date): Promise<string | null> {
  const bike = await db.riderBike.findUnique({ where: { userId } });
  if (!bike) return null;
  const care = careOf(bike.care);
  if (!Object.keys(care).length) return null;
  const today = localDayKey(now, await zoneOf(userId));
  const odo = odoOf(bike, today);
  return bikeAlert(care, odo.km, today, odo);
}

/** Para o aviso no celular: cada lembrete perto ou passado. `mark` muda quando o lembrete recomeça ou passa da hora */
export async function dueCares(bike: RiderBike, now: Date): Promise<{ kind: CareKind; text: string; mark: string }[]> {
  const care = careOf(bike.care);
  if (!Object.keys(care).length) return [];
  const today = localDayKey(now, await zoneOf(bike.userId));
  const odo = odoOf(bike, today);
  return nearCares(care, odo.km, today, odo).map((s) => {
    const v = care[s.kind]!;
    return { kind: s.kind, text: s.text, mark: `${s.kind}-${s.state}-${"due" in v ? v.due : v.last + v.every}` };
  });
}

/** A linha da moto, travada até o fim da transação: dois salvos juntos não se apagam */
async function locked(tx: Prisma.TransactionClient, userId: string) {
  await tx.riderBike.createMany({ data: [{ userId }], skipDuplicates: true });
  await tx.$queryRaw`SELECT 1 FROM "RiderBike" WHERE "userId" = ${userId} FOR UPDATE`;
  return tx.riderBike.findUniqueOrThrow({ where: { userId } });
}

export async function setKm(userId: string, km: number, now: Date): Promise<Result> {
  if (!isKm(km)) return no(KM_WRONG);
  const day = localDayKey(now, await zoneOf(userId));
  await db.$transaction(async (tx) => {
    const bike = await locked(tx, userId);
    await tx.riderBike.update({ where: { userId }, data: { km, kmDay: dateOf(day), marks: addMark(marksOf(bike.marks), { day, km }, true) } });
  });
  return { ok: true, message: "Km anotados." };
}

/** Km que veio junto de um gasto: só anda para a frente. Para voltar, a pessoa corrige em Minha moto */
export async function kmFromEntry(tx: Prisma.TransactionClient, userId: string, km: number, day: Date): Promise<void> {
  const bike = await locked(tx, userId);
  const ahead = bike.km === null || km > bike.km;
  await tx.riderBike.update({ where: { userId }, data: { marks: addMark(marksOf(bike.marks), { day: keyOf(day), km }), ...(ahead && { km, kmDay: day }) } });
}

/** Manutenção anotada: o lembrete dela recomeça dos km do gasto ou, sem eles, dos que a moto tinha no dia. Só anda para a frente */
export async function careDone(tx: Prisma.TransactionClient, userId: string, kind: CareKind, km: number | null, day: Date, today: string): Promise<boolean> {
  const bike = await locked(tx, userId);
  const care = careOf(bike.care);
  const old = care[kind];
  const key = keyOf(day);
  const last = km ?? (key === today ? odoOf(bike, key).km : odoNow(marksOf(bike.marks), key).km);
  if (!old || !("every" in old) || last === null || last <= old.last) return false;
  await tx.riderBike.update({ where: { userId }, data: { care: { ...care, [kind]: { ...old, last } } } });
  return true;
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
