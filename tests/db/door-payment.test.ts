/** O cliente muda a forma de pagamento na entrega: quem pode, quando, o que fica gravado, quem lê e as corridas. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { HOUR, type Shop } from "./courier-day-kit";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
const pushes: { to: string; title: string; body: string; url?: string }[] = [];
const jobs: Promise<unknown>[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getCurrentUser: async () => me }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ to: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});

const staff = await import("@/lib/staff");
const { changeDoorPayment } = await import("@/lib/door-payment");
const { changeDoorPaymentAction } = await import("@/app/motoboy/pay-actions");
const orders = await import("@/lib/orders");
const { subscribe } = await import("./courier-ops-kit");

const w = courierWorld(`porta-${randomUUID().slice(0, 8)}`);
const KEY = "loja@exemplo.invalid";
let shop: Shop;
let joao: TestUser, ze: TestUser, client: TestUser;
let joaoId = "", zeId = "";
const setStore = (data: { payments?: string; pixKey?: string | null }) => db.store.update({ where: { id: shop.store.id }, data });
async function join(u: TestUser) {
  const { id, token } = await staff.inviteStaff(shop.store.id, u.name, "COURIER");
  await staff.acceptInvite(token, u.id);
  return id;
}
let number = 0;
/** entrega a caminho, com o João, a pagar em dinheiro */
const order = (more: Record<string, unknown> = {}) =>
  db.order.create({
    data: {
      storeId: shop.store.id, userId: client.id, number: ++number, status: "READY", acceptedAt: new Date(), readyAt: new Date(), channel: "APP", mode: "DELIVERY", customerName: "Fulana Teste", customerPhone: "18900000003",
      address: "Rua das Acácias, 20", items: [], itemCount: 1, total: 5_000, subtotal: 5_000, deliveryCharged: 0, payment: "CASH", changeFor: 10_000, courierId: joaoId, ...more,
    },
  });
const row = (id: string) => db.order.findUniqueOrThrow({ where: { id } });
const change = (id: string, to: "PIX" | "CARD" | "CASH", changeFor: number | null = null, u = joao) => changeDoorPayment(u.id, id, to, changeFor);
const pays = async (id: string) => (await staff.courierDeliveries(joaoId, shop.store.id)).open.find((d) => d.id === id)?.pays;
const track = async (id: string) => orders.trackingSnapshot((await orders.getTrackedOrder(id, null, client.id))!);

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  shop = await w.store();
  joao = await w.user("João Pereira");
  ze = await w.user("José Lima");
  client = await w.user("Fulana Teste");
  joaoId = await join(joao);
  zeId = await join(ze);
  await db.storeStaff.update({ where: { id: joaoId }, data: { name: "João da moto" } });
  await subscribe(shop.owner.id);
});
beforeEach(async () => {
  await setStore({ payments: "PIX,CARD,CASH", pixKey: KEY });
  pushes.length = 0;
});
afterAll(async () => {
  await w.clean();
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe("a troca", () => {
  it("dinheiro para Pix: chave da loja, sem marcar pago nem mudar o total; loja e cliente leem a mudança", async () => {
    const o = await order();
    expect(await change(o.id, "PIX")).toEqual({ changed: true });
    const now = await row(o.id);
    expect(now).toMatchObject({ payment: "PIX", changeFor: null, pixKey: KEY, paidAt: null, pixClaimedAt: null, total: 5_000, status: "READY", payFrom: "CASH", payChangedById: joaoId });
    expect(now.updatedAt.getTime()).toBeGreaterThan(o.updatedAt.getTime());
    const at = now.payChangedAt!.toISOString();
    const board = await orders.getBoardOrder(shop.store.id, o.id);
    expect(board).toMatchObject({ payment: "PIX", payChange: { from: "CASH", by: "João da moto", at }, pix: { state: "PAY", payload: null } });
    const seen = await track(o.id);
    expect(seen).toMatchObject({ payment: "PIX", changeFor: null, payChange: { from: "CASH", at }, pix: { state: "PAY", payload: expect.stringContaining(KEY), amount: 5_000 } });
    // o cliente não recebe quem mudou, em lugar nenhum
    const all = JSON.stringify([seen, await orders.getTrackedOrder(o.id, null, client.id)]);
    expect(all).not.toContain("João");
    expect(all).not.toContain(joaoId);
  });

  it("de Pix para outra forma: o código some; a segunda troca guarda a forma logo antes", async () => {
    const o = await order({ payment: "PIX", changeFor: null, pixKey: KEY });
    await change(o.id, "CASH", 6_000);
    expect(await row(o.id)).toMatchObject({ payment: "CASH", changeFor: 6_000, pixKey: null, payFrom: "PIX" });
    expect(await track(o.id)).toMatchObject({ payment: "CASH", changeFor: 6_000, pix: null });
    expect((await orders.getBoardOrder(shop.store.id, o.id))!.pix).toBeNull();
    await change(o.id, "CARD");
    expect(await row(o.id)).toMatchObject({ payment: "CARD", changeFor: null, payFrom: "CASH" });
  });

  it("loja sem chave Pix: muda para Pix, sem código na tela", async () => {
    await setStore({ pixKey: null });
    const o = await order();
    await change(o.id, "PIX");
    expect(await row(o.id)).toMatchObject({ payment: "PIX", pixKey: null });
    expect((await track(o.id)).pix).toBeNull();
  });

  it("repetir igual não é erro nem refaz a marca; mudar só o troco não é troca de forma", async () => {
    const o = await order();
    expect(await change(o.id, "CASH", 10_000)).toEqual({ changed: false });
    expect((await row(o.id)).updatedAt).toEqual(o.updatedAt);
    expect(await change(o.id, "CASH", 20_000)).toEqual({ changed: false });
    expect(await row(o.id)).toMatchObject({ changeFor: 20_000, payFrom: null, payChangedAt: null });
    expect((await row(o.id)).updatedAt.getTime()).toBeGreaterThan(o.updatedAt.getTime());
    await change(o.id, "PIX");
    const first = await row(o.id);
    expect(await change(o.id, "PIX")).toEqual({ changed: false });
    expect(await row(o.id)).toEqual(first);
  });

  it("só o que a loja aceita hoje, e troco que cubra o total", async () => {
    const o = await order();
    await expect(change(o.id, "CASH", 4_999)).rejects.toThrow("O troco precisa ser");
    await setStore({ payments: "PIX,CASH" });
    await expect(change(o.id, "CARD")).rejects.toThrow("Esta loja aceita Pix ou dinheiro");
    expect(await pays(o.id)).toEqual(["PIX", "CASH"]);
    // sem informar, valem as três
    await setStore({ payments: "" });
    expect(await pays(o.id)).toEqual(["PIX", "CARD", "CASH"]);
    await setStore({ payments: "CARD" });
    const card = await order({ payment: "CARD", changeFor: null });
    expect(await pays(card.id)).toBeNull();
    expect(await row(o.id)).toMatchObject({ payment: "CASH", changeFor: 10_000, payFrom: null });
  });

  it("não muda depois do Pix avisado ou confirmado, antes de sair, sem forma ou sem valor; e a tela não oferece", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ payment: "PIX", pixKey: KEY, pixClaimedAt: new Date() }, "O cliente já avisou que pagou. Fale com a loja."],
      [{ payment: "PIX", pixKey: KEY, paidAt: new Date() }, "A loja já confirmou o pagamento"],
      [{ status: "ACCEPTED", readyAt: null }, "depois de sair para a entrega"],
      [{ payment: null, changeFor: null }, "combinado com a loja"],
      [{ total: 0, changeFor: null }, "não tem valor a cobrar"],
    ];
    for (const [more, message] of cases) {
      const o = await order(more);
      await expect(change(o.id, "CARD"), message).rejects.toThrow(message);
      expect(await pays(o.id)).toBeNull();
      expect(await row(o.id)).toEqual(o);
    }
  });

  it("só quem está com o pedido agora", async () => {
    const o = await order();
    for (const u of [ze, client, shop.owner]) await expect(change(o.id, "PIX", null, u)).rejects.toThrow("não está mais com você");
    for (const more of [{ status: "COMPLETED", completedAt: new Date() }, { status: "CANCELLED" }, { mode: "PICKUP" }, { courierId: null }, { courierId: zeId }]) await expect(change((await order(more)).id, "PIX")).rejects.toThrow("não está mais com você");
    // o acesso acabou há mais tempo que a folga
    const old = await w.user("Pedro Alves");
    const oldId = await join(old);
    const p = await order({ courierId: oldId });
    await db.storeStaff.update({ where: { id: oldId }, data: { endsAt: new Date(Date.now() - 13 * HOUR) } });
    await expect(change(p.id, "PIX", null, old)).rejects.toThrow("não está mais com você");
    expect(await row(o.id)).toEqual(o);
  });

  it("quem mudou saiu do pedido ou da equipe: a loja continua lendo o nome que deu", async () => {
    const o = await order();
    await change(o.id, "PIX");
    await staff.assignCourier(shop.store.id, o.id, zeId);
    expect((await orders.getBoardOrder(shop.store.id, o.id))!.payChange).toMatchObject({ by: "João da moto" });
    await db.order.update({ where: { id: o.id }, data: { payChangedById: "sumiu" } });
    expect((await orders.getBoardOrder(shop.store.id, o.id))!.payChange).toMatchObject({ by: "o entregador" });
  });
});

it("o aparelho do cliente reenvia o pedido depois da troca: é o mesmo pedido, sem dizer que a sacola mudou", async () => {
  const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
  const { id: storeId } = await setStore({});
  await db.store.update({ where: { id: storeId }, data: { openingHours: allDay, acceptingOrders: true, deliveryAvailable: true, deliveryFee: 0, orderSeq: 5_000 } });
  const { id: productId } = await db.product.create({ data: { storeId, name: "Lanche", description: "", price: 5_000, section: "Lanches" } });
  const input = {
    idemKey: randomUUID(), storeId, lines: [{ productId, qty: 1, note: "" }], mode: "DELIVERY", coupon: null, customer: { name: "Fulana Teste", phone: "18991300000", address: "Rua B, 20, Centro", reference: "" }, payment: "CASH", changeFor: 10_000,
  } as Parameters<typeof orders.createAppOrder>[0];
  const o = await orders.createAppOrder(input, null);
  await db.order.update({ where: { id: o.id }, data: { status: "READY", courierId: joaoId } });
  await change(o.id, "PIX");
  const again = await orders.createAppOrder(input, null);
  expect(again).toMatchObject({ id: o.id, resent: true });
  expect(again).not.toHaveProperty("changed");
  // sem a marca da troca, a forma diferente continua acusada
  await db.order.update({ where: { id: o.id }, data: { payChangedAt: null } });
  expect(await orders.createAppOrder(input, null)).toMatchObject({ id: o.id, changed: true });
});

describe("ação e aviso à loja", () => {
  const act = async (raw: unknown) => {
    const r = await changeDoorPaymentAction(raw);
    await Promise.all(jobs.splice(0));
    return r;
  };
  it("avisa uma vez, sem dado do cliente", async () => {
    me = joao;
    const o = await order({ number: 69 });
    expect(await act({ orderId: o.id, to: "PIX" })).toMatchObject({ ok: true });
    expect(await act({ orderId: o.id, to: "PIX" })).toMatchObject({ ok: true });
    expect(pushes).toEqual([expect.objectContaining({ to: shop.owner.id, title: "Pagamento mudou", body: "#0069: de dinheiro para Pix. Confira se caiu." })]);
    expect(await act({ orderId: o.id, to: "CASH", changeFor: 5_000 })).toMatchObject({ ok: true });
    expect(pushes[1].body).toBe("#0069: de Pix para dinheiro.");
    expect(JSON.stringify(pushes)).not.toMatch(/Fulana|18900000003|Acácias/);
  });
  it("sem conta, dado torto ou pedido de outro: recusa com frase, sem gravar nem avisar", async () => {
    const o = await order();
    me = null;
    expect(await act({ orderId: o.id, to: "PIX" })).toMatchObject({ ok: false, message: expect.stringContaining("Entre de novo") });
    me = joao;
    for (const raw of [null, {}, { orderId: { not: "" }, to: "PIX" }, { orderId: "a\0bbbbbbbb", to: "PIX" }, { orderId: o.id, to: "BOLETO" }, { orderId: o.id, to: "CASH", changeFor: "100" }, { orderId: o.id, to: "CASH", changeFor: 1e12 }]) expect((await act(raw)).ok).toBe(false);
    me = ze;
    expect(await act({ orderId: o.id, to: "PIX" })).toEqual({ ok: false, message: "Esta entrega não está mais com você." });
    expect(await row(o.id)).toEqual(o);
    expect(pushes).toEqual([]);
  });
});

describe("Pix que nasceu na porta fica no quadro para conferir", () => {
  const onBoard = async (id: string) => (await orders.getOrderBoard(shop.store.id)).some((x) => x.id === id);
  const ago = (h: number) => new Date(Date.now() - h * HOUR);
  it("entregue há 13 h: fica até a loja confirmar, por 7 dias; sem chave ou em outra forma, sai como sempre", async () => {
    const base = { status: "COMPLETED", completedAt: ago(13), payment: "PIX", changeFor: null, pixKey: KEY, payFrom: "CASH", payChangedAt: ago(13), payChangedById: joaoId };
    const o = await order(base);
    expect(await onBoard(o.id)).toBe(true);
    await orders.setOrderPixPaid(shop.store.id, o.id, true);
    await db.order.update({ where: { id: o.id }, data: { paidAt: ago(12.5) } });
    expect(await onBoard(o.id)).toBe(false);
    for (const more of [{ pixKey: null }, { payChangedAt: ago(8 * 24), completedAt: ago(8 * 24) }, { payment: "CARD", pixKey: null }, { payFrom: null, payChangedAt: null }]) expect(await onBoard((await order({ ...base, ...more })).id), JSON.stringify(more)).toBe(false);
  });
});

/**
 * Corridas. A trava do pedido fica na mão do teste; as duas ações entram na fila do banco na ordem pedida e só andam
 * quando ele solta: as duas ordens são exercitadas de verdade, sem depender de sorte.
 */
async function race<A, B>(id: string, first: () => Promise<A>, second: () => Promise<B>) {
  let out!: Promise<[PromiseSettledResult<A>, PromiseSettledResult<B>]>;
  const waiting = async (n: number) => {
    await vi.waitFor(async () => {
      const [r] = await db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(r.n).toBeGreaterThanOrEqual(n);
    }, { timeout: 5_000, interval: 20 });
  };
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${id} FOR UPDATE`;
    const a = first();
    a.catch(() => undefined);
    await waiting(1);
    const b = second();
    b.catch(() => undefined);
    await waiting(2);
    out = Promise.allSettled([a, b]);
  }, { timeout: 15_000 });
  return out;
}

describe("corridas", () => {
  const s = () => shop.store.id;
  it("mudar x concluir", async () => {
    const a = await order();
    expect((await race(a.id, () => change(a.id, "PIX"), () => orders.advanceOrder(s(), a.id, "READY"))).map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await row(a.id)).toMatchObject({ status: "COMPLETED", payment: "PIX", payFrom: "CASH", paidAt: null });
    const b = await order();
    expect((await race(b.id, () => orders.advanceOrder(s(), b.id, "READY"), () => change(b.id, "PIX"))).map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(await row(b.id)).toMatchObject({ status: "COMPLETED", payment: "CASH", payFrom: null });
  });
  it("mudar x cancelar", async () => {
    const a = await order();
    expect((await race(a.id, () => change(a.id, "PIX"), () => orders.cancelOrderByStore(s(), a.id, "Teste"))).map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await row(a.id)).toMatchObject({ status: "CANCELLED", payment: "PIX" });
    const b = await order();
    expect((await race(b.id, () => orders.cancelOrderByStore(s(), b.id, "Teste"), () => change(b.id, "PIX"))).map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(await row(b.id)).toMatchObject({ status: "CANCELLED", payment: "CASH", payFrom: null });
  });
  it("mudar x a loja confirmar o Pix: nunca fica pago em dinheiro", async () => {
    const pix = { payment: "PIX", changeFor: null, pixKey: KEY };
    const a = await order(pix);
    const [, late] = await race(a.id, () => change(a.id, "CASH"), () => orders.setOrderPixPaid(s(), a.id, true));
    expect(late).toMatchObject({ status: "rejected", reason: { message: "O cliente mudou a forma de pagamento. A lista foi atualizada." } });
    expect(await row(a.id)).toMatchObject({ payment: "CASH", paidAt: null });
    const b = await order(pix);
    const [, no] = await race(b.id, () => orders.setOrderPixPaid(s(), b.id, true), () => change(b.id, "CASH"));
    expect(no).toMatchObject({ status: "rejected", reason: { message: expect.stringContaining("já confirmou") } });
    expect(await row(b.id)).toMatchObject({ payment: "PIX", pixKey: KEY, paidAt: expect.any(Date), payFrom: null });
  });
  it('mudar x "Já paguei"', async () => {
    const pix = { payment: "PIX", changeFor: null, pixKey: KEY };
    const claim = (id: string, seen?: number) => orders.claimOrderPix(id, null, client.id, seen);
    for (const seen of [undefined, 5_000]) {
      const a = await order(pix);
      const [, late] = await race(a.id, () => change(a.id, "CARD"), () => claim(a.id, seen));
      expect(late).toMatchObject({ status: "rejected", reason: { message: "A forma de pagamento mudou. Confira antes de avisar que pagou." } });
      expect(await row(a.id)).toMatchObject({ payment: "CARD", pixClaimedAt: null });
    }
    const b = await order(pix);
    const [ok, no] = await race(b.id, () => claim(b.id, 5_000), () => change(b.id, "CARD"));
    expect(ok).toMatchObject({ status: "fulfilled", value: { first: true } });
    expect(no).toMatchObject({ status: "rejected", reason: { message: "O cliente já avisou que pagou. Fale com a loja." } });
    expect(await row(b.id)).toMatchObject({ payment: "PIX", pixClaimedAt: expect.any(Date) });
  });
  it("mudar x trocar de entregador", async () => {
    const a = await order();
    expect((await race(a.id, () => change(a.id, "PIX"), () => staff.assignCourier(s(), a.id, zeId))).map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await row(a.id)).toMatchObject({ payment: "PIX", courierId: zeId, payChangedById: joaoId });
    const b = await order();
    expect((await race(b.id, () => staff.assignCourier(s(), b.id, zeId), () => change(b.id, "PIX"))).map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(await row(b.id)).toMatchObject({ payment: "CASH", courierId: zeId, payFrom: null });
  });
  it("dois toques juntos: uma troca só", async () => {
    const o = await order();
    const r = await race(o.id, () => change(o.id, "PIX"), () => change(o.id, "PIX"));
    expect(r).toEqual([{ status: "fulfilled", value: { changed: true } }, { status: "fulfilled", value: { changed: false } }]);
  });
});

describe("promoção que só vale numa forma de pagamento", () => {
  const deal = (payWith: string[]) =>
    db.storeDeal.create({ data: { storeId: shop.store.id, title: "No Pix", days: [1], sections: [], minQty: 1, discountType: "PERCENT", discountValue: 20, payWith }, select: { id: true } }).then((d) => d.id);
  const withDeal = async (payWith: string[], more: object = {}) => order({ payment: "PIX", changeFor: null, pixKey: KEY, discount: 1_000, total: 4_000, dealId: await deal(payWith), dealTitle: "No Pix", ...more });
  it("a forma de fora é recusada, nada muda, e o entregador nem vê a opção", async () => {
    const o = await withDeal(["PIX"]);
    expect(await pays(o.id)).toBeNull();
    for (const to of ["CARD", "CASH"] as const) await expect(change(o.id, to)).rejects.toThrow("O desconto deste pedido só vale no Pix. Fale com a loja.");
    expect(await row(o.id)).toMatchObject({ payment: "PIX", total: 4_000, discount: 1_000, payFrom: null, pixKey: KEY });
  });
  it("o entregador lê por que não troca; sem forma de fora, ou com o Pix já avisado, não lê nada", async () => {
    const note = async (id: string) => (await staff.courierDeliveries(joaoId, shop.store.id)).open.find((d) => d.id === id)?.paysNote;
    expect(await note((await withDeal(["PIX"])).id)).toBe("O desconto deste pedido só vale no Pix. Fale com a loja.");
    expect(await note((await withDeal(["PIX", "CASH"])).id)).toContain("só vale no Pix ou dinheiro");
    expect(await note((await withDeal([])).id)).toBeNull();
    expect(await note((await withDeal(["PIX"], { pixClaimedAt: new Date() })).id)).toBeNull();
    await setStore({ payments: "PIX" });
    expect(await note((await withDeal(["PIX"])).id)).toBeNull();
  });
  it("duas formas: troca entre elas; a promoção não vai para a tela do entregador", async () => {
    const o = await withDeal(["PIX", "CASH"]);
    expect(await pays(o.id)).toEqual(["PIX", "CASH"]);
    await expect(change(o.id, "CARD")).rejects.toThrow("só vale no Pix ou dinheiro");
    expect(await change(o.id, "CASH")).toEqual({ changed: true });
    expect((await staff.courierDeliveries(joaoId, shop.store.id)).open.find((d) => d.id === o.id)).not.toHaveProperty("deal");
  });
  it("sem condição, ou apagada depois do pedido: como sempre", async () => {
    const free = await withDeal([]);
    expect(await pays(free.id)).toEqual(["PIX", "CARD", "CASH"]);
    const gone = await withDeal(["PIX"]);
    await db.storeDeal.deleteMany({ where: { storeId: shop.store.id } });
    expect(await change(gone.id, "CARD")).toEqual({ changed: true });
  });
  it("a loja mudou a condição depois: a forma de agora continua, com o troco", async () => {
    const o = await withDeal(["PIX"], { payment: "CASH" });
    expect(await pays(o.id)).toEqual(["PIX", "CASH"]);
    expect(await change(o.id, "CASH", 5_000)).toEqual({ changed: false });
    expect(await row(o.id)).toMatchObject({ payment: "CASH", changeFor: 5_000 });
  });
});
