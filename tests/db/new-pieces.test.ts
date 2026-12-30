/** Publicar as peças novas: sem repetir, no limite do plano, com a grade certa. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PieceInput } from "@/app/painel/produtos/pecas/input";
import { db } from "@/lib/db";

const pages: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => void pages.push(p) }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
const current = { id: "" };
vi.mock("@/lib/auth", () => ({
  requireMerchant: async () => {
    const store = await db.store.findUniqueOrThrow({ where: { id: current.id }, include: { category: true } });
    return { user: { id: store.ownerId }, store };
  },
}));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
let max: number | null = null;
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: max, maxCoupons: null, enforced: max != null }) }));

const { publishPieces } = await import("@/app/painel/produtos/pecas/actions");
const { loadVariants } = await import("@/lib/variants-server");

const TAG = `roupafoto-${randomUUID().slice(0, 8)}`;
const PHOTO = "/api/uploads/00000000-0000-4000-8000-000000000001.webp";
const size = (n: string) => ({ id: `tam_${n.toLowerCase()}`, name: n });
const newKey = () => randomUUID().replaceAll("-", "");
const input = (over: Partial<PieceInput> = {}): PieceInput => ({
  key: newKey(), name: "Vestido azul", imageUrl: PHOTO, section: "Vestidos", price: 8990, promo: null, sizes: [size("P"), size("M")], colors: [], variants: [{ s: "tam_p", c: "", q: 1 }, { s: "tam_m", c: "", q: 2 }], stock: null, ...over,
});
const products = () => db.product.findMany({ where: { storeId: current.id }, orderBy: { sortOrder: "asc" } });

let userId = "";
let [moda, outra] = ["", ""];
beforeAll(async () => {
  const cat = (slug: string) => db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug }, select: { id: true } });
  userId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const make = async (slug: string) => (await db.store.create({ data: { slug: `${TAG}-${slug}`, ownerId: userId, categoryId: (await cat(slug)).id, name: "Boutique da Praça", status: "ACTIVE" }, select: { id: true } })).id;
  [moda, outra] = [await make("moda"), await make("lanches")];
});
beforeEach(async () => {
  current.id = moda;
  max = null;
  pages.length = 0;
  await db.product.deleteMany({ where: { storeId: moda } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: userId } });
  await db.user.deleteMany({ where: { id: userId } });
});

describe("publicar", () => {
  it("20 peças entram na ordem das fotos, com tamanhos e quantidades", async () => {
    const list = Array.from({ length: 20 }, (_, i) => input({ name: `Vestido ${i + 1}` }));
    const r = await publishPieces(list);
    expect(r).toEqual({ saved: list.map((p) => p.key) });
    const got = await products();
    expect(got.map((p) => p.name)).toEqual(list.map((p) => p.name));
    expect(got[0]).toMatchObject({ price: 8990, promoPrice: null, imageUrl: PHOTO, section: "Vestidos", available: true, stock: 3, options: [{ id: "eixo_tam", name: "Tamanho", axis: "size", min: 1, max: 1, choices: [{ id: "tam_p", name: "P", price: 0 }, { id: "tam_m", name: "M", price: 0 }] }] });
    expect((await loadVariants([got[0].id])).get(got[0].id)).toEqual(expect.arrayContaining([{ s: "tam_p", c: "", q: 1 }, { s: "tam_m", c: "", q: 2 }]));
    expect(pages).toContain("/painel/produtos");
  });
  it("tocar duas vezes, ou tentar de novo sem saber se foi: não repete", async () => {
    const list = [input(), input(), input()];
    const all = await Promise.all([publishPieces(list), publishPieces(list), publishPieces(list.slice(0, 2))]);
    expect(all.map((r) => r.saved.length)).toEqual([3, 3, 2]);
    expect(await products()).toHaveLength(3);
    // a mesma chave duas vezes no mesmo envio
    const twin = input();
    expect((await publishPieces([twin, twin])).saved).toEqual([twin.key]);
    expect(await products()).toHaveLength(4);
  });
  it("nomes iguais podem existir", async () => {
    await publishPieces([input({ name: "Vestido" }), input({ name: "Vestido" })]);
    expect((await products()).map((p) => p.name)).toEqual(["Vestido", "Vestido"]);
  });
  it("a resposta se perdeu e a pessoa corrigiu o preço: vale o corrigido, sem mexer na quantidade", async () => {
    const p = input();
    await publishPieces([p]);
    const r = await publishPieces([{ ...p, price: 9990, name: "Vestido novo", variants: [{ s: "tam_p", c: "", q: 9 }] }]);
    expect(r).toEqual({ saved: [p.key], check: "“Vestido novo” já estava na loja. Confira as quantidades dela em Peças." });
    // nada mudou nos tamanhos: nada a conferir
    expect(await publishPieces([{ ...p, name: "Vestido novo", price: 9990 }])).toEqual({ saved: [p.key] });
    expect(await products()).toMatchObject([{ price: 9990, name: "Vestido novo", stock: 3 }]);
    // muito depois, um rascunho velho não desfaz o que mudou no cadastro
    await db.product.updateMany({ where: { storeId: moda }, data: { createdAt: new Date(Date.now() - 2 * 3_600_000) } });
    await publishPieces([p]);
    expect(await products()).toMatchObject([{ price: 9990 }]);
  });
  it("a resposta se perdeu e a pessoa pôs outro tamanho ou outra quantidade: a tela avisa", async () => {
    const [a, b, one] = [input({ name: "Saia" }), input({ name: "Blusa" }), input({ name: "Bolsa", sizes: [], variants: [], stock: 1 })];
    await publishPieces([a, b, one]);
    const more = { ...a, sizes: [...a.sizes, size("G")], variants: [...a.variants, { s: "tam_g", c: "", q: 2 }] };
    expect((await publishPieces([more, b, one])).check).toMatch(/“Saia” já estava/);
    expect((await publishPieces([more, b, { ...one, stock: 4 }])).check).toBe("2 peças já estavam na loja. Confira as quantidades delas em Peças.");
    expect((await publishPieces([a, b, one])).check).toBeUndefined();
  });
  it("tamanho único grava só o estoque; com cor, a grade por cor", async () => {
    const color = { id: "cor_azul", name: "Azul" };
    await publishPieces([input({ sizes: [], variants: [], stock: 4 }), input({ colors: [color], variants: [{ s: "tam_p", c: "cor_azul", q: 2 }] }), input({ sizes: [], colors: [color], variants: [{ s: "", c: "cor_azul", q: 5 }] })]);
    const [one, both, only] = await products();
    expect([one.stock, one.options, (await loadVariants([one.id])).get(one.id) ?? []]).toEqual([4, [], []]);
    expect([both.stock, (both.options as { axis: string }[]).map((g) => g.axis)]).toEqual([2, ["size", "color"]]);
    expect([only.stock, (only.options as { axis: string }[]).map((g) => g.axis)]).toEqual([5, ["color"]]);
  });
  it("as outras fotos: só as nossas, com cor que a peça tem", async () => {
    const photo = (n: number) => `/api/uploads/00000000-0000-4000-8000-00000000000${n}.webp`;
    const [preto, rosa] = [{ id: "cor_preto", name: "Preto" }, { id: "cor_rosa", name: "Rosa" }];
    const p = input({ colors: [preto, rosa], variants: [{ s: "tam_p", c: "cor_preto", q: 1 }, { s: "tam_p", c: "cor_rosa", q: 1 }], photos: [{ url: photo(2), c: "cor_rosa" }, { url: photo(3), c: "cor_verde" }, { url: "https://fora.exemplo/a.jpg" }, { url: PHOTO }, { url: photo(2) }] });
    await publishPieces([p, input(), input({ photos: "x" as never })]);
    expect((await products()).map((x) => x.photos)).toEqual([[{ url: photo(2), c: "cor_rosa" }, { url: photo(3) }], [], []]);
    // a resposta se perdeu e a pessoa trocou a principal: vale a correção, sem repetir a peça
    const fixed = { ...p, imageUrl: photo(2), photos: [{ url: PHOTO, c: "cor_preto" }] };
    expect(await publishPieces([fixed])).toEqual({ saved: [p.key] });
    expect((await products())[0]).toMatchObject({ imageUrl: photo(2), photos: [{ url: PHOTO, c: "cor_preto" }] });
    expect(await products()).toHaveLength(3);
    await db.product.updateMany({ where: { storeId: moda }, data: { createdAt: new Date(Date.now() - 2 * 3_600_000) } });
    await publishPieces([p]);
    expect((await products())[0]).toMatchObject({ imageUrl: photo(2) });
  });
  it("limite do plano: entram as que cabem, e o texto diz quantas ficaram", async () => {
    max = 2;
    const list = [input(), input(), input()];
    const r = await publishPieces(list);
    expect(r.saved).toEqual(list.slice(0, 2).map((p) => p.key));
    expect(r.message).toMatch(/até 2 produtos/);
    const again = await publishPieces([list[2]]);
    expect(again.saved).toEqual([]);
    expect(again.message).toMatch(/até 2 produtos/);
    // as que já entraram não contam como novas
    expect((await publishPieces(list)).saved).toHaveLength(2);
    expect(await products()).toHaveLength(2);
  });
  it("peça com problema fica, com o motivo; as outras entram", async () => {
    const bad = [
      input({ price: 0 }), input({ price: 12.5 }), input({ name: "V" }), input({ promo: 8990 }), input({ imageUrl: "https://fora.exemplo/a.jpg" }), input({ variants: [{ s: "tam_p", c: "", q: 0 }] }),
      input({ sizes: [], variants: [], stock: 0 }), input({ variants: [{ s: "outro", c: "", q: 3 }] }),
    ];
    const good = input({ promo: 7990 });
    const r = await publishPieces([...bad, good]);
    expect(r.saved).toEqual([good.key]);
    expect(r.refused?.map((x) => x.key)).toEqual(bad.map((p) => p.key));
    expect(await products()).toMatchObject([{ promoPrice: 7990 }]);
  });
  it("lista estragada ou grande demais não derruba nada", async () => {
    for (const bad of [null, "x", [], [null], [{}], [input({ key: "curta" })], Array.from({ length: 31 }, () => input())]) expect((await publishPieces(bad as never)).saved).toEqual([]);
    expect(await products()).toHaveLength(0);
  });
  it("só loja de roupa ou calçado; a mesma chave em outra loja é outra peça", async () => {
    const p = input();
    current.id = outra;
    expect(await publishPieces([p])).toMatchObject({ saved: [], message: expect.stringMatching(/roupa/) });
    expect(await products()).toHaveLength(0);
  });
});
