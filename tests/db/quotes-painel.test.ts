/** Orçamentos no painel e na equipe: quem responde, o que a tela mostra, os contadores e a consulta que faz tocar. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type U = { id: string; role: string; name: string };
let me: U | null = null;
const as = (u: U | null) => void (me = u);
class Redirect extends Error {}
const revalidated: string[] = [];
const notified: string[] = [];
const jobs: Promise<unknown>[] = [];
vi.mock("next/cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: (p: string) => void revalidated.push(p) }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/painel/pedidos/orcamentos",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn).catch(() => undefined)) }));
vi.mock("@/lib/quote-notify", () => ({ notifyQuoteCustomer: async (id: string) => void notified.push(id) }));
vi.mock("@/lib/auth", async (orig) => {
  const requireUser = async (roles?: string[], next?: string) => {
    if (!me) throw new Redirect(`/entrar?next=${next}`);
    if (roles && !roles.includes(me.role)) throw new Redirect("/");
    return me;
  };
  return {
    ...(await orig<object>()),
    getCurrentUser: async () => me,
    requireUser,
    requireMerchant: async () => {
      const user = await requireUser(["MERCHANT", "ADMIN"]);
      const store = await db.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, include: { category: true, subscription: { include: { plan: true } } } });
      if (!store) throw new Redirect("/cadastro/empresa");
      return { user, store };
    },
  };
});

const { answerQuoteAction, refuseQuoteAction, deleteQuoteAction } = await import("@/app/painel/pedidos/orcamentos/actions");
const { default: OwnerPage } = await import("@/app/painel/pedidos/orcamentos/page");
const { default: TeamPage } = await import("@/app/equipe/[slug]/orcamentos/page");
const { default: HomePage } = await import("@/app/painel/page");
const { default: PainelLayout } = await import("@/app/painel/layout");
const { GET } = await import("@/app/api/painel/pedidos/route");
const { decideQuote, quoteToken } = await import("@/lib/quotes");

const TAG = `orcp-${randomUUID().slice(0, 8)}`;
let owner: U, other: U, ana: U, joao: U;
let storeId = "", otherStoreId = "";

const user = (name: string, role: "MERCHANT" | "CUSTOMER" = "CUSTOMER"): Promise<U> =>
  db.user.create({ data: { email: `${TAG}-${name}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true, role: true, name: true } });
const quote = (over: Record<string, unknown> = {}) =>
  db.quote.create({
    data: { storeId, text: "Pintar a sala\nDuas paredes", wishDate: "até sexta", customerName: "Marina Souza", customerPhone: "18991234567", tokenHash: "x", idemKey: `k-${randomUUID()}`, ...over },
  });
const row = (id: string) => db.quote.findUniqueOrThrow({ where: { id } });
const reply = (quoteId: string, over: Record<string, unknown> = {}) => answerQuoteAction({ quoteId, seen: null, priceMin: "150,00", priceMax: "", term: "", answer: "", ...over });
const poll = async (q = "") => (await GET(new Request(`http://x/api/painel/pedidos${q}`))).json();
const ownerHtml = async (sp: Record<string, string> = {}) =>
  renderToStaticMarkup(await OwnerPage({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) }));
const teamHtml = async (sp: Record<string, string> = {}, slug = TAG) =>
  renderToStaticMarkup(await TeamPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(sp) }));
const text = (html: string) => html.replace(/<!-- -->|<[^>]+>/g, " ").replace(/\s+/g, " ");

beforeAll(async () => {
  [owner, other, ana, joao] = await Promise.all([user("Dona", "MERCHANT"), user("Outro", "MERCHANT"), user("Ana"), user("Joao")]);
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  const mk = (slug: string, ownerId: string) =>
    db.store.create({ data: { slug, ownerId, categoryId: c.id, name: `Pinturas ${slug}`, whatsapp: "18990000000", city: "Rinópolis", state: "SP", status: "ACTIVE" }, select: { id: true } });
  storeId = (await mk(TAG, owner.id)).id;
  otherStoreId = (await mk(`${TAG}-b`, other.id)).id;
  const join = (userId: string, role: "ATTENDANT" | "COURIER") => db.storeStaff.create({ data: { storeId, userId, name: role, role, joinedAt: new Date() } });
  await join(ana.id, "ATTENDANT");
  await join(joao.id, "COURIER");
});
beforeEach(async () => {
  await Promise.all(jobs.splice(0));
  revalidated.length = notified.length = 0;
  await db.quote.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  as(owner);
});
afterAll(async () => {
  await Promise.all(jobs.splice(0));
  const stores = { storeId: { in: [storeId, otherStoreId] } };
  await db.quote.deleteMany({ where: stores });
  await db.storeStaff.deleteMany({ where: stores });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherStoreId] } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("responder", () => {
  it("dono e atendente respondem; o cliente é avisado e as duas áreas se atualizam", async () => {
    for (const who of [owner, ana]) {
      as(who);
      notified.length = revalidated.length = 0;
      const { id } = await quote();
      expect(await reply(id, { priceMax: "1.200", term: " 3   dias ", answer: "Tinta inclusa" })).toMatchObject({ ok: true });
      expect(await row(id)).toMatchObject({ status: "ANSWERED", priceMin: 15000, priceMax: 120000, term: "3 dias", answer: "Tinta inclusa" });
      await Promise.all(jobs.splice(0));
      expect(notified).toEqual([id]);
      expect(revalidated).toEqual(["/painel", "/equipe"]);
    }
  });

  it("outra loja, entregador e quem saiu da conta não respondem, não recusam e não ficam sabendo de nada", async () => {
    const { id } = await quote();
    for (const who of [other, joao, null]) {
      as(who);
      expect(await reply(id)).toMatchObject({ ok: false, message: expect.stringContaining("não tem acesso") });
      expect((await refuseQuoteAction({ quoteId: id, seen: null, reason: "" })).ok).toBe(false);
    }
    expect((await row(id)).status).toBe("NEW");
    expect(jobs).toHaveLength(0);
  });

  it("sem preço vale com recado (A combinar); sem os dois, o erro aponta o campo e nada muda", async () => {
    const { id } = await quote();
    expect((await reply(id, { priceMin: "" })).errors).toEqual({ priceMin: "Informe o preço ou escreva um recado." });
    expect((await reply(id, { priceMin: "200", priceMax: "100" })).errors?.priceMax).toContain("maior que o primeiro");
    expect((await reply(id, { priceMin: "", priceMax: "100" })).errors?.priceMin).toContain("preço inicial");
    expect((await reply(id, { priceMin: "0" })).errors?.priceMin).toContain("maior que zero");
    expect((await reply(id, { term: "x".repeat(81) })).errors?.term).toBe("Use no máximo 80 letras.");
    expect((await row(id)).status).toBe("NEW");
    expect((await reply(id, { priceMin: "", answer: "Preciso ver antes" })).ok).toBe(true);
    expect(await row(id)).toMatchObject({ status: "ANSWERED", priceMin: null, answer: "Preciso ver antes" });
  });

  it("corrige enquanto o cliente não decide; quem não viu a resposta do outro confere antes", async () => {
    const { id } = await quote();
    await reply(id);
    const first = (await row(id)).answeredAt!.toISOString();
    // a outra pessoa ainda estava com a tela antiga
    const late = await reply(id, { priceMin: "90" });
    expect(late).toMatchObject({ ok: false, stale: { answeredAt: first } });
    expect((await refuseQuoteAction({ quoteId: id, seen: null, reason: "" })).ok).toBe(false);
    expect((await row(id)).priceMin).toBe(15000);
    expect((await reply(id, { priceMin: "90", seen: first })).ok).toBe(true);
    expect((await row(id)).priceMin).toBe(9000);
  });

  it("o cliente aceitou no meio do caminho: a mensagem explica e o preço aceito fica", async () => {
    const idemKey = `k-${randomUUID()}`;
    const { hashOrderToken } = await import("@/lib/orders");
    const { id } = await quote({ idemKey, tokenHash: hashOrderToken(quoteToken(idemKey)) });
    await reply(id);
    const seen = (await row(id)).answeredAt!.toISOString();
    await decideQuote(id, quoteToken(idemKey), null, "ACCEPTED", seen);
    expect(await reply(id, { priceMin: "900", seen })).toMatchObject({ ok: false, message: expect.stringContaining("mudou enquanto"), stale: {} });
    expect(await row(id)).toMatchObject({ status: "ACCEPTED", priceMin: 15000 });
  });

  it("recusa com ou sem motivo", async () => {
    const [a, b] = [await quote(), await quote()];
    expect((await refuseQuoteAction({ quoteId: a.id, seen: null, reason: "Agenda cheia" })).ok).toBe(true);
    expect((await refuseQuoteAction({ quoteId: b.id, seen: null, reason: "" })).ok).toBe(true);
    expect([await row(a.id), await row(b.id)]).toMatchObject([{ status: "REFUSED", reason: "Agenda cheia" }, { status: "REFUSED", reason: "" }]);
    expect((await refuseQuoteAction({ quoteId: a.id, seen: null, reason: "x".repeat(161) })).errors?.reason).toBeTruthy();
  });

  it("apagar: só o dono, só na loja dele e só depois de encerrado", async () => {
    const [open, closed, theirs] = [await quote(), await quote({ status: "REFUSED" }), await quote({ status: "REFUSED", storeId: otherStoreId })];
    as(ana);
    await expect(deleteQuoteAction({ quoteId: closed.id })).rejects.toThrow(Redirect);
    as(owner);
    expect((await deleteQuoteAction({ quoteId: open.id })).ok).toBe(false);
    expect((await deleteQuoteAction({ quoteId: theirs.id })).ok).toBe(false);
    expect((await deleteQuoteAction({ quoteId: closed.id })).ok).toBe(true);
    expect(await db.quote.count({ where: { id: { in: [open.id, closed.id, theirs.id] } } })).toBe(2);
  });
});

describe("telas", () => {
  it("sem nenhum: explica para que serve", async () => {
    const html = text(await ownerHtml());
    expect(html).toContain("Nenhum pedido de orçamento ainda");
    expect(html).toContain("sem produtos cadastrados");
  });

  it("os que esperam a loja primeiro, com pedido, fotos sem segredo, contato e contador", async () => {
    const answeredAt = new Date();
    await quote({ customerName: "Bia Fechada", status: "REFUSED", reason: "Agenda cheia" });
    await quote({ customerName: "Caio Aceito", status: "ACCEPTED", priceMin: 5000, answeredAt });
    await quote({ customerName: "Davi Respondido", status: "ANSWERED", priceMin: 10000, priceMax: 20000, term: "3 dias", answeredAt });
    const q = await quote({ photos: { create: [{ type: "image/jpeg", size: 1, data: new Uint8Array([1]) }] } });
    const html = await ownerHtml();
    const t = text(html);
    const order = ["Marina Souza", "Davi Respondido", "Caio Aceito", "Bia Fechada"].map((n) => t.indexOf(n));
    expect(order.every((i) => i > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).toContain("Pintar a sala\nDuas paredes");
    expect(t).toContain("Para quando: até sexta");
    expect(html).toMatch(new RegExp(`/api/orcamento/${q.id}/foto/[\\w-]+"`));
    expect(html).toContain('href="tel:18991234567"');
    expect(html).toContain("https://wa.me/5518991234567");
    expect(t).toMatch(/R\$\s100,00 a R\$\s200,00/);
    expect(t).toContain("Motivo: Agenda cheia");
    // a resposta vai pronta para o WhatsApp de quem foi respondido
    expect(html).toContain(encodeURIComponent("Respondi seu pedido de orçamento no Vitraa"));
    // a aba atual, com o contador só dos que esperam a loja
    expect(/<a[^>]*aria-current="page"[^>]*>Orçamentos<span[^>]*>(\d+)</.exec(html)?.[1]).toBe("1");
  });

  it("aberto pelo aviso: destaca e já mostra a resposta para preencher, com os rótulos ligados", async () => {
    const [q, outro] = [await quote(), await quote({ customerName: "Outro Cliente" })];
    const html = await ownerHtml({ orcamento: q.id });
    expect(html.match(/<form/g)).toHaveLength(1);
    const card = html.slice(html.indexOf(`id="orcamento-${q.id}"`), html.indexOf(`id="orcamento-${outro.id}"`));
    for (const [name, label] of [["priceMin", "Preço"], ["priceMax", "Até (opcional)"], ["term", "Prazo (opcional)"], ["answer", "Recado (opcional)"]]) {
      const id = card.match(new RegExp(`<(?:input|textarea)(?=[^>]*name="${name}")[^>]*id="([^"]+)"`))?.[1];
      expect(id, name).toBeTruthy();
      expect(card).toContain(`for="${id}"`);
      expect(card).toContain(`>${label}</label>`);
    }
    expect(text(await ownerHtml({ orcamento: "naoexiste1" }))).toContain("não está mais na lista");
  });

  it("equipe: atendente responde sem ver Apagar; entregador e outra loja não entram", async () => {
    await quote({ status: "REFUSED" });
    await quote();
    expect(text(await ownerHtml())).toContain("Apagar");
    as(ana);
    const html = text(await teamHtml());
    expect(html).toContain("Responder");
    expect(html).not.toContain("Apagar");
    await expect(teamHtml({}, `${TAG}-b`)).rejects.toThrow("/equipe");
    as(joao);
    await expect(teamHtml()).rejects.toThrow("/equipe");
    as(null);
    await expect(teamHtml({ orcamento: "abc12345" })).rejects.toThrow(`/entrar?next=/equipe/${TAG}/orcamentos?orcamento=abc12345`);
  });
});

describe("loja sem produtos: contadores e consulta", () => {
  it("o Início pede para responder e não diz que está tudo em dia; o menu soma pedidos e orçamentos", async () => {
    const [q] = [await quote(), await quote()];
    await db.order.create({ data: { storeId, channel: "APP", status: "NEW", items: [], itemCount: 1, subtotal: 100, total: 100 } });
    try {
      const home = await HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) });
      const html = renderToStaticMarkup(home);
      expect(text(html)).toContain("Responder 2 orçamentos");
      expect(text(html)).not.toContain("Tudo em dia");
      const menu = renderToStaticMarkup(await PainelLayout({ params: Promise.resolve({}), children: createElement("i") }));
      const badges = [...menu.matchAll(/<a[^>]*href="\/painel\/pedidos"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => text(m[1]));
      expect(badges.length).toBeGreaterThanOrEqual(2);
      for (const b of badges) expect(b).toMatch(/Pedidos.*3|3.*Pedidos/);
    } finally {
      await db.order.deleteMany({ where: { storeId } });
    }
    await reply(q.id);
    expect(renderToStaticMarkup(await HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) }))).toContain(`Responder 1 orçamento<`);
  });

  it("a consulta conta e mostra o mais novo, e qualquer mudança troca a versão", async () => {
    const empty = await poll();
    expect(empty).toMatchObject({ newQuotes: 0, newestQuote: null });
    expect(await poll(`?v=${empty.version}`)).toMatchObject({ unchanged: true });

    await quote({ createdAt: new Date(Date.now() - 60_000) });
    const b = await quote();
    const one = await poll(`?v=${empty.version}`);
    expect(one).toMatchObject({ newQuotes: 2, newestQuote: { id: b.id, createdAt: b.createdAt.toISOString() } });
    const count = await poll("?count=1");
    expect(count).toMatchObject({ newCount: 0, newQuotes: 2, newestQuote: { id: b.id }, quotesVersion: one.quotesVersion });
    // sem mudança a versão fica: é o que impede a página de se atualizar em laço
    expect(await poll("?count=1")).toMatchObject({ quotesVersion: one.quotesVersion });
    expect(await poll(`?v=${one.version}`)).toMatchObject({ unchanged: true });

    await reply(b.id);
    const two = await poll(`?v=${one.version}`);
    expect(two.newQuotes).toBe(1);
    expect(two.newestQuote.id).not.toBe(b.id);
    expect(two.quotesVersion).not.toBe(one.quotesVersion);
  });

  it("atendente consulta pela equipe; orçamento de outra loja não conta", async () => {
    await quote({ storeId: otherStoreId });
    const { id } = await quote();
    as(ana);
    expect(await poll(`?count=1&equipe=${TAG}`)).toMatchObject({ newQuotes: 1, newestQuote: { id } });
  });
});
