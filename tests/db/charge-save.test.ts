/** Cadastro "Como você cobra?": o servidor confere tudo, e item antigo salvo sem mexer continua igual. */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
let max: number | null = null;
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: max }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

import { importProducts, saveProduct } from "@/app/painel/produtos/actions";
import { chargeWire, emptyCharge, readCharge, switchMode, turnFlavors, type ChargeForm } from "@/components/painel/charge/form";
import { parseOptionGroups, type OptionGroup } from "@/lib/cart";
import { centsToInput } from "@/lib/format";
import { chargeMode, type ChargeMode } from "@/lib/charge-mode";

const T = "sweets" as const;
let storeId = "";
let ownerId = "";
const EXTRA: OptionGroup = { id: "g1", name: "Embalagem", min: 0, max: 1, choices: [{ id: "c1", name: "Caixa", price: 500 }] };
const KG = { unit: "kg", min: 1000, step: 500, weigh: true };

/** o que a tela manda */
function send(f: ChargeForm, rest: OptionGroup[] = [], fields: Record<string, string> = {}) {
  const fd = new FormData();
  const base = { name: "Item de teste", description: "", imageUrl: "", section: "Doces", tags: "", available: "on", availableBefore: "1", options: JSON.stringify(rest), charge: JSON.stringify(chargeWire(f, T)) };
  for (const [k, v] of Object.entries({ ...base, ...fields })) fd.set(k, v);
  return fd;
}
async function save(fd: FormData): Promise<{ to?: string; message?: string; errors?: Record<string, string[]> }> {
  try {
    return (await saveProduct(null, fd)) as { message?: string };
  } catch (e) {
    const to = (e as { to?: string }).to;
    if (to) return { to };
    throw e;
  }
}
const last = () => db.product.findFirstOrThrow({ where: { storeId }, orderBy: { createdAt: "desc" } });
const make = (data: Partial<Prisma.ProductUncheckedCreateInput>) => db.product.create({ data: { storeId, name: "Item de teste", price: 1000, section: "Doces", ...data } });
const form = (mode: ChargeMode, fn: (f: ChargeForm) => void = () => {}) => {
  const f = emptyCharge(T, mode);
  fn(f);
  return f;
};

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: "acai-e-doces" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Cobra Vitest", email: `cobra-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: `cobra-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: category.id, name: "Cobra Vitest", offersServices: false } })).id;
  const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } });
  me = { store: { ...store, status: "ACTIVE" } };
});
beforeEach(async () => {
  max = null;
  await db.product.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  if (storeId) await db.store.delete({ where: { id: storeId } }).catch(() => {});
  if (ownerId) await db.user.delete({ where: { id: ownerId } }).catch(() => {});
  await db.$disconnect();
});

describe("item novo em cada jeito", () => {
  it("quantidade: sem promoção nem estoque, mesmo que venham no envio", async () => {
    const r = await save(send(form("qty", (f) => f.qty.packs.forEach((p, i) => (p.price = ["75,00", "130,00"][i]))), [EXTRA], { promoPrice: "50", stock: "9", leadTimeDays: "7", ver: "loja" }));
    const p = await last();
    expect(r.to).toBe(`/loja/${me.store.slug}?produto=${p.id}`);
    expect(p).toMatchObject({ price: 7500, priceType: "FIXED", promoPrice: null, stock: null, leadTimeDays: 7, measure: null });
    expect(chargeMode(p)).toBe("qty");
    expect(parseOptionGroups(p.options).map((g) => g.id)).toEqual(["cb_qtd", "g1"]);
  });

  it("kg com sabor, promoção e medida", async () => {
    const f = turnFlavors(form("measure"), true);
    f.measure.rows = [{ id: "a", name: "Ninho", price: "60" }, { id: "b", name: "Avelã", price: "90" }];
    await save(send(f, [], { promoPrice: "55", stock: "3" }));
    expect(await last()).toMatchObject({ price: 6000, promoPrice: 5500, stock: null, measure: KG });
    expect((await save(send(f, [], { promoPrice: "60" }))).errors).toHaveProperty("promoPrice");
  });

  it("a partir de e orçamento com referência; loja fora do ar volta para a lista", async () => {
    await save(send(form("from", (f) => (f.fixed.price = "90"))));
    expect(await last()).toMatchObject({ price: 9000, priceType: "FROM" });
    const before = me.store;
    me = { store: { ...before, status: "PENDING" } };
    const r = await save(send(form("quote", (f) => (f.quote = { on: true, price: "4" })), [], { promoPrice: "2", ver: "loja", questions: JSON.stringify([{ id: "q1", label: "Qual é o tema?", kind: "text", required: false }]) }));
    me = { store: before };
    expect(r.to).toBe("/painel/produtos?salvo=novo");
    expect(await last()).toMatchObject({ price: 400, priceType: "QUOTE", promoPrice: null, questions: [{ label: "Qual é o tema?" }] });
  });

  it("limite do plano vale para todo jeito", async () => {
    await make({});
    max = 1;
    const r = await save(send(form("measure", (f) => (f.measure.price = "60"))));
    expect(r.message).toMatch(/limite|plano/i);
    expect(await db.product.count({ where: { storeId } })).toBe(1);
  });
});

describe("serve quantas pessoas", () => {
  const fixed = () => form("fixed", (f) => (f.fixed.price = "40"));

  it("grava de 1 a 100, limpa em branco e recusa o resto", async () => {
    await save(send(fixed(), [], { serves: "4" }));
    const p = await last();
    expect(p.serves).toBe(4);
    for (const serves of ["0", "101", "2,5", "abc"]) expect((await save(send(fixed(), [], { id: p.id, serves }))).errors, serves).toHaveProperty("serves");
    expect((await last()).serves).toBe(4);
    // aba aberta antes do campo existir não apaga
    await save(send(fixed(), [], { id: p.id }));
    expect((await last()).serves).toBe(4);
    await save(send(fixed(), [], { id: p.id, serves: "" }));
    expect((await last()).serves).toBeNull();
  });

  it("virou por kg, quantidade ou orçamento: o número do item sai", async () => {
    const kinds = [form("measure", (f) => (f.measure.price = "60")), form("qty", (f) => f.qty.packs.forEach((p) => (p.price = "75"))), form("quote")];
    for (const f of kinds) {
      const p = await make({ serves: 6 });
      expect((await save(send(f, [], { id: p.id }))).to, f.mode).toBeTruthy();
      expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).serves, f.mode).toBeNull();
    }
  });
});

describe("o que não pode ser salvo", () => {
  it("diz o campo, junta com os outros erros e não grava nada", async () => {
    const f = form("qty", (x) => (x.qty.packs[0].price = "75"));
    const r = await save(send(f, [], { name: "" }));
    expect(r.errors).toMatchObject({ "charge:preco:cb_q2": ["Coloque o preço de Cento."], name: ["Informe o nome do produto."] });
    expect(r.message).toContain("Confira também os outros");
    expect(await db.product.count({ where: { storeId } })).toBe(0);
  });

  it("envio estragado", async () => {
    for (const charge of ["", "{}", '{"mode":"qty"}']) expect((await save(send(form("fixed"), [], { charge }))).message, charge).toContain("Recarregue");
  });

  it("combo só com preço fixo por item", async () => {
    const part = await make({ name: "Parte" });
    const other = await make({ name: "Outra parte" });
    const combo = { comboShown: "1", comboOn: "on", comboItems: JSON.stringify([{ productId: part.id, qty: 1 }, { productId: other.id, qty: 1 }]) };
    const r = await save(send(form("measure", (f) => (f.measure.price = "60")), [], combo));
    expect(r.message).toBe("Combo precisa ter preço fixo e pronta entrega.");
    expect((await save(send(form("fixed", (f) => (f.fixed.price = "20")), [], combo))).to).toContain("salvo=novo");
    // e o que já está no combo não vira "por kg" (o combo sairia de venda sem aviso)
    expect((await save(send(form("measure", (f) => (f.measure.price = "60")), [], { id: part.id }))).message).toContain("faz parte de um combo");
    expect((await db.product.findUniqueOrThrow({ where: { id: part.id } })).measure).toBeNull();
  });
});

describe("item já salvo", () => {
  const cases: Record<string, Partial<Prisma.ProductUncheckedCreateInput>> = {
    "fixo com promoção, estoque e opções": { price: 1200, promoPrice: 900, stock: 4, options: [EXTRA], description: "Com\nlinhas", tags: "a,b" },
    "grátis": { price: 0 },
    "zero com o preço nas opções": { price: 0, options: [{ id: "t", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "P", price: 2000 }] }] },
    "a partir de com prazo longo": { price: 9000, priceType: "FROM", leadTimeDays: 45 },
    "sob orçamento": { price: 0, priceType: "QUOTE", options: [EXTRA] },
    "por kg": { price: 6000, measure: KG, options: [EXTRA], promoPrice: 5000 },
    "esgotado": { price: 1000, stock: 0, available: false },
  };
  for (const [name, data] of Object.entries(cases))
    it(`${name}: salvar sem mexer não muda nada`, async () => {
      const before = await make(data);
      const { form: f, rest } = readCharge({ ...before, options: parseOptionGroups(before.options) }, T);
      const fields: Record<string, string> = {
        id: before.id,
        description: before.description,
        tags: before.tags,
        promoPrice: centsToInput(before.promoPrice),
        availableBefore: before.available ? "1" : "0",
        ...(before.leadTimeDays ? { leadTimeDays: String(before.leadTimeDays) } : { stock: String(before.stock ?? ""), stockBefore: String(before.stock ?? "") }),
      };
      const fd = send(f, rest, fields);
      if (!before.available) fd.delete("available");
      expect((await save(fd)).to).toBe("/painel/produtos?salvo=editado");
      const { updatedAt: _u, ...after } = (await db.product.findUniqueOrThrow({ where: { id: before.id } })) as Record<string, unknown>;
      const { updatedAt: _v, ...was } = before as Record<string, unknown>;
      void [_u, _v];
      expect(after).toEqual(was);
    });

  it("prêmio do cartão fidelidade não vira item por kg sem a loja escolher outro prêmio", async () => {
    const prize = await make({ name: "Prêmio" });
    const before = me;
    me = { store: { ...me.store, loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: prize.id } };
    try {
      expect((await save(send(form("measure", (f) => (f.measure.price = "60")), [], { id: prize.id }))).message).toContain("prêmio do cartão fidelidade");
      expect((await db.product.findUniqueOrThrow({ where: { id: prize.id } })).measure).toBeNull();
      expect((await save(send(form("fixed", (f) => (f.fixed.price = "15")), [], { id: prize.id }))).to).toContain("salvo=editado");
    } finally {
      me = before;
    }
  });

  it("planilha com item por kg diz que o preço dele não mudou", async () => {
    await make({ name: "Bolo", price: 6000, measure: KG });
    const r = await importProducts("Nome\tPreço\nBolo\t80,00", "Doces");
    expect(r?.message).toBe("Pronto: nada mudou. 1 com preço por quantidade, medida ou sabor ficou com o preço de antes: mude dentro do item.");
    expect((await last()).price).toBe(6000);
  });

  it("trocar de jeito limpa o que não vale mais: medida, estoque e quantidade", async () => {
    const p = await make({ price: 6000, stock: 5 });
    const open = async () => readCharge({ ...(await db.product.findUniqueOrThrow({ where: { id: p.id } })), options: parseOptionGroups((await db.product.findUniqueOrThrow({ where: { id: p.id } })).options) }, T).form;
    const toKg = switchMode(await open(), "measure");
    toKg.measure.price = "60";
    await save(send(toKg, [], { id: p.id, stock: "5", stockBefore: "5" }));
    expect(await last()).toMatchObject({ measure: KG, stock: null, available: true });
    const toQty = switchMode(await open(), "qty");
    toQty.qty.packs.forEach((x) => (x.price = "10"));
    await save(send(toQty, [], { id: p.id }));
    expect(await last()).toMatchObject({ measure: null, price: 1000 });
    expect(chargeMode(await last())).toBe("qty");
    const toFixed = switchMode(await open(), "fixed");
    toFixed.fixed.price = "15";
    await save(send(toFixed, [], { id: p.id, stock: "2", stockBefore: "" }));
    expect(await last()).toMatchObject({ measure: null, price: 1500, options: [], stock: 2 });
  });

  it("aba antiga (sem o campo novo) salva item comum e não apaga o preço por kg", async () => {
    const old = (id: string) => {
      const fd = send(form("fixed"), [], { id, price: "12,00", promoPrice: "" });
      fd.delete("charge");
      return fd;
    };
    const plain = await make({});
    expect((await save(old(plain.id))).to).toBe("/painel/produtos?salvo=editado");
    expect(await db.product.findUniqueOrThrow({ where: { id: plain.id } })).toMatchObject({ price: 1200 });
    const kg = await make({ measure: KG, price: 6000 });
    expect((await save(old(kg.id))).message).toContain("mudou de jeito de cobrar");
    expect(await db.product.findUniqueOrThrow({ where: { id: kg.id } })).toMatchObject({ price: 6000, measure: KG });
  });

  it("item de outra loja não é tocado", async () => {
    expect((await save(send(form("fixed", (f) => (f.fixed.price = "1")), [], { id: "nao-existe" }))).message).toBe("Produto não encontrado.");
  });
});
