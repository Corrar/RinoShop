/** Fotos trazidas pelo link: só em item da própria loja e sem foto, e a que sobra é apagada. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type Store = { id: string; slug: string; serviceKind: string | null };
let as: Store;
const saved: string[] = [];
const gone: string[] = [];
let site: (url: string) => Promise<string | null>;
const upload = () => `/api/uploads/${randomUUID()}.webp`;
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/product-photo/enabled", () => ({ productPhotoEnabled: () => true }));
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: "x" }, store: await db.store.findUniqueOrThrow({ where: { id: as.id }, include: { category: true } }) }) }));
vi.mock("@/lib/link-read/bring", () => ({ bringPhoto: (url: string) => site(url) }));
vi.mock("@/lib/storage", async (orig) => ({ ...(await orig<typeof import("@/lib/storage")>()), deleteUpload: async (u: string) => void gone.push(u) }));
let room = true;
vi.mock("@/lib/rate-limit", async (orig) => {
  const real = await orig<typeof import("@/lib/rate-limit")>();
  // a cota por hora é de mentira; a da loja em análise é a de verdade
  return { ...real, rateLimit: async (...a: Parameters<typeof real.rateLimit>) => (a[0].startsWith("upload:pending:") ? real.rateLimit(...a) : { ok: room, remaining: 0, retryAfterSec: 1 }) };
});

const { bringProductPhotos } = await import("@/app/painel/produtos/link-actions");
const { saveLinkWork } = await import("@/app/painel/trabalhos/link/actions");

const TAG = `link-${randomUUID().slice(0, 8)}`;
const users: string[] = [];
const stores: Store[] = [];
beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  for (const i of [0, 1]) {
    const u = await db.user.create({ data: { email: `${TAG}-${i}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    users.push(u.id);
    stores.push(await db.store.create({ data: { slug: `${TAG}-${i}`, ownerId: u.id, categoryId: category.id, name: "Loja Teste" }, select: { id: true, slug: true, serviceKind: true } }));
  }
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: stores.map((s) => s.id) } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
});
beforeEach(async () => {
  as = stores[0];
  room = true;
  saved.length = gone.length = 0;
  site = async () => {
    const u = upload();
    saved.push(u);
    return u;
  };
  await db.product.deleteMany({ where: { storeId: { in: stores.map((s) => s.id) } } });
  await db.portfolioItem.deleteMany({ where: { storeId: { in: stores.map((s) => s.id) } } });
});
const make = (name: string, section: string, imageUrl: string | null = null, s = stores[0]) => db.product.create({ data: { storeId: s.id, name, section, price: 1000, imageUrl } });
const imageOf = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id } })).imageUrl;
const pic = (name: string, section: string, n = 1) => ({ name, section, url: `https://site.exemplo/${n}.jpg` });

describe("fotos dos itens", () => {
  it("entra em quem não tem foto; quem já tem fica como está e nem é buscada", async () => {
    const a = await make("Xis", "Lanches");
    const b = await make("Suco", "Bebidas", "/api/uploads/minha.webp");
    expect(await bringProductPhotos([pic("Xis", "Lanches"), pic("Suco", "Bebidas", 2)])).toEqual({ ok: true, brought: 1, missed: 0 });
    expect([await imageOf(a.id), await imageOf(b.id)]).toEqual([saved[0], "/api/uploads/minha.webp"]);
    expect([saved.length, gone]).toEqual([1, []]);
  });
  it("mesmo nome em duas seções: cada foto no seu", async () => {
    const pizza = await make("Calabresa", "Pizzas");
    const esfiha = await make("Calabresa (Esfihas)", "Esfihas");
    site = async (u) => `/api/uploads/${u.at(-5)}.webp`;
    await bringProductPhotos([pic("Calabresa", "Pizzas", 1), pic("Calabresa", "Esfihas", 2)]);
    expect([await imageOf(pizza.id), await imageOf(esfiha.id)]).toEqual(["/api/uploads/1.webp", "/api/uploads/2.webp"]);
  });
  it("nunca mexe na loja dos outros", async () => {
    const p = await make("Xis", "Lanches", null, stores[1]);
    expect(await bringProductPhotos([pic("Xis", "Lanches")])).toEqual({ ok: true, brought: 0, missed: 0 });
    expect([await imageOf(p.id), saved]).toEqual([null, []]);
  });
  it("a loja pôs a dela enquanto a foto vinha: fica a da loja, e a trazida é apagada", async () => {
    const a = await make("Xis", "Lanches");
    site = async () => {
      await db.product.update({ where: { id: a.id }, data: { imageUrl: "/api/uploads/minha.webp" } });
      return "/api/uploads/trazida.webp";
    };
    expect(await bringProductPhotos([pic("Xis", "Lanches")])).toEqual({ ok: true, brought: 0, missed: 0 });
    expect([await imageOf(a.id), gone]).toEqual(["/api/uploads/minha.webp", ["/api/uploads/trazida.webp"]]);
  });
  it("foto que não abre não derruba as outras", async () => {
    await make("Xis", "Lanches");
    await make("Suco", "Bebidas");
    const ok = site;
    site = async (u) => (u.endsWith("1.jpg") ? Promise.reject(new Error("fora")) : ok(u));
    expect(await bringProductPhotos([pic("Xis", "Lanches", 1), pic("Suco", "Bebidas", 2)])).toEqual({ ok: true, brought: 1, missed: 1 });
  });
  it("passou do limite da hora, ou mandou demais: não busca nada", async () => {
    await make("Xis", "Lanches");
    room = false;
    expect((await bringProductPhotos([pic("Xis", "Lanches")])).ok).toBe(false);
    room = true;
    expect((await bringProductPhotos(Array.from({ length: 5 }, () => pic("Xis", "Lanches")))).ok).toBe(false);
    expect((await bringProductPhotos("nada")).ok).toBe(false);
    expect(saved).toEqual([]);
  });
});

describe("trabalhos pelo link", () => {
  const urls = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `https://site.exemplo/${from + i}.jpg`);
  const mine = () => db.portfolioItem.findMany({ where: { storeId: stores[0].id }, orderBy: { sortOrder: "asc" } });

  it("a primeira parte cria o trabalho, e as outras entram nele, no máximo 10 fotos", async () => {
    const a = await saveLinkWork({ title: "  Festa de 1 ano ", urls: urls(4) });
    expect(a).toMatchObject({ ok: true, photos: 4 });
    const id = (a as { id: string }).id;
    await saveLinkWork({ id, title: "", urls: urls(4, 4) });
    expect(await saveLinkWork({ id, title: "", urls: urls(4, 8) })).toEqual({ ok: true, id, photos: 2 });
    const [w, ...rest] = await mine();
    expect([w.title, w.kind, w.images, rest]).toEqual(["Festa de 1 ano", "GALLERY", saved.slice(0, 10), []]);
    expect(gone).toEqual(saved.slice(10));
  });
  it("sem título não busca nada; nenhuma foto abriu, não cria trabalho vazio", async () => {
    expect((await saveLinkWork({ title: " ", urls: urls(1) })).ok).toBe(false);
    expect(saved).toEqual([]);
    site = async () => null;
    expect(await saveLinkWork({ title: "Festa", urls: urls(2) })).toEqual({ ok: true, id: null, photos: 0 });
    expect(await mine()).toEqual([]);
  });
  it("a resposta se perdeu e a pessoa salvou de novo: é o mesmo trabalho, sem buscar as fotos outra vez", async () => {
    const key = randomUUID();
    const first = await saveLinkWork({ key, title: "Festa", urls: urls(2) });
    expect(first).toEqual({ ok: true, id: key, photos: 2 });
    expect(await saveLinkWork({ key, title: "Festa", urls: urls(2) })).toEqual(first);
    expect([(await mine()).length, saved.length]).toEqual([1, 2]);
    // duas ao mesmo tempo: uma grava, a outra acha
    const twice = randomUUID();
    const both = await Promise.all([1, 2].map(() => saveLinkWork({ key: twice, title: "Outra", urls: urls(1) })));
    expect(both).toEqual([1, 2].map(() => ({ ok: true, id: twice, photos: 1 })));
    expect([(await mine()).length, gone.length]).toEqual([2, 1]);
    // a chave de um trabalho de outra loja não mostra nada dela
    as = stores[1];
    expect(await saveLinkWork({ key, title: "Deles", urls: urls(1) })).toMatchObject({ ok: false });
  });
  it("com 30 trabalhos não entra outro, e as fotos trazidas saem", async () => {
    await db.portfolioItem.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ storeId: stores[0].id, title: `T${i}`, images: ["/api/uploads/a.webp"], sortOrder: i })) });
    expect((await saveLinkWork({ title: "Festa", urls: urls(2) })).ok).toBe(false);
    expect([(await mine()).length, gone]).toEqual([30, saved]);
  });
  it("não acrescenta foto em trabalho de outra loja nem em antes e depois", async () => {
    const other = await db.portfolioItem.create({ data: { storeId: stores[1].id, title: "Deles", images: ["/api/uploads/a.webp"] } });
    const pair = await db.portfolioItem.create({ data: { storeId: stores[0].id, kind: "BEFORE_AFTER", title: "Par", images: ["/api/uploads/a.webp", "/api/uploads/b.webp"] } });
    for (const { id } of [other, pair]) expect((await saveLinkWork({ id, title: "", urls: urls(1) })).ok).toBe(false);
    expect([(await db.portfolioItem.findUniqueOrThrow({ where: { id: other.id } })).images, gone]).toEqual([["/api/uploads/a.webp"], saved]);
  });
});

describe("loja em análise", () => {
  const urls = (k: string, n = 4) => Array.from({ length: n }, (_, i) => `https://site.exemplo/${k}${i}.jpg`);
  it("as fotos do link contam no mesmo teto de 8 do envio comum; aprovada, não há teto", async () => {
    const id = stores[0].id;
    await db.store.update({ where: { id }, data: { status: "PENDING" } });
    expect(await saveLinkWork({ title: "Um", urls: urls("a") })).toMatchObject({ ok: true, photos: 4 });
    expect(await saveLinkWork({ title: "Dois", urls: urls("b", 3) })).toMatchObject({ ok: true, photos: 3 });
    // 2 não cabem na que resta, e a tentativa não gasta nada
    expect(await saveLinkWork({ title: "Três", urls: urls("c", 2) })).toMatchObject({ ok: false, message: expect.stringContaining("em análise") });
    expect(await saveLinkWork({ title: "Três", urls: urls("c", 1) })).toMatchObject({ ok: true, photos: 1 });
    expect(await saveLinkWork({ title: "Quatro", urls: urls("d", 1) })).toMatchObject({ ok: false });
    expect(saved).toHaveLength(8);
    await db.store.update({ where: { id }, data: { status: "ACTIVE" } });
    expect(await saveLinkWork({ title: "Quatro", urls: urls("e") })).toMatchObject({ ok: true });
  });
});
