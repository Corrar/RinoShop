/** Painel › Produtos › salvar: estoque novo, venda, e opções com preço que o app não aceita. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
const told: string[][] = [];
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: (ids: string[]) => void told.push(ids) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

import { deleteProduct, saveProduct } from "@/app/painel/produtos/actions";

let storeId = "";
let ownerId = "";
let id = "";

function form(fields: Record<string, string>) {
  const fd = new FormData();
  const base = { id, name: "Bolo de pote", description: "", price: "12,00", promoPrice: "", imageUrl: "", section: "Doces", tags: "", options: "[]" };
  for (const [k, v] of Object.entries({ ...base, ...fields })) fd.set(k, v);
  return fd;
}
/** salva; o sucesso termina em redirect (lança NEXT_REDIRECT) */
async function save(fields: Record<string, string>) {
  try {
    const r = await saveProduct(null, form(fields));
    if (!r) throw new Error("a ação devolveu nada");
    return r;
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true as const };
    throw e;
  }
}
const now = () => db.product.findUniqueOrThrow({ where: { id }, select: { stock: true, available: true, price: true, options: true, description: true } });

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: { not: "farmacias" } }, select: { id: true } });
  const owner = await db.user.create({ data: { name: "Salvar Vitest", email: `salvar-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  ownerId = owner.id;
  storeId = (await db.store.create({ data: { slug: `salvar-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: category.id, name: "Salvar Vitest", offersServices: false } })).id;
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  id = (await db.product.create({ data: { storeId, name: "Bolo de pote", price: 1000, section: "Doces", stock: 0, available: false } })).id;
  told.length = 0;
});
afterAll(async () => {
  if (storeId) await db.store.delete({ where: { id: storeId } }).catch(() => {});
  if (ownerId) await db.user.delete({ where: { id: ownerId } }).catch(() => {});
  await db.$disconnect();
});

describe("saveProduct: colocando fotos", () => {
  it("itens criados no mesmo instante: o próximo sem foto é sempre o mesmo, na ordem fixa", async () => {
    // gravados do último id para o primeiro: sem o desempate, viriam nessa ordem
    const others = ["c", "b", "a"].map((x) => `zz-${x}-${randomUUID()}`);
    const createdAt = new Date(Date.now() + 1000);
    await db.product.createMany({ data: others.map((x) => ({ id: x, storeId, name: x, price: 1000, section: "Doces", createdAt })) });
    await expect(saveProduct(null, form({ proximo: "semfoto" }))).rejects.toMatchObject({ to: `/painel/produtos/${others[2]}?proximo=semfoto` });
  });
});

describe("saveProduct: estoque e venda", () => {
  it("estoque novo com À venda ligado volta à venda e avisa quem esperava", async () => {
    expect((await save({ stock: "20", stockBefore: "0", available: "on", availableBefore: "0" })).ok).toBe(true);
    expect(await now()).toMatchObject({ stock: 20, available: true, price: 1200 });
    expect(told).toEqual([[id]]);
  });

  it("estoque novo com À venda desligado pela loja fica fora de venda", async () => {
    await save({ stock: "20", stockBefore: "0", availableBefore: "0" });
    expect(await now()).toMatchObject({ stock: 20, available: false });
  });

  it("só mudou o preço: continua esgotado", async () => {
    await save({ stock: "0", stockBefore: "0", availableBefore: "0" });
    expect(await now()).toMatchObject({ stock: 0, available: false, price: 1200 });
  });

  it("pedido cancelado devolveu o item com a tela aberta: mudar o preço não tira de venda", async () => {
    await db.product.update({ where: { id }, data: { stock: 1, available: true } });
    await save({ stock: "0", stockBefore: "0", availableBefore: "0" });
    expect(await now()).toMatchObject({ stock: 1, available: true, price: 1200 });
  });
});

describe("saveProduct: a equipe marcou Esgotado com a tela aberta", () => {
  it("sob encomenda, ou com outro estoque digitado: salvar não põe de volta à venda", async () => {
    await db.product.update({ where: { id }, data: { stock: null, leadTimeDays: 3, available: false } });
    await save({ leadTimeDays: "3", available: "on", availableBefore: "1" });
    expect(await now()).toMatchObject({ available: false, price: 1200 });
    await db.product.update({ where: { id }, data: { stock: 5, leadTimeDays: null, available: false } });
    await save({ stock: "8", stockBefore: "5", available: "on", availableBefore: "1" });
    expect(await now()).toMatchObject({ stock: 8, available: false });
  });
});

it("saveProduct: 'costuma voltar' grava o prazo; tela sem o campo não mexe; vazio tira", async () => {
  const days = async () => (await db.product.findUniqueOrThrow({ where: { id }, select: { returnDays: true } })).returnDays;
  await save({ returnDays: "30" });
  expect(await days()).toBe(30);
  await save({});
  expect(await days()).toBe(30);
  await save({ returnDays: "" });
  expect(await days()).toBeNull();
});

describe("saveProduct: seção em branco", () => {
  it("fica com o mesmo nome da planilha e da foto: Cardápio em loja de comida, Catálogo nas outras", async () => {
    const section = async () => (await db.product.findUniqueOrThrow({ where: { id }, select: { section: true } })).section;
    const before = me.store;
    try {
      for (const [slug, name] of [["lanches", "Cardápio"], ["moda", "Catálogo"]]) {
        me = { store: { ...before, category: { slug } } };
        await save({ section: "" });
        expect(await section(), slug).toBe(name);
      }
    } finally {
      me = { store: before };
    }
  });
});

describe("deleteProduct", () => {
  const remove = async () => {
    try {
      return await deleteProduct(id);
    } catch (e) {
      if ((e as Error).message === "NEXT_REDIRECT") return "apagado";
      throw e;
    }
  };
  it("prêmio do cartão fidelidade ligado não é apagado; com o cartão pausado, sim", async () => {
    const before = me.store;
    try {
      const card = { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: id };
      me = { store: { ...before, ...card } };
      expect(await remove()).toEqual({ ok: false, message: "Este produto é o prêmio do cartão fidelidade. Escolha outro prêmio antes." });
      expect(await db.product.count({ where: { id } })).toBe(1);
      me = { store: { ...before, ...card, loyaltyEnabled: false } };
      expect(await remove()).toBe("apagado");
      expect(await db.product.count({ where: { id } })).toBe(0);
    } finally {
      me = { store: before };
    }
  });
});

describe("saveProduct: dias e horário", () => {
  it("começo igual ao fim é recusado, sem virar o dia todo", async () => {
    const saleHours = JSON.stringify({ days: [1], from: "14:00", to: "14:00" });
    const message = "O fim precisa ser diferente do começo.";
    expect(await save({ saleHoursShown: "1", saleHoursOn: "on", saleHours })).toEqual({ ok: false, message, errors: { saleHours: [message] } });
    expect(await now()).toMatchObject({ price: 1000 });
  });
});

describe("saveProduct: opções", () => {
  const choice = (id: string, name: string, price: number | null) => ({ id, name, price });
  const options = (...choices: ReturnType<typeof choice>[]) => JSON.stringify([{ id: "mem", name: "Memória", min: 1, max: 1, choices }]);

  it("preço extra acima de R$ 500 é salvo", async () => {
    expect((await save({ options: options(choice("a", "128 GB", 0), choice("b", "256 GB", 60_000)) })).ok).toBe(true);
    expect((await now()).options).toMatchObject([{ choices: [{ name: "128 GB", price: 0 }, { name: "256 GB", price: 60_000 }] }]);
  });

  it("preço que não dá para ler: recusa dizendo qual opção, sem salvar nada", async () => {
    const r = await save({ options: options(choice("a", "128 GB", 0), choice("b", "256 GB", null)) });
    const message = "Opção “256 GB”: preço extra inválido. Use o formato 12,50.";
    expect(r).toEqual({ ok: false, message, errors: { options: [message] } });
    expect(await now()).toMatchObject({ price: 1000, options: [] });
  });

  it("preço zero com escolha obrigatória paga é recusado; opcional ou com uma escolha sem custo entra", async () => {
    const message = "Ponha aqui o valor da opção mais barata e, nas opções, só a diferença.";
    expect(await save({ price: "0", options: options(choice("a", "P", 1500), choice("b", "G", 2500)) })).toEqual({ ok: false, message, errors: { price: [message] } });
    expect(await now()).toMatchObject({ price: 1000 });
    expect((await save({ price: "0", options: options(choice("a", "P", 0), choice("b", "G", 2500)) })).ok).toBe(true);
    expect(await now()).toMatchObject({ price: 0 });
  });

  it("produto que já estava assim continua editável: trocar a descrição não obriga a refazer os preços", async () => {
    const paid = options(choice("a", "P", 1500), choice("b", "G", 2500));
    await save({ price: "0", options: options(choice("a", "P", 0), choice("b", "G", 2500)) });
    await db.product.updateMany({ where: { storeId: me.store.id as string }, data: { options: JSON.parse(paid) } });
    expect((await save({ price: "0", options: paid, description: "Massa fina" })).ok).toBe(true);
    expect(await now()).toMatchObject({ price: 0, description: "Massa fina" });
    // com preço, não pode passar a ser zero
    await save({ price: "10,00", options: paid });
    expect((await save({ price: "0", options: paid })).ok).toBe(false);
  });

  it("lista de opções que não dá para ler não apaga as que já estavam salvas", async () => {
    await save({ options: options(choice("a", "128 GB", 0)) });
    for (const broken of ["[{", '"x"', JSON.stringify([{ id: "g", name: "G", choices: Array.from({ length: 900 }, (_, i) => choice(`c${i}`, "x".repeat(60), 0)) }])]) {
      expect(await save({ options: broken })).toMatchObject({ ok: false, errors: { options: [expect.stringContaining("opções")] } });
      expect((await now()).options).toMatchObject([{ choices: [{ name: "128 GB" }] }]);
    }
  });

  it("o máximo de opções que a tela deixa montar cabe", async () => {
    const full = Array.from({ length: 8 }, (_, g) => ({
      id: `g${g}`, name: `${g}`.padEnd(40, "\""), min: 0, max: 20,
      choices: Array.from({ length: 20 }, (_, i) => ({ id: `c${g}x${i}abcd`.slice(0, 8), name: `${i}`.padEnd(60, "\""), price: 100_000_000, minutes: 240 })),
    }));
    expect((await save({ options: JSON.stringify(full) })).ok).toBe(true);
    expect((await now()).options).toHaveLength(8);
  });
});
