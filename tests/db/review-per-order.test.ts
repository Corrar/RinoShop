/** Avaliação por pedido: uma nota por pedido, foto conferida antes de aparecer e selo do cartão. */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let current: { id: string; role: string } | null = null;
let looksFine = false;
const pending: Promise<unknown>[] = [];
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void pending.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/review-photo/agent", () => ({ reviewPhotoAi: () => true, photoLooksFine: async () => looksFine }));
const notifyAdmins = vi.fn(async () => undefined);
vi.mock("@/lib/push", async (orig) => ({ ...(await orig<typeof import("@/lib/push")>()), notifyAdmins }));

const { submitReview } = await import("@/app/(site)/loja/[slug]/actions");
const { reviewFormTarget, reviewableOrder } = await import("@/lib/ratings");
const { decideReviewPhoto, listPendingPhotos } = await import("@/lib/review-photo/server");
const { reviewStampOffer } = await import("@/lib/loyalty-server");
const { readUpload } = await import("@/lib/storage");

const TAG = `nota-${randomUUID().slice(0, 8)}`;
let store: string, owner: string, ana: string, bia: string;
const users: string[] = [];
let seq = 0;
const settle = async () => {
  while (pending.length) await pending.shift();
};
const user = async (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => {
  const u = await db.user.create({ data: { email: `${TAG}-${users.length}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true } });
  users.push(u.id);
  return u.id;
};
const order = async (userId: string, over: { subtotal?: number; status?: "NEW" | "COMPLETED"; at?: Date } = {}) => {
  const at = over.at ?? new Date();
  return (
    await db.order.create({
      data: {
        storeId: store, channel: "APP", status: over.status ?? "COMPLETED", number: ++seq, userId, items: [], itemCount: 1,
        subtotal: over.subtotal ?? 3000, total: over.subtotal ?? 3000, createdAt: at, completedAt: over.status === "NEW" ? null : at,
      },
      select: { id: true },
    })
  ).id;
};
const send = async (fields: Record<string, string | File>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ storeId: store, ...fields })) fd.set(k, v);
  const r = await submitReview(null, fd);
  await settle();
  return r;
};
const photo = async () => new File([new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background: "#EB3B25" } }).jpeg().toBuffer())], "foto.jpg", { type: "image/jpeg" });
const fileOf = (url: string) => readUpload(url.split("/").pop()!);

beforeAll(async () => {
  owner = await user("Dona", "MERCHANT");
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  store = (await db.store.create({
    data: { slug: TAG, ownerId: owner, categoryId: category.id, name: "Loja Nota", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", loyaltyEnabled: true, loyaltyGoal: 10, loyaltyMinOrder: 2000 },
    select: { id: true },
  })).id;
});
beforeEach(async () => {
  ana = await user("Ana");
  bia = await user("Bia");
  current = { id: ana, role: "CUSTOMER" };
  looksFine = false;
  notifyAdmins.mockClear();
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: store } });
  await db.store.deleteMany({ where: { id: store } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("uma avaliação por pedido", () => {
  it("cada pedido concluído recebe a própria nota e entra na média", async () => {
    const [a, b] = [await order(ana, { at: new Date(Date.now() - 86_400_000) }), await order(ana)];
    expect(await send({ orderId: a, rating: "5", comment: "Ótimo" })).toMatchObject({ ok: true });
    expect(await send({ orderId: b, rating: "3", comment: "Demorou" })).toMatchObject({ ok: true });
    const rows = await db.review.findMany({ where: { userId: ana }, orderBy: { rating: "desc" }, select: { orderId: true, rating: true } });
    expect(rows).toEqual([{ orderId: a, rating: 5 }, { orderId: b, rating: 3 }]);
    expect(await reviewableOrder(ana, store)).toBeNull();
    expect(await db.store.findUniqueOrThrow({ where: { id: store }, select: { ratingAvg: true, ratingCount: true } })).toEqual({ ratingAvg: 4, ratingCount: 2 });
  });

  it("envio repetido do mesmo pedido muda a avaliação, não cria outra", async () => {
    const o = await order(ana);
    await Promise.all([send({ orderId: o, rating: "4" }), send({ orderId: o, rating: "4" })]);
    await send({ orderId: o, rating: "2", comment: "Mudei" });
    expect(await db.review.findMany({ where: { orderId: o }, select: { rating: true, comment: true } })).toEqual([{ rating: 2, comment: "Mudei" }]);
  });

  it("sem pedido concluído, com pedido de outra pessoa ou avaliação de outra pessoa: recusa", async () => {
    expect(await send({ rating: "5" })).toMatchObject({ ok: false });
    expect(await send({ orderId: await order(ana, { status: "NEW" }), rating: "5" })).toMatchObject({ ok: false });
    const other = await order(bia);
    expect(await send({ orderId: other, rating: "1" })).toMatchObject({ ok: false });
    const r = await db.review.create({ data: { storeId: store, userId: bia, orderId: other, rating: 5 }, select: { id: true } });
    expect(await send({ reviewId: r.id, rating: "1" })).toMatchObject({ ok: false });
    expect((await db.review.findUniqueOrThrow({ where: { id: r.id } })).rating).toBe(5);
    expect(await db.review.count({ where: { userId: ana } })).toBe(0);
  });

  it("avaliação antiga (sem pedido) vale para as compras de antes dela; compra nova pode ser avaliada", async () => {
    await order(ana, { at: new Date(Date.now() - 2 * 86_400_000) });
    const old = await db.review.create({ data: { storeId: store, userId: ana, rating: 4, comment: "antiga", createdAt: new Date(Date.now() - 86_400_000) }, select: { id: true } });
    expect(await reviewFormTarget(ana, store, null)).toMatchObject({ kind: "edit", reviewId: old.id });
    const o = await order(ana);
    expect(await reviewFormTarget(ana, store, null)).toMatchObject({ kind: "new", orderId: o });
  });

  it("removida pela moderação não volta editando; apagar o pedido não apaga a avaliação", async () => {
    const o = await order(ana);
    await send({ orderId: o, rating: "1", comment: "x" });
    const r = await db.review.findUniqueOrThrow({ where: { orderId: o }, select: { id: true } });
    await db.review.update({ where: { id: r.id }, data: { hiddenAt: new Date() } });
    expect(await send({ orderId: o, rating: "5" })).toMatchObject({ ok: false });
    expect(await send({ reviewId: r.id, rating: "5" })).toMatchObject({ ok: false });
    await db.order.delete({ where: { id: o } });
    expect(await db.review.findUniqueOrThrow({ where: { id: r.id }, select: { rating: true, orderId: true } })).toEqual({ rating: 1, orderId: null });
  });
});

describe("selo do cartão por avaliar", () => {
  const card = () => db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId: store, userId: ana } }, select: { stamps: true } });
  it("nota baixa também ganha; um selo a cada 30 dias; editar não dá outro", async () => {
    const [a, b] = [await order(ana), await order(ana)];
    expect(await reviewStampOffer(a, ana)).toBe(true);
    expect((await send({ orderId: a, rating: "1" }))?.message).toContain("1 selo");
    expect(await card()).toEqual({ stamps: 1 });
    await send({ orderId: a, rating: "2" });
    expect(await reviewStampOffer(b, ana)).toBe(false);
    await send({ orderId: b, rating: "5" });
    expect(await card()).toEqual({ stamps: 1 });
  });
  it("abaixo do pedido mínimo ou com a opção desligada: avalia sem selo", async () => {
    expect((await send({ orderId: await order(ana, { subtotal: 500 }), rating: "5" }))?.message).not.toContain("selo");
    await db.store.update({ where: { id: store }, data: { loyaltyReviewStamp: false } });
    try {
      expect((await send({ orderId: await order(ana), rating: "5" }))?.message).not.toContain("selo");
    } finally {
      await db.store.update({ where: { id: store }, data: { loyaltyReviewStamp: true } });
    }
    expect((await card())?.stamps ?? 0).toBe(0);
  });
});

describe("foto da avaliação", () => {
  const row = (o: string) => db.review.findUniqueOrThrow({ where: { orderId: o }, select: { id: true, photoUrl: true, photoStatus: true } });
  it("a IA libera: publica sem incomodar a equipe", async () => {
    looksFine = true;
    const o = await order(ana);
    await send({ orderId: o, rating: "5", photo: await photo() });
    expect((await row(o)).photoStatus).toBe("OK");
    expect(notifyAdmins).not.toHaveBeenCalled();
  });
  it("na dúvida espera a equipe; recusada, some só a foto", async () => {
    const o = await order(ana);
    await send({ orderId: o, rating: "5", comment: "bom", photo: await photo() });
    const r = await row(o);
    expect(r.photoStatus).toBe("PENDING");
    expect(notifyAdmins).toHaveBeenCalledTimes(1);
    expect((await listPendingPhotos()).some((p) => p.id === r.id)).toBe(true);
    expect(await fileOf(r.photoUrl!)).not.toBeNull();
    await decideReviewPhoto(r.id, r.photoUrl!, false);
    expect(await row(o)).toMatchObject({ photoUrl: null, photoStatus: null });
    expect(await fileOf(r.photoUrl!)).toBeNull();
    expect(await db.review.count({ where: { id: r.id, comment: "bom" } })).toBe(1);
  });
  it("a equipe só publica a foto que viu: trocada depois, nem publica nem apaga a nova", async () => {
    const o = await order(ana);
    await send({ orderId: o, rating: "5", photo: await photo() });
    const seen = await row(o);
    await send({ reviewId: seen.id, rating: "5", photo: await photo() });
    const swapped = await row(o);
    expect(swapped.photoUrl).not.toBe(seen.photoUrl);
    expect(await decideReviewPhoto(seen.id, seen.photoUrl!, true)).toBeNull();
    expect(await decideReviewPhoto(seen.id, seen.photoUrl!, false)).toBeNull();
    expect(await row(o)).toEqual(swapped);
    expect(await fileOf(swapped.photoUrl!)).not.toBeNull();
    expect(await decideReviewPhoto(swapped.id, swapped.photoUrl!, true)).not.toBeNull();
    expect((await row(o)).photoStatus).toBe("OK");
    // já publicada (a IA liberou antes): tirar continua funcionando
    expect(await decideReviewPhoto(swapped.id, swapped.photoUrl!, false)).not.toBeNull();
    expect((await row(o)).photoUrl).toBeNull();
  });
  it("trocar a foto apaga a antiga e confere de novo; tirar apaga", async () => {
    looksFine = true;
    const o = await order(ana);
    await send({ orderId: o, rating: "5", photo: await photo() });
    const first = await row(o);
    looksFine = false;
    await send({ reviewId: first.id, rating: "5", photo: await photo() });
    const second = await row(o);
    expect(second.photoUrl).not.toBe(first.photoUrl);
    expect(second.photoStatus).toBe("PENDING");
    expect(await fileOf(first.photoUrl!)).toBeNull();
    await send({ reviewId: first.id, rating: "5", removePhoto: "1" });
    expect((await row(o)).photoUrl).toBeNull();
    expect(await fileOf(second.photoUrl!)).toBeNull();
  });
  it("arquivo que não é imagem e quem não comprou: nada é guardado", async () => {
    expect(await send({ orderId: await order(ana), rating: "5", photo: new File(["<svg/>"], "x.jpg", { type: "image/jpeg" }) })).toMatchObject({ ok: false });
    expect(await db.review.count({ where: { userId: ana } })).toBe(0);
  });
});
