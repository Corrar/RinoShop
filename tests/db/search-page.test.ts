/** Página de busca com a cidade escrita ("chaveiro em Piacatu"): oferece trocar de cidade ou pede a loja para a cidade certa. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";

const logged = vi.hoisted(() => [] as (() => unknown)[]);
/** cidade escolhida no app (sem cookie: a primeira) */
const chosen = vi.hoisted(() => ({ city: undefined as string | undefined }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (fn: () => unknown) => void logged.push(fn) }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "vitest-pagina-busca", "user-agent": "Mozilla/5.0", "sec-fetch-dest": "document" }),
  cookies: async () => ({ get: (name: string) => (name === "vitraa_cidade" && chosen.city ? { value: chosen.city } : undefined) }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/buscar",
  useSearchParams: () => new URLSearchParams(),
}));

const { default: SearchPage } = await import("@/app/(site)/buscar/page");
const { visitorHash } = await import("@/lib/search");
const { rateLimitStoreKey } = await import("@/lib/rate-limit");

const near = `vt-carona-${randomUUID().slice(0, 8)}`;
const slug = `vt-busca-${randomUUID().slice(0, 8)}`;
const QUERY = "zimbabuca em Piacatu";
const markup = async (searchParams: Record<string, string>) =>
  renderToStaticMarkup(await SearchPage({ params: Promise.resolve({}), searchParams: Promise.resolve(searchParams) }));
const plain = (html: string) => html.replace(/<!-- -->|<[^>]+>/g, "");
const page = async (q: string) => plain(await markup({ q }));

beforeAll(async () => {
  const base = await db.store.findFirstOrThrow({ where: { status: "ACTIVE", deletedAt: null }, select: { ownerId: true, categoryId: true } });
  await db.store.create({ data: { ...base, slug, name: "Sorveteria Zimbabuca", city: "Piacatu", state: "SP", status: "ACTIVE" } });
  // loja que só aparece de carona: "costureira" é palavra-chave de Serviços, e ela é outra coisa
  const services = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  await db.store.create({
    data: {
      ...base, categoryId: services.id, slug: near, name: "Casa Vitrolino", city: "Rinópolis", state: "SP", status: "ACTIVE",
      products: { create: [{ name: "Tapete marrakexo", price: 1000 }] },
    },
  });
  clearPublicCache();
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { in: [slug, near, `${near}-b`] } } });
  const visitor = visitorHash("vitest-pagina-busca");
  await db.searchLog.deleteMany({ where: { visitor } });
  const keys = [`search:${visitor}`, `search:${visitor}:piacatu:zimbabuca em piacatu`, `search:${visitor}:piacatu:xilindrofonia em piacatu`];
  await db.rateLimit.deleteMany({ where: { key: { in: keys.map(rateLimitStoreKey) } } });
  clearPublicCache();
  await db.$disconnect();
});

describe("busca com outra cidade escrita", () => {
  it("a loja existe lá: oferece ver a cidade, sem pedido falso, e não registra como falta", async () => {
    const html = await page(QUERY);
    expect(html).toContain("Ver lojas de Piacatu");
    expect(html).not.toContain("Quero essa loja");
    for (const fn of logged.splice(0)) await fn();
    expect(await db.searchLog.findMany({ where: { visitor: visitorHash("vitest-pagina-busca") } })).toMatchObject([{ citySlug: "piacatu", resultsCount: 1 }]);
  });

  it("não existe lá: dá para pedir, e a busca fica na cidade escrita", async () => {
    const html = await page("xilindrofonia em Piacatu");
    expect(html).toContain("Quero essa loja no Vitraa");
    expect(html).not.toContain("Ver lojas de Piacatu");
    for (const fn of logged.splice(0)) await fn();
    expect(await db.searchLog.findFirst({ where: { query: "xilindrofonia em Piacatu" } })).toMatchObject({ citySlug: "piacatu", resultsCount: 0 });
  });

  it("com filtro ligado na tela: continua sabendo que a loja está na outra cidade", async () => {
    const html = plain(await markup({ q: QUERY, retirada: "1" }));
    expect(html).toContain("Quer ver as de Piacatu?");
    expect(html).not.toContain("Ainda não temos");
    // lá também não passa no filtro: diz de que cidade fala, e não que o tipo de loja falta
    const none = plain(await markup({ q: QUERY, cupom: "1" }));
    expect(none).toContain("Nenhuma loja de “zimbabuca” com cupom em Piacatu");
    logged.length = 0;
  });

  it("sem cidade escrita: nada de outra cidade", async () => {
    const html = await page("xilindrofonia");
    expect(html).toContain("Quero essa loja no Vitraa");
    expect(html).not.toContain("Ver lojas de");
    logged.length = 0;
  });
});

describe("achou loja, mas não do tipo procurado", () => {
  it("mostra a loja e também deixa pedir, sem dizer que não temos", async () => {
    const html = await page("costureira");
    expect(html).toContain("Casa Vitrolino");
    expect(html).toContain("Não achou o que procurava?");
    expect(html).toContain("falta “costureira” em Rinópolis");
    expect(html).toContain("Quero essa loja no Vitraa");
    expect(html).not.toContain("Ainda não temos");
  });

  it("nome da loja ou item à venda: achou, então não pede", async () => {
    for (const q of ["vitrolino", "tapete marrakexo", "marrakexo"]) {
      const html = await page(q);
      expect(html, q).toContain("Casa Vitrolino");
      expect(html, q).not.toContain("Quero essa loja");
    }
  });

  it("a outra cidade só tem loja de carona: mostra o caminho até lá e deixa pedir", async () => {
    await db.store.update({ where: { slug: near }, data: { city: "Piacatu" } });
    clearPublicCache();
    const html = await page("costureira em Piacatu");
    expect(html).toContain("Ver lojas de Piacatu");
    expect(html).toContain("Quero essa loja no Vitraa");
    await db.store.update({ where: { slug: near }, data: { city: "Rinópolis" } });
    clearPublicCache();
    logged.length = 0;
  });

  it("a loja certa está em outro bairro, em “relacionadas”: achou, então não pede", async () => {
    const right = `${near}-b`;
    const { categoryId, ownerId } = await db.store.findUniqueOrThrow({ where: { slug: near }, select: { categoryId: true, ownerId: true } });
    await db.store.update({ where: { slug: near }, data: { neighborhood: "Quibrava" } });
    await db.store.create({ data: { ownerId, categoryId, slug: right, name: "Ana Costureira Vt", city: "Rinópolis", state: "SP", status: "ACTIVE", neighborhood: "Jardim Outro" } });
    clearPublicCache();
    try {
      const html = await page("costureira quibrava");
      expect(html).toContain("Casa Vitrolino");
      expect(html).toContain("Ana Costureira Vt");
      expect(html).not.toContain("Quero essa loja");
    } finally {
      await db.store.deleteMany({ where: { slug: right } });
      clearPublicCache();
      logged.length = 0;
    }
  });

  it("busca corrigida sozinha: a tela já trocou a palavra, então não pede a grafia errada", async () => {
    const html = await page("kostureira");
    expect(html).toContain("Mostrando resultados para");
    expect(html).not.toContain("Quero essa loja");
    // única loja da cidade, fechada: com "aberto agora" a correção só acontece na segunda conferência, sem o filtro
    await db.store.update({ where: { slug: near }, data: { city: "Piacatu", pausedUntil: new Date(Date.now() + 3_600_000) } });
    clearPublicCache();
    try {
      const closed = await page("kostureira em Piacatu aberto agora");
      expect(closed).not.toContain("Quero essa loja");
    } finally {
      await db.store.update({ where: { slug: near }, data: { city: "Rinópolis", pausedUntil: null } });
      clearPublicCache();
    }
    logged.length = 0;
  });

  it("com filtro ligado não pede: a loja pode ter saído pelo filtro", async () => {
    const html = renderToStaticMarkup(await SearchPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ q: "costureira", retirada: "1" }) }));
    expect(html).not.toContain("Quero essa loja");
    logged.length = 0;
  });
});

describe("a loja existe, mas o filtro tirou ela da tela", () => {
  const closed = (pausedUntil: Date | null) => db.store.update({ where: { slug: near }, data: { pausedUntil } }).then(clearPublicCache);

  it("fechada agora: diz isso e mostra o caminho, com o filtro escrito ou ligado na tela", async () => {
    await closed(new Date(Date.now() + 3_600_000));
    try {
      const ways: Record<string, string>[] = [{ q: "vitrolino aberto agora" }, { q: "vitrolino", aberto: "1" }, { q: "vitrolino", aberto: "1", aba: "produtos" }];
      for (const params of ways) {
        const raw = await markup(params);
        const html = plain(raw);
        expect(html).toContain("Nenhuma loja de “vitrolino” aberta agora");
        expect(html).not.toContain("Ainda não temos");
        expect(html).not.toContain("Quero essa loja");
        expect(raw).toMatch(/href="\/buscar\?q=vitrolino"[^>]*>Ver lojas de vitrolino</);
      }
      // o caminho leva mesmo até ela
      expect(await page("vitrolino")).toContain("Casa Vitrolino");
    } finally {
      await closed(null);
    }
  });

  it("não existe nem sem o filtro: “ainda não temos”, e a busca sem filtro deixa pedir", async () => {
    const html = plain(await markup({ q: "xilindrofonia", aberto: "1" }));
    expect(html).toContain("Ainda não temos “xilindrofonia” por aqui");
    expect(html).toContain("Limpar filtros");
    expect(html).not.toMatch(/fechada agora|Quero essa loja/);
    expect(await page("xilindrofonia aberto agora")).toContain("Quero essa loja no Vitraa");
  });

  it("dia e hora no texto não escondem a loja: 'vitrolino hoje à noite' acha a mesma de 'vitrolino'", async () => {
    const html = await page("vitrolino hoje à noite");
    expect(html).toContain("Casa Vitrolino");
    expect(html).not.toContain("Quero essa loja");
    logged.length = 0;
  });

  it("o × do filtro escrito na busca leva para a busca sem ele", async () => {
    const raw = await markup({ q: "vitrolino aberto agora com cupom" });
    const chips = [...raw.matchAll(/<a[^>]*aria-current="true"[^>]*>/g)].map((m) => m[0].match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&"));
    expect(chips).toEqual(["/buscar?q=vitrolino&cupom=1", "/buscar?q=vitrolino&aberto=1"]);
    logged.length = 0;
  });
});

describe("cidade que ainda não tem loja", () => {
  it("escrita na busca com o app em outra cidade: diz de onde são as lojas da tela", async (ctx) => {
    if (await db.store.count({ where: { city: "Salmourão", deletedAt: null } })) ctx.skip();
    const html = await page("lojas em Salmourão");
    expect(html).toContain("Ainda não temos lojas em Salmourão. Estas são de Rinópolis.");
    logged.length = 0;
  });


  it("diz isso e mostra outra cidade e o cadastro, sem filtro, sem título vazio; buscar deixa pedir a loja", async (ctx) => {
    if (await db.store.count({ where: { city: "Salmourão", deletedAt: null } })) ctx.skip();
    chosen.city = "salmourao";
    try {
      const raw = await markup({});
      const html = plain(raw);
      expect(html).toContain("Ainda não temos lojas em Salmourão");
      expect(html).toContain("Ver lojas de Rinópolis");
      expect(raw).toContain('href="/cadastro/empresa"');
      expect(html).not.toMatch(/filtro|Categorias|categoria|Todas as lojas|Aberto agora/);
      const search = await page("zimbabuca");
      expect(search).toContain("Ainda não temos “zimbabuca” por aqui");
      expect(search).toContain("Quero essa loja no Vitraa");
      expect(search).not.toMatch(/categorias? abaixo|Ou navegue por categoria/);
    } finally {
      chosen.city = undefined;
      logged.length = 0;
    }
  });
});
