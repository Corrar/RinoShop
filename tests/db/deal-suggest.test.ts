/** Sugestões e resultado da promoção com a loja e os pedidos no banco; e a imagem para divulgar, só da própria loja. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, weekdayOf } from "@/lib/calendar-grid";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";

let me: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me }));
const { getDealSuggestion, getDealSuggestions } = await import("@/lib/deal-suggest");
const { getDealResults } = await import("@/lib/queries/deal-results");
const { GET } = await import("@/app/api/painel/kit/[piece]/route");

const TAG = `sugere-${randomUUID().slice(0, 8)}`;
const now = new Date();
const today = slotDay(now, 0, "America/Sao_Paulo");
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, d === 1 ? [] : [["10:00", "22:00"]]])));
let owner = "";
let rival = "";
let storeId = "";
let rivalStore = "";
let seq = 0;

const order = (day: string, over: Record<string, unknown> = {}) => ({
  id: `${TAG}-${++seq}`, storeId, items: [], itemCount: 1, subtotal: 5000, total: 5000, status: "COMPLETED" as const, createdAt: new Date(`${day}T15:00:00Z`), ...over,
});
const deal = (over: Record<string, unknown> = {}) => db.storeDeal.create({ data: { storeId, title: "Teste", days: [2], sections: ["Pizzas"], minQty: 2, discountType: "FIXED", discountValue: 500, ...over } });

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: "pizzarias" }, select: { id: true } });
  const make = async (who: string) => {
    const u = await db.user.create({ data: { email: `${TAG}-${who}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    const s = await db.store.create({ data: { slug: `${TAG}-${who}`, ownerId: u.id, categoryId: category.id, name: `Massa ${who}`, city: "Rinópolis", state: "SP", status: "ACTIVE", openingHours: HOURS, deliveryAvailable: true, deliveryFee: 500 }, select: { id: true } });
    return [u.id, s.id];
  };
  [owner, storeId] = await make("a");
  [rival, rivalStore] = await make("b");
  const row = (name: string, section: string, price: number, over = {}) => ({ storeId, name, section, price, ...over });
  await db.product.createMany({
    data: [row("Calabresa", "Pizzas", 4500), row("Portuguesa", "Pizzas", 5000), row("Queijo", "Pizzas", 5500), row("Esgotada", "Pizzas", 100, { available: false }), row("Buffet", "Festas", 0, { priceType: "QUOTE" }), row("Suco", "Bebidas", 900)],
  });
});
beforeEach(async () => {
  me = { id: owner, role: "MERCHANT" };
  await db.order.deleteMany({ where: { storeId } });
  await db.storeDeal.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [storeId, rivalStore] } } });
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("sugestões", () => {
  it("sem pedidos: vem do cardápio, em dia aberto, sem o esgotado", async () => {
    const list = await getDealSuggestions(storeId);
    expect(list.map((s) => s.key)).toEqual(["junto", "secao", "entrega", "pix"]);
    expect(list[0].fill).toMatchObject({ type: "BUY", sections: ["Pizzas"], value: "5,90" });
    expect(list[0].rule).toBe("Compre 1 de Pizzas e leve 1 suco por R$ 5,90");
    for (const s of list) expect(s.fill.days).not.toContain(1);
    expect((await getDealSuggestion(storeId, "entrega"))?.fill.type).toBe("DELIVERY");
    expect(await getDealSuggestion(storeId, "dia")).toBeNull();
    expect(await getDealSuggestion(storeId, ["secao"])).toBeNull();
  });

  it("com pedidos: acha o dia fraco pelos concluídos, sem contar cancelado, novo nem o dia fechado", async () => {
    const rows = [];
    for (let i = 1; i <= 62; i++) {
      const day = addDays(today, -i);
      const w = weekdayOf(day);
      if (w === 1) continue;
      // quarta: um pedido semana sim, semana não. Nos outros dias, dois
      for (let n = 0; n < (w === 3 ? i % 2 : 2); n++) rows.push(order(day));
      if (w === 3) rows.push(order(day, { status: "CANCELLED" }), order(day, { status: "NEW" }));
    }
    await db.order.createMany({ data: rows });
    const [first] = await getDealSuggestions(storeId);
    expect(first).toMatchObject({ key: "dia", fill: { days: [3], value: "5,00", minTotal: "50,00" }, reason: "Em 8 semanas, 4 pedidos na quarta. Nos outros dias, média de 16." });
    // já tem uma nesse dia: não insiste
    await deal({ days: [3], sections: [], minQty: 1 });
    expect((await getDealSuggestions(storeId)).map((s) => s.key)).not.toContain("dia");
  });

  it("não repete a seção que já tem; a que terminou não conta", async () => {
    await deal({ days: [], startDay: addDays(today, -9), endDay: addDays(today, -9) });
    expect((await getDealSuggestions(storeId)).map((s) => s.key)).toContain("secao");
    await deal({ active: false });
    expect((await getDealSuggestions(storeId)).map((s) => s.key)).not.toContain("secao");
  });
});

it("resultado por promoção: sem os cancelados", async () => {
  const [a, b] = [await deal(), await deal()];
  await db.order.createMany({
    data: [order(today, { dealId: a.id, total: 8500, discount: 500 }), order(today, { dealId: a.id, total: 4000, discount: 1000, status: "NEW" }), order(today, { dealId: a.id, total: 9900, discount: 100, status: "CANCELLED" }), order(today)],
  });
  const r = await getDealResults(storeId);
  expect(r.get(a.id)).toEqual({ orders: 2, sold: 12500, given: 1500 });
  expect(r.has(b.id)).toBe(false);
});

describe("imagem para divulgar", () => {
  const get = (id: string) => GET(new Request(`http://x/api/painel/kit/promocao?d=${encodeURIComponent(id)}`), { params: Promise.resolve({ piece: "promocao" }) });
  it("a dona recebe a imagem; outra loja, id estranho ou sem login não", async () => {
    const d = await deal();
    const res = await get(d.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect((await get("x\0' or 1")).status).toBe(404);
    me = { id: rival, role: "MERCHANT" };
    expect((await get(d.id)).status).toBe(404);
    me = null;
    expect((await get(d.id)).status).toBe(401);
  }, 40_000);
});
