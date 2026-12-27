/** O que a comanda precisa do servidor: seção do item, pedidos do cliente na loja, logo e CNPJ (nunca o CPF). */
import { randomUUID } from "node:crypto";
import { isValidElement, type ReactNode } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type U = { id: string; role: string; name: string; phone: null };
let me: U | null = null;
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getCurrentUser: async () => me,
  renewSession: async () => undefined,
  requireUser: async () => me,
  requireMerchant: async () => ({ user: me, store: await db.store.findFirstOrThrow({ where: { ownerId: me!.id }, include: { category: true, subscription: { include: { plan: true } } } }) }),
}));

const { advanceOrder, cancelOrderByStore, createAppOrder, deleteOrderByStore, getBoardOrder, getOrderBoard, getUserOrders, readOrderItems, searchStoreOrders } = await import("@/lib/orders");
type CheckoutInput = import("@/lib/orders").CheckoutInput;
const { GET } = await import("@/app/api/painel/pedidos/route");
const { sampleProducts } = await import("@/lib/printer/sample");

// números inventados, com dígitos válidos
const CPF = "52998224725";
const CNPJ = "11222333000181";
const TAG = `comanda-${randomUUID().slice(0, 8)}`;
const PHONE = "18990007001";
const LOGO = "/imagens/logo-teste.png";
let owner: U, clerk: U;
let store = "", other = "", burger = "", loose = "", foreign = "";

const input = (over: Partial<CheckoutInput> = {}, phone = PHONE): CheckoutInput => ({
  idemKey: randomUUID(),
  storeId: store,
  lines: [{ productId: burger, qty: 1, note: "" }],
  mode: "PICKUP",
  coupon: null,
  customer: { name: "Cliente Teste", phone, address: "", reference: "" },
  payment: "CASH",
  changeFor: null,
  ...over,
});
const elsewhere = (phone = PHONE) => input({ storeId: other, lines: [{ productId: foreign, qty: 1, note: "" }] }, phone);
const count = async (id: string, s = store) => (await getBoardOrder(s, id))?.customerOrders;

beforeAll(async () => {
  const user = async (name: string, role: "MERCHANT" | "CUSTOMER"): Promise<U> => {
    const u = await db.user.create({ data: { name, email: `${TAG}-${name}@teste.local`, passwordHash: "x", role }, select: { id: true } });
    return { ...u, role, name, phone: null };
  };
  [owner, clerk] = [await user("dona", "MERCHANT"), await user("balcao", "CUSTOMER")];
  const boss = await user("outra", "MERCHANT");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const shop = async (slug: string, ownerId: string) => (await db.store.create({ data: { slug, ownerId, categoryId: category.id, name: "Lanches Exemplo", logoUrl: LOGO }, select: { id: true } })).id;
  [store, other] = [await shop(TAG, owner.id), await shop(`${TAG}-b`, boss.id)];
  const product = async (storeId: string, name: string, section?: string) => (await db.product.create({ data: { storeId, name, price: 2000, ...(section ? { section } : {}) }, select: { id: true } })).id;
  [burger, loose, foreign] = [await product(store, "X-Exemplo", "Hambúrgueres"), await product(store, "Suco"), await product(other, "Bolo", "Doces")];
  await db.storeStaff.create({ data: { storeId: store, name: "Balcão", role: "ATTENDANT", userId: clerk.id, joinedAt: new Date() } });
});
beforeEach(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [store, other] } } });
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  const where = { storeId: { in: [store, other] } };
  await db.order.deleteMany({ where });
  await db.storeEvent.deleteMany({ where });
  await db.storeStaff.deleteMany({ where });
  await db.product.deleteMany({ where });
  await db.store.deleteMany({ where: { id: { in: [store, other] } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("seção do cardápio no item", () => {
  it("é copiada na hora do pedido: trocar a seção depois não muda a comanda", async () => {
    const o = await createAppOrder(input({ lines: [{ productId: burger, qty: 1, note: "" }, { productId: loose, qty: 1, note: "" }] }), null);
    await db.product.update({ where: { id: burger }, data: { section: "Promoções" } });
    try {
      expect((await getBoardOrder(store, o.id))!.items.map((i) => i.section)).toEqual(["Hambúrgueres", "Destaques"]);
    } finally {
      await db.product.update({ where: { id: burger }, data: { section: "Hambúrgueres" } });
    }
  });

  it("o reenvio igual continua sendo o mesmo pedido, mesmo com a seção trocada no meio", async () => {
    const i = input({ expectedTotal: 2000 });
    const a = await createAppOrder(i, null);
    await db.product.update({ where: { id: burger }, data: { section: "Promoções" } });
    try {
      const b = await createAppOrder(i, null);
      expect(b).toMatchObject({ id: a.id, total: 2000, resent: true });
      expect(b.changed).toBeUndefined();
    } finally {
      await db.product.update({ where: { id: burger }, data: { section: "Hambúrgueres" } });
    }
  });

  it("vai no pedido de quem tem conta sem mudar preço nem o que serve para pedir de novo", async () => {
    await createAppOrder(input(), clerk.id);
    const [o] = await getUserOrders(clerk.id);
    expect(o.items).toEqual([{ productId: burger, name: "X-Exemplo", qty: 1, unitPrice: 2000, note: "", options: [], section: "Hambúrgueres" }]);
  });

  it("lê com cuidado: texto em uma linha, com limite; pedido antigo ou valor estranho fica sem seção", () => {
    const read = (section?: unknown) => readOrderItems([{ productId: "p", name: "X", qty: 1, unitPrice: 1, note: "", options: [], section }])[0];
    expect(read("  Porções\n\u0007 e\tcaldos ").section).toBe("Porções e caldos");
    expect(read("🍔".repeat(200)).section).toBe("🍔".repeat(60));
    for (const s of [undefined, null, 7, {}, "", " \n "]) expect(read(s)).not.toHaveProperty("section");
  });

  it("os produtos da prévia da impressora também levam a seção", async () => {
    expect(await sampleProducts(store)).toEqual([
      { name: "X-Exemplo", price: 2000, section: "Hambúrgueres" },
      { name: "Suco", price: 2000, section: "Destaques" },
    ]);
  });
});

describe("total de pedidos do cliente", () => {
  it("conta este e os outros do mesmo telefone nesta loja, nunca os de outra loja nem de outro telefone", async () => {
    const a = await createAppOrder(input(), null);
    expect(await count(a.id)).toBe(1);
    const theirs = await createAppOrder(elsewhere(), null);
    await createAppOrder(elsewhere(), null);
    await createAppOrder(input({}, "18990007002"), null);
    expect(await count(a.id)).toBe(1);
    expect(await count(theirs.id, other)).toBe(2);
    // com conta ou sem, o cliente é o telefone
    const b = await createAppOrder(input(), clerk.id);
    expect([await count(a.id), await count(b.id)]).toEqual([2, 2]);
    // concluído há tempo já saiu do quadro, mas continua contando
    await db.order.update({ where: { id: a.id }, data: { status: "COMPLETED", completedAt: new Date(0) } });
    const board = await getOrderBoard(store);
    expect(board.map((o) => o.id)).not.toContain(a.id);
    expect(board.find((o) => o.id === b.id)!.customerOrders).toBe(2);
  });

  it("cancelado, apagado e o antigo do WhatsApp não contam; no próprio cancelado não há número", async () => {
    const [a, b, c] = [await createAppOrder(input(), null), await createAppOrder(input(), null), await createAppOrder(input(), null)];
    await db.order.create({ data: { storeId: store, channel: "WHATSAPP", items: [], itemCount: 0, subtotal: 0, total: 0, customerPhone: PHONE } });
    expect(await count(a.id)).toBe(3);
    await cancelOrderByStore(store, b.id, "Teste");
    await deleteOrderByStore(store, c.id);
    expect([await count(a.id), await count(b.id)]).toEqual([1, null]);
  });

  it("sem telefone (conta excluída) ninguém é somado com ninguém", async () => {
    const [a, b] = [await createAppOrder(input(), null), await createAppOrder(input(), null)];
    await db.order.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { customerPhone: "" } });
    expect(await count(a.id)).toBeNull();
  });

  it("uma consulta só para o quadro inteiro; a busca do histórico não conta", async () => {
    for (const p of ["1", "2", "3", "4"]) await createAppOrder(input({}, `1899000800${p}`), null);
    const spy = vi.spyOn(db.order, "groupBy");
    expect((await getOrderBoard(store)).map((o) => o.customerOrders)).toEqual([1, 1, 1, 1]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await searchStoreOrders(store, "")).every((o) => o.customerOrders === null)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("consulta do quadro: 'nada mudou' não conta de novo; pedido novo do cliente atualiza o número", async () => {
    me = owner;
    const get = async (v = "") => (await GET(new Request(`http://x/api/painel/pedidos?v=${v}`))).json();
    await createAppOrder(input(), null);
    const first = await get();
    expect(first.orders[0]).toMatchObject({ customerOrders: 1, etaMinutes: null, acceptedAt: null, courier: null });
    const spies = [vi.spyOn(db.order, "groupBy"), vi.spyOn(db.order, "findMany")];
    expect(await get(first.version)).toEqual({ unchanged: true, version: first.version });
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    const b = await createAppOrder(input(), null);
    await advanceOrder(store, b.id, "NEW", 30);
    const next = await get(first.version);
    expect(next.orders.map((o: { customerOrders: number }) => o.customerOrders)).toEqual([2, 2]);
    expect(next.orders[0]).toMatchObject({ id: b.id, etaMinutes: 30, acceptedAt: expect.any(String) });
  });
});

describe("logo e CNPJ nas telas que imprimem", () => {
  const PRINTS = ["AutoPrint", "OrderBoard", "PrinterSettings", "OrderTicket"];
  /** o que cada componente de impressão recebe da página (é o que vai para o navegador) */
  const printProps = (node: ReactNode): [string, Record<string, unknown>][] => {
    if (Array.isArray(node)) return node.flatMap(printProps);
    if (!isValidElement<Record<string, unknown>>(node)) return [];
    const name = typeof node.type === "function" ? node.type.name : "";
    return [...(PRINTS.includes(name) ? [[name, node.props] as [string, Record<string, unknown>]] : []), ...printProps(node.props.children as ReactNode)];
  };
  const pages = async (orderId: string) => {
    const page = async (path: string, props: object) => ((await import(path)) as { default: (p: object) => Promise<ReactNode> }).default(props);
    const at = (params: object) => ({ params: Promise.resolve(params), searchParams: Promise.resolve({}) });
    me = owner;
    const mine = [
      await page("@/app/painel/layout", { children: null }),
      await page("@/app/painel/pedidos/page", at({})),
      await page("@/app/painel/impressora/page", at({})),
      await page("@/app/painel/pedidos/[id]/imprimir/page", at({ id: orderId })),
    ];
    me = clerk;
    const team = [
      await page("@/app/equipe/[slug]/page", at({ slug: TAG })),
      await page("@/app/equipe/[slug]/impressora/page", at({ slug: TAG })),
      await page("@/app/equipe/[slug]/produtos/page", at({ slug: TAG })),
      await page("@/app/equipe/[slug]/orcamentos/page", at({ slug: TAG })),
      await page("@/app/equipe/[slug]/pedido/[id]/imprimir/page", at({ slug: TAG, id: orderId })),
    ];
    return [printProps(mine), printProps(team)];
  };

  it("CNPJ sai formatado para o dono e para o atendente; CPF não sai para ninguém", async () => {
    const o = await createAppOrder(input(), null);
    await db.store.update({ where: { id: store }, data: { document: CNPJ } });
    const [mine, team] = await pages(o.id);
    expect(mine.map(([n]) => n).sort()).toEqual(["AutoPrint", "OrderBoard", "OrderTicket", "PrinterSettings"]);
    expect(team.map(([n]) => n).sort()).toEqual(["AutoPrint", "AutoPrint", "AutoPrint", "AutoPrint", "OrderBoard", "OrderTicket", "PrinterSettings"]);
    for (const [, p] of [...mine, ...team]) expect(p).toMatchObject({ storeName: "Lanches Exemplo", service: false, logoUrl: LOGO, cnpj: "11.222.333/0001-81" });

    await db.store.update({ where: { id: store }, data: { document: CPF } });
    for (const [, p] of (await pages(o.id)).flat()) {
      expect(p.cnpj).toBeNull();
      expect(JSON.stringify(p)).not.toMatch(/52998224725|529\.982\.247-25/);
    }
  }, 60_000);
});
