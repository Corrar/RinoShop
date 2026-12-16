/** Admin → Destaques: aprovar não passa do número de vagas do produto. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));

const { approvePromotion } = await import("@/app/admin/destaques/actions");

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
});
