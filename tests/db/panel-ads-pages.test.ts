/** O que o lojista lê em Destaques e Desempenho: preço do convite, loja em análise, último dia do anúncio e números no singular. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false, blockPurchaseInApp: async () => null }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }) }));

const { default: DestaquesPage } = await import("@/app/painel/destaques/page");
const { default: NovoDestaquePage } = await import("@/app/painel/destaques/novo/page");
const { default: DesempenhoPage } = await import("@/app/painel/desempenho/page");
const { dayStart, localDayKey } = await import("@/lib/dates");
const { date, money } = await import("@/lib/format");

const TAG = `telas-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
let ownerId = "";
let storeId = "";

type Search = Record<string, string>;
type Page = (props: never) => Promise<React.ReactElement>;
/** a tela como texto, sem as marcas do HTML */
const read = async (page: unknown, search: Search = {}) =>
  renderToStaticMarkup(await (page as Page)({ params: Promise.resolve({}), searchParams: Promise.resolve(search) } as never))
    .replace(/<[^>]+>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("\u00a0", " ");
const as = async (data: object = {}) => {
  me = { store: (await db.store.update({ where: { id: storeId }, data, include: { category: true } })) as unknown as Record<string, unknown> };
};
/** anúncio que já acabou, para "Repetir" */
const promo = (adProductId: string, days: number) =>
  db.promotion.create({
    data: { storeId, adProductId, title: "Anúncio antigo", startsAt: new Date(Date.now() - 60 * DAY), endsAt: new Date(Date.now() - (60 - days) * DAY), days, amount: 500 * days, status: "EXPIRED" },
    select: { id: true },
  });
const event = (type: string, daysAgo = 1, source = "DIRECT") =>
  db.storeEvent.create({ data: { storeId, type, source, createdAt: new Date(Date.now() - daysAgo * DAY) } });

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const { id: categoryId } = await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId, name: "Loja das telas", status: "ACTIVE" }, select: { id: true } })).id;
  await as();
});
afterAll(async () => {
  await db.promotion.deleteMany({ where: { storeId } });
  await db.adProduct.deleteMany({ where: { type: TAG } });
  await db.coupon.deleteMany({ where: { storeId } });
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("Destaques", () => {
  it("o convite do banner mostra o preço do banner", async () => {
    const hero = await db.adProduct.findUniqueOrThrow({ where: { type: "HOME_HERO" } });
    const text = await read(DestaquesPage);
    expect(text).toContain(`Um banner na página inicial é a primeira coisa que todo mundo vê ao abrir o app e custa ${money(hero.pricePerDay).replaceAll("\u00a0", " ")} por dia.`);
  });

  it("loja em análise: a tela de comprar avisa logo, em vez de recusar no último botão", async () => {
    await as({ status: "PENDING" });
    const pending = await read(NovoDestaquePage);
    expect(pending).toContain("Sua loja ainda está em análise");
    expect(pending).toContain("Assim que for aprovada, você pode comprar destaques.");
    expect(pending).not.toContain("Onde aparecer");
    await as({ status: "ACTIVE" });
    expect(await read(NovoDestaquePage)).toContain("Onde aparecer");
  });

  it("o lugar do link ou do anúncio repetido saiu de venda: começa pela escolha do lugar, sem trocar por outro calado", async () => {
    expect(await read(NovoDestaquePage, { tipo: "HOME_HERO" })).toContain("Passo 2 de 4");
    expect(await read(NovoDestaquePage, { tipo: TAG })).toContain("Passo 1 de 4");
    const off = await db.adProduct.create({ data: { type: TAG, name: "Fora de venda", pricePerDay: 500, active: false } });
    const { id } = await promo(off.id, 3);
    expect(await read(NovoDestaquePage, { de: id })).toContain("Passo 1 de 4");
  });

  it("anúncio de um dia: o resumo antes de pagar diz 1 dia", async () => {
    const hero = await db.adProduct.findUniqueOrThrow({ where: { type: "HOME_HERO" } });
    const { id } = await promo(hero.id, 1);
    const text = await read(NovoDestaquePage, { de: id });
    expect(text).toContain("Passo 3 de 4");
    expect(text).toContain("Período1 dia");
    expect(text).not.toContain("1 dias");
  });
});

describe("Desempenho", () => {
  it("um de cada: no singular", async () => {
    await event("VIEW");
    await event("WHATSAPP_CLICK");
    await as({ ratingCount: 1, ratingAvg: 5 });
    const text = await read(DesempenhoPage, { periodo: "7" });
    expect(text).toContain("Bom começo");
    expect(text).toContain("Visita1Contato1");
    expect(text).toContain("5,0 de 1 avaliação");
    expect(text).not.toMatch(/\b1 (visitas|contatos|avaliações)/);
    // zero não ocupa lugar
    expect(text).not.toMatch(/Compartilh|Mandaram|mapa|Busca/);
  });

  it("compara com o período anterior, e só mostra o que tem", async () => {
    await event("VIEW", 8);
    const text = await read(DesempenhoPage, { periodo: "7" });
    expect(text).toContain("No mesmo ritmo");
    expect(text).not.toMatch(/[+−]0/);
  });

  it("loja sem nada no período: um convite só", async () => {
    const other = await db.store.create({ data: { slug: `${TAG}-nova`, ownerId, categoryId: String(me.store.categoryId), name: "Loja nova", status: "ACTIVE" } });
    const was = me;
    me = { store: { ...other, category: { slug: "mercados" } } as unknown as Record<string, unknown> };
    const text = await read(DesempenhoPage, { periodo: "7" });
    me = was;
    expect(text).toContain("Sem visitas nos últimos 7 dias");
    expect(text).toContain("Divulgar");
    expect(text).not.toMatch(/De onde vieram|Dia a dia|Relatório/);
  });

  it("pedido cancelado não conta", async () => {
    const order = (status: string) => db.order.create({ data: { storeId, channel: "APP", status: status as never, items: [], itemCount: 1, subtotal: 100, total: 100 } });
    await Promise.all([order("NEW"), order("CANCELLED")]);
    const text = await read(DesempenhoPage, { periodo: "7" });
    expect(text).toContain("Pedido1");
    expect(text).toContain("Relatório de pedidos");
    await db.order.deleteMany({ where: { storeId } });
  });

  it("destaque de 3 dias: o mesmo último dia em Destaques e em Desempenho", async () => {
    const hero = await db.adProduct.findUniqueOrThrow({ where: { type: "HOME_HERO" } });
    const startsAt = dayStart(localDayKey(new Date(Date.now() - 5 * DAY)));
    await db.promotion.create({
      data: { storeId, adProductId: hero.id, title: "Três dias", startsAt, endsAt: new Date(startsAt.getTime() + 3 * DAY), days: 3, amount: 4500, status: "ACTIVE", clicks: 1, impressions: 1 },
    });
    const day = (n: number) => date(new Date(startsAt.getTime() + n * DAY), { day: "2-digit", month: "short" });
    const span = `${day(0)} – ${day(2)}`;
    const ads = await read(DesempenhoPage, { periodo: "7" });
    expect(ads).toContain(span);
    expect(ads).toContain("1 clique");
    expect(ads).not.toContain("1 cliques");
    expect(ads).not.toContain("1 vistas");
    expect(await read(DestaquesPage)).toContain(span);
  });

  it("uma cópia só pela lista geral de cupons", async () => {
    await event("COUPON_COPY");
    await db.coupon.create({ data: { storeId, code: "TELAS10", title: "10% off", discountType: "PERCENT", discountValue: 10 } });
    const text = await read(DesempenhoPage, { periodo: "7" });
    expect(text).toContain("+ 1 cópia feita pela lista geral de cupons");
  });
});
