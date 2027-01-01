/** Histórico e Relatório de Pedidos: o conteúdo na frente, sem bloco zerado. Loja só deste teste. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("next/navigation", () => ({ usePathname: () => "/painel/pedidos/relatorio", useRouter: () => ({ replace() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
const { default: ReportPage } = await import("@/app/painel/pedidos/relatorio/page");
const { default: HistoryPage } = await import("@/app/painel/pedidos/historico/page");

const TAG = `telas-ped-${randomUUID().slice(0, 8)}`;
let ownerId = "", storeId = "", n = 0;
const order = (over: object = {}) =>
  db.order.create({
    data: {
      storeId, channel: "APP", status: "COMPLETED", number: ++n, mode: "PICKUP", itemCount: 1, subtotal: 1000, total: 1000, customerName: "Ana Souza", customerPhone: "18900000001",
      items: [{ productId: "p", name: "Pastel", qty: 1, unitPrice: 1000, note: "", options: [] }], ...over,
    },
  });
type Page = (props: { params: Promise<object>; searchParams: Promise<Record<string, string>> }) => Promise<React.ReactNode>;
const html = async (page: unknown, sp: Record<string, string> = {}) => renderToStaticMarkup(await (page as Page)({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) })).replace(/\u00a0/g, " ");
const plain = (h: string) => h.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

beforeAll(async () => {
  const cat = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: cat.id, name: "Loja", status: "ACTIVE" } })).id;
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
});
afterEach(() => db.order.deleteMany({ where: { storeId } }));
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

it("histórico separa por dia, e só o que fugiu do normal leva selo", async () => {
  await order();
  await order({ createdAt: new Date(Date.now() - 86_400_000), customerName: "Rui Prado" });
  await order({ createdAt: new Date(Date.now() - 9 * 86_400_000), status: "CANCELLED", customerName: "Lia Dias" });
  const page = await html(HistoryPage);
  const text = plain(page);
  expect(text.indexOf("Hoje")).toBeLessThan(text.indexOf("Ana Souza"));
  expect(text.indexOf("Ontem")).toBeLessThan(text.indexOf("Rui Prado"));
  expect(text).toContain("Cancelado");
  expect(text).not.toContain("Concluído");
  expect(text).not.toMatch(/Combinar|A combinar|Mais recentes/);
  // comanda, conversa e apagar continuam, um toque abaixo
  expect(page).toContain("/imprimir");
  expect(page).toContain("https://wa.me/5518900000001");
  expect(page).toContain("Apagar pedido");
});
it("histórico com dia marcado: fica no dia combinado, com a hora dele, e não no dia em que foi pedido", async () => {
  const day = (n: number) => slotDay(new Date(), n, "America/Sao_Paulo");
  await order({ customerName: "Nina Reis", preferredSlot: `${day(-1)}|15:00`, createdAt: new Date(Date.now() - 5 * 86_400_000) });
  await order({ customerName: "Rui Prado", createdAt: new Date(Date.now() - 3 * 86_400_000) });
  await order({ customerName: "Lia Dias", status: "ACCEPTED", preferredSlot: `${day(1)}|MORNING` });
  const text = plain(await html(HistoryPage));
  const at = ["Amanhã", "Lia Dias", "Manhã", "Ontem", "Nina Reis", "15:00", "Rui Prado"].map((t) => text.indexOf(t));
  expect(at).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  expect(text).not.toContain("Hoje");
});
it("histórico sem nada: uma frase, sem campo de busca; buscando, o campo fica", async () => {
  expect(await html(HistoryPage)).not.toContain('role="search"');
  const none = await html(HistoryPage, { q: "zzz" });
  expect(none).toContain('role="search"');
  expect(plain(none)).toContain("Nada com “zzz”");
});
it("relatório com poucos pedidos: nada zerado, nem pico de um pedido só", async () => {
  await order();
  const text = plain(await html(ReportPage));
  for (const t of ["Pedidos|1", "R$ 10,00", "Pastel"]) expect(text).toContain(t);
  expect(text).not.toMatch(/0%|Horários de pico|usaram cupom|Últimos pedidos|Itens por pedido|Ticket médio|—/);
});
it("relatório cheio mostra os horários e o ticket", async () => {
  for (let i = 0; i < 6; i++) await order({ mode: i ? "PICKUP" : "DELIVERY", couponCode: i ? null : "OI" });
  const text = plain(await html(ReportPage));
  for (const t of ["Horários de pico", "Ticket médio", "Como os clientes pedem", "usaram cupom"]) expect(text).toContain(t);
});
it("relatório vazio: uma frase e um botão", async () => {
  const text = plain(await html(ReportPage));
  expect(text).toContain("Nenhum pedido nos últimos 30 dias");
  expect(text).toContain("Revisar cardápio");
  expect(text).not.toMatch(/Criar cupom|boas-vindas/);
});
