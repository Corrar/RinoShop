/** Loja de serviço (barbearia, salão...): avalia sem pedido nem QR code. Uma nota por conta, com as mesmas travas. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { cameFromCounterQr, openReviewKey } from "@/lib/open-review";

let current: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void fn() }));
let ip = "";
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), clientIp: async () => ip }));

const { submitReview } = await import("@/app/(site)/loja/[slug]/actions");
const { reviewFormTarget } = await import("@/lib/ratings");
const { ensureReviewCode, openReviewTarget, visitReviewTarget, OPEN_REVIEWS_PER_IP } = await import("@/lib/visit-review");
const { hideReview } = await import("@/lib/reports");

const TAG = `aberta-${randomUUID().slice(0, 8)}`;
let barber: string, food: string, flagged: string, owner: string, ana: string;
const users: string[] = [];
const user = async (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => {
  const u = await db.user.create({ data: { email: `${TAG}-${users.length}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true } });
  users.push(u.id);
  return u.id;
};
const send = async (storeId: string, fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ storeId, ...fields })) fd.set(k, v);
  return submitReview(null, fd);
};
const mine = (storeId = barber) => db.review.findMany({ where: { userId: ana, storeId }, select: { rating: true, orderId: true, visitKey: true } });
const target = async (userId: string, id: string) =>
  openReviewTarget(userId, await db.store.findUniqueOrThrow({ where: { id }, select: { id: true, ownerId: true, offersServices: true, category: { select: { slug: true } } } }));

beforeAll(async () => {
  owner = await user("Dono", "MERCHANT");
  const cat = async (slug: string) => (await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: `${slug} ${TAG}` }, select: { id: true } })).id;
  const make = async (slug: string, categoryId: string, offersServices = false) =>
    (await db.store.create({
      data: { slug, ownerId: owner, categoryId, offersServices, name: "Barbearia", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE" },
      select: { id: true },
    })).id;
  barber = await make(TAG, await cat("beleza"));
  food = await make(`${TAG}-f`, await cat("lanches"));
  flagged = await make(`${TAG}-s`, await cat("lanches"), true);
});
beforeEach(async () => {
  ana = await user("Ana");
  current = { id: ana, role: "CUSTOMER" };
  ip = randomUUID();
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [barber, food, flagged] } } });
  await db.store.deleteMany({ where: { id: { in: [barber, food, flagged] } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("avaliação sem pedido em loja de serviço", () => {
  it("barbearia: avalia direto, conta na média e não ganha o selo de quem usou o QR", async () => {
    expect(await target(ana, barber)).toEqual({ kind: "open" });
    expect(await send(barber, { open: "1", rating: "5" })).toMatchObject({ ok: true });
    const [r] = await mine();
    expect(r).toEqual({ rating: 5, orderId: null, visitKey: openReviewKey(barber, ana) });
    expect(cameFromCounterQr(r.visitKey)).toBe(false);
    expect((await db.store.findUniqueOrThrow({ where: { id: barber }, select: { ratingCount: true } })).ratingCount).toBe(1);
    // de volta à página: muda a mesma
    expect(await reviewFormTarget(ana, barber, null)).toMatchObject({ kind: "edit", rating: 5 });
  });

  it("vale para loja de outra categoria que presta serviços, e não para quem vende produto", async () => {
    expect(await target(ana, flagged)).toEqual({ kind: "open" });
    expect(await send(flagged, { open: "1", rating: "4" })).toMatchObject({ ok: true });
    expect(await target(ana, food)).toBeNull();
    expect(await send(food, { open: "1", rating: "1" })).toMatchObject({ ok: false });
    expect(await mine(food)).toEqual([]);
  });

  it("uma nota por conta: dois toques juntos gravam uma e o QR depois muda a mesma", async () => {
    const both = await Promise.all([send(barber, { open: "1", rating: "5" }), send(barber, { open: "1", rating: "5" })]);
    expect(both.every((r) => r?.ok)).toBe(true);
    await db.review.updateMany({ where: { userId: ana }, data: { createdAt: new Date(Date.now() - 40 * 86_400_000) } });
    const code = await ensureReviewCode(barber);
    expect(await visitReviewTarget(ana, barber, code)).toMatchObject({ kind: "edit", rating: 5 });
    expect(await send(barber, { visit: code, rating: "3" })).toMatchObject({ ok: true });
    expect((await mine()).map((r) => r.rating)).toEqual([3]);
  });

  it("segundo envio igual, com o primeiro já gravado: continua valendo, não diz que foi removida", async () => {
    expect(await send(barber, { open: "1", rating: "5", comment: "Ótimo" })).toMatchObject({ ok: true });
    expect(await send(barber, { open: "1", rating: "5", comment: "Ótimo" })).toMatchObject({ ok: true });
    expect((await mine()).map((r) => r.rating)).toEqual([5]);
  });

  it("quem já avaliou pelo QR não soma uma segunda nota", async () => {
    await send(barber, { visit: await ensureReviewCode(barber), rating: "4" });
    await db.review.updateMany({ where: { userId: ana }, data: { createdAt: new Date(Date.now() - 40 * 86_400_000) } });
    expect(await target(ana, barber)).toBeNull();
    expect(await send(barber, { open: "1", rating: "1" })).toMatchObject({ ok: false });
    expect((await mine()).map((r) => r.rating)).toEqual([4]);
  });

  it("sem conta, dono, equipe e avaliação removida não avaliam", async () => {
    current = null;
    expect(await send(barber, { open: "1", rating: "5" })).toMatchObject({ ok: false });
    current = { id: owner, role: "MERCHANT" };
    expect(await target(owner, barber)).toBeNull();
    expect(await send(barber, { open: "1", rating: "5" })).toMatchObject({ ok: false });

    current = { id: ana, role: "CUSTOMER" };
    await send(barber, { open: "1", rating: "1", comment: "ofensa" });
    const { id } = await db.review.findFirstOrThrow({ where: { userId: ana }, select: { id: true } });
    await hideReview(id);
    expect(await target(ana, barber)).toBeNull();
    for (const f of [{ open: "1" }, { visit: await ensureReviewCode(barber) }] as Record<string, string>[]) expect(await send(barber, { ...f, rating: "1" })).toMatchObject({ ok: false });
    expect(await mine()).toHaveLength(1);

    const staff = (ana = await user("Equipe"));
    current = { id: staff, role: "CUSTOMER" };
    await db.storeStaff.create({ data: { storeId: barber, userId: staff, name: "Equipe", role: "ATTENDANT" } });
    expect(await target(staff, barber)).toBeNull();
    expect(await send(barber, { open: "1", rating: "5" })).toMatchObject({ ok: false });
  });

  it("contas em série na mesma internet param no limite do dia", async () => {
    for (let i = 0; i < OPEN_REVIEWS_PER_IP; i++) {
      current = { id: await user(`C${i}`), role: "CUSTOMER" };
      expect(await send(barber, { open: "1", rating: "5" })).toMatchObject({ ok: true });
    }
    current = { id: ana, role: "CUSTOMER" };
    expect(await send(barber, { open: "1", rating: "5" })).toMatchObject({ ok: false });
    expect(await mine()).toEqual([]);
  });
});
