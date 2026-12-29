/**
 * Tela de editar aberta há mais tempo, da página ao banco: salvar por ela não desfaz o que mudou em outro aparelho.
 * A página é desenhada de verdade e o formulário dela é o que vai para a ação.
 */
import { randomUUID } from "node:crypto";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let storeId = "";
let ownerId = "";
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: ownerId }, store: await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } }) }) }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<typeof import("@/lib/public-cache")>()), revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => "/painel",
  useSearchParams: () => new URLSearchParams(),
}));

import { saveCoupon } from "@/app/painel/cupons/actions";
import CouponPage from "@/app/painel/cupons/[id]/page";
import { saveProduct } from "@/app/painel/produtos/actions";
import ProductPage from "@/app/painel/produtos/[id]/page";
import { saveDeal } from "@/app/painel/promocoes/actions";
import DealPage from "@/app/painel/promocoes/[id]/page";
import { savePortfolioItem } from "@/app/painel/trabalhos/actions";
import PortfolioPage from "@/app/painel/trabalhos/[id]/page";
import { saveVehicle } from "@/app/painel/veiculos/actions";
import VehiclePage from "@/app/painel/veiculos/[id]/page";
import type { ActionState } from "@/components/painel/action-state";

const img = (n: number) => `/api/uploads/${String(n).padStart(8, "0")}-0000-4000-8000-000000000000.webp`;
const text = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

type Page = (p: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) => Promise<ReactElement>;
/** O que o navegador mandaria ao tocar em Salvar sem mexer em nada, com a tela aberta agora */
async function open(page: unknown, id: string): Promise<FormData> {
  const html = renderToStaticMarkup(await (page as Page)({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
  const fd = new FormData();
  // campo desligado (a galeria no antes e depois) não vai
  const forms = html.slice(html.indexOf("<form")).replace(/<fieldset disabled[\s\S]*?<\/fieldset>/g, "");
  for (const [tag, attrs, inside] of forms.matchAll(/<(?:input|textarea)([^>]*)>(?:([^<]*)<\/textarea>)?/g)) {
    const at = (k: string) => attrs.match(new RegExp(` ${k}="([^"]*)"`))?.[1];
    const name = at("name");
    if (!name || (/checkbox|radio/.test(at("type") ?? "") && !attrs.includes('checked=""'))) continue;
    fd.append(name, text(tag.startsWith("<textarea") ? (inside ?? "").replace(/^\n/, "") : (at("value") ?? (at("type") === "checkbox" ? "on" : ""))));
  }
  return fd;
}
/** envia com as mudanças; o endereço do redirect quando salvou, a resposta quando recusou */
async function send(action: (p: ActionState, fd: FormData) => Promise<ActionState>, fd: FormData, over: Record<string, string> = {}): Promise<ActionState | "salvou"> {
  const out = new FormData();
  for (const [k, v] of fd) out.append(k, v);
  for (const [k, v] of Object.entries(over)) out.set(k, v);
  try {
    return await action(null, out);
  } catch (e) {
    if ((e as { to?: string }).to) return "salvou";
    throw e;
  }
}

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Aberta Vitest", email: `aberta-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: `aberta-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: category.id, name: "Aberta Vitest", state: "SP", sellsVehicles: true, status: "ACTIVE" } })).id;
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.storeDeal.deleteMany({ where: { storeId } });
  await db.portfolioItem.deleteMany({ where: { storeId } });
  await db.vehicle.deleteMany({ where: { storeId } });
  await db.coupon.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

const product = { name: "Lanche", description: "antiga", section: "Lanches", price: 3000, promoPrice: 2500, stock: 5, options: [{ id: "g1", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "Pequeno", price: 0 }, { id: "g", name: "Grande", price: 500 }] }] };
type Case = {
  page: unknown;
  action: (p: ActionState, fd: FormData) => Promise<ActionState>;
  create: () => Promise<{ id: string }>;
  /** mudança feita em outro aparelho */
  change: (id: string) => Promise<unknown>;
  read: (id: string) => Promise<unknown>;
  /** o que a pessoa muda na tela antiga, e depois de novo */
  mine: Record<string, string>;
  next: Record<string, string>;
  said: string;
};
const cases: Record<string, Case> = {
  item: {
    page: ProductPage, action: saveProduct,
    create: () => db.product.create({ data: { storeId, ...product } }),
    change: (id) => db.product.update({ where: { id }, data: { price: 4500, promoPrice: null, description: "nova" } }),
    read: (id) => db.product.findUnique({ where: { id }, omit: { updatedAt: true } }),
    mine: { tags: "aniversario" }, next: { tags: "festa" },
    said: "Este item mudou em outro aparelho ou aba depois que você abriu esta tela: descrição, preço e promoção.",
  },
  promoção: {
    page: DealPage, action: saveDeal,
    create: async () => {
      await db.product.create({ data: { storeId, ...product } });
      return db.storeDeal.create({ data: { storeId, title: "Todo dia", days: [0, 1, 2, 3, 4, 5, 6], discountType: "PERCENT", discountValue: 50 } });
    },
    change: (id) => db.storeDeal.update({ where: { id }, data: { discountValue: 5, minQty: 2 } }),
    read: (id) => db.storeDeal.findUnique({ where: { id } }),
    mine: { title: "Todo santo dia" }, next: { title: "Sempre" },
    said: "Esta promoção mudou em outro aparelho ou aba depois que você abriu esta tela: desconto.",
  },
  trabalho: {
    page: PortfolioPage, action: savePortfolioItem,
    create: () => db.portfolioItem.create({ data: { storeId, title: "Festa", images: [img(1)] } }),
    change: (id) => db.portfolioItem.update({ where: { id }, data: { images: [img(1), img(2)] } }),
    read: (id) => db.portfolioItem.findUnique({ where: { id }, omit: { updatedAt: true } }),
    mine: { title: "Festa junina" }, next: { title: "Quermesse" },
    said: "Este trabalho mudou em outro aparelho ou aba depois que você abriu esta tela: fotos.",
  },
  veículo: {
    page: VehiclePage, action: saveVehicle,
    create: () => db.vehicle.create({ data: { storeId, brand: "Marca", model: "Modelo", price: 2_590_000, images: [img(1)] } }),
    change: (id) => db.vehicle.update({ where: { id }, data: { price: 2_290_000 } }),
    read: (id) => db.vehicle.findUnique({ where: { id }, omit: { updatedAt: true } }),
    mine: { color: "Prata" }, next: { color: "Preto" },
    said: "Este veículo mudou em outro aparelho ou aba depois que você abriu esta tela: preço.",
  },
  cupom: {
    page: CouponPage, action: saveCoupon,
    create: () => db.coupon.create({ data: { storeId, code: "TESTE90", title: "Noventa por cento", discountType: "PERCENT", discountValue: 90 } }),
    change: (id) => db.coupon.update({ where: { id }, data: { discountValue: 10 } }),
    read: (id) => db.coupon.findUnique({ where: { id }, omit: { startsAt: true } }),
    mine: { title: "Só hoje na loja" }, next: { title: "Só amanhã na loja" },
    said: "Este cupom mudou em outro aparelho ou aba depois que você abriu esta tela: desconto.",
  },
};

describe.each(Object.entries(cases))("editar %s", (_, c) => {
  it("mudou em outro aparelho: não grava por cima e diz o que mudou e o que fazer", async () => {
    const { id } = await c.create();
    const old = await open(c.page, id);
    await c.change(id);
    const now = await c.read(id);
    const r = await send(c.action, old, c.mine);
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining(c.said) });
    expect((r as { message: string }).message).toContain("Copie o que você digitou, recarregue a página");
    expect(await c.read(id)).toEqual(now);
    // recarregou: salva
    expect(await send(c.action, await open(c.page, id), c.mine)).toBe("salvou");
  });

  it("salvar duas vezes seguidas, reabrindo a tela, funciona", async () => {
    const { id } = await c.create();
    expect(await send(c.action, await open(c.page, id), c.mine)).toBe("salvou");
    expect(await send(c.action, await open(c.page, id), c.next)).toBe("salvou");
    const [field, value] = Object.entries(c.next)[0];
    expect(await c.read(id)).toMatchObject({ [field]: value });
  });

  it("salvou, mas a resposta se perdeu: tocar em Salvar de novo não é conflito", async () => {
    const { id } = await c.create();
    const fd = await open(c.page, id);
    expect(await send(c.action, fd, c.mine)).toBe("salvou");
    expect(await send(c.action, fd, c.mine)).toBe("salvou");
  });

  it("tela aberta antes desta conferência existir: grava como antes", async () => {
    const { id } = await c.create();
    const fd = await open(c.page, id);
    fd.delete("opened");
    await c.change(id);
    expect(await send(c.action, fd, c.mine)).toBe("salvou");
  });
});

describe("item: o que muda sozinho não é conflito", () => {
  it("pedido que baixou o estoque, ordem e grupo da loja", async () => {
    const { id } = await db.product.create({ data: { storeId, ...product } });
    const fd = await open(ProductPage, id);
    const group = { name: "Molhos", min: 0, max: 1, choices: [{ id: "a", name: "Alho", price: 0 }] };
    const saved = await db.addonGroup.create({ data: { id: randomUUID().slice(0, 12), storeId, ...group } });
    const lib = { id: saved.id, lib: saved.id, ...group };
    await db.product.update({ where: { id }, data: { stock: 3, sortOrder: 9, options: [...product.options, lib] } });
    expect(await send(saveProduct, fd, { tags: "festa" })).toBe("salvou");
    expect(await db.product.findUnique({ where: { id } })).toMatchObject({ stock: 3, sortOrder: 9, tags: "festa", options: [{ id: "g1" }, { lib: saved.id }] });
  });

  it("preço de uma opção mudado em outro aparelho é conflito", async () => {
    const { id } = await db.product.create({ data: { storeId, ...product } });
    const fd = await open(ProductPage, id);
    const [g] = product.options;
    await db.product.update({ where: { id }, data: { options: [{ ...g, choices: [g.choices[0], { ...g.choices[1], price: 900 }] }] } });
    expect(await send(saveProduct, fd, { tags: "festa" })).toMatchObject({ ok: false, message: expect.stringContaining("esta tela: opções.") });
  });
});
