/** Início montado por grupo: o que a loja usa de verdade, a ordem dos blocos, nada em dobro. Lojas inventadas. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { HomeCtx, Lead } from "@/lib/home/types";
import { panelKit } from "@/lib/painel-kit";
import { slotDay } from "@/lib/preferred-slot";

type Fake = Lead<Record<string, never>>;
/** o bloco de agenda e o de orçamentos de mentira: aqui se testa a página, não o que cada bloco busca */
const state = vi.hoisted(() => ({ storeId: "", agenda: null as unknown, quotes: null as unknown, ctx: null as unknown }));
const NONE: Fake = { data: null, cells: {}, covers: [] };
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/painel", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/home/day-agenda", () => ({ loadDayAgenda: async (ctx: HomeCtx) => ((state.ctx = ctx), state.agenda) }));
vi.mock("@/lib/home/quotes-lead", () => ({ loadQuotesLead: async () => state.quotes }));
vi.mock("@/components/painel/home/day-agenda", async (orig) => ({ ...(await orig<object>()), DayAgenda: () => createElement("i", null, "BLOCO-AGENDA") }));
vi.mock("@/components/painel/home/quotes-lead", () => ({ QuotesLead: () => createElement("i", null, "BLOCO-ORCAMENTOS") }));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<object>()),
  requireMerchant: async () => {
    const store = await db.store.findUniqueOrThrow({ where: { id: state.storeId }, include: { category: true, subscription: { include: { plan: true } }, owner: true } });
    return { user: store.owner, store };
  },
}));
const { default: HomePage } = await import("@/app/painel/page");
const { homeUse } = await import("@/lib/home/use");

const TAG = `home-${randomUUID().slice(0, 8)}`;
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["00:00", "23:59"]]])));
const TIMED = { offersServices: true, booking: { mode: "TIME" } };
const today = () => slotDay(new Date(), 0, "America/Sao_Paulo");
let ownerId = "";
let n = 0;
async function make(name: string, slug: string, data: object = {}) {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name, status: "ACTIVE", openingHours: HOURS, ...data } })).id;
}
const product = (storeId: string, data: object = {}) => db.product.create({ data: { storeId, name: `Item ${++n}`, price: 1000, ...data } });
const order = (storeId: string, data: object = {}) =>
  db.order.create({ data: { storeId, channel: "APP", status: "NEW", customerName: "Caio Reis", items: [{ productId: "x", name: "Corte da casa", unitPrice: 100, qty: 1 }], itemCount: 1, subtotal: 100, total: 100, ...data } });
const quote = (storeId: string) => db.quote.create({ data: { storeId, idemKey: randomUUID(), tokenHash: randomUUID(), customerName: "Caio Reis", customerPhone: "18990000000", text: "Trocar a fiação da sala" } });
const page = async (id: string) => {
  state.storeId = id;
  return renderToStaticMarkup(await HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) } as never));
};
const at = (html: string, text: string) => {
  const i = html.indexOf(text);
  expect(i, text).toBeGreaterThan(-1);
  return i;
};
beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
});
beforeEach(() => void Object.assign(state, { agenda: NONE, quotes: NONE, ctx: null }));
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("o que a loja usa de verdade", () => {
  const use = async (id: string, more = {}) => {
    const s = await db.store.findUniqueOrThrow({ where: { id }, include: { category: true } });
    return homeUse(s, panelKit(s, true), { timed: false, discreet: false, ...more });
  };
  it("orçamento: item sob orçamento à venda ou um pedido já recebido; saúde nunca", async () => {
    const id = await make("Eletricista Beto", "servicos");
    expect(await use(id)).toEqual({ timed: false, quotes: false, takesQuotes: true, customers: true, classes: false, preorder: false, empty: true });
    await product(id);
    await product(id, { priceType: "QUOTE", available: false });
    expect(await use(id)).toMatchObject({ quotes: false, empty: false });
    await quote(id);
    expect(await use(id)).toMatchObject({ quotes: true });
    expect(await use(id, { discreet: true })).toMatchObject({ quotes: false });
    const other = await make("Eletricista Ivo", "servicos");
    await product(other, { priceType: "QUOTE" });
    expect(await use(other)).toMatchObject({ quotes: true });
  });
  it("encomenda: a maior parte do que vende, ou confeitaria com algum item assim; padaria com um bolo não", async () => {
    const [bakery, sweets, gifts] = [await make("Padaria Sol", "padarias"), await make("Confeitaria da Nina", "padarias"), await make("Ateliê Ipê", "presentes")];
    for (const id of [bakery, sweets, gifts]) for (const leadTimeDays of [3, null, null]) await product(id, { leadTimeDays });
    expect([(await use(bakery)).preorder, (await use(sweets)).preorder, (await use(gifts)).preorder]).toEqual([false, true, false]);
    await product(gifts, { leadTimeDays: 5 });
    expect((await use(gifts)).preorder).toBe(true);
  });
  it("confeitaria do cadastro: Encomenda desde o começo; com nada por encomenda, volta a ser cozinha", async () => {
    const id = await make("Cantinho da Tainá", "acai-e-doces", { trade: "confeitaria" });
    expect(await use(id)).toMatchObject({ preorder: true, empty: true });
    await product(id);
    expect((await use(id)).preorder).toBe(false);
    for (const leadTimeDays of [2, null, null]) await product(id, { leadTimeDays });
    expect((await use(id)).preorder).toBe(true);
    expect((await use(await make("Bolos da Tainá", "acai-e-doces"))).preorder).toBe(false);
  });
  it("aulas: curso à venda", async () => {
    const id = await make("Escola de Música Sol", "servicos");
    await product(id);
    expect((await use(id)).classes).toBe(false);
    await product(id, { course: { format: "CLASS" } });
    expect((await use(id)).classes).toBe(true);
  });
});

describe("a página", () => {
  it("barbeiro que acabou de entrar: convite para a hora marcada e palavras de horário", async () => {
    const id = await make("Espaço do Beto", "beleza", { trade: "barbeiro", serviceKind: "beauty" });
    const h = await page(id);
    expect(at(h, "Cadastre seu primeiro serviço")).toBeLessThan(at(h, "Ligue a hora marcada"));
    expect(h).toContain("O cliente escolhe o dia e a hora.");
    expect(h).toContain('href="/painel/loja?secao=servico"');
    expect(h).toContain("já pode marcar");
    expect(h).toContain("Atendimentos pedidos hoje");
    expect(h).toContain("Nenhum horário pedido hoje");
    for (const t of ["Vendas de hoje", "Orçamentos", "Prontos"]) expect(h, t).not.toContain(t);
    // já tem serviço: o convite fica sozinho
    await product(id);
    expect(await page(id)).toContain("Ligue a hora marcada");
    // pedido esperando vem antes de conselho
    await order(id);
    expect(await page(id)).not.toContain("Ligue a hora marcada");
  });
  it("o convite não insiste: some depois de 30 dias, com a loja suspensa e com a hora marcada ligada", async () => {
    const old = new Date(Date.now() - 31 * 86_400_000);
    for (const data of [{ createdAt: old }, { status: "SUSPENDED" }, TIMED]) {
      const id = await make("Espaço do Beto", "beleza", { trade: "barbeiro", ...data });
      await product(id);
      expect(await page(id), JSON.stringify(data)).not.toContain("Ligue a hora marcada");
    }
  });
  it("loja antiga, sem a profissão gravada: o nome basta para ter a agenda do dia", async () => {
    const id = await make("Barbearia do Téo", "beleza", { createdAt: new Date(Date.now() - 400 * 86_400_000) });
    await product(id);
    await order(id, { status: "ACCEPTED", customerName: "Rui Lopes", preferredSlot: `${today()}|MORNING` });
    const h = await page(id);
    expect(h).not.toContain("Ligue a hora marcada");
    for (const t of ["Manhã", "Rui Lopes", "Atendimentos pedidos hoje"]) expect(h, t).toContain(t);
    for (const t of ["Prontos", "para atender", "Cliente hoje"]) expect(h, t).not.toContain(t);
  });
  it("aceito sem dia há muito tempo sai da agenda e vai para Para resolver", async () => {
    const id = await make("Barbearia do Téo", "beleza");
    await product(id);
    await order(id, { status: "ACCEPTED", customerName: "Rui Lopes", createdAt: new Date(Date.now() - 20 * 86_400_000) });
    const h = await page(id);
    expect(h).toContain("1 agendamento para atender");
    expect(h).not.toContain("Rui Lopes");
  });
  it("serviço por período: o atalho Agenda abre a agenda; quem marca hora e não pôs o horário vai pôr", async () => {
    expect(await page(await make("Advogada Rita", "servicos", { offersServices: true }))).toMatch(/href="\/painel\/agenda"[^>]*>(?:(?!<\/a>).)*Agenda/);
    const html = await page(await make("Psicóloga Clara", "saude", { ...TIMED, openingHours: "{}" }));
    expect(html).toContain("Falta o horário");
  });
  it("professor e eletricista não recebem convite de hora marcada", async () => {
    for (const trade of ["aulas", "eletricista"]) expect(await page(await make("Lia Reis", "servicos", { trade }))).not.toContain("Ligue a hora marcada");
  });
  it("barbeiro: o Próximo aparece enquanto o bloco não mostra a pessoa, e some quando mostra", async () => {
    const id = await make("Barbearia do Téo", "beleza", TIMED);
    await order(id, { status: "ACCEPTED", customerName: "Rui Lopes", preferredSlot: `${today()}|23:00`, slotMinutes: 59 });
    const before = await page(id);
    expect(before).toContain("Rui Lopes");
    expect(before).toContain("Atendimentos pedidos hoje");
    // o bloco recebe a agenda de hoje pronta: não busca de novo
    const ctx = state.ctx as HomeCtx;
    expect(ctx).toMatchObject({ timed: true, discreet: false, today: today(), home: { group: "timed" }, pack: { id: "barbeiro" } });
    expect((await ctx.day!).items.map((i) => i.name)).toEqual(["Rui Lopes"]);

    state.agenda = { data: {}, cells: { clients: 1, free: 4, back: 2 }, covers: ["next"] };
    const h = await page(id);
    expect(h).toContain("BLOCO-AGENDA");
    expect(h).not.toContain("Rui Lopes");
    // gente e vagas de hoje já estão no bloco
    expect(h).toContain("Para voltar");
    for (const t of ["Cliente hoje", "Livres hoje"]) expect(h).not.toContain(t);
  });
  it("a ordem: bloco principal, pedidos esperando, vendas, para resolver, atalhos", async () => {
    const id = await make("Barbearia do Téo", "beleza", TIMED);
    await order(id);
    await product(id, { available: false, stock: 0 });
    state.agenda = { data: {}, cells: {}, covers: [] };
    const h = await page(id);
    const places = ["BLOCO-AGENDA", 'id="esperando"', 'id="vendas"', 'id="resolver"', 'id="atalhos"'].map((t) => at(h, t));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    // fila vazia não vira número
    expect(h).not.toContain("Confirmados");
  });
  it("orçamento sem resposta aparece uma vez só: no bloco ou em Para resolver, nunca some", async () => {
    const id = await make("Eletricista Beto", "servicos");
    await product(id, { priceType: "QUOTE" });
    await quote(id);
    expect(await page(id)).toContain("Responder 1 orçamento");
    state.quotes = { data: {}, cells: { toAnswer: 1, waitingClient: 0, accepted: 0 }, covers: ["orcamento"] };
    const h = await page(id);
    expect(h).toContain("BLOCO-ORCAMENTOS");
    expect(h).not.toContain("Responder 1 orçamento<");
    expect(h).toContain("Para responder");
    expect(h).toContain("Serviços pedidos hoje");
    expect(h).not.toContain("Tudo em dia");
  });
  it("saúde: só nome e hora, também na psicóloga e na segunda categoria", async () => {
    const { id: health } = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
    for (const id of [await make("Psicóloga Clara Reis", "saude", TIMED), await make("Espaço Clara", "beleza", { ...TIMED, extraCategoryId: health })]) {
      const items = [{ productId: "x", name: "Terapia para luto", unitPrice: 100, qty: 1 }];
      await order(id, { items });
      await order(id, { items, status: "ACCEPTED", customerName: "Rui Lopes", preferredSlot: `${today()}|23:00`, slotMinutes: 59 });
      const h = await page(id);
      expect(h).toContain("Caio");
      expect(h).toContain("Rui Lopes");
      expect(h).not.toContain("luto");
    }
    // quem não é de saúde continua vendo o item
    const barber = await make("Barbearia do Téo", "beleza", TIMED);
    await order(barber);
    expect(await page(barber)).toContain("Corte da casa");
  });
  it("cozinha e loja comum: vendas, o que está em andamento e mais vendidos", async () => {
    for (const [name, slug] of [["Lanches do Zé", "lanches"], ["Mercado Bom Dia", "mercados"]]) {
      const id = await make(name, slug);
      const p = await product(id);
      await order(id, { status: "ACCEPTED", createdAt: new Date(), lines: { create: { productId: p.id, name: p.name, unitPrice: 100, qty: 2 } } });
      const h = await page(id);
      for (const t of ["Vendas de hoje", "Em preparo", "Recebendo pedidos"]) expect(h, name).toContain(t);
      for (const t of ["Novos", "Prontos"]) expect(h, name).not.toContain(t);
      // na cozinha, o que mais sai vem com a chave de esgotado
      const kitchen = slug === "lanches";
      expect([h.includes("O que tem hoje"), h.includes("Mais vendidos")], name).toEqual([kitchen, !kitchen]);
      expect(h.includes('role="switch" aria-checked="true" aria-label="Item'), name).toBe(kitchen);
      expect(h).not.toContain("Próximo<");
    }
  });
  it("caixa do mês: some sem nada para ver, e com anotação mostra o que sobrou", async () => {
    const id = await make("Barbearia do Léo", "beleza", TIMED);
    expect(await page(id)).not.toContain("Caixa do mês");
    await db.storeCashEntry.createMany({ data: [{ storeId: id, kind: "IN", amount: 9000, day: today(), idemKey: "a" }, { storeId: id, kind: "OUT", amount: 2500, day: today(), idemKey: "b" }] });
    const h = (await page(id)).replace(/<[^>]+>/g, "").replace(/\u00a0/g, " ");
    expect(h).toContain("Caixa do mêsSobrou R$ 65,00");
  });
});
