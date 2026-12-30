/** Ajudante das peças: o que o banco sabe de cada peça, e o automático de baixar o preço das paradas. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; body: string }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
  }
  return { default: { sendNotification: async (sub: { endpoint: string }, body: string) => void sent.push({ endpoint: sub.endpoint, body }), generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
vi.mock("@/lib/public-cache", async (original) => ({ ...(await original<typeof import("@/lib/public-cache")>()), revalidatePath: () => {} }));
let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
let breakCuts = false;
vi.mock("@/lib/piece-agent/moves-server", async (original) => {
  const real = await original<typeof import("@/lib/piece-agent/moves-server")>();
  return { ...real, applyCuts: async (...a: Parameters<typeof real.applyCuts>) => (breakCuts ? Promise.reject(new Error("caiu")) : real.applyCuts(...a)) };
});

const { saveAuto, undoAuto } = await import("@/app/painel/produtos/auto-actions");
const { parseAgent } = await import("@/lib/piece-agent/auto");
const { runPieceAuto } = await import("@/lib/piece-agent/auto-server");
const { loadFacts } = await import("@/lib/piece-agent/facts-server");
const { nextSteps } = await import("@/lib/piece-agent/next");
const { dealtPieces } = await import("@/lib/piece-agent/deals");
const { setVariants } = await import("@/lib/variants-server");

const TAG = `pecasauto-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2026-12-30T11:37:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000 - 60_000);
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const users: string[] = [];
const cat: Record<string, string> = {};
let storeId = "";

async function makeStore(slug = "moda", more: Record<string, unknown> = {}) {
  const owner = await db.user.create({ data: { email: `${TAG}-${users.length}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  users.push(owner.id);
  const store = await db.store.create({ data: { slug: `${TAG}-${users.length}`, ownerId: owner.id, categoryId: cat[slug], name: "Loja de teste", offersServices: false, ...more }, select: { id: true } });
  await db.pushSubscription.create({ data: { userId: owner.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-${users.length}`, p256dh: "k", auth: "a" } });
  return store;
}
const use = async (id: string) => void (me = { store: (await db.store.findUniqueOrThrow({ where: { id }, include: { category: true } })) as unknown as Record<string, unknown> });

const choice = (id: string) => ({ id, name: id.toUpperCase(), price: 0 });
const SIZE = { id: "eixo_tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: ["p", "m", "g"].map(choice) };
const COLOR = { id: "eixo_cor", name: "Cor", min: 1, max: 1, axis: "color", choices: ["az", "vm"].map(choice) };
async function piece(name: string, age: number, more: Record<string, unknown> = {}, store = storeId) {
  return (await db.product.create({ data: { storeId: store, name, price: 10_000, stock: 5, section: "Vestidos", createdAt: ago(age), ...more }, select: { id: true } })).id;
}
const move = (productId: string, days: number, more: Record<string, unknown> = {}) => db.pieceMove.create({ data: { storeId, productId, qty: 1, kind: "COUNTER", createdAt: ago(days), ...more } });
async function order(productId: string, days: number, { qty = 1, picked = [], status = "COMPLETED" }: { qty?: number; picked?: string[]; status?: "COMPLETED" | "CANCELLED" } = {}) {
  await db.order.create({
    data: {
      storeId, channel: "APP", status, items: [], itemCount: qty, subtotal: 0, total: 0, createdAt: ago(days),
      lines: { create: [{ productId, name: "x", qty, unitPrice: 0, options: picked.map((id) => ({ id, group: "g", name: id, price: 0 })) }] },
    },
  });
}
const deal = (more: Record<string, unknown> = {}) => db.storeDeal.create({ data: { storeId, title: "Promoção", days: [0, 1, 2, 3, 4, 5, 6], discountType: "PERCENT", discountValue: 30, ...more } });
const agentOf = async (id = storeId) => parseAgent((await db.store.findUniqueOrThrow({ where: { id }, select: { pieceAgent: true } })).pieceAgent);
const setAgent = (pieceAgent: object, id = storeId) => db.store.update({ where: { id }, data: { pieceAgent } });
const promoOf = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id } })).promoPrice;
const run = (now = NOW, ids = [storeId], budgetMs?: number) => runPieceAuto({ now, storeIds: ids, budgetMs });

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  for (const slug of ["moda", "restaurantes"]) cat[slug] = (await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug }, select: { id: true } })).id;
  storeId = (await makeStore()).id;
});
beforeEach(async () => {
  breakCuts = false;
  sent.length = 0;
  await db.order.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await db.storeDeal.deleteMany({ where: { storeId } });
  await setAgent({});
  await use(storeId);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.order.deleteMany({ where: { store: { ownerId: { in: users } } } });
  await db.store.deleteMany({ where: { ownerId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("o que o banco sabe de cada peça", () => {
  it("junta balcão e pedidos, por tamanho; cancelado não conta", async () => {
    const id = await piece("Vestido", 100, { options: [SIZE, COLOR], stock: null });
    await db.$transaction((tx) => setVariants(tx, id, [{ s: "p", c: "az", q: 2 }, { s: "p", c: "vm", q: 1 }]));
    await move(id, 2, { sizeId: "m", colorId: "az", qty: 2 });
    await order(id, 20, { qty: 2, picked: ["m", "vm"] });
    await order(id, 1, { qty: 9, picked: ["p", "az"], status: "CANCELLED" });
    await order(id, 40, { qty: 5, picked: ["g", "az"] });
    await move(id, 8, { sizeId: "p", colorId: "az", kind: "RESTOCK", qty: 3 });
    await db.stockAlert.createMany({ data: ["a", "b"].map((x) => ({ productId: id, endpoint: `${TAG}-${x}`, p256dh: "k", auth: "a" })) });
    const [f] = await loadFacts({ id: storeId }, NOW);
    expect(f).toMatchObject({ id, name: "Vestido", section: "Vestidos", available: true, stock: 3, age: 100, lastSold: 2, sold30: 4, sold14: 2, waiting: 2, restocked: 8, plain: true });
    expect(f.sizes).toEqual([{ id: "m", name: "M", sold: 4, left: 0 }, { id: "p", name: "P", sold: 0, left: 3 }, { id: "g", name: "G", sold: 0, left: 0 }]);
  });
  it("a última venda antiga também é achada, no balcão e no app", async () => {
    const [a, b, c] = [await piece("A", 400), await piece("B", 400), await piece("C", 400)];
    await move(a, 200);
    await move(a, 300);
    await order(b, 150);
    const by = new Map((await loadFacts({ id: storeId }, NOW)).map((f) => [f.id, f]));
    expect([a, b, c].map((id) => by.get(id)!.lastSold)).toEqual([200, 150, null]);
    expect(by.get(a)).toMatchObject({ sold30: 0, sold14: 0, sizes: [], restocked: null });
  });
  it("o relógio da peça parada recomeça com o que chegou, o que voltou à venda e a contagem que baixou; nada disso é venda", async () => {
    const made: string[] = [];
    for (const [i, kind] of ["RESTOCK", "BACK", "ADJUST"].entries()) {
      const id = await piece(kind, 300);
      await move(id, 200);
      await move(id, 90, { kind: "RESTOCK" });
      await move(id, i + 3, { kind });
      made.push(id);
    }
    const by = new Map((await loadFacts({ id: storeId }, NOW)).map((f) => [f.id, f]));
    expect(made.map((id) => [by.get(id)!.restocked, by.get(id)!.lastSold, by.get(id)!.sold30])).toEqual([[3, 200, 0], [4, 200, 0], [5, 200, 0]]);
  });
  it("sabe desde quando a loja registra vendas, no balcão ou no app; cancelado e reposição não contam", async () => {
    const [a, b] = [await piece("A", 300), await piece("B", 300)];
    const first = async () => (await loadFacts({ id: storeId }, NOW)).map((f) => f.firstSale);
    await move(a, 120, { kind: "RESTOCK" });
    await order(a, 110, { status: "CANCELLED" });
    expect(await first()).toEqual([null, null]);
    await move(b, 20);
    expect(await first()).toEqual([20, 20]);
    // vende no balcão há 20 dias: o que saiu lá antes disso não ficou registrado, e o pedido antigo não prova que a peça parou
    await order(a, 70);
    expect(await first()).toEqual([20, 20]);
    // a peça que saiu foi apagada: o pedido dela ainda conta
    await db.product.delete({ where: { id: a } });
    expect(await first()).toEqual([20]);
    await db.pieceMove.deleteMany({ where: { storeId } });
    expect(await first()).toEqual([70]);
  });
  it("diz se a peça conta quantidade e se está numa promoção do dia", async () => {
    const top = await piece("Boné", 50, { section: "Bonés" });
    await piece("Encomenda", 50, { leadTimeDays: 7, stock: null });
    await piece("Combo", 50, { comboItems: [{ productId: top, qty: 2 }], stock: null });
    await deal({ sections: ["Bonés"] });
    const by = Object.fromEntries((await loadFacts({ id: storeId }, NOW)).map((f) => [f.name, [f.countsStock, f.dealt]]));
    expect(by).toEqual({ Boné: [true, true], Encomenda: [false, false], Combo: [false, false] });
  });
  it("preço por escolha, a partir de, orçamento, combo e R$ 1 não baixam com um toque", async () => {
    const top = await piece("Boné", 50);
    const paid = { ...SIZE, choices: [choice("p"), { ...choice("m"), price: 500 }] };
    for (const [name, more] of Object.entries({ paid: { options: [paid] }, from: { priceType: "FROM" }, quote: { priceType: "QUOTE", price: 0 }, combo: { comboItems: [{ productId: top, qty: 2 }] }, one: { price: 100 } })) await piece(name, 50, more);
    expect((await loadFacts({ id: storeId }, NOW)).filter((f) => f.plain).map((f) => f.name)).toEqual(["Boné"]);
  });
  it("a peça que saiu dentro de um combo também saiu", async () => {
    const cap = await piece("Boné", 90);
    const combo = await piece("Kit", 90, { comboItems: [{ productId: cap, qty: 2 }] });
    await order(combo, 3, { qty: 2 });
    expect((await loadFacts({ id: storeId }, NOW)).find((f) => f.id === cap)).toMatchObject({ sold30: 4, sold14: 4, lastSold: 3 });
  });
  it("nunca traz peça de outra loja", async () => {
    const other = await makeStore();
    await piece("De outra", 50, {}, other.id);
    expect(await loadFacts({ id: storeId }, NOW)).toEqual([]);
  });
  it("500 peças: as mesmas poucas consultas, e rápido", async () => {
    await db.product.createMany({ data: Array.from({ length: 500 }, (_, i) => ({ storeId, name: `Peça ${i}`, price: 5000, stock: 2, options: [SIZE, COLOR], createdAt: ago(60) })) });
    const ids = (await db.product.findMany({ where: { storeId }, select: { id: true } })).map((p) => p.id);
    await db.productVariant.createMany({ data: ids.flatMap((productId) => ["p", "m", "g"].flatMap((sizeId) => ["az", "vm"].map((colorId) => ({ productId, sizeId, colorId, qty: 1 })))) });
    await db.pieceMove.createMany({ data: ids.flatMap((productId) => [1, 20, 70].map((d) => ({ storeId, productId, sizeId: "m", colorId: "az", qty: 1, kind: "COUNTER", createdAt: ago(d) }))) });
    await loadFacts({ id: storeId }, NOW);
    const t = performance.now();
    const facts = await loadFacts({ id: storeId }, NOW);
    const ms = performance.now() - t;
    expect(facts).toHaveLength(500);
    expect(facts[0].sizes[0]).toEqual({ id: "m", name: "M", sold: 2, left: 2 });
    // folga para máquina lenta: com uma consulta por peça passaria muito disto
    expect(ms).toBeLessThan(1500);
  });
});

describe("automático", () => {
  const ON = { auto: { on: true, pct: 20, since: ago(10).toISOString() } };
  /** uma que vende (a loja registra venda há tempo) e duas paradas */
  async function shop() {
    const live = await piece("Que vende", 90);
    await move(live, 60);
    await move(live, 1);
    return { live, a: await piece("Parada A", 90), b: await piece("Parada B", 60) };
  }

  it("desligado, não faz nada", async () => {
    const { a } = await shop();
    expect(await run()).toMatchObject({ stores: 0, pieces: 0 });
    expect(await promoOf(a)).toBeNull();
  });
  it("baixa as paradas, guarda o que fez, avisa o dono e não repete na mesma semana", async () => {
    const { live, a, b } = await shop();
    const onSale = await piece("Já em promoção", 90, { promoPrice: 9000 });
    await setAgent(ON);
    const [one, two] = await Promise.all([run(), run()]);
    expect(one.pieces + two.pieces).toBe(2);
    const [pa, pb] = [await promoOf(a), await promoOf(b)];
    expect(pa).toBeLessThan(8500);
    expect([await promoOf(live), await promoOf(onSale)]).toEqual([null, 9000]);
    expect((await agentOf()).last).toEqual({ at: NOW.toISOString(), items: [{ id: a, promo: pa }, { id: b, promo: pb }] });
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0].body)).toMatchObject({ title: "Baixei o preço de 2 peças paradas", url: "/painel/produtos" });
    const [card] = nextSteps({ facts: await loadFacts({ id: storeId }, NOW), uncounted: 0, agent: await agentOf(), full: false, now: NOW });
    expect(card).toMatchObject({ key: "auto", title: "Baixei o preço de 2 peças paradas" });
    await piece("Parada C", 80);
    expect(await run(later(3))).toMatchObject({ stores: 0 });
    expect(await run(later(7))).toMatchObject({ stores: 1, pieces: 1 });
  });
  it("loja que registra vendas há pouco: não baixa nada, nem com 1 venda nem com nenhuma", async () => {
    const a = await piece("Antiga", 200);
    await setAgent(ON);
    expect(await run()).toMatchObject({ stores: 1, pieces: 0 });
    await move(await piece("Outra", 200), 1);
    expect(await run(later(7))).toMatchObject({ stores: 1, pieces: 0 });
    expect(await promoOf(a)).toBeNull();
  });
  it("não mexe na que está na promoção do dia, na reposta, na que voltou à venda nem na contada de novo", async () => {
    const { a, b } = await shop();
    const others = [await piece("Reposta", 200), await piece("Voltou", 200), await piece("Contada", 200)];
    for (const [i, kind] of ["RESTOCK", "BACK", "ADJUST"].entries()) await move(others[i], 1, { kind });
    await deal({ productIds: [a] });
    await setAgent(ON);
    expect(await run()).toMatchObject({ pieces: 1 });
    expect(await promoOf(b)).not.toBeNull();
    for (const id of [a, ...others]) expect(await promoOf(id)).toBeNull();
  });
  it("ligou hoje: a primeira vez é daqui a uma semana, sem as desmarcadas", async () => {
    const { a, b } = await shop();
    expect(await saveAuto(true, 20, [a])).toEqual({ ok: true });
    const from = Date.now();
    // a loja de teste vive em NOW; o botão grava a hora de verdade
    const agent = await agentOf();
    expect(Math.abs(Date.parse(agent.auto.since!) - from)).toBeLessThan(60_000);
    await setAgent({ ...agent, auto: { ...agent.auto, since: NOW.toISOString() } });
    expect(await run(later(1))).toMatchObject({ stores: 0 });
    expect(await run(later(7))).toMatchObject({ pieces: 1 });
    expect([await promoOf(a), await promoOf(b)]).toEqual([null, expect.any(Number)]);
  });
  it("sem parada nenhuma, marca a semana e não avisa", async () => {
    await piece("Nova", 3);
    await setAgent(ON);
    expect(await run()).toMatchObject({ stores: 1, pieces: 0, failed: 0 });
    expect((await agentOf()).last).toEqual({ at: NOW.toISOString(), items: [] });
    expect(sent).toEqual([]);
  });
  it("o dono tirou o desconto na própria peça: ele não põe de novo", async () => {
    const { a, b } = await shop();
    await setAgent(ON);
    await run();
    await db.product.update({ where: { id: a }, data: { promoPrice: null } });
    for (const d of [7, 14, 21]) await run(later(d));
    expect(await promoOf(a)).toBeNull();
    expect(await promoOf(b)).not.toBeNull();
  });
  it("deu erro: a marca volta, amanhã tenta de novo, e as outras lojas seguem", async () => {
    const { a } = await shop();
    await setAgent(ON);
    breakCuts = true;
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await run()).toMatchObject({ stores: 0, failed: 1 });
    expect(await agentOf()).toEqual({ ...ON, last: null, kept: [] });
    breakCuts = false;
    expect(await run(later(1))).toMatchObject({ pieces: 2 });
    expect(await promoOf(a)).not.toBeNull();
  });
  it("só loja de roupa ativa; a de teste também; sem tempo, fica para amanhã", async () => {
    const [food, paused, gone, test] = [await makeStore("restaurantes"), await makeStore("moda", { status: "PENDING" }), await makeStore("moda", { deletedAt: NOW }), await makeStore("moda", { isTest: true })];
    const all = [food, paused, gone, test].map((s) => s.id);
    for (const id of all) {
      await move(await piece("Parada", 90, {}, id), 60, { storeId: id });
      await setAgent(ON, id);
    }
    expect(await run(NOW, all, 0)).toEqual({ stores: 0, pieces: 0, failed: 0, remaining: 1 });
    expect(await run(NOW, all)).toMatchObject({ stores: 1, pieces: 1 });
    expect((await agentOf(test.id)).last?.items).toHaveLength(1);
    expect((await agentOf(food.id)).last).toBeNull();
  });
});

describe("ligar, desligar e desfazer", () => {
  it("liga com o desconto escolhido sem apagar o resto, e desliga", async () => {
    await setAgent({ last: { at: "2026-12-20T11:37:00.000Z", items: [{ id: "x", promo: 5 }] }, kept: ["k"] });
    expect(await saveAuto(true, 30)).toEqual({ ok: true });
    const since = (await agentOf()).auto.since;
    expect(await agentOf()).toEqual({ auto: { on: true, pct: 30, since: expect.any(String) }, last: { at: "2026-12-20T11:37:00.000Z", items: [{ id: "x", promo: 5 }] }, kept: ["k"] });
    // trocar o desconto não recomeça a semana
    expect(await saveAuto(true, 10)).toEqual({ ok: true });
    expect((await agentOf()).auto).toEqual({ on: true, pct: 10, since });
    expect(await saveAuto(false, 30)).toEqual({ ok: true });
    expect((await agentOf()).auto).toEqual({ on: false, pct: 30 });
  });
  it("as desmarcadas na folha ficam fora do automático; só as que são da loja", async () => {
    const [a, b] = [await piece("A", 90), await piece("B", 90)];
    const other = await piece("De outra", 90, {}, (await makeStore()).id);
    await setAgent({ kept: ["k"] });
    expect(await saveAuto(true, 20, [a, other, "nada", 3, null, a] as never)).toEqual({ ok: true });
    expect((await agentOf()).kept).toEqual(["k", a]);
    expect(await saveAuto(true, 20, [b])).toEqual({ ok: true });
    expect((await agentOf()).kept).toEqual(["k", a, b]);
    for (const bad of ["x", 3, null, {}]) expect(await saveAuto(true, 20, bad as never)).toEqual({ ok: true });
    expect((await agentOf()).kept).toEqual(["k", a, b]);
  });
  it("desconto inventado e loja de outro ramo não passam", async () => {
    expect(await saveAuto(true, 90 as never)).toMatchObject({ ok: false });
    expect(await saveAuto("sim" as never, 10)).toMatchObject({ ok: false });
    const food = await makeStore("restaurantes");
    await use(food.id);
    expect(await saveAuto(true, 10)).toMatchObject({ ok: false });
    expect(await undoAuto()).toMatchObject({ ok: false });
    expect((await agentOf(food.id)).auto.on).toBe(false);
  });
  it("escritas ao mesmo tempo não se perdem", async () => {
    const live = await piece("Que vende", 90);
    await move(live, 60);
    await move(live, 1);
    const a = await piece("Parada", 90);
    await setAgent({ auto: { on: true, pct: 10, since: ago(10).toISOString() } });
    await Promise.all([run(), saveAuto(true, 30), saveAuto(true, 30)]);
    const now = await agentOf();
    expect(now.auto).toMatchObject({ on: true, pct: 30 });
    expect(now.last?.items.map((i) => i.id)).toEqual([a]);
  });
  it("desfazer tira só o que ainda é dele, guarda as peças e o cartão some", async () => {
    const live = await piece("Que vende", 90);
    await move(live, 60);
    await move(live, 1);
    const [a, b] = [await piece("Parada A", 90), await piece("Parada B", 80)];
    await setAgent({ auto: { on: true, pct: 20, since: ago(10).toISOString() } });
    await run();
    await db.product.update({ where: { id: b }, data: { promoPrice: 5000 } });
    expect(await undoAuto()).toEqual({ ok: true, done: [{ id: a }], failed: [], undo: null });
    expect([await promoOf(a), await promoOf(b)]).toEqual([null, 5000]);
    const agent = await agentOf();
    expect(agent.auto.on).toBe(true);
    expect(agent.last?.items).toEqual([]);
    expect([...agent.kept].sort()).toEqual([a, b].sort());
    // nem o cartão do automático, nem o convite para baixar de novo o que ele acabou de desfazer
    expect(nextSteps({ facts: await loadFacts({ id: storeId }, NOW), uncounted: 0, agent, full: true, now: NOW })).toEqual([]);
    expect(await run(later(8))).toMatchObject({ pieces: 0 });
    // tocar de novo não faz mais nada
    expect(await undoAuto()).toMatchObject({ ok: true, done: [] });
  });
});

describe("peças que estão numa promoção do dia", () => {
  const VEST = { id: "v1", section: "Vestidos" };
  const hits = async (more: Record<string, unknown>, p = VEST) => {
    await db.storeDeal.deleteMany({ where: { storeId } });
    await deal(more);
    return (await dealtPieces(storeId, NOW))(p);
  };
  it("por peça, por seção ou a loja toda", async () => {
    expect((await dealtPieces(storeId, NOW))(VEST)).toBe(false);
    expect(await hits({ productIds: ["v1"] })).toBe(true);
    expect(await hits({ productIds: ["v2"] })).toBe(false);
    expect(await hits({ sections: ["vestidos "] })).toBe(true);
    expect(await hits({ sections: ["Saias"] })).toBe(false);
    expect(await hits({})).toBe(true);
  });
  it("a de outro dia da semana e a que ainda vai começar contam; pausada, terminada e sem desconto não", async () => {
    expect(await hits({ days: [6] })).toBe(true);
    expect(await hits({ days: [], startDay: "2027-02-01", endDay: "2027-02-03" })).toBe(true);
    expect(await hits({ days: [], startDay: "2026-12-30", endDay: "2026-12-30" })).toBe(true);
    expect(await hits({ days: [], startDay: "2026-12-20", endDay: "2026-12-29" })).toBe(false);
    expect(await hits({ active: false })).toBe(false);
    expect(await hits({ discountValue: 0 })).toBe(false);
  });
  it("compre e leve: a que sai com vantagem também conta. Entrega grátis não mexe no preço da peça", async () => {
    const buy = { discountType: "BUY", getKind: "PERCENT", discountValue: 50, sections: ["Saias"], getSections: ["Vestidos"] };
    expect(await hits(buy)).toBe(true);
    expect(await hits(buy, { id: "b1", section: "Bolsas" })).toBe(false);
    expect(await hits({ discountType: "DELIVERY", discountValue: 0 })).toBe(false);
  });
  it("na loja toda só para quem paga ou retira de um jeito: não prende todas as peças para sempre", async () => {
    expect(await hits({ payWith: ["PIX"] })).toBe(false);
    expect(await hits({ receive: "PICKUP" })).toBe(false);
    expect(await hits({ payWith: ["PIX"], sections: ["Vestidos"] })).toBe(true);
  });
  it("a de outra loja não conta", async () => {
    const other = await makeStore();
    await deal({ storeId: other.id });
    expect((await dealtPieces(storeId, NOW))(VEST)).toBe(false);
    expect((await dealtPieces(other.id, NOW))(VEST)).toBe(true);
  });
});

it("o cron chama depois do resumo, com o tempo que sobrou, e um erro dele não derruba o resumo", async () => {
  const src = await (await import("node:fs/promises")).readFile("src/app/api/cron/resumo-do-dia/route.ts", "utf8");
  expect(src.indexOf("sendDailySummaries({")).toBeLessThan(src.indexOf("runPieceAuto({"));
  expect(src).toMatch(/runPieceAuto\(\{ budgetMs: left\(\) \}\)\.catch/);
});
