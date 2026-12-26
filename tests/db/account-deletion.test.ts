/**
 * Exclusão de conta (LGPD e Play Store): cliente, lojista (pelo próprio app) e admin.
 * Cria usuários, lojas e pedidos próprios (prefixo TAG) e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { eraseAccount, isErasedEmail, REMOVED_CUSTOMER } from "@/lib/account-deletion";

const TAG = `erase-${randomUUID().slice(0, 8)}`;
let categoryId: string;
let n = 0;
/** a conta de lojista apagada perde e-mail e nome: a faxina vai pelo id */
const users: string[] = [];

beforeAll(async () => {
  categoryId = (await db.category.findFirstOrThrow({ select: { id: true } })).id;
});

afterAll(async () => {
  const stores = await db.store.findMany({ where: { slug: { startsWith: TAG } }, select: { id: true } });
  const ids = stores.map((s) => s.id);
  await db.order.deleteMany({ where: { OR: [{ storeId: { in: ids } }, { customerName: { startsWith: TAG } }, { idemKey: { startsWith: TAG } }] } });
  await db.store.deleteMany({ where: { id: { in: ids } } });
  await db.user.deleteMany({ where: { OR: [{ id: { in: users } }, { email: { startsWith: TAG } }] } });
  await db.$disconnect();
});

async function newUser(role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") {
  const u = await db.user.create({ data: { email: `${TAG}-${++n}@teste.vitraa`, name: `${TAG} pessoa`, phone: "18999990000", passwordHash: "x", role } });
  users.push(u.id);
  return u;
}

const newStore = (ownerId: string, extra: { status?: "ACTIVE" | "DELETED"; deletedAt?: Date } = {}) =>
  db.store.create({
    data: {
      slug: `${TAG}-${++n}`,
      ownerId,
      categoryId,
      name: `${TAG} loja`,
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

const newOrder = (storeId: string, userId: string | null, status: "NEW" | "COMPLETED" = "COMPLETED") =>
  db.order.create({
    data: {
      storeId,
      userId,
      channel: "APP",
      status,
      number: 900_000_000 + Math.floor(Math.random() * 1e6),
      items: [
        {
          productId: "p1",
          name: "Corte",
          qty: 1,
          unitPrice: 5000,
          note: "tocar campainha",
          options: [],
          answers: [{ q: "Tem alguma alergia a produtos?", a: "Alergia a amônia" }],
        },
      ],
      itemCount: 1,
      subtotal: 5000,
      total: 5000,
      customerName: `${TAG} cliente`,
      customerPhone: "18999990000",
      address: "Rua A, 1",
      idemKey: `${TAG}-${randomUUID()}`,
    },
  });

describe("eraseAccount", () => {
  it("cliente: apaga a conta e tira do pedido as respostas e observações (também saem do .ics)", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const u = await newUser();
    const o = await newOrder(store.id, u.id);

    const res = await eraseAccount(u.id);
    expect(res.ok).toBe(true);

    expect(await db.user.findUnique({ where: { id: u.id } })).toBeNull();
    const after = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(after.customerName).toBe(REMOVED_CUSTOMER);
    expect(after.customerPhone).toBe("");
    expect(after.address).toBe("");
    const items = after.items as Record<string, unknown>[];
    expect(items[0].name).toBe("Corte");
    expect(items[0]).not.toHaveProperty("note");
    expect(items[0]).not.toHaveProperty("answers");
  });

  it("cliente: o WhatsApp de quem confirmou o pedido também sai", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const u = await newUser();
    const o = await newOrder(store.id, u.id);
    await db.order.update({ where: { id: o.id }, data: { whatsappTo: "5518999990000" } });
    expect((await eraseAccount(u.id)).ok).toBe(true);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).whatsappTo).toBeNull();
  });

  it("os avisos de produto e de sacola dos aparelhos da pessoa somem; os de outro aparelho ficam", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const product = await db.product.create({ data: { storeId: store.id, name: "Bolo", price: 1000 } });
    const u = await newUser();
    const o = await newOrder(store.id, u.id);
    const q = await db.quote.create({ data: { storeId: store.id, userId: u.id, customerName: `${TAG} cliente`, customerPhone: "18999990000", text: "Bolo", tokenHash: `${TAG}-q`, idemKey: `${TAG}-q` } });
    const keys = { p256dh: "x", auth: "x" };
    // [conta, pedido, orçamento, aparelho desta tela] e o de outra pessoa
    const [push, order, quote, here, other] = ["push", "order", "quote", "here", "other"].map((k) => `https://push.example/${TAG}/${k}`);
    await db.pushSubscription.create({ data: { userId: u.id, endpoint: push, ...keys } });
    await db.orderWatch.create({ data: { orderId: o.id, endpoint: order, ...keys } });
    await db.quoteWatch.create({ data: { quoteId: q.id, endpoint: quote, ...keys } });
    const all = [push, order, quote, here, other];
    await db.stockAlert.createMany({ data: all.map((endpoint) => ({ productId: product.id, endpoint, ...keys })) });
    await db.cartReminder.createMany({ data: all.map((endpoint) => ({ storeId: store.id, items: 1, endpoint, ...keys })) });

    expect((await eraseAccount(u.id, { endpoint: here })).ok).toBe(true);
    expect((await db.stockAlert.findMany({ where: { endpoint: { in: all } } })).map((r) => r.endpoint)).toEqual([other]);
    expect((await db.cartReminder.findMany({ where: { endpoint: { in: all } } })).map((r) => r.endpoint)).toEqual([other]);
  });

  it("lojista: a chave Pix (muitas vezes o CPF) sai da loja e dos pedidos, e a agenda perde os nomes", async () => {
    const owner = await newUser("MERCHANT");
    const personal = { pixKey: "12345678909", booking: { mode: "TIME", step: 30, pros: [{ id: "p1", name: "Fulana", days: [1] }] } };
    const store = await newStore(owner.id);
    const old = await newStore(owner.id, { status: "DELETED", deletedAt: new Date() });
    await db.store.updateMany({ where: { id: { in: [store.id, old.id] } }, data: personal });
    const orders = [await newOrder(store.id, null), await newOrder(old.id, null)];
    await db.order.updateMany({ where: { id: { in: orders.map((o) => o.id) } }, data: { pixKey: personal.pixKey } });

    expect((await eraseAccount(owner.id)).ok).toBe(true);

    const stores = await db.store.findMany({ where: { id: { in: [store.id, old.id] } }, select: { pixKey: true, booking: true } });
    expect(stores).toEqual([{ pixKey: null, booking: {} }, { pixKey: null, booking: {} }]);
    expect(await db.order.count({ where: { storeId: { in: [store.id, old.id] }, pixKey: { not: null } } })).toBe(0);
  });

  it("cliente com pedido em andamento: recusa", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const u = await newUser();
    await newOrder(store.id, u.id, "NEW");
    const res = await eraseAccount(u.id);
    expect(res.ok).toBe(false);
    expect(await db.user.findUnique({ where: { id: u.id } })).not.toBeNull();
  });

  it("lojista: fecha a loja (exclusão lógica), apaga os dados pessoais e anonimiza a conta, mantendo os pedidos", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const customer = await newUser();
    const o = await newOrder(store.id, customer.id);
    // garagem: o veículo guarda nome e WhatsApp de quem negocia
    await db.vehicle.create({ data: { storeId: store.id, brand: "Fiat", model: "Uno", contactName: "Fulano", contactPhone: "18990000000" } });

    const res = await eraseAccount(owner.id);
    expect(res.ok).toBe(true);
    expect(await db.vehicle.count({ where: { storeId: store.id } })).toBe(0);

    const u = await db.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(u.active).toBe(false);
    expect(isErasedEmail(u.email)).toBe(true);
    expect(u.name).not.toContain(TAG);
    expect(u.phone).toBeNull();
    expect(u.sessionVersion).toBe(owner.sessionVersion + 1);

    const s = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(s.status).toBe("DELETED");
    expect(s.deletedAt).not.toBeNull();
    expect(s.slug).not.toBe(store.slug);
    expect(s.document).toBeNull();
    expect(s.legalName).toBeNull();
    expect(s.phone).toBeNull();
    expect(s.whatsapp).toBeNull();
    expect(s.email).toBeNull();
    expect(s.address).toBe("");
    expect(s.calendarToken).toBeNull();

    // o pedido do cliente continua (com os dados dele) para o caixa e o histórico do cliente
    const kept = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(kept.userId).toBe(customer.id);
  });

  it("lojista com pedido em andamento na loja: recusa; o admin pode forçar e o pedido é cancelado", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const o = await newOrder(store.id, null, "NEW");

    const self = await eraseAccount(owner.id);
    expect(self.ok).toBe(false);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("ACTIVE");

    const admin = await eraseAccount(owner.id, { cancelStoreOrders: true });
    expect(admin.ok).toBe(true);
    if (admin.ok) expect(admin.cancelledOrders).toEqual([o.id]);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("CANCELLED");
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("DELETED");
  });

  it("lojista cuja loja já foi excluída pelo admin também consegue sair", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id, { status: "DELETED", deletedAt: new Date() });
    await newOrder(store.id, null);
    const res = await eraseAccount(owner.id);
    expect(res.ok).toBe(true);
    expect((await db.user.findUniqueOrThrow({ where: { id: owner.id } })).active).toBe(false);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).document).toBeNull();
  });

  it("conta de admin não se apaga por aqui", async () => {
    const u = await db.user.create({ data: { email: `${TAG}-adm@teste.vitraa`, name: `${TAG} adm`, passwordHash: "x", role: "ADMIN" } });
    const res = await eraseAccount(u.id);
    expect(res.ok).toBe(false);
  });
});
