/**
 * Vitrines de produto e de loja: as fotos do Início são da cidade, combo que não dá para comprar não aparece,
 * garagem não entra em "Retirada" e o bairro público só vem de loja no ar.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";
import { applyStoreFilters, getActiveCoupons, getAllStoreCards, getDailyDeals, getPhotoTiles, getStorePage } from "@/lib/queries/public";
import { getSearchIndex, search } from "@/lib/search";
import { neighborhoodsFor, withOwnNeighborhood } from "@/lib/neighborhoods";
import { getCityNeighborhoods } from "@/lib/settings";
import { findCityByName } from "@/lib/cities";
import { DEFAULT_CITY } from "@/lib/served-cities";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const TAG = `tiles-${randomUUID().slice(0, 8)}`;
const WORD = "xiriribomba";
let ownerId = "";
let categoryId = "";
const made: string[] = [];

const makeStore = async (name: string, data: Record<string, unknown> = {}) => {
  const slug = `${TAG}-${name}`;
  const s = await db.store.create({
    data: { slug, ownerId, categoryId, name: `Loja ${name} ${TAG}`, city: DEFAULT_CITY.name, state: DEFAULT_CITY.uf, status: "ACTIVE", ...data } as Parameters<typeof db.store.create>[0]["data"],
    select: { id: true, slug: true },
  });
  made.push(s.id);
  return s;
};
const makeProduct = (storeId: string, data: Record<string, unknown>) =>
  db.product
    .create({ data: { storeId, description: "", section: "Lanches", price: 1000, ...data } as Parameters<typeof db.product.create>[0]["data"], select: { id: true } })
    .then((p) => p.id);
const order = (storeId: string, refId: string, times: number) =>
  db.storeEvent.createMany({ data: Array.from({ length: times }, () => ({ storeId, type: "PRODUCT_ORDER", refId })) });

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  categoryId = (await db.category.findFirstOrThrow({ where: { slug: { in: ["lanches", "lanchonetes", "restaurantes", "pizzarias"] } }, select: { id: true } })).id;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await db.store.deleteMany({ where: { id: { in: made.splice(0) } } });
  clearPublicCache();
});
afterAll(async () => {
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

const photo = () => ({ imageUrl: `/api/uploads/${randomUUID()}.webp` });

describe("vitrine por foto do Início", () => {
  it("sabe quais fotos são arte com texto; foto ainda não lida conta como limpa", async () => {
    const s = await makeStore("artes");
    const [art, clean, fresh] = [photo(), photo(), photo()];
    for (const [i, p] of [art, clean, fresh].entries()) await makeProduct(s.id, { name: `Bolo ${i}`, ...p });
    await db.photoLook.createMany({ data: [{ url: art.imageUrl, flyer: true }, { url: clean.imageUrl, flyer: false }] });
    const own = (await getPhotoTiles(DEFAULT_CITY)).filter((p) => p.store.id === s.id);
    expect(own.map((p) => [p.flyer, p.seen])).toEqual([[true, true], [false, true], [false, false]]);
    await db.photoLook.deleteMany({ where: { url: { in: [art.imageUrl, clean.imageUrl] } } });
  });
  it("traz os pedidos da cidade; a loja de outra cidade não toma as vagas", async () => {
    const big = await makeStore("grande", { city: "Três Lagoas", state: "MS" });
    const here = await makeStore("daqui");
    for (let i = 0; i < 60; i++) await order(big.id, await makeProduct(big.id, { name: `Item ${i}`, ...photo() }), 12);
    for (let i = 0; i < 210; i++) await order(here.id, `${TAG}-apagado-${i}`, 11);
    const mine = await makeProduct(here.id, { name: "Pastel daqui", ...photo() });
    await order(here.id, mine, 9);
    const tiles = await getPhotoTiles(DEFAULT_CITY);
    expect(tiles.find((i) => i.id === mine)?.orders).toBe(9);
    expect(tiles.some((i) => i.store.id === big.id)).toBe(false);
  }, 60_000);

  it("só produto à venda, com foto, de loja no ar e que não pede receita", async () => {
    const here = await makeStore("daqui");
    const ok = await makeProduct(here.id, { name: "Pastel", ...photo() });
    await makeProduct(here.id, { name: "Sem foto" });
    await makeProduct(here.id, { name: "Esgotado", available: false, ...photo() });
    await makeProduct(here.id, { name: "Antibiótico", requiresPrescription: true, ...photo() });
    const off = await makeStore("fora", { status: "SUSPENDED" });
    const test = await makeStore("teste", { isTest: true });
    for (const s of [off, test]) await makeProduct(s.id, { name: "Pastel", ...photo() });
    const ids = new Set([here.id, off.id, test.id]);
    expect((await getPhotoTiles(DEFAULT_CITY)).filter((p) => ids.has(p.store.id)).map((p) => p.id)).toEqual([ok]);
  });
});

describe("preço zero com tamanho obrigatório pago", () => {
  it("vitrine e busca mostram o tamanho mais barato, e não de graça nem em oferta", async () => {
    const s = await makeStore("tamanhos");
    const options = [{ id: "tam", name: "Tamanho", min: 1, max: 1, choices: [{ id: "g", name: "G", price: 2500 }, { id: "p", name: "P", price: 1500 }] }];
    const id = await makeProduct(s.id, { name: `Copo ${WORD}`, price: 0, options, ...photo() });
    const promo = await makeProduct(s.id, { name: "Copo em oferta", price: 3000, promoPrice: 0, options, ...photo() });
    const shown = { price: 1500, promoPrice: null, priceType: "FROM" };
    clearPublicCache();
    const tiles = await getPhotoTiles(DEFAULT_CITY);
    expect(tiles.find((t) => t.id === id)).toMatchObject({ ...shown, offPct: 0 });
    expect(tiles.find((t) => t.id === promo)).toMatchObject(shown);
    expect((await getDailyDeals(500)).some((d) => d.id === promo)).toBe(false);
    await getSearchIndex(DEFAULT_CITY);
    const r = await search(WORD);
    expect([...r.products, ...r.stores.flatMap((x) => x.matchedProducts)].find((p) => p.id === id)).toMatchObject(shown);
  });
});

describe("produto com horário de venda", () => {
  it("fora do horário avisa quando é vendido; encomenda e serviço não têm essa regra", async () => {
    // só o dia da semana de depois de amanhã: agora está sempre fora
    const saleHours = { days: [(new Date().getDay() + 2) % 7], from: "11:00", to: "14:00" };
    const s = await makeStore("almoco");
    const off = await makeProduct(s.id, { name: "Marmita", saleHours, ...photo() });
    const always = await makeProduct(s.id, { name: "Pastel", ...photo() });
    const byOrder = await makeProduct(s.id, { name: "Bolo", saleHours, leadTimeDays: 2, ...photo() });
    const tiles = new Map((await getPhotoTiles(DEFAULT_CITY)).map((p) => [p.id, p.off]));
    expect(tiles.get(off)).toContain("das 11:00 às 14:00");
    expect(tiles.get(always)).toBeNull();
    expect(tiles.get(byOrder)).toBeNull();
  });
});

describe("combo que não dá para comprar", () => {
  const setup = async (part: Record<string, unknown> = {}, storeData: Record<string, unknown> = {}) => {
    const s = await makeStore("combo", storeData);
    const burger = await makeProduct(s.id, { name: "X-Burguer", price: 2000 });
    const soda = await makeProduct(s.id, { name: "Coca", price: 600, ...part });
    const combo = await makeProduct(s.id, {
      name: `Combo ${WORD}`, price: 2600, promoPrice: 100, featured: true, sortOrder: -1000, ...photo(), comboItems: [{ productId: burger, qty: 1 }, { productId: soda, qty: 2 }],
    });
    clearPublicCache();
    return { ...s, combo, soda };
  };
  const seen = async (s: { slug: string; combo: string }) => {
    clearPublicCache();
    await getSearchIndex(DEFAULT_CITY);
    const r = await search(WORD);
    return {
      deals: (await getDailyDeals(500)).some((d) => d.id === s.combo),
      photos: (await getPhotoTiles(DEFAULT_CITY)).some((d) => d.id === s.combo),
      search: [...r.products, ...r.stores.flatMap((x) => x.matchedProducts)].some((p) => p.id === s.combo),
      page: (await getStorePage(s.slug))!.products.some((p) => p.id === s.combo),
    };
  };
  const on = { deals: true, photos: true, search: true, page: true };
  const off = { deals: false, photos: false, search: false, page: false };

  it("aparece com os itens à venda e some quando falta um", async () => {
    const s = await setup({ stock: 2 });
    expect(await seen(s)).toEqual(on);
    // sobrou 1 e o combo leva 2
    await db.product.update({ where: { id: s.soda }, data: { stock: 1 } });
    expect(await seen(s)).toEqual(off);
    await db.product.update({ where: { id: s.soda }, data: { stock: 0, available: false } });
    expect(await seen(s)).toEqual(off);
    // voltou o estoque: o combo volta sozinho
    await db.product.update({ where: { id: s.soda }, data: { stock: 9, available: true } });
    expect(await seen(s)).toEqual(on);
  });

  it("some também do ranking de pedidos e quando o item foi apagado", async () => {
    const s = await setup();
    await order(s.id, s.combo, 30);
    expect((await getPhotoTiles(DEFAULT_CITY)).find((i) => i.id === s.combo)?.orders).toBe(30);
    await db.product.delete({ where: { id: s.soda } });
    expect(await seen(s)).toEqual(off);
  });

  it("em loja de serviço a lista de itens não vale, igual à página e ao pedido", async () => {
    const s = await setup({ available: false }, { offersServices: true });
    expect(await seen(s)).toEqual(on);
  });
});

describe("retirada", () => {
  it("garagem sem produto à venda fica fora; com produto vale a chave da loja", async () => {
    const garage = await makeStore("garagem", { sellsVehicles: true, pickupAvailable: true });
    const mixed = await makeStore("mista", { sellsVehicles: true, pickupAvailable: true });
    await makeProduct(garage.id, { name: "Pneu", available: false });
    await makeProduct(mixed.id, { name: "Óleo" });
    clearPublicCache();
    const ids = applyStoreFilters(await getAllStoreCards(), { pickup: true }).map((s) => s.id);
    expect(ids).not.toContain(garage.id);
    expect(ids).toContain(mixed.id);
  });
});

describe("cupons", () => {
  it("trazem a segunda categoria da loja", async () => {
    const extra = await db.category.findFirstOrThrow({ where: { active: true, id: { not: categoryId } }, select: { id: true, slug: true } });
    const s = await makeStore("cupom", { extraCategoryId: extra.id });
    await makeProduct(s.id, { name: "Item da sacola" });
    await db.coupon.create({ data: { storeId: s.id, code: "TILES5", title: "5%", discountType: "PERCENT", discountValue: 5, active: true } });
    const c = (await getActiveCoupons(500)).find((x) => x.store.id === s.id);
    expect(c?.store.extraCategorySlug).toBe(extra.slug);
  });
});

describe("bairros da cidade", () => {
  it("só entram os de lojas no ar; o dono em análise continua vendo o dele", async () => {
    // sem consulta de verdade ao ViaCEP
    vi.stubGlobal("fetch", async () => new Response("[]", { status: 200 }));
    const hood = (n: string) => `Bairro ${n} ${TAG}`;
    const tupa = { city: "Tupã", state: "SP" };
    await makeStore("no-ar", { ...tupa, neighborhood: hood("Bom") });
    await makeStore("recusada", { ...tupa, status: "REJECTED", neighborhood: hood("Recusado") });
    await makeStore("analise", { ...tupa, status: "PENDING", neighborhood: hood("Pendente") });
    await makeStore("suspensa", { ...tupa, status: "SUSPENDED", neighborhood: hood("Suspenso") });
    await makeStore("teste", { ...tupa, isTest: true, neighborhood: hood("Teste") });
    const { neighborhoods } = await neighborhoodsFor(findCityByName("Tupã", "SP")!);
    expect(neighborhoods.filter((n) => n.includes(TAG))).toEqual([hood("Bom")]);
    expect(withOwnNeighborhood(neighborhoods, hood("Pendente"))).toContain(hood("Pendente"));
  });

  it("loja de teste da cidade do app também não entra", async () => {
    await makeStore("teste-aqui", { isTest: true, neighborhood: `Bairro Teste ${TAG}` });
    expect((await getCityNeighborhoods()).some((n) => n.includes(TAG))).toBe(false);
  });

  it("o bairro do dono não repete quando já está na lista (sem ligar para acento) nem entra vazio", () => {
    expect(withOwnNeighborhood(["Centro", "Vila São José"], "vila sao jose")).toEqual(["Centro", "Vila São José"]);
    expect(withOwnNeighborhood(["Centro"], "  ")).toEqual(["Centro"]);
    expect(withOwnNeighborhood(["Centro", "Vila Nova"], "Jardim")).toEqual(["Centro", "Jardim", "Vila Nova"]);
  });
});

describe("como a loja cobra, nas vitrines e na busca", () => {
  const kg = { unit: "kg", min: 1000, step: 500, weigh: true };
  const packs = [{ id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "m", name: "Meio cento", price: 0 }, { id: "c", name: "Cento", price: 5500 }] }];
  const flavors = (name: string) => [
    { id: "s", name, role: "flavor", min: 1, max: 1, choices: [{ id: "a", name: "Tradicional", price: 0, per: true }, { id: "b", name: "Zumbalelê", price: 3000, per: true }] },
  ];

  it("a foto do Início traz a unidade, a faixa e a quantidade; o sob orçamento não traz o valor de referência", async () => {
    const here = await makeStore("cobra");
    const bolo = await makeProduct(here.id, { name: "Bolo", price: 6000, measure: kg, options: flavors("Sabor"), ...photo() });
    const cento = await makeProduct(here.id, { name: "Coxinha", price: 7500, options: packs, ...photo() });
    const mesa = await makeProduct(here.id, { name: "Mesa", price: 400, priceType: "QUOTE", ...photo() });
    const tiles = new Map((await getPhotoTiles(DEFAULT_CITY)).map((t) => [t.id, t]));
    expect(tiles.get(bolo)).toMatchObject({ price: 6000, max: 9000, unit: "kg", priceType: "FIXED" });
    expect(tiles.get(cento)).toMatchObject({ price: 7500, pack: "o meio cento", priceType: "FROM" });
    expect(tiles.get(mesa)).toMatchObject({ price: 0, promoPrice: null, priceType: "QUOTE" });
  });

  it("a busca acha pelo sabor de dentro do item e pela quantidade, com o preço certo", async () => {
    const here = await makeStore("cobra", { neighborhood: "Vila Teste" });
    const bolo = await makeProduct(here.id, { name: `Bolo ${WORD}`, price: 6000, measure: kg, options: flavors("Sabor") });
    const cento = await makeProduct(here.id, { name: `Coxinha ${WORD}`, price: 7500, options: packs });
    const blusa = await makeProduct(here.id, { name: `Blusa ${WORD}`, price: 5000, options: flavors("Tamanho") });
    const mesa = await makeProduct(here.id, { name: `Mesa ${WORD}`, price: 400, promoPrice: 300, priceType: "QUOTE" });
    clearPublicCache();
    await getSearchIndex(DEFAULT_CITY);
    const hits = async (q: string) => (await search(q, { city: DEFAULT_CITY })).products;
    const flavor = await hits("zumbalele");
    expect(flavor.map((p) => p.id)).toEqual([bolo]);
    expect(flavor[0]).toMatchObject({ price: 6000, max: 9000, unit: "kg" });
    expect((await hits(`cento de coxinha ${WORD}`))[0]).toMatchObject({ id: cento, pack: "o meio cento", priceType: "FROM" });
    expect((await hits(`${WORD} por kg`))[0].id).toBe(bolo);
    const all = await hits(WORD);
    expect(all.map((p) => p.id).sort()).toEqual([bolo, cento, blusa, mesa].sort());
    expect(all.find((p) => p.id === mesa)).toMatchObject({ price: 0, promoPrice: null, priceType: "QUOTE" });
    // o bairro Centro não é "cento"
    expect((await search("centro", { city: DEFAULT_CITY })).stores.map((s) => s.id)).not.toContain(here.id);
    // promoção que sobrou no sob orçamento não faz a loja entrar em "ofertas"
    expect((await getSearchIndex(DEFAULT_CITY)).stores.find((s) => s.row.id === here.id)?.hasPromo).toBe(false);
  });
});
