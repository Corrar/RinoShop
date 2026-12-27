/** Rede de motoboys: o que o próprio banco recusa, mesmo se o código errar. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

const TAG = `moto-schema-${randomUUID().slice(0, 8)}`;
let storeId = "", profileId = "", otherProfileId = "", jobId = "";

const at = (hhmm: string, day = "2027-01-09") => new Date(`${day}T${hhmm}:00.000Z`);
const profile = async (name: string) => {
  const u = await db.user.create({ data: { email: `${TAG}-${name}@exemplo.invalid`, name, passwordHash: "x" }, select: { id: true } });
  return (await db.courierProfile.create({ data: { userId: u.id, publicName: name, citySlug: "rinopolis", isTest: true }, select: { id: true } })).id;
};
/** Proposta simples; o que o teste quer mudar vem em `more` */
const deal = (more: Partial<Prisma.CourierDealUncheckedCreateInput> = {}) =>
  db.courierDeal.create({
    data: {
      idemKey: randomUUID(), storeId, profileId, waitingFor: "STORE", terms: {}, termsHash: "h", expiresAt: at("23:00"),
      modelVersion: "minuta-1", storeName: "Loja", courierName: "João", ...more,
    },
    select: { id: true, number: true },
  });
const signed = { status: "ACCEPTED", contractHash: "h", contractSealed: "v1.x", acceptedAt: at("10:00") } as const;
const day = (dealId: string, startsAt: Date, endsAt: Date, more: Partial<Prisma.CourierDayUncheckedCreateInput> = {}) =>
  db.courierDay.create({ data: { dealId, profileId, startsAt, endsAt, ...more }, select: { id: true } });
const failure = async (p: Promise<unknown>) =>
  p.then(
    () => { throw new Error("o banco aceitou"); },
    (e: Error & { code?: string; meta?: Record<string, unknown> }) => e,
  );

beforeAll(async () => {
  const owner = await db.user.create({ data: { email: `${TAG}-dono@exemplo.invalid`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Loja", isTest: true }, select: { id: true } })).id;
  profileId = await profile("joao");
  otherProfileId = await profile("ana");
  jobId = (await db.courierJob.create({
    data: { code: TAG, idemKey: randomUUID(), storeId, kind: "OPEN", terms: {}, firstAt: at("18:00"), lastAt: at("23:00") }, select: { id: true },
  })).id;
});
beforeEach(async () => {
  await db.courierDeal.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.courierDeal.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
});

describe("horário do motoboy", () => {
  it("horário dobrado do mesmo motoboy é recusado pelo banco", async () => {
    const a = await deal(signed);
    const b = await deal(signed);
    await day(a.id, at("18:00"), at("23:00"));
    const e = await failure(day(b.id, at("19:00"), at("22:00")));
    // o que sobra da mensagem do Prisma sem os dados da linha (db-log.ts): quem fecha contrato reconhece por estes dois
    expect(e).toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);
    expect(e.code).toBeUndefined();
    expect(e.message).toContain("23P01");
    expect(e.message).toContain("CourierDay_no_overlap");
    expect(await db.courierDay.count({ where: { profileId } })).toBe(1);
  });

  it("dia encerrado cedo libera o resto do horário", async () => {
    const a = await deal(signed);
    await day(a.id, at("18:00"), at("23:00"), { doorOkAt: at("18:00"), endedAt: at("19:00") });
    const b = await deal(signed);
    const next = await day(b.id, at("20:00"), at("22:00"));
    expect(next.id).toBeTruthy();
    // e voltar o primeiro não passa por cima do segundo
    expect((await failure(db.courierDay.updateMany({ where: { dealId: a.id }, data: { endedAt: null } }))).message).toContain("CourierDay_no_overlap");
  });

  it("dias vizinhos, cancelados, de outro motoboy ou sem perfil passam", async () => {
    const a = await deal(signed);
    await day(a.id, at("18:00"), at("23:00"));
    const b = await deal(signed);
    await day(b.id, at("14:00"), at("18:00"));
    await day(b.id, at("23:00"), at("23:30"));
    await day(b.id, at("19:00"), at("22:00"), { cancelledAt: at("10:00") });
    await day(b.id, at("20:00"), at("22:00"), { profileId: otherProfileId });
    await day(b.id, at("21:00"), at("22:00"), { profileId: null });
    expect(await db.courierDay.count({ where: { deal: { storeId } } })).toBe(6);
  });

  it("o fim precisa ser depois do começo", async () => {
    const a = await deal(signed);
    expect((await failure(day(a.id, at("18:00"), at("18:00")))).message).toContain("CourierDay_time");
  });
});

describe("contrato e dinheiro", () => {
  it("contrato fechado sem texto é recusado", async () => {
    for (const status of ["ACCEPTED", "DONE"] as const) {
      expect((await failure(deal({ ...signed, status, contractHash: null }))).message).toContain("CourierDeal_signed");
      expect((await failure(deal({ ...signed, status, contractSealed: null }))).message).toContain("CourierDeal_signed");
      expect((await failure(deal({ ...signed, status, acceptedAt: null }))).message).toContain("CourierDeal_signed");
    }
    expect((await deal(signed)).number).toBeGreaterThan(0);
  });

  it("valor negativo e INSS maior que o total são recusados", async () => {
    const a = await deal(signed);
    for (const wrong of [{ deliveries: -1 }, { farDeliveries: -1 }, { extraCents: -1 }, { totalCents: -1 }, { lateFeeCents: -1 }, { appCount: -1 }, { inssCents: -1 }, { totalCents: 1000, inssCents: 1001 }, { inssCents: 1 }])
      expect((await failure(day(a.id, at("18:00"), at("23:00"), wrong))).message).toContain("CourierDay_money");
    await day(a.id, at("18:00"), at("23:00"), { deliveries: 12, farDeliveries: 0, extraCents: 0, totalCents: 15200, inssCents: 15200 });
  });
});

describe("propostas", () => {
  it("uma proposta viva por vaga e motoboy", async () => {
    const a = await deal({ jobId });
    expect((await failure(deal({ jobId }))).code).toBe("P2002");
    await deal({ jobId, profileId: otherProfileId });
    // retirou, foi recusado ou não foi escolhido: pode se candidatar de novo, e a linha antiga fica
    for (const status of ["WITHDRAWN", "DECLINED", "NOT_CHOSEN", "CANCELLED"] as const) {
      await db.courierDeal.update({ where: { id: a.id }, data: { status } });
      const again = await deal({ jobId });
      expect((await failure(deal({ jobId }))).code).toBe("P2002");
      await db.courierDeal.delete({ where: { id: again.id } });
    }
    // contrato fechado também ocupa o lugar
    await db.courierDeal.update({ where: { id: a.id }, data: signed });
    expect((await failure(deal({ jobId }))).code).toBe("P2002");
  });

  it("apagar o perfil mantém o contrato", async () => {
    const gone = await profile(`sai-${randomUUID().slice(0, 4)}`);
    const a = await deal({ ...signed, profileId: gone });
    await day(a.id, at("18:00"), at("23:00"), { profileId: gone });
    await db.courierProfile.delete({ where: { id: gone } });
    const after = await db.courierDeal.findUniqueOrThrow({ where: { id: a.id }, include: { days: true } });
    expect(after).toMatchObject({ status: "ACCEPTED", profileId: null, contractSealed: "v1.x", days: [{ profileId: null }] });
  });
});

describe("colunas novas", () => {
  it("a rede nasce desligada, e equipe e conta começam sem data", async () => {
    const column = async (table: string, name: string) =>
      (await db.$queryRaw<{ column_default: string | null; is_nullable: string }[]>`
        SELECT column_default, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${table} AND column_name = ${name}`)[0];
    expect((await column("Settings", "courierNetwork"))?.column_default).toContain("'OFF'");
    expect((await column("Settings", "courierSignupPaused"))?.column_default).toBe("false");
    expect(await column("Settings", "courierCities")).toBeDefined();
    expect(await column("StoreStaff", "endsAt")).toEqual({ column_default: null, is_nullable: "YES" });
    expect(await column("User", "emailConfirmedAt")).toEqual({ column_default: null, is_nullable: "YES" });
  });
});
