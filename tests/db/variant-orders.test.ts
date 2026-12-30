/** Pedido de roupa com quantidade por tamanho e cor: baixa a variação certa e devolve a mesma. Cria a própria loja e apaga tudo no fim. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";

const alerted: string[][] = [];
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: (ids: string[]) => void alerted.push(ids) }));
const { cancelOrderByStore, createAppOrder, deleteOrderByStore, readOrderItems } = await import("@/lib/orders");
const { loadVariants, setVariants } = await import("@/lib/variants-server");
const { getStoreMenu } = await import("@/lib/queries/store-page");

const TAG = `roupaped-${randomUUID().slice(0, 8)}`;
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const choice = (id: string, name: string, price = 0) => ({ id, name, price });
const size = { id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: [choice("p", "P"), choice("m", "M"), choice("g", "G", 500)] };
const color = { id: "cor", name: "Cor", min: 1, max: 1, axis: "color", choices: [choice("az", "Azul"), choice("pr", "Preto")] };
const v = (s: string, q: number, c = "") => ({ s, c, q });

let userId = "";
let client = "";
let store = "";
let phone = 18990100000;

beforeAll(async () => {
  const cat = await db.category.upsert({ where: { slug: "moda" }, update: {}, create: { slug: "moda", name: "Moda" }, select: { id: true } });
  const user = (n: string, role: "MERCHANT" | "CUSTOMER") => db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: "Teste", passwordHash: "x", role }, select: { id: true } });
  userId = (await user("dono", "MERCHANT")).id;
  client = (await user("cliente", "CUSTOMER")).id;
  store = (
    await db.store.create({
      data: { slug: TAG, ownerId: userId, categoryId: cat.id, name: "Boutique da Praça", status: "ACTIVE", address: "Rua A, 1", neighborhood: "Centro", openingHours: allDay, pickupAvailable: true },
      select: { id: true },
    })
  ).id;
});
beforeEach(() => void (alerted.length = 0));
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: store } });
  await db.storeEvent.deleteMany({ where: { storeId: store } });
  await db.store.deleteMany({ where: { ownerId: userId } });
  await db.user.deleteMany({ where: { id: { in: [userId, client] } } });
});

async function piece(grid: ReturnType<typeof v>[] | null, over: Record<string, unknown> = {}) {
  const p = await db.product.create({ data: { storeId: store, name: "Vestido floral", price: 9900, options: [size] as never, ...over }, select: { id: true } });
  if (grid) await db.$transaction((tx) => setVariants(tx, p.id, grid));
  return p.id;
}
type Line = [id: string, options: string[], qty?: number, note?: string];
const place = (lines: Line[], over: Record<string, unknown> = {}, user: string | null = client) =>
  createAppOrder(
    {
      idemKey: randomUUID(),
      storeId: store,
      lines: lines.map(([productId, options, qty = 1, note = ""]) => ({ productId, qty, note, options })),
      mode: "PICKUP",
      coupon: null,
      customer: { name: TAG, phone: String(phone++), address: "", reference: "" },
      payment: "PIX",
      changeFor: null,
      ...over,
    } as Parameters<typeof createAppOrder>[0],
    user,
  );
const grid = async (id: string) => Object.fromEntries(((await loadVariants([id])).get(id) ?? []).map((x) => [x.s + (x.c && `/${x.c}`), x.q]));
const row = (id: string) => db.product.findUniqueOrThrow({ where: { id }, select: { stock: true, available: true } });
const saved = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id }, select: { items: true } })).items as Record<string, unknown>[];

describe("pedido", () => {
  it("baixa só o tamanho escolhido, refaz a soma e guarda a variação no pedido (sem mostrar na leitura)", async () => {
    const id = await piece([v("p", 1), v("m", 2), v("g", 1)]);
    const o = await place([[id, ["m"]]]);
    expect(await grid(id)).toEqual({ p: 1, m: 1, g: 1 });
    expect(await row(id)).toEqual({ stock: 3, available: true });
    const items = await saved(o.id);
    expect(items[0]).toMatchObject({ stocked: true, variant: { s: "m", c: "" } });
    expect(readOrderItems(items)[0]).not.toHaveProperty("variant");
    // "M" sozinho não diz o que é na comanda, no aviso e na página do pedido
    expect(readOrderItems(items)[0].options.map((x) => x.name)).toEqual(["Tamanho M"]);
  });

  it("tamanho e cor, mais uma peça comum e uma sem controle, no mesmo pedido", async () => {
    const dress = await piece([v("p", 1, "az"), v("m", 1, "az"), v("m", 1, "pr")], { options: [size, color] });
    const belt = await piece(null, { name: "Cinto", options: [], stock: 4 });
    const old = await piece(null, { name: "Blusa" });
    const o = await place([[dress, ["m", "pr"]], [belt, [], 2], [old, ["p"]], [dress, ["m", "az"], 1, "para presente"]]);
    expect(await grid(dress)).toMatchObject({ "p/az": 1, "m/az": 0, "m/pr": 0 });
    expect((await row(dress)).stock).toBe(1);
    expect((await row(belt)).stock).toBe(2);
    expect((await row(old)).stock).toBeNull();
    expect((await saved(o.id)).map((i) => i.stocked)).toEqual([true, true, false, true]);
    await cancelOrderByStore(store, o.id, "teste");
    expect(await grid(dress)).toMatchObject({ "p/az": 1, "m/az": 1, "m/pr": 1 });
    expect([(await row(dress)).stock, (await row(belt)).stock, (await row(old)).stock]).toEqual([3, 4, null]);
  });

  it("tamanho que já tinha acabado: diz qual, de que peça e o que fazer, e não baixa nada", async () => {
    const id = await piece([v("p", 3), v("m", 0)]);
    const belt = await piece(null, { name: "Cinto", options: [], stock: 4 });
    await expect(place([[belt, []], [id, ["m"]]])).rejects.toThrow("O tamanho M de Vestido floral acabou de sair. Escolha outro ou tire da sacola.");
    expect((await row(belt)).stock).toBe(4);
  });

  it("mais do que há daquele tamanho, somando as linhas: diz quantas restam", async () => {
    const id = await piece([v("p", 5), v("m", 1)]);
    await expect(place([[id, ["m"]], [id, ["m"], 1, "para presente"]])).rejects.toThrow(/Só resta 1 unidade de Vestido floral \(M\)/);
    expect(await grid(id)).toMatchObject({ p: 5, m: 1 });
  });

  it("duas pessoas pedindo o último M ao mesmo tempo: uma leva, a outra lê o que houve", async () => {
    for (let i = 0; i < 4; i++) {
      const id = await piece([v("p", 1), v("m", 1)]);
      const res = await Promise.allSettled([place([[id, ["m"]]]), place([[id, ["m"]]], {}, null), place([[id, ["m"]]], {}, null)]);
      expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      for (const r of res) if (r.status === "rejected") expect(String(r.reason.message)).toBe("O tamanho M de Vestido floral acabou de sair. Escolha outro ou tire da sacola.");
      expect(await grid(id)).toMatchObject({ p: 1, m: 0 });
      expect((await row(id)).stock).toBe(1);
    }
  });

  it("vendeu a última: sai de venda e o próximo pedido é recusado", async () => {
    const id = await piece([v("m", 1)]);
    const o = await place([[id, ["m"]]]);
    expect(await row(id)).toEqual({ stock: 0, available: false });
    await expect(place([[id, ["m"]]])).rejects.toThrow("Vestido floral acabou de sair. Tire da sacola.");
    await cancelOrderByStore(store, o.id, "teste");
    expect(await row(id)).toEqual({ stock: 1, available: true });
    expect(alerted.flat()).toContain(id);
  });

  it("reenvio do mesmo pedido não baixa de novo", async () => {
    const id = await piece([v("m", 2)]);
    const again = { idemKey: randomUUID(), customer: { name: TAG, phone: "18990109999", address: "", reference: "" } };
    const [a, b] = [await place([[id, ["m"]]], again), await place([[id, ["m"]]], again)];
    expect(b.id).toBe(a.id);
    expect((await row(id)).stock).toBe(1);
  });

  it("agendado, com cupom e compre e leve: cada linha baixa a sua, com o preço do tamanho", async () => {
    const id = await piece([v("p", 1), v("m", 2), v("g", 1)]);
    const coupon = await db.coupon.create({ data: { storeId: store, code: `VT${TAG.slice(-6)}`.toUpperCase(), title: "Teste", discountType: "FIXED", discountValue: 1000, oncePerCustomer: false }, select: { id: true, code: true } });
    const a = await place([[id, ["m"]], [id, ["g"]]], { coupon: coupon.code, preferredSlot: `${slotDay(new Date(), 1)}|10:00` });
    expect(a.total).toBe(9900 + 10400 - 1000);
    expect(await grid(id)).toEqual({ p: 1, m: 1, g: 0 });
    await cancelOrderByStore(store, a.id, "teste");
    await db.coupon.delete({ where: { id: coupon.id } });
    const deal = await db.storeDeal.create({ data: { storeId: store, title: "Leve 2, pague 1", discountType: "BUY", discountValue: 0, productIds: [id], getKind: "FREE", days: [0, 1, 2, 3, 4, 5, 6], minQty: 1, getQty: 1 }, select: { id: true } });
    const b = await place([[id, ["p"]], [id, ["m"]]]);
    expect(b.total).toBe(9900);
    expect(await grid(id)).toEqual({ p: 0, m: 1, g: 1 });
    await db.storeDeal.delete({ where: { id: deal.id } });
    await cancelOrderByStore(store, b.id, "teste");
    expect(await grid(id)).toEqual({ p: 1, m: 2, g: 1 });
  });

  it("prêmio da fidelidade é a peça: vale no tamanho escolhido, baixa ele, e cancelar devolve os dois", async () => {
    const id = await piece([v("p", 1), v("m", 1)]);
    await db.store.update({ where: { id: store }, data: { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: id } });
    await db.loyaltyCard.create({ data: { storeId: store, userId: client, rewards: 1 } });
    const rewards = async () => (await db.loyaltyCard.findFirstOrThrow({ where: { storeId: store, userId: client } })).rewards;
    const o = await place([[id, ["m"]]], { useReward: true });
    expect(o.total).toBe(0);
    expect([await grid(id), await rewards()]).toEqual([{ p: 1, m: 0, g: 0 }, 0]);
    await cancelOrderByStore(store, o.id, "teste");
    expect([await grid(id), await rewards()]).toEqual([{ p: 1, m: 1, g: 0 }, 1]);
    await db.store.update({ where: { id: store }, data: { loyaltyEnabled: false, loyaltyRewardProductId: null } });
  });

  it("combo com peça que tem tamanhos não vende (não há tamanho escolhido)", async () => {
    const id = await piece([v("m", 5)]);
    const belt = await piece(null, { name: "Cinto", options: [] });
    const combo = await piece(null, { name: "Look", options: [], comboItems: [{ productId: id, qty: 1 }, { productId: belt, qty: 1 }] });
    await expect(place([[combo, ["c0u0-m"]]])).rejects.toThrow(/Nenhum item do pedido está disponível/);
    expect((await row(id)).stock).toBe(5);
  });
});

describe("cancelar e apagar", () => {
  it("apagar o pedido devolve a variação; o já cancelado não devolve de novo", async () => {
    const id = await piece([v("p", 1), v("m", 1)]);
    const a = await place([[id, ["p"]]]);
    await deleteOrderByStore(store, a.id);
    expect(await grid(id)).toMatchObject({ p: 1, m: 1 });
    const b = await place([[id, ["m"]]]);
    await cancelOrderByStore(store, b.id, "teste");
    await deleteOrderByStore(store, b.id);
    expect(await grid(id)).toMatchObject({ p: 1, m: 1 });
  });
  it("a loja apagou o tamanho no meio: nada volta em outro lugar e a soma segue certa", async () => {
    const id = await piece([v("p", 1), v("m", 2)]);
    const o = await place([[id, ["m"]]]);
    await db.product.update({ where: { id }, data: { options: [{ ...size, choices: size.choices.slice(0, 1) }] as never } });
    await db.$transaction((tx) => setVariants(tx, id, "keep"));
    await cancelOrderByStore(store, o.id, "teste");
    expect(await grid(id)).toEqual({ p: 1 });
    expect((await row(id)).stock).toBe(1);
  });
  it("passou a controlar por tamanho depois do pedido: volta no tamanho pedido", async () => {
    const id = await piece(null, { stock: 3 });
    const o = await place([[id, ["m"]]]);
    await db.$transaction((tx) => setVariants(tx, id, [v("p", 1), v("m", 1)]));
    await cancelOrderByStore(store, o.id, "teste");
    expect(await grid(id)).toMatchObject({ p: 1, m: 2 });
    expect((await row(id)).stock).toBe(3);
  });
  it("deixou de controlar por tamanho: volta no estoque da peça", async () => {
    const id = await piece([v("p", 1), v("m", 2)]);
    const o = await place([[id, ["m"]]]);
    await db.$transaction((tx) => setVariants(tx, id, null));
    await cancelOrderByStore(store, o.id, "teste");
    expect((await row(id)).stock).toBe(3);
  });
  it("cancelar enquanto outro pedido entra: a conta fecha", async () => {
    const [a, b] = [await piece([v("m", 3)]), await piece([v("m", 3)])];
    const first = await Promise.all([place([[a, ["m"]], [b, ["m"]]]), place([[b, ["m"]], [a, ["m"]]])]);
    await Promise.all([cancelOrderByStore(store, first[0].id, "teste"), place([[b, ["m"]], [a, ["m"]]]), cancelOrderByStore(store, first[1].id, "teste")]);
    for (const id of [a, b]) expect([(await grid(id)).m, (await row(id)).stock]).toEqual([2, 2]);
  });
});

it("a página da loja recebe as quantidades de cada peça", async () => {
  const id = await piece([v("p", 1), v("m", 2)]);
  const old = await piece(null);
  const menu = await getStoreMenu(store);
  expect(menu.find((p) => p.id === id)!.variants).toEqual(expect.arrayContaining([v("p", 1), v("m", 2), v("g", 0)]));
  expect(menu.find((p) => p.id === old)!.variants).toEqual([]);
});
