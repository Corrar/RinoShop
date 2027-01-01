/** Relatório de pedidos: serviço sob orçamento não tem valor, então não derruba o ticket médio nem aparece como R$ 0,00. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { getAvgTicket } from "@/lib/loyalty-server";
import { getOrderInsights } from "@/lib/queries/merchant";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("next/navigation", () => ({ usePathname: () => "/painel/pedidos/relatorio", useRouter: () => ({ replace() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
const { default: ReportPage } = await import("@/app/painel/pedidos/relatorio/page");

const TAG = `relatorio-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let storeId = "";
let n = 0;
type Item = { name: string; unitPrice: number; priceType?: "QUOTE"; measure?: object };
const cut: Item = { name: "Corte feminino", unitPrice: 6000 };
const bride: Item = { name: "Dia da noiva", unitPrice: 0, priceType: "QUOTE" };
const order = (items: Item[], over: { total?: number; deliveryCharged?: number; discount?: number; status?: "NEW"; channel?: string } = {}) => {
  const subtotal = items.reduce((s, i) => s + i.unitPrice, 0);
  return db.order.create({
    data: {
      storeId, channel: "APP", status: "COMPLETED", number: ++n, mode: "PICKUP", itemCount: items.length, subtotal, total: subtotal, customerName: "Ana", customerPhone: "",
      items: items.map((i) => ({ productId: i.name, qty: 1, note: "", options: [], ...i })),
      ...over,
    },
  });
};
const html = async () => renderToStaticMarkup(await ReportPage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) })).replace(/\u00a0/g, " ");

beforeAll(async () => {
  const cat = await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: cat.id, name: "Salão", status: "ACTIVE" } })).id;
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
});
afterEach(async () => {
  await db.order.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

it("ticket médio só dos pedidos com valor, e o serviço sob orçamento sem R$ 0,00", async () => {
  for (let i = 0; i < 4; i++) await order([cut]);
  await order([bride]);
  // no endereço: só o deslocamento tem preço, e ele não é o valor do serviço
  await order([bride], { total: 1000, deliveryCharged: 1000 });
  const data = await getOrderInsights(storeId, 30);
  expect(data).toMatchObject({ valued: 6, priced: 4, avgTicket: 6000, revenue: 25000 });
  const page = await html();
  expect(page).toContain("em 4 com valor");
  expect(page).toContain("2 un.");
  expect(page).not.toContain("R$ 0,00");
});

it("pedido todo pago com prêmio tem preço: continua na conta", async () => {
  await order([cut]);
  await order([cut], { total: 0, discount: 6000 });
  expect(await getOrderInsights(storeId, 30)).toMatchObject({ priced: 2, avgTicket: 3000 });
});

it("ticket médio do cartão fidelidade também não conta o serviço sob orçamento", async () => {
  await order([cut]);
  await order([bride]);
  expect(await getAvgTicket(storeId)).toBe(6000);
});

it("só orçamento no período: o valor não aparece, nem como R$ 0,00", async () => {
  await order([bride]);
  expect(await getOrderInsights(storeId, 30)).toMatchObject({ valued: 1, priced: 0, avgTicket: 0 });
  const page = await html();
  expect(page).toContain("Dia da noiva");
  expect(page).not.toMatch(/Valor<|Ticket médio/);
  expect(page).not.toContain("R$ 0,00");
});

it("item por kg soma o peso, não as unidades", async () => {
  const cake: Item = { name: "Bolo por kg", unitPrice: 12000, measure: { unit: "kg", asked: 2000, amount: 2000, rate: 6000, weigh: true, done: true } };
  for (let i = 0; i < 3; i++) await order([cake]);
  const page = await html();
  expect(page).toContain("6 kg");
  expect(page).not.toContain("3 un.");
});

it("sem o aceite da loja o pedido conta, mas o valor ainda não é venda", async () => {
  await order([cut]);
  await order([cut], { status: "NEW" });
  // registro antigo do WhatsApp: nunca sai de NEW e é venda
  await order([cut], { status: "NEW", channel: "WHATSAPP" });
  const data = await getOrderInsights(storeId, 30);
  expect(data).toMatchObject({ valued: 3, priced: 2, revenue: 12000, avgTicket: 6000 });
  expect(data.top[0]).toMatchObject({ orders: 3, revenue: 12000 });
});
