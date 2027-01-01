/** Início: a agenda por período, o que tem hoje na cozinha e a profissão em um toque. Lojas e pessoas inventadas, num dia longe. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { discreetStore } from "@/lib/discreet-store";
import { homeOf } from "@/lib/home-kit";
import { loadKitchenLead } from "@/lib/home/kitchen-lead";
import { loadPeriodAgenda } from "@/lib/home/period-agenda";
import type { HomeCtx } from "@/lib/home/types";
import { homeUse } from "@/lib/home/use";
import { panelKit } from "@/lib/painel-kit";
import { packOf } from "@/lib/trade-packs";

let logged = "";
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("@/app/painel/produtos/actions", () => ({ toggleProductAvailable: async () => ({ ok: true }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<object>()), requireMerchant: async () => ({ store: await db.store.findUniqueOrThrow({ where: { id: logged }, include: { category: true } }) }) }));
const { PeriodAgenda } = await import("@/components/painel/home/period-agenda");
const { KitchenLead } = await import("@/components/painel/home/kitchen-lead");
const { confirmTrade } = await import("@/app/painel/trade-actions");

const TAG = `per-${randomUUID().slice(0, 8)}`;
const FRI = "2027-03-12";
const NOW = new Date(`${FRI}T13:00:00-03:00`);
const WEEK = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "18:00"]]])));
let ownerId = "";
let n = 0;
async function make(name: string, slug: string, data: object = {}) {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name, status: "ACTIVE", state: "SP", openingHours: WEEK, createdAt: NOW, ...data } })).id;
}
const product = (storeId: string, name: string, data: object = {}) => db.product.create({ data: { storeId, name, price: 1000, ...data } });
const order = (storeId: string, customerName: string, preferredSlot: string | null, data: object = {}) =>
  db.order.create({
    data: { storeId, channel: "APP", status: "ACCEPTED", customerName, preferredSlot, createdAt: new Date(NOW.getTime() - ++n * 1000), items: [{ productId: "x", name: "Corte da casa", unitPrice: 100, qty: 1 }], itemCount: 1, subtotal: 100, total: 100, ...data },
    select: { id: true },
  });
async function ctxOf(id: string, now = NOW): Promise<HomeCtx> {
  const store = await db.store.findUniqueOrThrow({ where: { id }, include: { category: true, extraCategory: true } });
  const kit = panelKit(store, true);
  const pack = packOf({ ...store, categorySlug: store.category.slug });
  const discreet = discreetStore(store);
  const home = homeOf(store, kit, pack, await homeUse(store, kit, { timed: false, discreet }));
  return { store, home, kit, pack, timed: false, discreet, inApp: false, now, today: FRI, tz: "America/Sao_Paulo", day: null } as unknown as HomeCtx;
}
const textOf = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
async function open(id: string, now = NOW) {
  const ctx = await ctxOf(id, now);
  const lead = await loadPeriodAgenda(ctx);
  const html = lead.data ? renderToStaticMarkup(createElement(PeriodAgenda, { data: lead.data, ctx })) : "";
  return { ...lead, group: ctx.home.group, html, text: textOf(html) };
}
const inOrder = (text: string, parts: string[]) => {
  const at = parts.map((p) => text.indexOf(p));
  expect(at, parts.join(" > ")).toEqual([...at].sort((a, b) => a - b));
  expect(at).not.toContain(-1);
};

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("agenda por período", () => {
  it("Manhã, Tarde, Noite e A combinar; quem passou da hora fica até concluir, e quem espera tem Aceitar", async () => {
    const id = await make("Barbearia do Téo", "beleza");
    await order(id, "Noemi", `${FRI}|EVENING`);
    await order(id, "Tadeu", `${FRI}|AFTERNOON`, { status: "NEW" });
    await order(id, "Mauro", `${FRI}|MORNING`);
    await order(id, "Hilda", `${FRI}|17:00`);
    await order(id, "Lauro", `${FRI}|ANY`);
    await order(id, "Solange", null);
    await order(id, "Concluída", `${FRI}|MORNING`, { status: "COMPLETED" });
    await order(id, "Cancelado", `${FRI}|MORNING`, { status: "CANCELLED" });
    await order(id, "Sem Resposta", null, { status: "NEW" });
    await order(id, "Parado", null, { createdAt: new Date(NOW.getTime() - 20 * 86_400_000) });
    await order(id, "Amanda", "2027-03-13|MORNING");
    await order(await make("Barbearia do Ivo", "beleza"), "Outra Loja", `${FRI}|MORNING`);
    const r = await open(id);
    expect(r.group).toBe("period");
    inOrder(r.text, ["Hoje", "Ver agenda", "Manhã", "Mauro", "Corte da casa", "Tarde", "Hilda", "às 17:00", "Tadeu", "Aceitar", "Noite", "Noemi", "Ver mais 2", "A combinar"]);
    for (const no of ["Concluída", "Cancelado", "Sem Resposta", "Parado", "Amanda", "Outra Loja"]) expect(r.text, no).not.toContain(no);
    expect(r.data).toMatchObject({ more: 2, empty: null });
    expect(r.cells).toMatchObject({ clients: { value: 6 }, dueTomorrow: { value: 1 } });
    expect(r).toMatchObject({ pending: true, advice: false });
    expect(r.answers).toHaveLength(1);
  });
  it("quatro pessoas à vista, e o resto abre ali mesmo", async () => {
    const id = await make("Barbearia do Téo", "beleza");
    for (let i = 0; i < 8; i++) await order(id, `Pessoa ${i}`, `${FRI}|${i < 5 ? "MORNING" : "AFTERNOON"}`);
    const r = await open(id);
    expect(r.data!.today.map((p) => p.people.length)).toEqual([4]);
    expect(r.data!.rest!.map((p) => [p.title, p.people.length])).toEqual([["Manhã", 1], ["Tarde", 3]]);
    expect(r.text).toContain("Ver mais 4");
  });
  it("hoje vazio: o próximo dia; sem ninguém, um passo na palavra da profissão", async () => {
    const id = await make("Studio Olhar Sobrancelhas", "beleza");
    await product(id, "Design");
    const none = await open(id);
    inOrder(none.text, ["Ninguém marcado hoje", "Mostre uma sobrancelha que você fez", "Ligue a hora marcada"]);
    expect(none).toMatchObject({ advice: true, pending: false });
    await db.portfolioItem.create({ data: { storeId: id, title: "Antes do evento" } });
    expect((await open(id)).text).toContain("Divulgar a loja");
    await order(id, "Amanda", "2027-03-15|AFTERNOON");
    await order(id, "Bento", "2027-03-15|MORNING");
    await order(id, "Depois", "2027-03-16|MORNING");
    const next = await open(id);
    inOrder(next.text, ["Ninguém marcado hoje", "Segunda, 15 de março", "Bento", "de manhã", "Amanda", "à tarde"]);
    expect(next.text).not.toContain("Depois");
    expect(next.text).not.toContain("Divulgar");
  });
  it("convite da hora marcada: pequeno, 30 dias, e nunca com pedido esperando", async () => {
    const id = await make("Barbearia do Téo", "beleza");
    await order(id, "Mauro", `${FRI}|MORNING`);
    expect((await open(id)).text).toContain("Ligue a hora marcada");
    expect((await open(id, new Date(NOW.getTime() + 31 * 86_400_000))).data?.invite).toBe(false);
    await order(id, "Tadeu", null, { status: "NEW" });
    expect((await open(id)).text).not.toContain("Ligue a hora marcada");
  });
  it("quem não vive da agenda só ganha o bloco quando há alguém marcado, e sem convite", async () => {
    const id = await make("Eletricista Beto", "servicos", { catalogOnRequest: false });
    const ctx = await ctxOf(id);
    const period = { ...ctx, home: { ...ctx.home, group: "period" as const, byDay: false } };
    expect((await loadPeriodAgenda(period)).data).toBeNull();
    await order(id, "Mauro", `${FRI}|MORNING`);
    expect((await loadPeriodAgenda(period)).data).toMatchObject({ invite: false, today: [{ title: "Manhã" }] });
  });
  it("saúde: o nome e o período, nunca o serviço", async () => {
    const id = await make("Psicóloga Clara Reis", "saude");
    await order(id, "Mauro", `${FRI}|15:00`, { items: [{ productId: "x", name: "Terapia para luto", unitPrice: 100, qty: 1 }] });
    await order(id, "Amanda", "2027-03-15|MORNING", { items: [{ productId: "x", name: "Terapia para luto", unitPrice: 100, qty: 1 }] });
    const r = await open(id);
    expect(r.text).toContain("Mauro");
    expect(JSON.stringify(r.data)).not.toContain("luto");
  });
});

describe("o que tem hoje", () => {
  const kitchen = async (id: string) => {
    const ctx = await ctxOf(id);
    expect(ctx.home.group).toBe("kitchen");
    const lead = await loadKitchenLead(ctx);
    return { ...lead, rows: lead.data?.rows.map((r) => r.name) ?? [], html: lead.data ? renderToStaticMarkup(createElement(KitchenLead, { data: lead.data, ctx })) : "" };
  };
  it("sem item não aparece; esgotados primeiro, depois os mais pedidos, cinco no máximo", async () => {
    const id = await make("Pastelaria da Praça", "lanches");
    expect((await kitchen(id)).data).toBeNull();
    const items: { id: string; name: string }[] = [];
    for (const name of ["Queijo", "Carne", "Pizza", "Palmito", "Frango"]) items.push(await product(id, name, { sortOrder: items.length }));
    const sell = (i: number, qty: number, data: object = {}) => order(id, "Caio", null, { lines: { create: { productId: items[i].id, name: items[i].name, unitPrice: 100, qty } }, ...data });
    await sell(4, 9);
    await sell(1, 3);
    await sell(2, 50, { status: "CANCELLED" });
    // todos à venda: os mais pedidos e, completando, a ordem do cardápio
    expect((await kitchen(id)).rows).toEqual(["Frango", "Carne", "Queijo", "Pizza", "Palmito"]);
    await product(id, "Caldo de cana", { available: false, updatedAt: NOW });
    await product(id, "Prato de outra época", { available: false, updatedAt: new Date(NOW.getTime() - 60 * 86_400_000) });
    const r = await kitchen(id);
    expect(r.rows).toEqual(["Caldo de cana", "Frango", "Carne", "Queijo", "Pizza"]);
    expect(r.html).toContain("Ver tudo");
    expect(r.html).toContain('aria-checked="false" aria-label="Caldo de cana: esgotado. Mudar para à venda"');
    expect(textOf(r.html)).toContain("9 vendidos em 30 dias");
    expect(r.html.match(/role="switch"/g)).toHaveLength(5);
  });
  it("contou e zerou: volta pela ficha, com a quantidade; e sai de Para resolver só se todos couberem", async () => {
    const id = await make("Pastelaria da Praça", "lanches");
    for (let i = 0; i < 5; i++) await product(id, `Pastel ${i}`);
    for (let i = 0; i < 3; i++) await product(id, `Zerado ${i}`, { available: false, stock: 0, updatedAt: NOW });
    const r = await kitchen(id);
    expect(r.html.match(/>Repor</g)).toHaveLength(3);
    expect(r.covers).toEqual(["esgotados"]);
    await product(id, "Zerado 3", { available: false, stock: 0, updatedAt: NOW });
    expect((await kitchen(id)).covers).toEqual([]);
  });
});

describe("profissão em um toque", () => {
  const saved = (id: string) => db.store.findUniqueOrThrow({ where: { id }, select: { trade: true, serviceKind: true } });
  it("Sim grava a profissão e o ramo só na loja logada", async () => {
    const [mine, other] = [await make("Barbearia do Téo", "beleza"), await make("Barbearia do Ivo", "beleza")];
    logged = mine;
    expect(await confirmTrade("barbeiro")).toEqual({ ok: true });
    expect(await saved(mine)).toEqual({ trade: "barbeiro", serviceKind: "beauty" });
    expect((await saved(other)).trade).toBeNull();
  });
  it("não troca a que já foi escolhida, nem aceita o que não existe ou não cabe na categoria", async () => {
    logged = await make("Espaço Téo", "beleza", { trade: "unhas" });
    await confirmTrade("barbeiro");
    expect((await saved(logged)).trade).toBe("unhas");
    logged = await make("Mercado Bom Dia", "mercados");
    for (const key of ["barbeiro", "qualquer", "", null as unknown as string]) expect((await confirmTrade(key)).ok, String(key)).toBe(false);
    expect((await saved(logged)).trade).toBeNull();
  });
});

it("papelaria de personalizados com um item por encomenda: grupo de encomendas; papelaria comum, não", async () => {
  const use = async (name: string, data: object = {}) => {
    const id = await make(name, "presentes", data);
    for (const leadTimeDays of [5, null, null]) await product(id, "Caneca", { leadTimeDays });
    return (await ctxOf(id)).home.group;
  };
  expect(await use("Ipê Personalizados")).toBe("preorder");
  expect(await use("Ipê Lembrancinhas")).toBe("preorder");
  expect(await use("Papelaria Ipê")).toBe("shop");
});
