/** Avaliação pelo QR code do balcão: só com o código da loja, uma por conta, sem misturar com a dos pedidos. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let current: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void fn() }));
let ip = "";
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), clientIp: async () => ip }));

const { submitReview } = await import("@/app/(site)/loja/[slug]/actions");
const { reviewFormTarget, reviewableOrder, canAskReview } = await import("@/lib/ratings");
const { ensureReviewCode, rotateReviewCode, storeSlugByReviewCode, visitReviewTarget, VISIT_REVIEWS_PER_IP } = await import("@/lib/visit-review");
const { hideReview } = await import("@/lib/reports");

const TAG = `visita-${randomUUID().slice(0, 8)}`;
let store: string, other: string, owner: string, ana: string, code: string;
const users: string[] = [];
let seq = 0;
const DAY = 86_400_000;
const user = async (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => {
  const u = await db.user.create({ data: { email: `${TAG}-${users.length}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true } });
  users.push(u.id);
  return u.id;
};
const order = async (userId: string, at: Date) =>
  (await db.order.create({
    data: { storeId: store, channel: "APP", status: "COMPLETED", number: ++seq, userId, items: [], itemCount: 1, subtotal: 3000, total: 3000, createdAt: at, completedAt: at },
    select: { id: true },
  })).id;
const send = async (fields: Record<string, string>, photo?: File) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ storeId: store, ...fields })) fd.set(k, v);
  if (photo) fd.set("photo", photo);
  return submitReview(null, fd);
};
const mine = (userId: string) => db.review.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { rating: true, orderId: true, visitKey: true, comment: true } });

beforeAll(async () => {
  owner = await user("Dono", "MERCHANT");
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  const make = async (slug: string) =>
    (await db.store.create({
      data: { slug, ownerId: owner, categoryId: category.id, name: "Loja Balcão", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE" },
      select: { id: true },
    })).id;
  store = await make(TAG);
  other = await make(`${TAG}-b`);
  code = await ensureReviewCode(store);
});
beforeEach(async () => {
  ana = await user("Ana");
  current = { id: ana, role: "CUSTOMER" };
  ip = randomUUID();
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [store, other] } } });
  await db.store.deleteMany({ where: { id: { in: [store, other] } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("código do QR", () => {
  it("nasce uma vez só, mesmo com dois pedidos juntos, e cada loja tem o seu", async () => {
    const [a, b] = await Promise.all([ensureReviewCode(other), ensureReviewCode(other)]);
    expect(a).toBe(b);
    expect(a).toMatch(/^[a-z0-9]{10}$/);
    expect(a).not.toBe(code);
  });
  it("trocar o código invalida o cartaz antigo", async () => {
    const old = await ensureReviewCode(other);
    const next = await rotateReviewCode(other);
    expect(next).not.toBe(old);
    expect(await visitReviewTarget(ana, other, old)).toEqual({ kind: "blocked", why: "code" });
    expect(await visitReviewTarget(ana, other, next)).toEqual({ kind: "visit", code: next });
    // endereço curto do cartaz
    expect(await storeSlugByReviewCode(next)).toBe(`${TAG}-b`);
    for (const bad of [old, "", "x", next.toUpperCase(), undefined]) expect(await storeSlugByReviewCode(bad)).toBeNull();
  });
});

describe("avaliar pelo balcão", () => {
  it("sem pedido no app, o código da loja libera a avaliação e ela entra na média", async () => {
    expect(await visitReviewTarget(ana, store, code)).toEqual({ kind: "visit", code });
    expect(await send({ visit: code, rating: "4", comment: "Bem atendida" })).toMatchObject({ ok: true });
    expect(await mine(ana)).toEqual([{ rating: 4, orderId: null, visitKey: `${store}:${ana}`, comment: "Bem atendida" }]);
    expect((await db.store.findUniqueOrThrow({ where: { id: store }, select: { ratingCount: true } })).ratingCount).toBeGreaterThan(0);
  });

  it("código errado, de outra loja, vazio ou loja sem código: não avalia", async () => {
    for (const visit of ["", "errado", await ensureReviewCode(other), "null"]) {
      expect(await send({ visit, rating: "1" })).toMatchObject({ ok: false });
      expect(await visitReviewTarget(ana, store, visit)).toEqual({ kind: "blocked", why: "code" });
    }
    expect(await mine(ana)).toEqual([]);
  });

  it("uma por conta: dois toques juntos gravam uma, e escanear de novo muda a mesma", async () => {
    const both = await Promise.all([send({ visit: code, rating: "5" }), send({ visit: code, rating: "5" })]);
    expect(both.every((r) => r?.ok)).toBe(true);
    await db.review.updateMany({ where: { userId: ana }, data: { createdAt: new Date(Date.now() - 40 * DAY) } });
    expect(await visitReviewTarget(ana, store, code)).toMatchObject({ kind: "edit", rating: 5 });
    await send({ visit: code, rating: "2", comment: "Voltei" });
    expect(await mine(ana)).toEqual([{ rating: 2, orderId: null, visitKey: `${store}:${ana}`, comment: "Voltei" }]);
  });

  it("dono e equipe não avaliam a própria loja", async () => {
    current = { id: owner, role: "MERCHANT" };
    expect(await visitReviewTarget(owner, store, code)).toEqual({ kind: "blocked", why: "staff" });
    expect(await send({ visit: code, rating: "5" })).toMatchObject({ ok: false });
    await db.storeStaff.create({ data: { storeId: store, userId: ana, name: "Ana", role: "ATTENDANT" } });
    expect(await visitReviewTarget(ana, store, code)).toEqual({ kind: "blocked", why: "staff" });
  });

  it("avaliação tirada do ar pela moderação não volta escaneando de novo", async () => {
    await send({ visit: code, rating: "1", comment: "ofensa" });
    const { id } = await db.review.findFirstOrThrow({ where: { userId: ana }, select: { id: true } });
    await hideReview(id);
    expect(await visitReviewTarget(ana, store, code)).toEqual({ kind: "blocked", why: "removed" });
    expect(await send({ visit: code, rating: "1", comment: "ofensa" })).toMatchObject({ ok: false });
    expect(await db.review.count({ where: { userId: ana } })).toBe(1);
  });

  it("muitas contas na mesma internet param no limite do dia, sem gravar", async () => {
    for (let i = 0; i < VISIT_REVIEWS_PER_IP; i++) {
      current = { id: await user(`C${i}`), role: "CUSTOMER" };
      expect(await send({ visit: code, rating: "5" })).toMatchObject({ ok: true });
    }
    current = { id: ana, role: "CUSTOMER" };
    expect(await send({ visit: code, rating: "5" })).toMatchObject({ ok: false });
    expect(await mine(ana)).toEqual([]);
  });

  it("foto que não serve não gasta o limite da internet da loja", async () => {
    for (let i = 0; i < 2; i++) {
      current = { id: await user(`F${i}`), role: "CUSTOMER" };
      for (let j = 0; j < 8; j++) expect(await send({ visit: code, rating: "5" }, new File(["isto não é foto"], "x.jpg", { type: "image/jpeg" }))).toMatchObject({ ok: false });
    }
    current = { id: ana, role: "CUSTOMER" };
    expect(await send({ visit: code, rating: "5" })).toMatchObject({ ok: true });
  });
});

describe("junto com os pedidos do app", () => {
  it("avaliação de pedido tirada do ar não volta pelo QR, mesmo dias depois", async () => {
    const o = await order(ana, new Date(Date.now() - 3 * DAY));
    await send({ orderId: o, rating: "1", comment: "ofensa" });
    const { id } = await db.review.findFirstOrThrow({ where: { userId: ana }, select: { id: true } });
    await hideReview(id);
    await db.review.update({ where: { id }, data: { createdAt: new Date(Date.now() - 2 * DAY) } });
    expect(await visitReviewTarget(ana, store, code)).toEqual({ kind: "blocked", why: "removed" });
    expect(await send({ visit: code, rating: "1", comment: "ofensa" })).toMatchObject({ ok: false });
    expect(await mine(ana)).toHaveLength(1);
  });

  it("formulário do balcão aberto antes não grava uma segunda nota da compra já avaliada", async () => {
    const o = await order(ana, new Date(Date.now() - 3_600_000));
    await send({ orderId: o, rating: "5" });
    expect(await send({ visit: code, rating: "5" })).toMatchObject({ ok: false });
    expect(await mine(ana)).toHaveLength(1);
  });

  it("avaliou no balcão com o pedido do app ainda aberto: concluído, o pedido não pede outra nota", async () => {
    const o = await order(ana, new Date(Date.now() - 3_600_000));
    await db.order.update({ where: { id: o }, data: { status: "READY", completedAt: null } });
    await send({ visit: code, rating: "4" });
    await db.order.update({ where: { id: o }, data: { status: "COMPLETED", completedAt: new Date() } });
    expect(await reviewableOrder(ana, store)).toBeNull();
    expect(await canAskReview(store, o, ana)).toBe(false);
    expect(await visitReviewTarget(ana, store, code)).toMatchObject({ kind: "edit", rating: 4 });
  });

  it("encomenda feita dias antes continua com a sua avaliação", async () => {
    const o = await order(ana, new Date(Date.now() - 5 * DAY));
    await send({ visit: code, rating: "4" });
    await db.review.updateMany({ where: { userId: ana }, data: { createdAt: new Date(Date.now() - 3 * DAY) } });
    await db.order.update({ where: { id: o }, data: { completedAt: new Date() } });
    expect(await canAskReview(store, o, ana)).toBe(true);
  });

  it("quem acabou de retirar um pedido do app avalia o pedido, e não uma segunda vez a mesma compra", async () => {
    const o = await order(ana, new Date(Date.now() - 3_600_000));
    expect(await visitReviewTarget(ana, store, code)).toMatchObject({ kind: "new", orderId: o });
    await send({ orderId: o, rating: "5" });
    expect(await visitReviewTarget(ana, store, code)).toMatchObject({ kind: "edit", rating: 5 });
  });

  it("pedido antigo não atrapalha: a compra de agora é a do balcão", async () => {
    await order(ana, new Date(Date.now() - 20 * DAY));
    expect(await visitReviewTarget(ana, store, code)).toEqual({ kind: "visit", code });
  });

  it("avaliar no balcão não tira a vez dos pedidos do app", async () => {
    const o = await order(ana, new Date(Date.now() - 2 * DAY));
    await send({ visit: code, rating: "3" });
    expect(await reviewableOrder(ana, store)).toMatchObject({ id: o });
    expect(await canAskReview(store, o, ana)).toBe(true);
    expect(await reviewFormTarget(ana, store, null)).toMatchObject({ kind: "new", orderId: o });
    expect(await send({ orderId: o, rating: "5" })).toMatchObject({ ok: true });
    expect(await mine(ana)).toHaveLength(2);
  });
});
