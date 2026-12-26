/** Palavras que a busca entende como pedido ("barata", "promoção", "aberto agora"), num índice de mentira. */
import { describe, expect, it, vi } from "vitest";

const index = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/queries/public", () => ({ storeQuality: () => 1, toStoreCard: (row: object) => row }));
vi.mock("@/lib/search-index", async (original) => ({ ...(await original<object>()), getSearchIndex: async () => index.value }));

const { search, suggest } = await import("@/lib/search");
const { collectWords, mkField } = await import("@/lib/search-index");

type Fake = { name: string; items?: string[]; promo?: true; coupons?: number };
function setIndex(stores: Fake[]) {
  const words = new Map<string, number>();
  const display = new Map<string, string>();
  const docs = stores.map((s, i) => {
    collectWords(`${s.name} ${(s.items ?? []).join(" ")}`, words, display);
    return {
      row: { id: String(i), slug: `s${i}`, name: s.name, category: { slug: "x", name: "x" }, ratingAvg: 0, ratingCount: 0, couponCount: s.coupons ?? 0 },
      tags: [], tagTokens: [], nameNorm: s.name.toLowerCase(), tagsNorm: "", hasPromo: Boolean(s.promo), kind: new Set<string>(), products: [],
      fields: [mkField("name", s.name), mkField("product", s.items ?? [])],
    };
  });
  const vocab = [...new Set(docs.flatMap((d) => d.fields.flatMap((f) => f.tokens)))];
  index.value = { stores: docs, categories: [], vocab, vocabSet: new Set(vocab), words, display, sponsored: new Map(), popular: [] };
}

describe("“Você quis dizer” não mexe nas palavras que a busca já entendeu", () => {
  it("“pizza barata” não vira “pizza batata”, e o erro de verdade continua corrigido", async () => {
    setIndex([{ name: "Pizzaria Delta", items: ["Pizza de queijo"] }, { name: "Trailer do Beto", items: ["Batata frita"] }]);
    expect((await search("pizza barata")).didYouMean).toBeNull();
    expect((await search("piza barata")).didYouMean).toBe("pizza barata");
    expect((await search("batatta barata")).didYouMean).toBe("batata barata");
  });

  it("sem resultado, a busca não é trocada sozinha por outra coisa (e dá para pedir a loja)", async () => {
    setIndex([{ name: "Trailer do Beto", items: ["Batata frita"] }]);
    expect(await search("sushi barata")).toMatchObject({ query: "sushi barata", correctedFrom: null, didYouMean: null, total: 0 });
    // as sugestões da caixa de busca usam a mesma correção
    expect((await suggest("sushi barata")).stores).toEqual([]);
  });
});

describe("buscar só “promoção”, “ofertas” ou “barato”", () => {
  const names = async (q: string) => (await search(q)).stores.map((s) => s.name).sort();

  it("mostra quem tem item em promoção ou cupom, e não a cidade inteira", async () => {
    setIndex([{ name: "Com promo", promo: true }, { name: "Com cupom", coupons: 1 }, { name: "Preço cheio" }]);
    for (const q of ["promoção", "ofertas", "barato"]) expect(await names(q), q).toEqual(["Com cupom", "Com promo"]);
    expect((await search("promoção")).total).toBe(2);
    expect((await suggest("promoção")).stores.map((s) => s.name).sort()).toEqual(["Com cupom", "Com promo"]);
  });

  it("ninguém com promoção nem cupom: a lista de sempre, em vez de vazia", async () => {
    setIndex([{ name: "Uma" }, { name: "Outra" }]);
    expect(await names("promoção")).toEqual(["Outra", "Uma"]);
  });

  it("sem pedir oferta, continuam todas; com outra palavra, a palavra é que manda", async () => {
    setIndex([{ name: "Pizzaria Delta" }, { name: "Com promo", promo: true }]);
    expect(await names("")).toEqual(["Com promo", "Pizzaria Delta"]);
    expect(await names("pizzaria barata")).toEqual(["Pizzaria Delta"]);
  });
});
