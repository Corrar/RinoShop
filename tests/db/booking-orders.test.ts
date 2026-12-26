/**
 * Horário marcado contra o banco: o servidor confere o horário livre na hora de gravar.
 * Usa a loja "cantina-da-nonna" e devolve tudo como estava no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAppOrder, readOrderItems } from "@/lib/orders";
import { lineMinutes } from "@/lib/booking";
import { slotDay } from "@/lib/preferred-slot";
import type { Prisma } from "@prisma/client";

const NAME = "Teste Vitest horário";
// um dia de 2 a 8 dias à frente que não cai no mesmo dia da semana de hoje: a loja só abre nele,
// então agora (hoje) ela está fechada
const todayWd = new Date(`${slotDay(new Date())}T12:00:00Z`).getUTCDay();
const DAY = Array.from({ length: 7 }, (_, i) => slotDay(new Date(), i + 2)).find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() !== todayWd)!;
const WD = new Date(`${DAY}T12:00:00Z`).getUTCDay();
const HOURS = JSON.stringify({ [WD]: [["08:00", "12:00"], ["14:00", "18:00"]] });
// a mesma agenda, aberta também hoje o dia todo (para o que não é horário marcado)
const OPEN_TODAY = JSON.stringify({ ...JSON.parse(HOURS), [todayWd]: [["00:00", "00:00"]] });
const ANA = { id: "ana", name: "Ana", days: [WD] };
const BIA = { id: "bia", name: "Bia", days: [WD] };

let store: {
  id: string;
  openingHours: string;
  acceptingOrders: boolean;
  pickupAvailable: boolean;
  offersServices: boolean;
  serviceAgenda: Prisma.JsonValue;
  booking: Prisma.JsonValue;
};
let service: { id: string };
let plain: { id: string };

const extraProducts: string[] = [];
const book = (preferredSlot: string | null, opts: { professionalId?: string | null; productId?: string; options?: string[]; amount?: number; expectedMinutes?: number; idemKey?: string } = {}) =>
  createAppOrder(
    {
      idemKey: opts.idemKey ?? randomUUID(),
      ...(opts.expectedMinutes != null ? { expectedMinutes: opts.expectedMinutes } : {}),
      storeId: store.id,
      lines: [{ productId: opts.productId ?? service.id, qty: 1, note: "", ...(opts.options ? { options: opts.options } : {}), ...(opts.amount ? { amount: opts.amount } : {}) }],
      mode: "PICKUP",
      coupon: null,
      customer: { name: NAME, phone: "18990000093", address: "", reference: "" },
      payment: "PIX",
      changeFor: null,
      preferredSlot,
      professionalId: opts.professionalId ?? null,
    },
    null,
  );

const setStore = (data: Prisma.StoreUpdateInput) => db.store.update({ where: { id: store.id }, data });
const saved = (id: string) =>
  db.order.findUniqueOrThrow({ where: { id }, select: { preferredSlot: true, slotMinutes: true, professionalId: true, professionalName: true } });

beforeAll(async () => {
  store = await db.store.findFirstOrThrow({
    where: { slug: "cantina-da-nonna" },
    select: { id: true, openingHours: true, acceptingOrders: true, pickupAvailable: true, offersServices: true, serviceAgenda: true, booking: true },
  });
  service = await db.product.create({
    data: { storeId: store.id, name: "Teste Vitest corte", price: 4000, section: "Teste", durationMin: 60 },
    select: { id: true },
  });
  plain = await db.product.create({ data: { storeId: store.id, name: "Teste Vitest pomada", price: 2000, section: "Teste" }, select: { id: true } });
  await setStore({
    openingHours: HOURS,
    acceptingOrders: true,
    pickupAvailable: true,
    offersServices: true,
    serviceAgenda: {},
    booking: { mode: "TIME", step: 30, pros: [] },
  });
});

afterAll(async () => {
  await db.order.deleteMany({ where: { customerName: NAME } });
  await db.product.deleteMany({ where: { id: { in: [service.id, plain.id, ...extraProducts] } } });
  await setStore({
    openingHours: store.openingHours,
    acceptingOrders: store.acceptingOrders,
    pausedUntil: null,
    pickupAvailable: store.pickupAvailable,
    offersServices: store.offersServices,
    serviceAgenda: store.serviceAgenda ?? {},
    booking: store.booking ?? {},
  });
  await db.$disconnect();
});

describe("horário marcado no pedido", () => {
  it("marca, recusa quem sobrepõe e aceita o horário seguinte", async () => {
    const first = await book(`${DAY}|09:00`);
    expect(await saved(first.id)).toEqual({ preferredSlot: `${DAY}|09:00`, slotMinutes: 60, professionalId: null, professionalName: null });
    await expect(book(`${DAY}|09:30`)).rejects.toThrow("Esse horário acabou de ser marcado. Escolha outro.");
    await book(`${DAY}|10:00`);
    // cancelado libera
    await db.order.update({ where: { id: first.id }, data: { status: "CANCELLED" } });
    await book(`${DAY}|08:30`);
  });

  it("recusa horário forjado", async () => {
    // horário que a loja nunca ofereceu não é "acabou de ser marcado"
    const gone = "Esse horário não está mais disponível. Escolha outro.";
    await expect(book(`${DAY}|12:30`)).rejects.toThrow(gone); // almoço
    await expect(book(`${DAY}|15:10`)).rejects.toThrow(gone); // fora do passo
    await expect(book(`${DAY}|07:00`)).rejects.toThrow(gone); // antes de abrir
    await expect(book(`${DAY}|17:30`)).rejects.toThrow(gone); // passa das 18h
    await expect(book(`${DAY}|25:00`)).rejects.toThrow("Escolha o dia e o horário do atendimento antes de enviar.");
    await expect(book(`${DAY}|MORNING`)).rejects.toThrow("Escolha o dia e o horário do atendimento antes de enviar.");
    await expect(book(null)).rejects.toThrow("Escolha o dia e o horário do atendimento antes de enviar.");
  });

  it("dois clientes no mesmo horário ao mesmo tempo: só um entra", async () => {
    const results = await Promise.allSettled([book(`${DAY}|16:00`), book(`${DAY}|16:00`), book(`${DAY}|16:30`)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refused = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(refused.every((r) => String(r.reason?.message).includes("Esse horário acabou de ser marcado"))).toBe(true);
    // libera para os testes seguintes
    await db.order.updateMany({ where: { customerName: NAME, preferredSlot: { in: [`${DAY}|16:00`, `${DAY}|16:30`] } }, data: { status: "CANCELLED" } });
  });

  it("dois envios juntos do mesmo pedido no mesmo horário: um pedido só, sem dizer que o horário foi ocupado", async () => {
    const idemKey = randomUUID();
    const r = await Promise.all([1, 2, 3].map(() => book(`${DAY}|15:00`, { idemKey })));
    expect(new Set(r.map((o) => o.id)).size).toBe(1);
    expect(r.some((o) => o.changed)).toBe(false);
    await db.order.deleteMany({ where: { idemKey } });
  });

  it("sacola só com produto sem duração não pede horário", async () => {
    await setStore({ openingHours: OPEN_TODAY });
    const o = await book(null, { productId: plain.id });
    expect((await saved(o.id)).preferredSlot).toBeNull();
    await setStore({ openingHours: HOURS });
  });

  it("com profissionais: escolhida, sem preferência e lotado", async () => {
    await setStore({ booking: { mode: "TIME", step: 30, pros: [ANA, BIA] } });
    const a = await book(`${DAY}|14:00`, { professionalId: "ana" });
    expect(await saved(a.id)).toMatchObject({ professionalId: "ana", professionalName: "Ana", slotMinutes: 60 });
    const b = await book(`${DAY}|14:00`);
    expect(await saved(b.id)).toMatchObject({ professionalId: "bia", professionalName: "Bia" });
    await expect(book(`${DAY}|14:00`)).rejects.toThrow("Esse horário acabou de ser marcado");
    await expect(book(`${DAY}|14:30`, { professionalId: "ana" })).rejects.toThrow("Esse horário acabou de ser marcado");
    await expect(book(`${DAY}|16:00`, { professionalId: "zeca" })).rejects.toThrow("Essa profissional não está mais na agenda");
  });

  it("profissional tirada e cadastrada de novo não recebe dois clientes no mesmo horário", async () => {
    // a Ana voltou com outro id; às 14h ela já tem o cliente do teste acima
    await setStore({ booking: { mode: "TIME", step: 30, pros: [{ ...ANA, id: "ana2" }, BIA] } });
    await expect(book(`${DAY}|14:00`, { professionalId: "ana2" })).rejects.toThrow("Esse horário acabou de ser marcado");
    const o = await book(`${DAY}|11:00`, { professionalId: "ana2" });
    expect(await saved(o.id)).toMatchObject({ professionalId: "ana2", professionalName: "Ana" });
    await db.order.delete({ where: { id: o.id } });
  });

  it("reenvio: outro horário ou outra profissional avisa; igual e sem preferência não", async () => {
    await setStore({ booking: { mode: "TIME", step: 30, pros: [ANA, BIA] } });
    const key = randomUUID();
    const a = await book(`${DAY}|17:00`, { professionalId: "bia", idemKey: key });
    const again = async (slot: string, professionalId: string | null) => {
      const r = await book(slot, { professionalId, idemKey: key });
      expect(r.id).toBe(a.id);
      return Boolean(r.changed);
    };
    expect(await again(`${DAY}|17:00`, "bia")).toBe(false);
    expect(await again(`${DAY}|17:00`, null)).toBe(false);
    expect(await again(`${DAY}|17:00`, "ana")).toBe(true);
    expect(await again(`${DAY}|11:00`, "bia")).toBe(true);
    await db.order.delete({ where: { id: a.id } });
  });

  it("reenvio só de produto com um horário que não ocupa nada: é o mesmo pedido", async () => {
    await setStore({ openingHours: OPEN_TODAY });
    const key = randomUUID();
    const a = await book(`${DAY}|10:00`, { productId: plain.id, idemKey: key });
    expect((await saved(a.id)).preferredSlot).toBeNull();
    expect((await book(`${DAY}|10:00`, { productId: plain.id, idemKey: key })).changed).toBeFalsy();
    await setStore({ openingHours: HOURS });
  });

  it("loja fechada agora aceita horário marcado; a pausa bloqueia", async () => {
    // a loja só abre no dia do teste, que não é hoje: agora está fechada
    await book(`${DAY}|16:00`, { professionalId: "bia" });
    await expect(book(null, { productId: plain.id })).rejects.toThrow(/fechad|abre/i);
    await setStore({ acceptingOrders: false });
    await expect(book(`${DAY}|16:30`, { professionalId: "ana" })).rejects.toThrow("A loja pausou os pedidos");
    await setStore({ acceptingOrders: true });
  });

  it("pausa por um tempo: bloqueia até a hora marcada e depois volta sozinha", async () => {
    await setStore({ acceptingOrders: false, pausedUntil: new Date(Date.now() + 30 * 60_000) });
    await expect(book(`${DAY}|16:30`, { professionalId: "ana" })).rejects.toThrow("A loja pausou os pedidos");
    // a hora passou: ninguém retomou, mas a loja já recebe
    await setStore({ pausedUntil: new Date(Date.now() - 1000) });
    await book(`${DAY}|16:30`, { professionalId: "ana" });
    await setStore({ acceptingOrders: true, pausedUntil: null });
  });

  it("de volta ao modo período, o horário marcado conta no período dele", async () => {
    await setStore({
      openingHours: OPEN_TODAY,
      booking: { mode: "PERIOD", step: 30, pros: [] },
      serviceAgenda: { [WD]: { MORNING: 1, AFTERNOON: 9 } },
    });
    // já há pedidos de manhã nesse dia (10:00 e 08:30)
    await expect(book(`${DAY}|MORNING`)).rejects.toThrow("Esse período acabou de lotar");
    // horário marcado não vale mais
    await expect(book(`${DAY}|15:00`)).rejects.toThrow("A agenda da loja mudou");
  });
});

describe("serviço por hora", () => {
  it("quem pede 3 horas ocupa 3 horas da agenda", async () => {
    await db.order.deleteMany({ where: { customerName: NAME } });
    await setStore({ booking: { mode: "TIME", step: 30, pros: [] } });
    const hourly = await db.product.create({
      data: { storeId: store.id, name: "Teste Vitest por hora", price: 5000, section: "Teste", measure: { unit: "hora", min: 1000, step: 1000, weigh: false } },
      select: { id: true },
    });
    extraProducts.push(hourly.id);
    const o = await book(`${DAY}|14:00`, { productId: hourly.id, amount: 3000 });
    expect((await saved(o.id)).slotMinutes).toBe(180);
    await expect(book(`${DAY}|16:30`)).rejects.toThrow("Esse horário acabou de ser marcado");
    await book(`${DAY}|17:00`);
  });
});

describe("opções que somam tempo (banho e tosa)", () => {
  it("reserva a duração do serviço mais os minutos do porte e do pelo", async () => {
    // agenda limpa: os testes acima deixam horários ocupados neste dia
    await db.order.deleteMany({ where: { customerName: NAME } });
    await setStore({ booking: { mode: "TIME", step: 30, pros: [] } });
    const pet = await db.product.create({
      data: {
        storeId: store.id,
        name: "Teste Vitest banho e tosa",
        price: 7000,
        section: "Teste",
        durationMin: 60,
        options: [
          { id: "porte", name: "Porte", min: 1, max: 1, choices: [{ id: "pp", name: "Pequeno", price: 0 }, { id: "pg", name: "Grande", price: 2000, minutes: 30 }] },
          { id: "pelo", name: "Pelo", min: 1, max: 1, choices: [{ id: "pc", name: "Curto", price: 0 }, { id: "pl", name: "Longo", price: 1500, minutes: 30 }] },
        ],
      },
      select: { id: true },
    });
    extraProducts.push(pet.id);
    const big = await book(`${DAY}|15:00`, { productId: pet.id, options: ["pg", "pl"] });
    expect((await saved(big.id)).slotMinutes).toBe(120);
    // o pedido guarda o tempo das opções: o quadro mostra a duração real do item
    const row = await db.order.findUniqueOrThrow({ where: { id: big.id }, select: { items: true } });
    expect(lineMinutes(readOrderItems(row.items)[0])).toBe(120);
    // 15h às 17h ocupado: o corte das 16h bate, o das 17h passa
    await expect(book(`${DAY}|16:00`)).rejects.toThrow();
    const after = await book(`${DAY}|17:00`);
    expect((await saved(after.id)).slotMinutes).toBe(60);
    // pequeno de pelo curto: só a duração do serviço
    const small = await book(`${DAY}|08:00`, { productId: pet.id, options: ["pp", "pc"] });
    expect((await saved(small.id)).slotMinutes).toBe(60);
  });

  it("tempo do serviço mudou com a página aberta: avisa em vez de reservar outro tempo", async () => {
    await db.order.deleteMany({ where: { customerName: NAME } });
    // a sacola via 30 min; o serviço agora leva 60
    await expect(book(`${DAY}|09:00`, { expectedMinutes: 30 })).rejects.toThrow("O tempo do atendimento mudou");
    const ok = await book(`${DAY}|09:00`, { expectedMinutes: 60 });
    expect((await saved(ok.id)).slotMinutes).toBe(60);
  });
});
