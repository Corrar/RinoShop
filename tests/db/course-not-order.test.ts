/** Curso (mensalidade) nunca vira pedido: fora da sacola, do combo, do cupom, do prêmio, dos adicionais e da importação. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("server-only", () => ({}));
const { priceOrder } = await import("@/lib/orders");
const { getCartPreview } = await import("@/lib/cart-preview");
const { listComboChoices } = await import("@/lib/combo-server");
const { getRewardProduct, listRewardProducts } = await import("@/lib/loyalty-server");
const { storeConvert, convertToAddons } = await import("@/lib/addon-import-server");
const { addonBoard, createAddonGroup } = await import("@/lib/addons-server");
const { saveImportRows } = await import("@/lib/product-import-save");
const { storeHasBagItem, storeTakesAppOrders } = await import("@/lib/queries/app-orders");
const { activeCouponWhere } = await import("@/lib/queries/public");
const { getProductOrderCounts, getStoreMenu } = await import("@/lib/queries/store-page");
const { sampleProducts } = await import("@/lib/printer/sample");
const { buildIndex } = await import("@/lib/search-index");
const { DEFAULT_CITY } = await import("@/lib/served-cities");

const TAG = `curso-${randomUUID().slice(0, 8)}`;
const COURSE = { format: "CLASS", enrollFee: 5000, material: null, months: 6, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: null };
let ownerId = "";
let storeId = "";
let course = "";
let book = "";

beforeAll(async () => {
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dono Exemplo", email: `${TAG}@teste.vitraa`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: c.id, name: "Escola Exemplo", whatsapp: "18990000000", city: DEFAULT_CITY.name, state: DEFAULT_CITY.uf, status: "ACTIVE", offersServices: true } })).id;
  course = (await db.product.create({ data: { storeId, name: "Adicional de inglês zebrado", section: "Adicionais", price: 25000, course: COURSE, sortOrder: 1 } })).id;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

const order = (ids: string[]) => priceOrder({ storeId, lines: ids.map((productId) => ({ productId, qty: 1, note: "" })), mode: "PICKUP", coupon: null });

describe("loja só com curso", () => {
  it("não recebe pedido, e nenhum cupom dela aparece", async () => {
    await db.coupon.create({ data: { storeId, code: "AULA10", title: "10% de desconto", discountType: "PERCENT", discountValue: 10, startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 86_400_000) } });
    expect(await storeTakesAppOrders(storeId)).toBe(false);
    expect(await storeHasBagItem(storeId)).toBe(false);
    expect(await db.coupon.count({ where: { AND: [activeCouponWhere(), { storeId }] } })).toBe(0);
    book = (await db.product.create({ data: { storeId, name: "Apostila Exemplo", section: "Material", price: 4000, sortOrder: 2 } })).id;
    expect(await storeTakesAppOrders(storeId)).toBe(true);
    expect(await storeHasBagItem(storeId)).toBe(true);
    expect(await db.coupon.count({ where: { AND: [activeCouponWhere(), { storeId }] } })).toBe(1);
  });
});

describe("sacola", () => {
  it("o servidor recusa o curso e diz o que fazer", async () => {
    await expect(order([course])).rejects.toThrow("Curso não vai na sacola: peça a matrícula na página da loja.");
    await expect(order([book, course])).rejects.toThrow("Curso não vai na sacola");
  });
  it("a prévia da sacola não conta o curso (item que virou curso)", async () => {
    const p = await getCartPreview(storeId, [{ productId: course, qty: 1, options: [] }, { productId: book, qty: 1, options: [] }]);
    expect(p).toMatchObject({ count: 1, subtotal: 4000 });
  });
});

describe("onde se escolhe produto", () => {
  it("combo, prêmio e etiqueta de exemplo", async () => {
    expect((await listComboChoices(storeId)).map((p) => p.id)).toEqual([book]);
    expect((await listRewardProducts(storeId)).map((p) => p.id)).toEqual([book]);
    expect((await getRewardProduct(storeId, course))?.usable).toBe(false);
    expect((await sampleProducts(storeId)).map((p) => p.name)).toEqual(["Apostila Exemplo"]);
  });
  it("não é sugerido nem aceito como adicional, e não recebe adicional", async () => {
    expect((await storeConvert(storeId, "service")).suspects).toBeNull();
    const extra = await db.product.create({ data: { storeId, name: "Adicional de caderno", section: "Adicionais", price: 500, sortOrder: 3 } });
    const { suspects, items } = await storeConvert(storeId, "service");
    expect(suspects!.sets.flatMap((x) => [...x.items.map((i) => i.id), ...x.targets])).toEqual([extra.id, book]);
    expect(items.map((i) => i.id)).toEqual([book, extra.id]);
    await db.product.delete({ where: { id: extra.id } });
    await expect(convertToAddons(storeId, { name: "Extras", min: 0, max: 5, choices: [{ productId: course }], targets: [book] })).rejects.toThrow("não cabe num adicional");
    expect((await addonBoard(storeId)).products.map((p) => p.id)).toEqual([book]);
    await createAddonGroup(storeId, { name: "Capa", min: 0, max: 1, choices: [{ name: "Dura", price: 500 }] }, [course, book]);
    expect((await db.product.findUniqueOrThrow({ where: { id: course } })).options).toEqual([]);
  });
  it("importar a planilha não troca a mensalidade", async () => {
    const r = await saveImportRows(storeId, [{ name: "Adicional de inglês zebrado", price: 100, promoPrice: 50, promoGiven: true, description: "Aulas à noite", section: "Adicionais" } as never], null);
    expect(r).toMatchObject({ updated: 0, kept: 1 });
    expect(await db.product.findUniqueOrThrow({ where: { id: course } })).toMatchObject({ price: 25000, promoPrice: null, description: "Aulas à noite" });
  });
  it("Mais pedidos não conta o que foi vendido antes de virar curso", async () => {
    await db.storeEvent.createMany({ data: [course, course, book].map((refId) => ({ storeId, type: "PRODUCT_ORDER", source: "DIRECT", refId })) });
    expect([...(await getProductOrderCounts(storeId))]).toEqual([[book, 1]]);
  });
});

describe("vitrine", () => {
  it("o cardápio leva o curso e a busca diz que o preço é por mês", async () => {
    expect((await getStoreMenu(storeId)).find((p) => p.id === course)?.course).toMatchObject({ format: "CLASS" });
    const doc = (await buildIndex(DEFAULT_CITY)).stores.find((s) => s.row.id === storeId)?.products.find((p) => p.id === course);
    expect(doc).toMatchObject({ price: 25000, priceType: "FIXED", pack: "por mês" });
  });
});
