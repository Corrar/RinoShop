/**
 * Início personalizado: pedido em andamento e "Peça de novo" só com pedidos da própria conta,
 * sem pedidos apagados e só com lojas da vitrine da cidade.
 * Cria contas e lojas próprias (prefixo TAG) e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getHomePersonal } from "@/lib/home-personal";
import { servedCityBySlug } from "@/lib/served-cities";

const TAG = `home-${randomUUID().slice(0, 8)}`;
const rino = servedCityBySlug("rinopolis")!;
let categoryId: string;
let n = 0;

beforeAll(async () => {
  categoryId = (await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } })).id;
});

afterAll(async () => {
  const stores = await db.store.findMany({ where: { slug: { startsWith: TAG } }, select: { id: true } });
  await db.order.deleteMany({ where: { storeId: { in: stores.map((s) => s.id) } } });
  await db.store.deleteMany({ where: { id: { in: stores.map((s) => s.id) } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

const newUser = (role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") =>
  db.user.create({ data: { email: `${TAG}-${++n}@teste.vitraa`, name: `${TAG} pessoa`, passwordHash: "x", role } });

const newStore = (ownerId: string, extra: Record<string, unknown> = {}) =>
  db.store.create({
    data: {
      slug: `${TAG}-${++n}`,
      ownerId,
      categoryId,
      name: `${TAG} loja ${n}`,
      status: "ACTIVE",
      city: rino.name,
      state: rino.uf,
      document: "12345678909",
      legalName: "Fulana da Silva",
      phone: "1833330000",
      whatsapp: "18999990000",
      email: "fulana@teste.vitraa",
      address: "Rua das Flores, 10",
      calendarToken: `${TAG}-${n}`,
      ...extra,
    },
  });

const newOrder = (storeId: string, userId: string, extra: Record<string, unknown> = {}) =>
  db.order.create({
    data: {
      storeId,
      userId,
      channel: "APP",
      status: "NEW",
      number: 900_000_000 + Math.floor(Math.random() * 1e6),
      items: [{ productId: "p1", name: "X", qty: 1, unitPrice: 1000, note: "", options: [] }],
      itemCount: 1,
      subtotal: 1000,
      total: 1000,
      customerName: `${TAG} cliente`,
      customerPhone: "18999990000",
      address: "Rua A, 1",
      idemKey: `${TAG}-${randomUUID()}`,
      ...extra,
    },
  });

describe("getHomePersonal", () => {
  it("pedido novo da conta: aparece em andamento e em Peça de novo", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const u = await newUser();
    const o = await newOrder(store.id, u.id);
    const r = await getHomePersonal(u.id, rino);
    expect(r.live.map((x) => x.id)).toEqual([o.id]);
    expect(r.live[0].store.name).toBe(store.name);
    expect(r.reorders.map((x) => x.orderId)).toEqual([o.id]);
    expect(r.reorders[0].items).toBe("1× X");
    expect(r.reorders[0].store.slug).toBe(store.slug);
  });

  it("pedido de outra conta não aparece", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const [a, b] = [await newUser(), await newUser()];
    await newOrder(store.id, a.id);
    const r = await getHomePersonal(b.id, rino);
    expect(r).toEqual({ live: [], reorders: [] });
  });

  it("pedido apagado da lista não aparece", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const u = await newUser();
    await newOrder(store.id, u.id, { hiddenAt: new Date() });
    expect(await getHomePersonal(u.id, rino)).toEqual({ live: [], reorders: [] });
  });

  it("loja suspensa ou de outra cidade não entra em Peça de novo", async () => {
    const owner = await newUser("MERCHANT");
    const suspended = await newStore(owner.id, { status: "SUSPENDED" });
    const other = await newStore(owner.id, { city: "Piacatu" });
    const u = await newUser();
    await newOrder(suspended.id, u.id, { status: "COMPLETED" });
    await newOrder(other.id, u.id, { status: "COMPLETED" });
    expect((await getHomePersonal(u.id, rino)).reorders).toEqual([]);
  });
});
