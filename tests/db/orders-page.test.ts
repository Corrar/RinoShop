/**
 * "Pedidos" de quem tem conta: resumo e estrelas de "Como foi?".
 * Cria contas e lojas próprias (prefixo TAG) e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const ctx = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/pedidos" }));
// a foto do mascote só ganha tamanho no build do Next
vi.mock("@/components/brand/mascot", () => ({ Mascot: () => null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ctx.user }));
// a consulta ao vivo só roda no navegador: aqui, o que a página manda ela seguir
vi.mock("@/components/site/live-refresh", () => ({ LiveRefresh: (p: { orders: unknown }) => createElement("i", { "data-live": JSON.stringify(p.orders) }) }));

const { default: OrdersPage } = await import("@/app/(site)/pedidos/page");
const { canAskReview } = await import("@/lib/ratings");

const TAG = `peds-${randomUUID().slice(0, 8)}`;
let n = 0;
let owner = "", store = "", other = "";
const user = async (role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") =>
  (await db.user.create({ data: { name: `Pessoa ${++n}`, email: `${TAG}-${n}@teste.vitraa`, passwordHash: "x", role }, select: { id: true } })).id;
const order = async (storeId: string, userId: string, over: { status?: "ACCEPTED" | "COMPLETED" | "CANCELLED"; at?: Date; preferredSlot?: string } = {}) => {
  const { at = new Date(), status = "COMPLETED", ...rest } = over;
  return (
    await db.order.create({
      data: {
        storeId, userId, channel: "APP", status, number: 900_000_000 + ++n, mode: "PICKUP", items: [{ productId: "p", name: "X-Burguer", qty: 1, unitPrice: 1500, note: "", options: [] }],
        itemCount: 1, subtotal: 1500, total: 1500, createdAt: at, completedAt: status === "COMPLETED" ? at : null, ...rest,
      },
      select: { id: true },
    })
  ).id;
};
/** a página de uma pessoa, em texto corrido */
const pageOf = async (id: string) => {
  ctx.user = { id };
  return renderToStaticMarkup(await OrdersPage()).replace(/\u00a0/g, " ");
};

beforeAll(async () => {
  owner = await user("MERCHANT");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const shop = async () =>
    (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId: owner, categoryId: category.id, name: `Loja ${TAG} ${n}`, whatsapp: "18990000000", city: "Rinópolis", state: "SP", status: "ACTIVE" }, select: { id: true } })).id;
  [store, other] = [await shop(), await shop()];
});
beforeEach(() => {
  ctx.user = null;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [store, other] } } });
  await db.store.deleteMany({ where: { id: { in: [store, other] } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("seu resumo", () => {
  it("a loja em que o único pedido foi cancelado não entra na conta", async () => {
    const ana = await user();
    await order(store, ana);
    await order(store, ana);
    await order(other, ana, { status: "CANCELLED" });
    const html = await pageOf(ana);
    expect(html).toContain("Somando os pedidos que não foram cancelados.");
    expect([...html.matchAll(/<dt[^>]*>([^<]+)<\/dt><dd[^>]*>([^<]+)<\/dd>/g)].slice(0, 3).map((m) => `${m[2]} ${m[1]}`)).toEqual(["2 pedidos", "R$ 30,00 no total", "1 loja"]);
  });
});

describe("como foi?", () => {
  it("pede nota só a quem a loja aceitaria: nem ao dono nem à equipe, mas sim a quem já saiu", async () => {
    const people = { cliente: await user(), dono: owner, atendente: await user(), entregador: await user(), saiu: await user() };
    const join = (userId: string, role: "ATTENDANT" | "COURIER", removedAt: Date | null = null) =>
      db.storeStaff.create({ data: { storeId: store, userId, role, name: "x", joinedAt: new Date(), removedAt } });
    await join(people.atendente, "ATTENDANT");
    await join(people.entregador, "COURIER");
    await join(people.saiu, "ATTENDANT", new Date());
    const asks: Record<string, boolean> = {};
    for (const [who, id] of Object.entries(people)) {
      const o = await order(store, id);
      asks[who] = (await pageOf(id)).includes("Como foi?");
      // a mesma resposta da tela do pedido
      expect([who, asks[who]]).toEqual([who, await canAskReview(store, o, id)]);
    }
    expect(asks).toEqual({ cliente: true, dono: false, atendente: false, entregador: false, saiu: true });
  });
});

describe("pedido em andamento", () => {
  it("agendado aceito: o título e a etapa dizem o mesmo antes da hora e perto dela", async () => {
    // a hora combinada, no relógio de Rinópolis (UTC-3)
    const slot = (min: number) => new Date(Date.now() + (min - 180) * 60_000).toISOString().slice(0, 16).replace("T", "|");
    const words = (html: string) => [html.match(/<p class="mt-3\.5[^"]*">([^<]+)<\/p><ol/)?.[1], html.match(/aria-current="step">.*?<span class="mt-1 [^"]*">([^<]+)</)?.[1]];
    const [ana, bia] = [await user(), await user()];
    await order(store, ana, { status: "ACCEPTED", preferredSlot: slot(300) });
    await order(store, bia, { status: "ACCEPTED", preferredSlot: slot(20) });
    expect(words(await pageOf(ana))).toEqual(["Agendado", "Confirmado"]);
    expect(words(await pageOf(bia))).toEqual(["Em preparo", "Em preparo"]);
  });

  it("segue ao vivo só o que está em aberto, com o que o cartão mostra", async () => {
    const ana = await user();
    await order(store, ana);
    const follows = async () => {
      const m = (await pageOf(ana)).match(/data-live="([^"]*)"/);
      return m && JSON.parse(m[1].replaceAll("&quot;", '"'));
    };
    expect(await follows()).toBeNull();
    const [now, later] = [await order(store, ana, { status: "ACCEPTED" }), await order(store, ana, { status: "ACCEPTED", preferredSlot: "2030-06-10|18:30" })];
    expect(await follows()).toEqual([
      { id: later, status: "ACCEPTED", scheduledAhead: true, total: 1500, slot: null },
      { id: now, status: "ACCEPTED", scheduledAhead: false, total: 1500, slot: null },
    ]);
  });
});
