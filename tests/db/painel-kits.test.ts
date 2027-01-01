/** Painel conforme a profissão: menu, barra do celular, Criar e Início de cada tipo de loja, com o banco de verdade. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { saveClient } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";
import { getStoreChecklist } from "@/lib/queries/merchant";
import { activationRows } from "@/lib/queries/readiness";
import { panelKit } from "@/lib/painel-kit";
import { storeZone } from "@/lib/store-zone";

const state = vi.hoisted(() => ({ storeId: "", inApp: false }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/painel", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => state.inApp }));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<object>()),
  requireMerchant: async () => {
    const store = await db.store.findUniqueOrThrow({ where: { id: state.storeId }, include: { category: true, subscription: { include: { plan: true } }, owner: true } });
    return { user: store.owner, store };
  },
}));

const { default: HomePage } = await import("@/app/painel/page");
const { default: PainelLayout } = await import("@/app/painel/layout");

const TAG = `kits-${randomUUID().slice(0, 8)}`;
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["00:00", "23:59"]]])));
let ownerId = "";
let n = 0;
async function make(slug: string, data: object = {}) {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name: "Loja Exemplo", status: "ACTIVE", openingHours: HOURS, ...data } })).id;
}
const home = async (id: string, inApp = false) => {
  Object.assign(state, { storeId: id, inApp });
  return renderToStaticMarkup(await HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) } as never));
};
const menu = async (id: string, inApp = false) => {
  Object.assign(state, { storeId: id, inApp });
  return renderToStaticMarkup(await PainelLayout({ params: Promise.resolve({}), children: createElement("i") } as never));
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

/** Os nomes dos links de um pedaço da tela, na ordem */
const names = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)].map((m) => ({ href: m[1], text: m[2].replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/^\||\|$/g, "") }));
const bar = (html: string) => names(html.slice(html.lastIndexOf("<nav"))).map((a) => a.text);
const shortcuts = (html: string) => names(html.slice(html.indexOf('id="atalhos"'), html.indexOf("</section>", html.indexOf('id="atalhos"')))).map((a) => a.text.split("|")[0]);
const cells = (html: string) => {
  const from = html.indexOf('aria-labelledby="vendas"');
  return names(html.slice(from, html.indexOf("</section>", from))).map((a) => `${a.text} ${a.href}`);
};
const hrefs = (html: string) => new Set(names(html).map((a) => a.href.replaceAll("&amp;", "&")));

const NUTRI = { name: "Nutricionista Lia Prado", offersServices: true };
const PROMO = ["/painel/cupons", "/painel/promocoes", "/painel/fidelidade", "/painel/destaques", "/painel/trabalhos"];
const today = () => slotDay(new Date(), 0, storeZone("SP"));
const patient = async (storeId: string, name: string, goal = "") => {
  const r = await saveClient(storeId, { name, phone: "18990000000", data: clientDataSchema.parse({ goal }) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};

describe("loja comum", () => {
  it("segue com a barra, os atalhos e a fila de sempre", async () => {
    const id = await make("mercados");
    const m = await menu(id);
    expect(bar(m)).toEqual(["Início", "Pedidos", "Produtos"]);
    for (const h of ["/painel/produtos", ...PROMO.slice(0, 4)]) expect(hrefs(m), h).toContain(h);
    expect(m).not.toContain("Pacientes");
    const h = await home(id);
    expect(shortcuts(h)).toEqual(["Horários", "Entrega", "Cupons", "Fidelidade", "Divulgar", "Destaques"]);
    expect(shortcuts(await home(id, true)).at(-1)).toBe("Equipe");
    expect(cells(h)).toEqual(["0|Novos /painel/pedidos", "0|Em preparo /painel/pedidos?aba=ACCEPTED", "0|Prontos /painel/pedidos?aba=READY"]);
  });
});

describe("cada profissão", () => {
  it("a barra e o nome da área de itens são os do kit", async () => {
    expect(bar(await menu(await make("pizzarias")))).toEqual(["Início", "Pedidos", "Cardápio"]);
    expect(bar(await menu(await make("moda")))).toEqual(["Início", "Pedidos", "Peças"]);
    expect(bar(await menu(await make("automotivo", { sellsVehicles: true })))).toEqual(["Início", "Pedidos", "Veículos"]);
    const salon = await make("beleza", { offersServices: true, booking: { mode: "TIME" } });
    const m = await menu(salon);
    // vive da agenda: Clientes na barra, e Pedidos continua no Mais
    expect(bar(m)).toEqual(["Início", "Agenda", "Clientes"]);
    expect(hrefs(m)).toContain("/painel/pedidos");
    // saúde fala em pacientes, no mesmo endereço
    const psico = await menu(await make("saude", { trade: "psico", booking: { mode: "TIME" } }));
    expect(bar(psico)).toEqual(["Início", "Agenda", "Pacientes"]);
    expect(hrefs(psico)).toContain("/painel/clientes");
    expect(hrefs(psico)).not.toContain("/painel/pacientes");
    expect(names(m).map((a) => a.text).join()).toContain("Serviços");
    // foto de antes e depois é bloqueada em saúde: o menu não convida ninguém a isso
    expect(m).not.toContain("antes e depois");
  });
});

describe("nutricionista", () => {
  it("menu: Agenda e Pacientes na barra, propaganda guardada, e o Mais avisa do pedido novo", async () => {
    const id = await make("saude", NUTRI);
    const m = await menu(id);
    expect(bar(m)).toEqual(["Início", "Agenda", "Pacientes"]);
    for (const h of PROMO) expect(hrefs(m), h).not.toContain(h);
    expect(m).not.toContain("há itens pedindo atenção");
    await db.order.create({ data: { storeId: id, channel: "APP", status: "NEW", items: [], itemCount: 1, subtotal: 100, total: 100 } });
    expect(await menu(id)).toContain("Mais (há itens pedindo atenção)");
  });
  it("na categoria Serviços também, e o que está ligado continua à vista", async () => {
    const id = await make("servicos", { ...NUTRI, loyaltyEnabled: true });
    await db.coupon.create({ data: { storeId: id, code: "VOLTE", title: "x", discountValue: 10 } });
    await db.portfolioItem.create({ data: { storeId: id, title: "Consultório", images: [] } });
    const on = hrefs(await menu(id));
    expect(PROMO.map((h) => on.has(h))).toEqual([true, false, true, false, true]);
    await db.coupon.updateMany({ where: { storeId: id }, data: { active: false } });
    expect(hrefs(await menu(id))).not.toContain("/painel/cupons");
  });
  it("sem o cofre: Agenda e Pedidos, nada de pacientes", async () => {
    vi.stubEnv("COURIER_SECRET", "");
    try {
      const id = await make("saude", NUTRI);
      const [m, h] = [await menu(id), await home(id)];
      expect(bar(m)).toEqual(["Início", "Agenda", "Pedidos"]);
      expect(m + h).not.toMatch(/pacientes/i);
      expect(cells(h)[0]).toContain("Novos");
      expect(shortcuts(h)).toEqual(["Agenda", "Horários", "Serviços", "Divulgar", "Impressora", "Equipe"]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("Início: quem vem agora, para voltar e pacientes, só com nome e hora", async () => {
    const id = await make("saude", NUTRI);
    const [nina, rui] = [await patient(id, "Nina Rocha", "SEGREDO-OBJETIVO"), await patient(id, "Rui Lopes")];
    await db.storeClient.update({ where: { id: rui }, data: { returnOn: today() } });
    await db.storeVisit.create({ data: { storeId: id, clientId: nina, slot: `${today()}|23:00`, minutes: 59, kind: "FIRST" } });
    // o nome do serviço do pedido diz o que a pessoa trata
    const product = await db.product.create({ data: { storeId: id, name: "Consulta para diabetes", price: 100, imageUrl: "/x-diabetes.png" } });
    await db.order.create({ data: { storeId: id, channel: "APP", status: "NEW", customerName: "Caio Reis", lines: { create: { productId: product.id, name: product.name, unitPrice: 100, qty: 1 } }, items: [{ productId: "x", name: "Consulta para diabetes", price: 100, qty: 1 }], itemCount: 1, subtotal: 100, total: 100 } });
    const h = await home(id);
    expect(cells(h)).toEqual(["1|Vem hoje /painel/agenda", "1|Para voltar /painel/pacientes?filtro=voltar", "2|Pacientes /painel/pacientes"]);
    expect(shortcuts(h)).toEqual(["Pacientes", "Para voltar", "Horários", "Serviços", "Divulgar", "Equipe"]);
    expect(h).toContain("Nina Rocha");
    expect(h).toContain("Caio");
    expect(h).not.toMatch(/SEGREDO|diabetes|Primeira consulta/);
    expect(h).not.toContain("Os de baixo são de outros dias");
    for (const p of ["/painel/cupons", "/painel/destaques", "/painel/fidelidade"]) expect(h, p).not.toContain(p);
  });
  it("mudou de profissão: as fichas e a agenda continuam no menu, e o Início é o do ramo novo", async () => {
    const id = await make("pizzarias", { name: "Pizzaria Exemplo", trade: "other", clientsTermsAt: new Date() });
    await patient(id, "Nina Rocha");
    const m = await menu(id);
    expect(bar(m)).toEqual(["Início", "Pedidos", "Cardápio"]);
    expect(names(m)).toContainEqual({ href: "/painel/pacientes", text: expect.stringContaining("Pacientes") });
    expect(hrefs(m)).toContain("/painel/agenda");
    const h = await home(id);
    expect(cells(h).map((c) => c.split(" /")[0])).toEqual(["0|Novos", "0|Em preparo", "0|Prontos"]);
    expect(shortcuts(h)).toEqual(["Horários", "Entrega", "Adicionais", "Promoção", "Impressora", "Divulgar"]);
  });
  it("ficha de outra loja não entra na conta", async () => {
    await patient(await make("saude", NUTRI), "Outra Pessoa");
    const h = await home(await make("saude", NUTRI));
    expect(cells(h)[2]).toBe("0|Pacientes /painel/pacientes");
    expect(h).not.toContain("Outra Pessoa");
  });
  it("primeiros passos: o Início e o convite do admin contam igual", async () => {
    const id = await make("saude", NUTRI);
    await patient(id, "Nina Rocha");
    const s = await db.store.findUniqueOrThrow({ where: { id }, include: { category: true } });
    const own = await getStoreChecklist(s, panelKit(s, true));
    expect(own.items.map((i) => i.key)).toEqual(["produtos", "logo", "horarios", "descricao", "paciente", "divulgar"]);
    expect(own.items.find((i) => i.key === "paciente")?.done).toBe(true);
    const row = (await activationRows()).find((r) => r.id === id);
    expect(row?.checklist).toEqual(own);
  });
});
