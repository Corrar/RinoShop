/** Início com os blocos de verdade: o que a revisão achou. Nada que espera a loja some, nada aparece em dobro. Lojas e pessoas inventadas. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { panelKit } from "@/lib/painel-kit";
import { addDays } from "@/lib/calendar-grid";
import { slotDay } from "@/lib/preferred-slot";

let storeId = "";
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/painel", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
// sem chave de aviso: o cartão de avisos não entra na conta do "Tudo em dia"
vi.mock("@/lib/push", async (orig) => ({ ...(await orig<object>()), pushPublicKey: async () => null }));
vi.mock("@/app/painel/divulgar/actions", () => ({ markKitShared: async () => undefined }));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<object>()),
  requireMerchant: async () => {
    const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true, subscription: { include: { plan: true } }, owner: true } });
    return { user: store.owner, store };
  },
}));
const { default: HomePage } = await import("@/app/painel/page");
const { homeUse } = await import("@/lib/home/use");

const TAG = `rev-${randomUUID().slice(0, 8)}`;
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["00:00", "23:59"]]])));
const TIMED = { offersServices: true, booking: { mode: "TIME" } };
const today = slotDay(new Date(), 0, "America/Sao_Paulo");
/** tudo o que a lista "Deixe a loja pronta" pede */
const READY = { logoUrl: "/logo.png", coverUrl: "/capa.png", description: "Uma loja inventada para o teste." };
let ownerId = "";
let n = 0;
async function make(name: string, slug: string, data: object = {}) {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name, status: "ACTIVE", openingHours: HOURS, ...data } })).id;
}
const product = (id: string, data: object = {}) => db.product.create({ data: { storeId: id, name: `Item ${++n}`, price: 1000, imageUrl: "/item.png", ...data } });
/** nada a fazer: lista de preparo completa */
async function ready(name: string, slug: string, data: object = {}, item: object = {}) {
  const id = await make(name, slug, { ...READY, ...data });
  for (let i = 0; i < 5; i++) await product(id, item);
  await db.coupon.create({ data: { storeId: id, code: `OI${++n}`, title: "Boas-vindas", discountValue: 10 } });
  await db.storeEvent.create({ data: { storeId: id, type: "KIT_SHARE" } });
  return id;
}
const order = (id: string, data: object = {}) =>
  db.order.create({ data: { storeId: id, channel: "APP", status: "ACCEPTED", customerName: "Caio Reis", items: [{ productId: "x", name: "Ração 10 kg", unitPrice: 100, qty: 1 }], itemCount: 1, subtotal: 100, total: 100, ...data }, select: { id: true } });
const page = async (id: string) => {
  storeId = id;
  const html = renderToStaticMarkup(await HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) } as never));
  return { html, text: html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
};
const count = (s: string, part: string) => s.split(part).length - 1;
const shortcuts = (html: string) => html.slice(html.indexOf('id="atalhos"'), html.indexOf("</nav>", html.indexOf('id="atalhos"')));
beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("pedido aceito não some", () => {
  it("pet shop que marca hora: 3 pedidos para entregar, e nada de Tudo em dia", async () => {
    const id = await ready("Pet Feliz", "pet", TIMED);
    expect((await page(id)).text).toContain("Tudo em dia");
    for (const status of ["ACCEPTED", "ACCEPTED", "READY"]) await order(id, { status, mode: "DELIVERY" });
    const { html, text } = await page(id);
    expect(text).toContain("3 pedidos para entregar");
    expect(html).toContain('href="/painel/pedidos?aba=ACCEPTED"');
    expect(text).not.toContain("Tudo em dia");
    expect(text).not.toContain("Os de baixo");
  });
  it("só prontos abre os prontos; com hora está na agenda e não conta", async () => {
    const id = await ready("Pet Feliz", "pet", TIMED);
    await order(id, { preferredSlot: `${today}|23:58`, slotMinutes: 1 });
    expect((await page(id)).text).not.toContain("para entregar");
    await order(id, { status: "READY" });
    const { html, text } = await page(id);
    expect(text).toContain("1 pedido para entregar");
    expect(html).toContain('href="/painel/pedidos?aba=READY"');
  });
  it("serralheria: aceito sem data é para fazer; o marcado já está em Trabalhos marcados", async () => {
    const id = await ready("Serralheria do Ivo", "servicos", {}, { priceType: "QUOTE" });
    await order(id, { preferredSlot: `${addDays(today, 1)}|MORNING`, customerName: "Rui Lopes" });
    expect((await page(id)).text).not.toContain("para fazer");
    await order(id);
    expect((await page(id)).text).toContain("1 serviço para fazer");
  });
  it("atendimento com hora de outro dia que ninguém concluiu: uma linha, na palavra do ramo, e nada de Tudo em dia", async () => {
    const id = await ready("Barbearia do Téo", "beleza", TIMED);
    for (const slot of [`${addDays(today, -1)}|10:00`, `${addDays(today, -2)}|MORNING`]) await order(id, { preferredSlot: slot });
    const { html, text } = await page(id);
    expect(text).toContain("2 agendamentos para concluir");
    expect(html).toContain('href="/painel/pedidos?aba=ACCEPTED"');
    for (const t of ["para atender", "Tudo em dia"]) expect(text, t).not.toContain(t);
    // o sem dia é outra pessoa: cada um é contado uma vez
    await order(id);
    const both = (await page(id)).text;
    for (const t of ["2 agendamentos para concluir", "1 agendamento para atender"]) expect(both).toContain(t);
  });
  it("roupas: a fila não está no cartão, então a linha aparece; na loja comum ela já está", async () => {
    const [clothes, market] = [await ready("Lia Modas", "moda"), await ready("Mercado Bom Dia", "mercados")];
    for (const id of [clothes, market]) await order(id, { createdAt: new Date(Date.now() - 3 * 86_400_000) });
    expect((await page(clothes)).text).toContain("1 pedido para entregar");
    const { text } = await page(market);
    expect(text).not.toContain("para entregar");
    expect(text).toContain("Os de baixo são de outros dias");
  });
  it("encomenda atrasada: nem Tudo em dia nem 'os de baixo'", async () => {
    const id = await ready("Confeitaria da Nina", "acai-e-doces", {}, { leadTimeDays: 2 });
    const ago = new Date(Date.now() - 5 * 86_400_000);
    await order(id, { leadTimeDays: 2, etaMinutes: 2 * 1440, createdAt: ago, acceptedAt: ago, customerName: "Lara Nunes" });
    const { text } = await page(id);
    expect(text).toContain("Lara Nunes");
    expect(text).not.toContain("Os de baixo");
    expect(text).not.toContain("Tudo em dia");
  });
});

describe("cartão de vendas", () => {
  const card = (html: string) => html.slice(html.indexOf('aria-labelledby="vendas"'), html.indexOf("</section>", html.indexOf('aria-labelledby="vendas"')));
  it("sem chave nem caixa, não sobra um risco solto; dia zerado não tem R$ 0,00 grande", async () => {
    const id = await ready("Barbearia do Téo", "beleza", TIMED);
    const empty = card((await page(id)).html);
    expect(empty).toContain("Nenhum horário pedido hoje");
    expect(empty).not.toContain("border-t");
    expect(empty).not.toContain("0,00");
    await db.storeCashEntry.create({ data: { storeId: id, kind: "IN", amount: 9000, day: today, idemKey: "a" } });
    expect(card((await page(id)).html)).toMatch(/border-t[^]*Caixa do mês/);
  });
  it("o que ninguém aceitou não entra no dinheiro, e o texto diz", async () => {
    const id = await ready("Confeitaria da Nina", "acai-e-doces", {}, { leadTimeDays: 2 });
    for (const data of [{ status: "NEW", total: 7000 }, { total: 4500 }]) await order(id, data);
    const text = card((await page(id)).html).replace(/<[^>]+>/g, "");
    expect(text).toContain("2 encomendas, 1 sem resposta");
    expect(text).toContain("45,00");
    expect(text).not.toContain("115,00");
    // só o que espera resposta, que já está no cartão de cima: não repete a conta
    const other = await ready("Lia Modas", "moda");
    await order(other, { status: "NEW" });
    const all = (await page(other)).text;
    for (const t of ["1 pedido esperando você", "Nenhum pedido aceito ainda"]) expect(all).toContain(t);
    expect(all).not.toContain("sem resposta");
  });
});

describe("cada pessoa uma vez só", () => {
  it("quem pediu para hoje responde na agenda; o cartão de baixo fica com os outros", async () => {
    const id = await make("Barbearia do Téo", "beleza", TIMED);
    await product(id);
    const a = await order(id, { status: "NEW", preferredSlot: `${today}|23:58`, slotMinutes: 1 });
    const only = await page(id);
    expect(count(only.html, a.id)).toBe(1);
    expect(count(only.text, "Aceitar")).toBe(1);
    expect(only.text).not.toContain("esperando você");
    const b = await order(id, { status: "NEW", customerName: "Bia Luz" });
    const both = await page(id);
    expect([count(both.html, a.id), count(both.html, b.id)]).toEqual([1, 1]);
    expect(both.text).toContain("1 agendamento esperando você");
  });
  it("advogado: nem na agenda nem nos pedidos aparece o assunto", async () => {
    const id = await make("Silva Advocacia", "servicos", TIMED);
    await product(id);
    const items = [{ productId: "x", name: "Divórcio consensual", unitPrice: 0, qty: 1 }];
    await order(id, { items, status: "NEW", preferredSlot: `${today}|23:58`, slotMinutes: 1, customerName: "Joana Lima" });
    await order(id, { items, status: "NEW", customerName: "Ivo Reis" });
    const { text } = await page(id);
    expect(text).toContain("Joana Lima");
    expect(text).toContain("Ivo");
    expect(text).not.toContain("Divórcio");
  });
});

describe("quem recebe orçamento", () => {
  const use = async (id: string) => {
    const s = await db.store.findUniqueOrThrow({ where: { id }, include: { category: true } });
    return homeUse(s, panelKit(s, true), { timed: false, discreet: false });
  };
  it("oficina fora de serviços: item sob consulta não basta; com um orçamento já recebido, vale", async () => {
    const id = await make("Mecânica do Ivo", "automotivo");
    expect(await use(id)).toMatchObject({ quotes: false, takesQuotes: true });
    await product(id, { priceType: "QUOTE" });
    expect(await use(id)).toMatchObject({ quotes: false, takesQuotes: false });
    expect((await page(id)).text).not.toContain("pede orçamento");
    await db.quote.create({ data: { storeId: id, idemKey: randomUUID(), tokenHash: randomUUID(), customerName: "Caio Reis", customerPhone: "18990000000", text: "Barulho no freio" } });
    expect(await use(id)).toMatchObject({ quotes: true });
    const { html } = await page(id);
    expect(shortcuts(html).indexOf("/painel/pedidos/orcamentos")).toBeGreaterThan(-1);
    expect(shortcuts(html).match(/href="([^"]+)"/)![1]).toBe("/painel/pedidos/orcamentos");
  });
  it("cuidadora na saúde não ganha atalho de orçamento", async () => {
    const id = await make("Cuidadora Rosa", "saude");
    await product(id);
    expect(shortcuts((await page(id)).html)).not.toContain("orcamentos");
  });
});

describe("loja sem nada cadastrado", () => {
  it.each([["Eletricista Beto", "servicos", {}, "serviço"], ["Barbearia do Téo", "beleza", TIMED, "serviço"], ["Mecânica do Ivo", "automotivo", {}, "serviço"], ["Mercado Bom Dia", "mercados", {}, "produto"]])("%s vê um passo só", async (name, slug, data, what) => {
    const { html, text } = await page(await make(name, slug, data));
    expect(count(text, `Cadastre seu primeiro ${what}`)).toBe(1);
    for (const t of ["Para resolver", "Cadastre seus primeiros", "Cadastrar um serviço", "Mostre um", "Deixe a loja pronta"]) expect(text, t).not.toContain(t);
    // o convite do assistente continua, mais discreto
    expect(html).toContain('href="/painel/assistente"');
  });
  it("com alguém marcado, o dia vem antes do conselho", async () => {
    const id = await make("Barbearia do Téo", "beleza", TIMED);
    await order(id, { preferredSlot: `${today}|23:58`, slotMinutes: 1, customerName: "Rui Lopes" });
    const { text } = await page(id);
    expect(text).toContain("Rui Lopes");
    expect(text).not.toContain("Cadastre seu primeiro");
    expect(text).toContain("Deixe a loja pronta");
  });
});

it("hora marcada sem horário de funcionamento: quem está marcado aparece, e o passo é informar horários", async () => {
  const id = await make("Barbearia do Téo", "beleza", { ...TIMED, openingHours: "{}" });
  await product(id, { durationMin: 30 });
  await order(id, { preferredSlot: `${today}|23:58`, slotMinutes: 1, customerName: "Rui Lopes" });
  const { html, text } = await page(id);
  expect(count(text, "Rui Lopes")).toBe(1);
  expect(text).toContain("Informar horários");
  expect(html).not.toContain('href="/painel/agenda');
});

it("escola sem hora marcada: número e atalho levam a telas que mostram algo", async () => {
  const id = await make("Escola de Música Sol", "servicos");
  const p = await product(id, { course: { format: "CLASS" } });
  await db.courseClass.create({ data: { storeId: id, productId: p.id, name: "Turma A", days: [0, 1, 2, 3, 4, 5, 6], start: 1438, end: 1439, seats: 10 } });
  const { html } = await page(id);
  const card = html.slice(html.indexOf('aria-labelledby="vendas"'), html.indexOf('id="atalhos"'));
  // sem aula nem matrícula hoje, nenhum número; e nunca um caminho para a agenda desligada
  expect(card).not.toContain('href="/painel/agenda"');
  expect(shortcuts(html)).toContain('href="/painel/aulas"');
  expect(shortcuts(html)).not.toContain("secao=servico");
});

it("profissão que não faz promoção: sem destaque pago nem passo de cupom", async () => {
  const [psico, barber] = [await make("Psicóloga Clara Reis", "saude", TIMED), await make("Barbearia do Téo", "beleza", TIMED)];
  for (const id of [psico, barber]) await product(id);
  const [p, b] = [await page(psico), await page(barber)];
  for (const t of ["Apareça no topo", "Crie um cupom"]) {
    expect(p.text, t).not.toContain(t);
    expect(b.text, t).toContain(t);
  }
  // nem cupom, nem trabalho em foto: seis passos
  expect(p.text).toMatch(/\d\/6\b/);
});

it("suspensa: o passo é o suporte; nada de cadastrar nem de falar com cliente, mas o pedido que espera continua", async () => {
  const id = await make("Barbearia do Téo", "beleza", { ...TIMED, status: "SUSPENDED" });
  const { text } = await page(id);
  expect(text).toContain("Fale com o suporte");
  for (const t of ["Cadastrar um serviço", "Cadastre seu primeiro", "Deixe a loja pronta", "Não sabe como cadastrar"]) expect(text, t).not.toContain(t);
  await product(id, { durationMin: 30 });
  await order(id, { status: "NEW" });
  const busy = await page(id);
  expect(busy.text).toContain("1 agendamento esperando você");
  expect(busy.html).not.toContain("Divulgar horários livres");
});

describe("chamar de volta", () => {
  const CLIENTS = 'href="/painel/clientes?filtro=voltar"';
  const marked = (storeId: string, returnOn: string, data: object = {}) => db.storeClient.create({ data: { id: randomUUID(), storeId, name: `Nina ${++n}`, phone: `1899000${1000 + n}`, data: "", light: true, returnOn, ...data } });
  it("agenda por período, hora marcada, orçamentos e encomenda: uma linha, só quando há alguém", async () => {
    const stores: [string, string, object, object][] = [["Barbearia do Téo", "beleza", {}, {}], ["Barbearia do Ivo", "beleza", TIMED, {}], ["Eletricista Beto", "servicos", {}, { priceType: "QUOTE" }], ["Confeitaria da Nina", "acai-e-doces", {}, { leadTimeDays: 2 }]];
    for (const [name, slug, data, item] of stores) {
      const id = await ready(name, slug, data, item);
      await marked(id, "2099-01-01");
      expect((await page(id)).html, name).not.toContain(CLIENTS);
      await marked(id, today);
      const { html, text } = await page(id);
      expect(count(html, CLIENTS), name).toBe(1);
      expect(text, name).toContain("1 para chamar de volta");
      expect(text, name).not.toContain("Tudo em dia");
      // nem o nome da pessoa
      expect(text, name).not.toContain("Nina 1");
      await db.store.update({ where: { id }, data: { status: "SUSPENDED" } });
      expect((await page(id)).html, `${name} suspensa`).not.toContain(CLIENTS);
    }
  });
  it("loja sem a área Clientes e ficha de paciente ficam de fora", async () => {
    const market = await ready("Mercado Bom Dia", "mercados");
    await marked(market, today);
    const barber = await ready("Barbearia do Téo", "beleza");
    await marked(barber, today, { light: false });
    for (const id of [market, barber]) expect((await page(id)).text).not.toContain("para chamar de volta");
  });
  it("com retorno pelo serviço também: uma linha só, a de Clientes, e o da Agenda segue no número Para voltar", async () => {
    const id = await ready("Barbearia do Téo", "beleza", TIMED);
    const p = await product(id, { returnDays: 30 });
    const ago = (d: number) => new Date(Date.now() - d * 86_400_000);
    await order(id, { status: "COMPLETED", customerPhone: "18990007777", createdAt: ago(33), completedAt: ago(32), lines: { create: { productId: p.id, name: p.name, unitPrice: 100, qty: 1 } } });
    const only = await page(id);
    expect(count(only.text, "para chamar de volta")).toBe(1);
    expect(count(only.html, 'href="/painel/agenda#agenda-voltar"')).toBe(2);
    await marked(id, today);
    await marked(id, today);
    const both = await page(id);
    expect(both.text).toContain("2 para chamar de volta");
    expect(count(both.text, "para chamar de volta")).toBe(1);
    expect(both.html).toContain(CLIENTS);
    expect(both.text).toContain("1 Para voltar");
    expect(count(both.html, 'href="/painel/agenda#agenda-voltar"')).toBe(1);
  });
});
