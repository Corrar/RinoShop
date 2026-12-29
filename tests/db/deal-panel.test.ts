/** Promoção do dia no painel: a dona cria, edita, pausa e apaga; outra loja não mexe; a seção renomeada leva a promoção junto. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { addDays, weekdayOf } from "@/lib/calendar-grid";
import { localDayKey } from "@/lib/dates";
import { MAX_DEALS } from "@/lib/deal";
import { saveMenuOrderFor } from "@/lib/menu-order-server";

let me = { id: "" };
class Redirect extends Error {}
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("@/lib/auth", () => ({
  requireMerchant: async () => ({ user: me, store: await db.store.findFirstOrThrow({ where: { ownerId: me.id }, include: { category: true } }) }),
}));

const { deleteDeal, saveDeal, setDealActive } = await import("@/app/painel/promocoes/actions");
const { getDealItems } = await import("@/lib/deal-items");

const TAG = `promo-painel-${randomUUID().slice(0, 8)}`;
const today = localDayKey(new Date());
const owner = { id: "" };
const rival = { id: "" };
let storeId = "";
let rivalProduct = "";
const product: Record<string, string> = {};

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } });
  const make = async (who: string) => {
    const user = await db.user.create({ data: { email: `${TAG}-${who}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    const store = await db.store.create({ data: { slug: `${TAG}-${who}`, ownerId: user.id, categoryId: category.id, name: `Cantina ${who}`, city: "Rinópolis", state: "SP", status: "ACTIVE" }, select: { id: true } });
    return { user, store };
  };
  const a = await make("a");
  const b = await make("b");
  owner.id = a.user.id;
  rival.id = b.user.id;
  storeId = a.store.id;
  for (const [name, section, extra] of [["Calabresa", "Pizza", {}], ["Portuguesa", "Pizza", {}], ["Suco", "Bebidas", {}], ["Buffet", "Festas", { priceType: "QUOTE" }]] as const)
    product[name] = (await db.product.create({ data: { storeId, name, section, price: 4500, ...extra }, select: { id: true } })).id;
  rivalProduct = (await db.product.create({ data: { storeId: b.store.id, name: "Massa", section: "Pizza", price: 100 }, select: { id: true } })).id;
});
beforeEach(async () => {
  me = owner;
  await db.storeDeal.deleteMany({ where: { storeId } });
  for (const [name, section] of [["Calabresa", "Pizza"], ["Portuguesa", "Pizza"], ["Suco", "Bebidas"]]) await db.product.update({ where: { id: product[name] }, data: { section } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

/** envia o formulário; devolve o endereço do aviso ou a resposta com erro */
async function save(over: Record<string, string> = {}) {
  const fd = new FormData();
  const fields = {
    id: "", title: "Leve dois", description: "", imageUrl: "", when: "WEEK", days: String(weekdayOf(today)), day: "", timed: "", from: "", to: "",
    scope: "SECTIONS", sections: '["Pizza"]', productIds: "[]", minQty: "2", each: "", discountType: "FIXED", discountValue: "5,00", ...over,
  };
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return saveDeal(null, fd).catch((e: Error) => {
    if (e instanceof Redirect) return e.message;
    throw e;
  });
}
const deals = () => db.storeDeal.findMany({ where: { storeId }, orderBy: { createdAt: "asc" } });

describe("a dona da loja", () => {
  it("criou uma que nenhum cliente vê: não diz que está no ar", async () => {
    await db.store.update({ where: { id: storeId }, data: { deliveryAvailable: false } });
    expect(await save({ scope: "ALL", discountType: "DELIVERY", discountValue: "" })).toBe("/painel/promocoes?salvo=escondida");
    await db.store.update({ where: { id: storeId }, data: { deliveryAvailable: true } });
    await db.product.updateMany({ where: { storeId, section: "Pizza" }, data: { available: false } });
    expect(await save()).toBe("/painel/promocoes?salvo=escondida");
    await db.product.updateMany({ where: { storeId, section: "Pizza" }, data: { available: true } });
    expect(await save()).toBe("/painel/promocoes?salvo=nova");
    await db.storeDeal.deleteMany({ where: { storeId } });
  });

  it("cria, edita, pausa, liga e apaga", async () => {
    expect(await save()).toBe("/painel/promocoes?salvo=nova");
    const [d] = await deals();
    expect(d).toMatchObject({ title: "Leve dois", sections: ["Pizza"], productIds: [], minQty: 2, discountType: "FIXED", discountValue: 500, active: true });

    expect(await save({ id: d.id, title: "Leve dois dupla", scope: "ALL", discountType: "PERCENT", discountValue: "10" })).toBe("/painel/promocoes?salvo=editada");
    expect(await deals()).toEqual([expect.objectContaining({ id: d.id, title: "Leve dois dupla", sections: [], discountType: "PERCENT", discountValue: 10 })]);

    expect(await setDealActive(d.id, false)).toEqual({ ok: true });
    expect((await deals())[0].active).toBe(false);
    // editar não liga sozinha
    expect(await save({ id: d.id })).toBe("/painel/promocoes?salvo=pausada");
    expect((await deals())[0].active).toBe(false);
    expect(await setDealActive(d.id, true)).toEqual({ ok: true });
    expect((await deals())[0].active).toBe(true);

    await expect(deleteDeal(d.id)).rejects.toThrow("/painel/promocoes?salvo=apagada");
    expect(await deals()).toEqual([]);
  });

  it("outro dia da semana ou outro dia: fica marcada", async () => {
    const tomorrow = addDays(today, 1);
    expect(await save({ days: String(weekdayOf(tomorrow)) })).toBe("/painel/promocoes?salvo=marcada");
    expect(await save({ when: "DAY", day: tomorrow })).toBe("/painel/promocoes?salvo=marcada");
  });

  it("dia que já passou não salva nem liga de novo", async () => {
    const past = addDays(today, -1);
    expect(await save({ when: "DAY", day: past })).toMatchObject({ ok: false, errors: { day: ["Esse dia já passou."] } });
    const old = await db.storeDeal.create({ data: { storeId, title: "Velha", startDay: past, endDay: past, discountValue: 500, active: false } });
    expect(await setDealActive(old.id, true)).toMatchObject({ ok: false });
    expect((await deals())[0].active).toBe(false);
  });

  it("seção que não existe é recusada; a escrita fica igual à do cardápio", async () => {
    expect(await save({ sections: '["Pizza","Sorvete"]' })).toMatchObject({ ok: false, errors: { sections: ["A seção Sorvete não existe mais. Escolha outra."] } });
    // só tem item sob orçamento: nada ali tem preço para descontar
    expect(await save({ sections: '["Festas"]' })).toMatchObject({ ok: false });
    expect(await save({ sections: '["PIZZA"]' })).toContain("salvo=");
    expect((await deals()).map((d) => d.sections)).toEqual([["Pizza"]]);
  });

  it("no máximo 20 por loja, mesmo com dois envios juntos; editar continua podendo", async () => {
    await db.storeDeal.createMany({ data: Array.from({ length: MAX_DEALS - 1 }, (_, i) => ({ storeId, title: `P${i}`, days: [1], discountValue: 100 })) });
    const both = await Promise.all([save(), save()]);
    expect(both.filter((r) => typeof r === "string")).toHaveLength(1);
    expect(both.find((r) => typeof r !== "string")).toMatchObject({ ok: false, message: expect.stringContaining("20 promoções") });
    const all = await deals();
    expect(all).toHaveLength(MAX_DEALS);
    expect(await save({ id: all[0].id })).toContain("salvo=editada");
  });
});

describe("compre e leve e condições", () => {
  const buy = { discountType: "BUY", minQty: "1", each: "1", discountValue: "2,99", getScope: "SECTIONS", getSections: '["bebidas"]', getQty: "1", getKind: "PRICE" };
  it("salva com a seção escrita como no cardápio", async () => {
    expect(await save(buy)).toContain("salvo=");
    expect(await deals()).toEqual([expect.objectContaining({ discountType: "BUY", discountValue: 299, each: true, getSections: ["Bebidas"], getProductIds: [], getQty: 1, getKind: "PRICE" })]);
  });
  it("o que se leva precisa ser da loja", async () => {
    expect(await save({ ...buy, getSections: '["Sorvete"]' })).toMatchObject({ ok: false, errors: { getSections: ["A seção Sorvete não existe mais. Escolha outra."] } });
    expect(await save({ ...buy, getScope: "ITEMS", getProductIds: JSON.stringify([rivalProduct]) })).toMatchObject({ ok: false, errors: { getProductIds: [expect.any(String)] } });
    expect(await save({ ...buy, getScope: "ITEMS", getProductIds: JSON.stringify([product.Suco]) })).toContain("salvo=");
    expect(await deals()).toHaveLength(1);
  });
  it("pagamento e recebimento que a loja não oferece", async () => {
    await db.store.update({ where: { id: storeId }, data: { payments: "PIX,CASH", deliveryAvailable: false } });
    try {
      expect(await save({ payWith: '["CARD"]' })).toMatchObject({ ok: false, errors: { payWith: ["Sua loja não aceita cartão. Escolha Pix ou dinheiro."] } });
      expect(await save({ receive: "DELIVERY" })).toMatchObject({ ok: false, errors: { receive: ["Sua loja não faz entrega. Escolha outra opção."] } });
      expect(await save({ payWith: '["PIX"]', receive: "PICKUP" })).toContain("salvo=");
      expect((await deals())[0]).toMatchObject({ payWith: ["PIX"], receive: "PICKUP" });
    } finally {
      await db.store.update({ where: { id: storeId }, data: { payments: "PIX,CARD,CASH" } });
    }
  });
  it("renomear a seção leva junto o que se compra e o que se leva", async () => {
    const { saveMenuOrderFor } = await import("@/lib/menu-order-server");
    await save(buy);
    const ids = Object.values(product);
    await saveMenuOrderFor(storeId, ids, { sections: { [product.Suco]: "Sucos" } });
    expect((await deals())[0]).toMatchObject({ sections: ["Pizza"], getSections: ["Sucos"] });
  });
});

describe("outra loja", () => {
  it("não edita, não pausa e não apaga a promoção dos outros", async () => {
    await save();
    const [d] = await deals();
    me = rival;
    expect(await save({ id: d.id, title: "Invadida" })).toEqual({ ok: false, message: "Promoção não encontrada." });
    expect(await setDealActive(d.id, false)).toMatchObject({ ok: false });
    expect(await deleteDeal(d.id)).toMatchObject({ ok: false });
    expect(await deals()).toEqual([d]);
  });

  it("produto de outra loja, sob orçamento ou apagado não entra", async () => {
    for (const id of [rivalProduct, product.Buffet, "nao-existe"])
      expect(await save({ scope: "ITEMS", productIds: JSON.stringify([product.Calabresa, id]) }), id).toMatchObject({ ok: false, errors: { productIds: [expect.any(String)] } });
    expect(await deals()).toEqual([]);
    expect(await save({ scope: "ITEMS", productIds: JSON.stringify([product.Calabresa]) })).toContain("salvo=nova");
    expect((await deals())[0]).toMatchObject({ sections: [], productIds: [product.Calabresa] });
    expect((await getDealItems(storeId)).map((p) => p.name).sort()).toEqual(["Calabresa", "Portuguesa", "Suco"]);
  });
});

describe("seção renomeada no Organizar cardápio", () => {
  it("a promoção acompanha o nome novo, só na própria loja", async () => {
    await save();
    const other = await db.storeDeal.create({ data: { storeId: (await db.store.findFirstOrThrow({ where: { ownerId: rival.id } })).id, title: "Deles", days: [1], sections: ["Pizza"], discountValue: 100 } });
    await saveMenuOrderFor(storeId, [], { sections: { [product.Calabresa]: "Pizzas da casa", [product.Portuguesa]: "Pizzas da casa" } });
    expect((await deals())[0].sections).toEqual(["Pizzas da casa"]);
    expect((await db.storeDeal.findUniqueOrThrow({ where: { id: other.id } })).sections).toEqual(["Pizza"]);
  });

  it("só uma parte saiu, ou a seção se juntou a outra com mais itens: a promoção não muda", async () => {
    await save();
    await saveMenuOrderFor(storeId, [], { sections: { [product.Calabresa]: "Especiais" } });
    expect((await deals())[0].sections).toEqual(["Pizza"]);
    await saveMenuOrderFor(storeId, [], { sections: { [product.Calabresa]: "Bebidas", [product.Portuguesa]: "Bebidas" } });
    expect((await deals())[0].sections).toEqual(["Pizza"]);
  });
});
