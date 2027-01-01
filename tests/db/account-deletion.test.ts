/**
 * Exclusão de conta (LGPD e Play Store): cliente, lojista (pelo próprio app) e admin.
 * Cria usuários, lojas e pedidos próprios (prefixo TAG) e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { eraseAccount, isErasedEmail, REMOVED_CUSTOMER } from "@/lib/account-deletion";
import { editCustomer } from "@/lib/clients/light";
import { sealJson } from "@/lib/clients/secret";
import { cpfHash, open, seal } from "@/lib/courier/secret";
import { courierWorld, CPF } from "./courier-fixtures";
import { makeDay, makeDeal, subscribe } from "./courier-ops-kit";

const pushes = vi.hoisted(() => [] as { to: string; body: string }[]);
vi.mock("@/lib/push", async (orig) => ({
  ...(await orig<typeof import("@/lib/push")>()),
  sendPushToUser: async (to: string, p: { body: string }) => (pushes.push({ to, body: p.body }), { sent: 1, removed: 0, errors: 0 }),
}));

const TAG = `erase-${randomUUID().slice(0, 8)}`;
let categoryId: string;
let n = 0;
/** a conta de lojista apagada perde e-mail e nome: a faxina vai pelo id */
const users: string[] = [];

const w = courierWorld(`${TAG}-moto`);
beforeAll(async () => {
  categoryId = (await db.category.findFirstOrThrow({ select: { id: true } })).id;
});

afterAll(async () => {
  await db.courierBan.deleteMany({ where: { cpfHash: cpfHash(CPF) } });
  await w.clean();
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

  it("cliente: o bairro da entrega e o motivo escrito pela loja também saem; quem cancelou continua no pedido", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const u = await newUser();
    const cancelled = async (userId: string | null, cancelledBy: "STORE" | "CUSTOMER", cancelReason: string) => {
      const { id } = await newOrder(store.id, userId);
      await db.order.update({ where: { id }, data: { status: "CANCELLED", neighborhood: "Vila Nova", cancelledBy, cancelReason } });
      return id;
    };
    const byStore = await cancelled(u.id, "STORE", "Fulana pediu para cancelar");
    const byCustomer = await cancelled(u.id, "CUSTOMER", "Cancelado pelo cliente");
    const other = await cancelled(null, "STORE", "Sem entregador");
    expect((await eraseAccount(u.id)).ok).toBe(true);
    const read = (id: string) => db.order.findUniqueOrThrow({ where: { id }, select: { neighborhood: true, cancelledBy: true, cancelReason: true } });
    expect(await read(byStore)).toEqual({ neighborhood: "", cancelledBy: "STORE", cancelReason: null });
    expect(await read(byCustomer)).toEqual({ neighborhood: "", cancelledBy: "CUSTOMER", cancelReason: "Cancelado pelo cliente" });
    expect(await read(other)).toEqual({ neighborhood: "Vila Nova", cancelledBy: "STORE", cancelReason: "Sem entregador" });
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
    // caixa: anotação livre do dono. A loja só é fechada, então a cascata não chega nela
    await db.storeCashEntry.create({ data: { storeId: store.id, kind: "IN", amount: 3500, label: "Corte da Fulana", day: "2026-12-01" } });

    const res = await eraseAccount(owner.id);
    expect(res.ok).toBe(true);
    expect(await db.vehicle.count({ where: { storeId: store.id } })).toBe(0);
    expect(await db.storeCashEntry.count({ where: { storeId: store.id } })).toBe(0);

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

  it("profissional com fichas: pacientes, consultas, avaliações e relatórios saem todos, com o nome e o registro dela", async () => {
    const owner = await newUser("MERCHANT");
    const store = await newStore(owner.id);
    const stays = await newStore((await newUser("MERCHANT")).id);
    const customer = await newUser();
    const o = await newOrder(store.id, customer.id);
    await db.store.update({ where: { id: store.id }, data: { trade: "nutri", proName: "Fulana", councilId: "CRN-3 1", clientsTermsAt: new Date() } });
    for (const s of [store, stays]) {
      const id = `${s.id}-ficha`;
      await db.storeClient.create({ data: { id, storeId: s.id, name: "Paciente", data: "x" } });
      await db.clientRecord.create({ data: { id: `${id}-r`, storeId: s.id, clientId: id, kind: "NUTRI", day: "2026-12-30", data: "x" } });
      await db.storeVisit.create({ data: { storeId: s.id, clientId: id, slot: "2027-01-05|09:00", minutes: 60 } });
      await db.clientReport.create({ data: { id: `${id}-l`, storeId: s.id, clientId: id, data: "x" } });
      await db.clientIntake.create({ data: { id: `${id}-i`, storeId: s.id, clientId: id, data: "x", expiresAt: new Date(), doneAt: new Date() } });
    }
    await db.order.update({ where: { id: o.id }, data: { clientId: `${store.id}-ficha` } });

    expect((await eraseAccount(owner.id)).ok).toBe(true);
    const left = (storeId: string) => Promise.all([db.storeClient.count({ where: { storeId } }), db.clientRecord.count({ where: { storeId } }), db.storeVisit.count({ where: { storeId } }), db.clientReport.count({ where: { storeId } }), db.clientIntake.count({ where: { storeId } })]);
    expect(await left(store.id)).toEqual([0, 0, 0, 0, 0]);
    expect(await left(stays.id)).toEqual([1, 1, 1, 1, 1]);
    expect(await db.store.findUniqueOrThrow({ where: { id: store.id } })).toMatchObject({ proName: null, councilId: null });
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ clientId: null, userId: customer.id });
  });

  it("cliente: o pedido deixa de apontar para a ficha, e a ficha continua com a profissional", async () => {
    const store = await newStore((await newUser("MERCHANT")).id);
    const customer = await newUser();
    const o = await newOrder(store.id, customer.id);
    const id = `${store.id}-ficha`;
    await db.storeClient.create({ data: { id, storeId: store.id, name: "Paciente", data: "x" } });
    await db.order.update({ where: { id: o.id }, data: { clientId: id } });
    expect((await eraseAccount(customer.id)).ok).toBe(true);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).clientId).toBeNull();
    expect(await db.storeClient.count({ where: { id } })).toBe(1);
  });

  it("cliente: as fichas curtas dela saem das lojas em que pediu, com ou sem nono dígito; as de outra pessoa e de outra loja ficam", async () => {
    const store = await newStore((await newUser("MERCHANT")).id);
    const elsewhere = await newStore((await newUser("MERCHANT")).id);
    const customer = await newUser();
    const o = await newOrder(store.id, customer.id);
    await db.order.update({ where: { id: o.id }, data: { customerPhone: "18999990077" } });
    const card = async (storeId: string, phone: string, light = true) => (await db.storeClient.create({ data: { id: randomUUID(), storeId, name: "Caio Reis", phone, data: "x", light } })).id;
    const gone = [await card(store.id, "18999990077"), await card(store.id, "1899990077")];
    const kept = [await card(store.id, "18999990078"), await card(elsewhere.id, "18999990077"), await card(store.id, "18999990077", false)];
    expect((await eraseAccount(customer.id)).ok).toBe(true);
    expect(await db.storeClient.count({ where: { id: { in: gone } } })).toBe(0);
    expect(await db.storeClient.count({ where: { id: { in: kept } } })).toBe(3);
  });

  it("cliente: a ficha curta que trocou de número também sai, pelo número antigo", async () => {
    const store = await newStore((await newUser("MERCHANT")).id);
    const customer = await newUser();
    const o = await newOrder(store.id, customer.id);
    await db.order.update({ where: { id: o.id }, data: { customerPhone: "18999990077" } });
    expect(await editCustomer(store.id, o.id, "Caio Reis", "18999990079")).toMatchObject({ ok: true });
    expect((await eraseAccount(customer.id)).ok).toBe(true);
    expect(await db.storeClient.count({ where: { storeId: store.id } })).toBe(0);
  });

  it("cliente: as respostas de saúde que ainda esperavam a agenda dizer de quem eram saem; as da ficha certa ficam", async () => {
    const store = await newStore((await newUser("MERCHANT")).id);
    const customer = await newUser();
    const clientId = `${store.id}-ficha`;
    await db.storeClient.create({ data: { id: clientId, storeId: store.id, name: "Davi Reis", data: "x" } });
    const answer = async (over: object) => {
      const o = await newOrder(store.id, customer.id);
      const id = `${o.id}-${"a1".repeat(9)}`;
      const data = sealJson("intake", store.id, id, { birth: "1985-05-10", about: { medicines: "remedio-inventado" }, consent: { at: "", text: "" }, held: true, ...over });
      await db.clientIntake.create({ data: { id, storeId: store.id, clientId, data, expiresAt: new Date(), doneAt: new Date() } });
      return id;
    };
    await answer({ loose: true });
    const kept = await answer({});
    expect((await eraseAccount(customer.id)).ok).toBe(true);
    expect((await db.clientIntake.findMany({ where: { storeId: store.id } })).map((r) => r.id)).toEqual([kept]);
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

describe("motoboy da rede que apaga a conta", () => {
  const start = new Date(Date.now() + 3 * 86_400_000);
  async function booked() {
    const shop = await w.store();
    const rider = await w.rider({ cpfHash: cpfHash(CPF), cpfSealed: seal(CPF, "cpf") });
    await subscribe(shop.owner.id);
    await db.courierFile.create({ data: { profileId: rider.profile.id, kind: "PHOTO", type: "image/webp", size: 1, data: new Uint8Array([1]) } });
    const deal = await makeDeal(shop.store.id, rider.profile.id, start, { contractSealed: seal("texto", "contract") });
    return { ...shop, ...rider, deal, day: await makeDay(deal, start) };
  }
  async function gone(b: Awaited<ReturnType<typeof booked>>) {
    expect(await db.courierProfile.count({ where: { userId: b.user.id } })).toBe(0);
    expect(await db.courierFile.count({ where: { profileId: b.profile.id } })).toBe(0);
    expect((await db.courierDay.findUniqueOrThrow({ where: { id: b.day.id } })).cancelledAt).not.toBeNull();
    const deal = await db.courierDeal.findUniqueOrThrow({ where: { id: b.deal.id } });
    expect([deal.courierName, open(deal.contractSealed, "contract")]).toEqual(["Motoboy que saiu", "texto"]);
    // a loja fica sabendo que o dia caiu
    await vi.waitFor(() => expect(pushes.filter((p) => p.to === b.owner.id)).toHaveLength(1));
    expect(pushes.find((p) => p.to === b.owner.id)!.body).toContain("saiu da rede");
  }

  it("cliente: perfil, arquivos e CPF somem; o contrato continua abrindo para a loja", async () => {
    const b = await booked();
    expect(await eraseAccount(b.user.id)).toMatchObject({ ok: true, mode: "deleted" });
    await gone(b);
    expect(await db.courierBan.count({ where: { cpfHash: cpfHash(CPF) } })).toBe(0);
  });

  it("dono de loja, cuja conta só fica sem dados: o mesmo", async () => {
    const b = await booked();
    const own = await newStore(b.user.id);
    await db.courierStore.create({ data: { storeId: own.id, signerName: "João Pereira", signerCpfSealed: seal(CPF, "cpf"), termsVersion: "teste" } });
    await db.user.update({ where: { id: b.user.id }, data: { emailConfirmedAt: new Date() } });
    users.push(b.user.id);
    expect(await eraseAccount(b.user.id)).toMatchObject({ ok: true, mode: "anonymized" });
    await gone(b);
    expect((await db.user.findUniqueOrThrow({ where: { id: b.user.id } })).emailConfirmedAt).toBeNull();
    expect(await db.courierStore.count({ where: { storeId: own.id } })).toBe(0);
  });

  it("trava a equipe antes dos pedidos, na mesma ordem de quem entrega um pedido a ele: ninguém espera para sempre", async () => {
    const { store } = await w.store();
    const u = await newUser();
    const staff = await db.storeStaff.create({ data: { storeId: store.id, userId: u.id, role: "COURIER", name: "João", joinedAt: new Date() } });
    const order = await db.order.create({ data: { storeId: store.id, courierId: staff.id, status: "ACCEPTED", mode: "DELIVERY", customerName: `${TAG} cliente`, customerPhone: "18900000003", address: "Rua das Rosas, 1", subtotal: 1000, total: 1000, itemCount: 1, items: [], idemKey: `${TAG}-ordem` } });
    let erased: ReturnType<typeof eraseAccount> | undefined;
    await db.$transaction(
      async (tx) => {
        // como em assignCourier: primeiro a pessoa…
        await tx.$queryRaw`SELECT 1 FROM "StoreStaff" WHERE "id" = ${staff.id} FOR UPDATE`;
        erased = eraseAccount(u.id);
        const waiting = () => db.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%StoreStaff%'`;
        await vi.waitFor(async () => expect((await waiting())[0].n).toBeGreaterThan(0), { timeout: 5_000 });
        // …depois o pedido, que tem de estar livre
        await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${order.id} FOR UPDATE NOWAIT`;
      },
      { timeout: 15_000 },
    );
    expect(await erased).toMatchObject({ ok: true });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).courierId).toBeNull();
  });

  it("no meio de um caso grave: só o código do CPF fica", async () => {
    const b = await booked();
    await db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", profileId: b.profile.id, storeId: b.store.id, reason: "THEFT", autoPaused: true } });
    await eraseAccount(b.user.id);
    expect(await db.courierProfile.count({ where: { userId: b.user.id } })).toBe(0);
    expect(await db.courierBan.count({ where: { cpfHash: cpfHash(CPF) } })).toBe(1);
  });
});
