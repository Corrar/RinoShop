/** Admin → Destaques: aprovar não passa do número de vagas do produto. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));

const { approvePromotion } = await import("@/app/admin/destaques/actions");
const { getAdRemainingSlots } = await import("@/lib/queries/merchant");

const TAG = `promo-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
let storeId: string;
let ownerId: string;
let adProductId: string;

const fd = (id: string) => {
  const f = new FormData();
  f.set("id", id);
  return f;
};
const promo = (status: string, startsAt: Date, days: number) =>
  db.promotion.create({
    data: { storeId, adProductId, title: "Teste", startsAt, endsAt: new Date(startsAt.getTime() + days * DAY), days, amount: 1000, status },
    select: { id: true },
  });

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId, categoryId: category.id, name: "Loja Destaque", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
      select: { id: true },
    })
  ).id;
  adProductId = (await db.adProduct.create({ data: { type: `TESTE_${TAG}`, name: "Banner teste", pricePerDay: 100, maxActive: 1 }, select: { id: true } })).id;
});

afterAll(async () => {
  await db.promotion.deleteMany({ where: { adProductId } });
  await db.adProduct.delete({ where: { id: adProductId } });
  await db.store.delete({ where: { id: storeId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("approvePromotion", () => {
  it("destaque atrasado remarcado para agora confere as vagas no período novo", async () => {
    const now = Date.now();
    // pago para semanas atrás, ficou em análise; outro já está no ar agora (1 vaga)
    const late = await promo("PENDING_REVIEW", new Date(now - 20 * DAY), 7);
    await promo("ACTIVE", new Date(now - 3_600_000), 7);
    const r = await approvePromotion({ ok: false, message: "" }, fd(late.id));
    expect(r?.ok).toBe(false);
    expect(r?.message).toMatch(/Sem vaga/);
    expect((await db.promotion.findUniqueOrThrow({ where: { id: late.id } })).status).toBe("PENDING_REVIEW");
  });

  it("com vaga no período: aprova e remarca para agora", async () => {
    await db.promotion.deleteMany({ where: { adProductId } });
    const late = await promo("PENDING_REVIEW", new Date(Date.now() - 20 * DAY), 7);
    expect((await approvePromotion({ ok: false, message: "" }, fd(late.id)))?.ok).toBe(true);
    const row = await db.promotion.findUniqueOrThrow({ where: { id: late.id } });
    expect(row.status).toBe("ACTIVE");
    expect(row.startsAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it("2 vagas com destaques um depois do outro: conta o dia mais cheio, não todos juntos", async () => {
    await db.promotion.deleteMany({ where: { adProductId } });
    await db.adProduct.update({ where: { id: adProductId }, data: { maxActive: 2 } });
    try {
      const start = new Date(Date.now() + DAY);
      await promo("ACTIVE", start, 3);
      await promo("ACTIVE", new Date(start.getTime() + 3 * DAY), 3);
      const paid = await promo("PENDING_REVIEW", start, 6);
      expect((await approvePromotion({ ok: false, message: "" }, fd(paid.id)))?.ok).toBe(true);
      // agora sim: todos os dias com as 2 vagas ocupadas
      const extra = await promo("PENDING_REVIEW", new Date(start.getTime() + 5 * DAY), 2);
      expect(await approvePromotion({ ok: false, message: "" }, fd(extra.id))).toMatchObject({ ok: false, message: expect.stringMatching(/Sem vaga/) });
    } finally {
      await db.adProduct.update({ where: { id: adProductId }, data: { maxActive: 1 } });
    }
  });

  it("começa hoje, aprovado no meio do dia: destaques um depois do outro usam a mesma vaga", async () => {
    await db.promotion.deleteMany({ where: { adProductId } });
    await db.adProduct.update({ where: { id: adProductId }, data: { maxActive: 2 } });
    try {
      const start = new Date(Date.now() - 11 * 3_600_000);
      await promo("ACTIVE", start, 3);
      await promo("ACTIVE", new Date(start.getTime() + 3 * DAY), 3);
      const paid = await promo("PENDING_REVIEW", start, 6);
      expect((await approvePromotion({ ok: false, message: "" }, fd(paid.id)))?.ok).toBe(true);
      // com vaga, o período inteiro vai para agora
      expect((await db.promotion.findUniqueOrThrow({ where: { id: paid.id } })).startsAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
    } finally {
      await db.adProduct.update({ where: { id: adProductId }, data: { maxActive: 1 } });
    }
  });

  it("começa hoje e o dia seguinte ao período está lotado: aprova nas datas compradas", async () => {
    await db.promotion.deleteMany({ where: { adProductId } });
    const start = new Date(Date.now() - 11 * 3_600_000);
    const end = new Date(start.getTime() + 3 * DAY);
    // encerrado hoje cedo: não ocupa mais nada
    await db.promotion.create({
      data: { storeId, adProductId, title: "Encerrado", startsAt: new Date(start.getTime() - DAY), endsAt: new Date(Date.now() - 3_600_000), days: 2, amount: 1000, status: "ACTIVE" },
    });
    await promo("ACTIVE", end, 3);
    const paid = await promo("PENDING_REVIEW", start, 3);
    expect(await approvePromotion({ ok: false, message: "" }, fd(paid.id))).toMatchObject({ ok: true, message: expect.stringMatching(/datas/) });
    expect(await db.promotion.findUniqueOrThrow({ where: { id: paid.id } })).toMatchObject({ status: "ACTIVE", startsAt: start, endsAt: end });
    // sem vaga nas datas compradas: continua recusando
    const extra = await promo("PENDING_REVIEW", start, 3);
    expect(await approvePromotion({ ok: false, message: "" }, fd(extra.id))).toMatchObject({ ok: false, message: expect.stringMatching(/Sem vaga/) });
  });

  it("aprovado no dia de início não invade o período já pago de quem espera análise", async () => {
    await db.promotion.deleteMany({ where: { adProductId } });
    const start = new Date(Date.now() - 11 * 3_600_000);
    const first = await promo("PENDING_REVIEW", start, 3);
    const next = await promo("PENDING_REVIEW", new Date(start.getTime() + 3 * DAY), 3);
    expect((await approvePromotion({ ok: false, message: "" }, fd(first.id)))?.ok).toBe(true);
    expect((await db.promotion.findUniqueOrThrow({ where: { id: first.id } })).startsAt).toEqual(start);
    expect((await approvePromotion({ ok: false, message: "" }, fd(next.id)))?.ok).toBe(true);
  });

  it("destaque de loja excluída não segura a vaga", async () => {
    await db.promotion.deleteMany({ where: { adProductId } });
    const category = await db.category.findFirstOrThrow({ select: { id: true } });
    const gone = await db.store.create({
      data: { slug: `${TAG}-saiu`, ownerId, categoryId: category.id, name: "Loja que saiu", status: "DELETED", deletedAt: new Date() },
      select: { id: true },
    });
    try {
      const start = new Date(Date.now() + DAY);
      const end = new Date(start.getTime() + 7 * DAY);
      await db.promotion.create({
        data: { storeId: gone.id, adProductId, title: "Da loja excluída", startsAt: start, endsAt: end, days: 7, amount: 1000, status: "ACTIVE" },
      });
      const ad = await db.adProduct.findUniqueOrThrow({ where: { id: adProductId } });
      const mine = await db.store.findUniqueOrThrow({ where: { id: storeId } });
      expect(await getAdRemainingSlots(ad, mine, start, end)).toBe(1);
      const paid = await promo("PENDING_REVIEW", start, 7);
      expect((await approvePromotion({ ok: false, message: "" }, fd(paid.id)))?.ok).toBe(true);
    } finally {
      await db.store.delete({ where: { id: gone.id } });
    }
  });
});
