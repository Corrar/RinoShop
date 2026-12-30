/** Cadastro do item com adicionais, da tela ao banco: o formulário desenhado de verdade é enviado para saveProduct. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: null }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => "/painel/produtos/x",
  useSearchParams: () => new URLSearchParams(),
}));

import { importPhotoProducts, saveProduct } from "@/app/painel/produtos/actions";
import { addReadyItems } from "@/app/painel/produtos/ready-actions";
import { ProductForm, type ProductFormData } from "@/components/painel/product-form";
import { createAddonGroup, listAddonGroups, saveAddonChoice, setAddonItems } from "@/lib/addons-server";
import { parseOptionGroups } from "@/lib/cart";

let storeId = "";
let ownerId = "";
const extras = { name: "Adicionais", min: 0, max: 20, choices: [{ id: "bacon", name: "Bacon", price: 600 }, { id: "ovo", name: "Ovo", price: 200 }] };
const own = { id: "g1", name: "Molhos", min: 2, max: 3, choices: [{ id: "a", name: "Barbecue", price: 150 }, { id: "b", name: "Mostarda", price: 0, off: true }, { id: "c", name: "Alho", price: 0, was: "velho" }, { id: "d", name: "Verde", price: 1290 }] };
const make = (options: unknown[], over: object = {}) => db.product.create({ data: { storeId, name: "X-Tudo", description: "Pão e carne", section: "Lanches", price: 2000, tags: "carne", stock: 5, options: options as never, ...over } });
const row = (id: string) => db.product.findUniqueOrThrow({ where: { id } });

/** O que o navegador mandaria ao tocar em Salvar sem mexer em nada */
async function screen(id: string): Promise<FormData> {
  const p = await row(id);
  const html = renderToStaticMarkup(
    createElement(ProductForm, {
      product: { ...p, options: parseOptionGroups(p.options), questions: [], comboItems: [], saleHours: null, photos: [] } as ProductFormData,
      sections: ["Lanches"], category: { slug: "lanches", icon: "" }, kind: "food", trade: "food", live: true, addons: await listAddonGroups(storeId), action: async () => null,
    }),
  );
  const text = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const fd = new FormData();
  for (const [tag, attrs, inside] of html.slice(html.indexOf("<form")).matchAll(/<(?:input|textarea)([^>]*)>(?:([^<]*)<\/textarea>)?/g)) {
    const at = (k: string) => attrs.match(new RegExp(` ${k}="([^"]*)"`))?.[1];
    const name = at("name");
    if (!name || (/checkbox|radio/.test(at("type") ?? "") && !attrs.includes('checked=""'))) continue;
    fd.append(name, text(tag.startsWith("<textarea") ? (inside ?? "").replace(/^\n/, "") : (at("value") ?? (at("type") === "checkbox" ? "on" : ""))));
  }
  return fd;
}
async function send(fd: FormData) {
  try {
    const r = await saveProduct(null, fd);
    throw new Error(`não salvou: ${r?.message}`);
  } catch (e) {
    if (!(e as { to?: string }).to) throw e;
  }
}

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Tela Vitest", email: `tela-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: `tela-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: category.id, name: "Tela Vitest" } })).id;
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.addonGroup.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("abrir e salvar sem mexer não muda nada", () => {
  const flavor = { id: "s", name: "Sabor", role: "flavor", min: 1, max: 1, choices: [{ id: "s1", name: "Carne", price: 0 }, { id: "s2", name: "Queijo", price: 300 }] };
  const pack = { id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "q1", name: "Meio cento", price: 0, units: 50 }, { id: "q2", name: "Cento", price: 1500, units: 100 }] };
  const cases: [string, unknown[], object?][] = [
    ["preço fixo com grupo próprio", [own]],
    ["regras antigas", [{ ...own, id: "g2", min: 0, max: 4, choices: own.choices.map((c) => ({ ...c, id: `x${c.id}` })) }, { ...own, min: 1, max: 1 }]],
    ["preço por sabor", [flavor, own]],
    ["por quantidade", [pack, own], { stock: null }],
    ["por kg", [own], { stock: null, measure: { unit: "kg", min: 1000, step: 500, weigh: true } }],
    ["a partir de", [own], { priceType: "FROM" }],
    ["orçamento", [own], { priceType: "QUOTE", stock: null }],
    ["sem opção nenhuma", []],
  ];
  for (const [name, options, over] of cases)
    it(name, async () => {
      const { id } = await make(options, over);
      const before = await row(id);
      await send(await screen(id));
      const { updatedAt: _a, ...after } = await row(id);
      const { updatedAt: _b, ...was } = before;
      void _a;
      void _b;
      expect(after).toEqual(was);
      // e com um grupo da loja ligado no meio, com o "acabou" dele
      const { group } = await createAddonGroup(storeId, extras, [id]);
      await saveAddonChoice(storeId, group.id, { id: "bacon", price: 650 });
      const linked = (await row(id)).options;
      await send(await screen(id));
      expect((await row(id)).options).toEqual(linked);
      expect((await listAddonGroups(storeId))[0]).toMatchObject({ rev: 2, max: 20, productIds: [id] });
    });
});

describe("dois aparelhos", () => {
  it("grupo ligado ao item com a tela aberta não é desfeito ao salvar; desmarcado na tela, sai", async () => {
    const { id } = await make([own]);
    const old = await screen(id);
    const { group } = await createAddonGroup(storeId, extras, [id]);
    await send(old);
    expect(parseOptionGroups((await row(id)).options).map((g) => g.lib)).toEqual([undefined, group.id]);
    const now = await screen(id);
    now.set("options", JSON.stringify([]));
    await send(now);
    expect((await row(id)).options).toEqual([]);
  });
});

describe("guardar para usar em outros", () => {
  it("com uma opção só, “quantos quiser” continua sendo quando a loja acrescenta outra", async () => {
    const { id } = await make([]);
    const fd = await screen(id);
    fd.set("options", JSON.stringify([{ id: "n1", name: "Bebida", min: 0, max: 20, share: true, choices: [{ id: "n2", name: "Lata", price: 600 }] }, { id: "n3", name: "Pão", min: 0, max: 1, share: true, choices: [{ id: "n4", name: "Brioche", price: 300 }] }]));
    await send(fd);
    const groups = await listAddonGroups(storeId);
    expect(groups.map((g) => [g.name, g.max, g.productIds])).toEqual([["Bebida", 20, [id]], ["Pão", 1, [id]]]);
    await saveAddonChoice(storeId, groups[0].id, { name: "Suco", price: 700 });
    expect(parseOptionGroups((await row(id)).options)[0]).toMatchObject({ lib: groups[0].id, max: 2 });
  });
});

describe("importar foto e listas prontas", () => {
  it("o item já ligado continua ligado, com o preço novo", async () => {
    const { id } = await make([own]);
    const { group } = await createAddonGroup(storeId, extras, [id]);
    const before = (await row(id)).options;
    const photo = await importPhotoProducts([{ key: "1", name: "X-Tudo", price: "23,00", priceType: "FIXED", description: "", section: "Lanches", unsure: false }]);
    expect(photo).toMatchObject({ ok: true, updated: 1 });
    expect(await row(id)).toMatchObject({ price: 2300, options: before });
    // lista pronta com item do mesmo nome: fica como está
    const ready = await addReadyItems({ items: [], extra: [{ name: "x-tudo", price: 100, menu: "items" }] });
    expect(ready).toMatchObject({ ok: true, added: 0 });
    expect(await row(id)).toMatchObject({ price: 2300, options: before });
    await setAddonItems(storeId, group.id, [], [id]);
    expect(parseOptionGroups((await row(id)).options).map((g) => g.id)).toEqual(["g1"]);
  });
});
