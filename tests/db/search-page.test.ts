/** Página de busca com a cidade escrita ("chaveiro em Piacatu"): oferece trocar de cidade ou pede a loja para a cidade certa. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";

const logged = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (fn: () => unknown) => void logged.push(fn) }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "vitest-pagina-busca", "user-agent": "Mozilla/5.0", "sec-fetch-dest": "document" }),
  cookies: async () => ({ get: () => undefined }),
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

const slug = `vt-busca-${randomUUID().slice(0, 8)}`;
const QUERY = "zimbabuca em Piacatu";
const page = async (q: string) =>
  renderToStaticMarkup(await SearchPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ q }) })).replace(/<!-- -->|<[^>]+>/g, "");

beforeAll(async () => {
  const base = await db.store.findFirstOrThrow({ where: { status: "ACTIVE", deletedAt: null }, select: { ownerId: true, categoryId: true } });
  await db.store.create({ data: { ...base, slug, name: "Sorveteria Zimbabuca", city: "Piacatu", state: "SP", status: "ACTIVE" } });
  clearPublicCache();
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug } });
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

  it("sem cidade escrita: nada de outra cidade", async () => {
    const html = await page("xilindrofonia");
    expect(html).toContain("Quero essa loja no Vitraa");
    expect(html).not.toContain("Ver lojas de");
    logged.length = 0;
  });
});
