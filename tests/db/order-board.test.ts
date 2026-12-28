/**
 * Quadro e histórico de pedidos da loja: quem entra em "Finalizados", o Pix avisado depois de concluído e a
 * busca por nome. Loja só deste teste; tudo é apagado no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { advanceOrder, getOrderBoard, searchStoreOrders, setOrderPixPaid } from "@/lib/orders";
import { slotDay } from "@/lib/preferred-slot";
import { getStoreToday } from "@/lib/queries/merchant";

const TAG = `quadro-${randomUUID().slice(0, 8)}`;
let ownerId = "", storeId = "", otherId = "";
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
const days = (d: number) => hoursAgo(d * 24);

const order = async (at: Date, data: object = {}) =>
  (
    await db.order.create({
      data: { storeId, channel: "APP", items: [], itemCount: 1, subtotal: 1000, total: 1000, createdAt: at, updatedAt: at, ...data },
      select: { id: true },
    })
  ).id;
const done = (at: Date, data: object = {}) => order(at, { status: "COMPLETED", acceptedAt: at, readyAt: at, completedAt: at, ...data });
/** concluído, e o cliente tocou "Já paguei" em `at` */
const claimed = (at: Date) => done(new Date(at.getTime() - 3_600_000), { payment: "PIX", pixKey: "x@y.z", pixClaimedAt: at, updatedAt: at });
const board = async () => (await getOrderBoard(storeId)).map((o) => o.id);

beforeAll(async () => {
  const cat = await db.category.findFirstOrThrow({ select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const make = async (s: string) => (await db.store.create({ data: { slug: `${TAG}${s}`, ownerId, categoryId: cat.id, name: "Loja", status: "ACTIVE" }, select: { id: true } })).id;
  storeId = await make("a");
  otherId = await make("b");
});
afterEach(() => db.order.deleteMany({ where: { storeId: { in: [storeId, otherId] } } }));
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("finalizados do quadro", () => {
  it("fica quem terminou nas últimas 12 horas; em andamento fica sempre", async () => {
    const recent = [await done(hoursAgo(2)), await order(hoursAgo(30), { status: "CANCELLED", cancelledAt: hoursAgo(2), updatedAt: hoursAgo(2) }), await order(days(5), { status: "ACCEPTED", acceptedAt: days(5) })];
    await done(hoursAgo(13));
    await order(hoursAgo(13), { status: "CANCELLED", cancelledAt: hoursAgo(13) });
    expect((await board()).sort()).toEqual(recent.sort());
  });

  it("mexer num pedido antigo sem mudar a etapa não traz ele de volta (cliente limpou o histórico)", async () => {
    const old = [await done(days(2)), await order(days(9), { status: "CANCELLED", cancelledAt: days(9) })];
    expect(await board()).toEqual([]);
    await db.order.updateMany({ where: { id: { in: old } }, data: { hiddenAt: new Date() } });
    expect(await board()).toEqual([]);
  });
});

describe("quadro cheio", () => {
  it("Pix por conferir de muitos concluídos não tira do quadro um pedido em andamento mais antigo", async () => {
    const open = await order(days(6), { status: "ACCEPTED", acceptedAt: days(6) });
    const at = days(1);
    await db.order.createMany({
      data: Array.from({ length: 160 }, () => ({ storeId, channel: "APP", items: [], itemCount: 1, subtotal: 1000, total: 1000, status: "COMPLETED", createdAt: at, updatedAt: at, completedAt: at, payment: "PIX", pixKey: "x@y.z", pixClaimedAt: at })),
    });
    const ids = await board();
    expect(ids).toContain(open);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("agenda cheia de horários marcados lá na frente", () => {
  const booked = (day: number, time = "09:00") => ({ status: "ACCEPTED" as const, preferredSlot: `${slotDay(new Date(), day)}|${time}`, slotMinutes: 60 });
  it("o atendimento de hoje, marcado há semanas, e o pedido novo continuam no quadro", async () => {
    const today = await order(days(40), { ...booked(0, "23:00"), acceptedAt: days(40) });
    const waiting = await order(days(3), { preferredSlot: `${slotDay(new Date(), 9)}|10:00`, slotMinutes: 60 });
    const common = await order(days(5), { status: "ACCEPTED", acceptedAt: days(5) });
    const at = hoursAgo(1);
    await db.order.createMany({ data: Array.from({ length: 170 }, (_, i) => ({ storeId, channel: "APP" as const, items: [], itemCount: 1, subtotal: 1000, total: 1000, createdAt: at, updatedAt: at, acceptedAt: at, ...booked(20 + (i % 30)) })) });
    const ids = await board();
    expect(ids).toEqual(expect.arrayContaining([today, waiting, common]));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("previsão ao aceitar", () => {
  it("em minutos não é gravada em atendimento marcado nem em pedido para outro dia, mesmo que a tela mande", async () => {
    const eta = async (data: object) => {
      const id = await order(new Date(), data);
      expect(await advanceOrder(storeId, id, "NEW", 30)).toBe("ACCEPTED");
      return (await db.order.findUniqueOrThrow({ where: { id }, select: { etaMinutes: true } })).etaMinutes;
    };
    const day = slotDay(new Date(), 2);
    expect(await eta({ preferredSlot: `${day}|09:00`, slotMinutes: 60 })).toBeNull();
    expect(await eta({ preferredSlot: `${day}|MORNING` })).toBeNull();
    expect(await eta({})).toBe(30);
  });
});

describe("Pix avisado depois de concluído", () => {
  it("no dia seguinte ainda está no quadro e em Pix para conferir, até a loja confirmar", async () => {
    const id = await claimed(hoursAgo(13));
    expect(await board()).toEqual([id]);
    expect(await getStoreToday(storeId)).toMatchObject({ pixToCheck: 1, pixOrderId: id });
    // confirmado: sai da conta e continua à vista, para dar para desfazer
    await setOrderPixPaid(storeId, id, true);
    expect(await board()).toEqual([id]);
    expect(await getStoreToday(storeId)).toMatchObject({ pixToCheck: 0, pixOrderId: null });
    await setOrderPixPaid(storeId, id, false);
    expect(await board()).toEqual([id]);
  });

  it("vale por 7 dias, no quadro e na conta do Início", async () => {
    const last = await claimed(hoursAgo(7 * 24 - 1));
    await claimed(hoursAgo(7 * 24 + 1));
    expect(await board()).toEqual([last]);
    expect(await getStoreToday(storeId)).toMatchObject({ pixToCheck: 1, pixOrderId: last });
  });
});

describe("busca no histórico", () => {
  const find = async (q: string, take?: number) => (await searchStoreOrders(storeId, q, take)).map((o) => o.customerName);

  it("não liga para acento nem maiúscula, dos dois lados", async () => {
    await done(days(1), { customerName: "José Antônio D'Ávila" });
    await done(days(2), { customerName: "ANA CONCEIÇÃO" });
    await done(days(3), { customerName: "Joao Pedro" });
    for (const q of ["jose antonio", "JOSE", "José", "d'avila", "antônio"]) expect(await find(q)).toEqual(["José Antônio D'Ávila"]);
    for (const q of ["conceicao", "Conceição", "ana c"]) expect(await find(q)).toEqual(["ANA CONCEIÇÃO"]);
    expect(await find("joão")).toEqual(["Joao Pedro"]);
    expect(await find("mariana")).toEqual([]);
  });

  it("nome gravado com o acento solto (copiado de um arquivo) também aparece", async () => {
    await done(days(1), { customerName: "João".normalize("NFD") });
    expect(await find("joao")).toHaveLength(1);
  });

  it("só a loja, só pedido do app, os mais novos primeiro e no limite pedido", async () => {
    await done(days(1), { customerName: "Zé 1" });
    await done(days(2), { customerName: "Zé 2" });
    await done(days(3), { customerName: "Zé 3" });
    await done(days(1), { customerName: "Zé da outra", storeId: otherId });
    await done(days(1), { customerName: "Zé do WhatsApp", channel: "WHATSAPP" });
    expect(await find("ze")).toEqual(["Zé 1", "Zé 2", "Zé 3"]);
    expect(await find("ze", 2)).toEqual(["Zé 1", "Zé 2"]);
  });

  it("número e telefone continuam valendo", async () => {
    await done(days(1), { customerName: "Rita", number: 42, customerPhone: "18991112222" });
    for (const q of ["#0042", "42", "+55 18 99111-2222", "2222"]) expect(await find(q)).toEqual(["Rita"]);
  });
});
