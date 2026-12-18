import { describe, expect, it } from "vitest";
import { isHealthStore, portfolioInput, portfolioSectionTitle, visiblePortfolio } from "@/lib/portfolio";

const img = (n: number) => `/api/uploads/${String(n).padStart(8, "0")}-0000-4000-8000-000000000000.webp`;
const imgs = (n: number) => Array.from({ length: n }, (_, i) => img(i + 1));
const form = (over: Record<string, unknown> = {}) => ({
  kind: "GALLERY",
  title: "Casa Silva",
  details: "180 m² · 2025",
  description: "",
  images: JSON.stringify(imgs(3)),
  productId: "",
  ...over,
});

describe("portfolioInput", () => {
  it("galeria: de 1 a 10 fotos", () => {
    expect(portfolioInput.safeParse(form({ images: JSON.stringify(imgs(1)) })).success).toBe(true);
    expect(portfolioInput.safeParse(form({ images: JSON.stringify(imgs(10)) })).success).toBe(true);
    expect(portfolioInput.safeParse(form({ images: JSON.stringify([]) })).success).toBe(false);
    expect(portfolioInput.safeParse(form({ images: JSON.stringify(imgs(11)) })).success).toBe(false);
  });

  it("antes e depois: exatamente 2 fotos", () => {
    const ba = (n: number) => portfolioInput.safeParse(form({ kind: "BEFORE_AFTER", images: JSON.stringify(imgs(n)) })).success;
    expect(ba(2)).toBe(true);
    expect(ba(1)).toBe(false);
    expect(ba(3)).toBe(false);
  });

  it("título de 1 a 60 caracteres; detalhes até 60; descrição até 400", () => {
    expect(portfolioInput.safeParse(form({ title: "  " })).success).toBe(false);
    expect(portfolioInput.safeParse(form({ title: "a".repeat(61) })).success).toBe(false);
    expect(portfolioInput.safeParse(form({ title: "a".repeat(60) })).success).toBe(true);
    expect(portfolioInput.safeParse(form({ details: "a".repeat(61) })).success).toBe(false);
    expect(portfolioInput.safeParse(form({ description: "a".repeat(401) })).success).toBe(false);
  });

  it("só fotos enviadas pelo app", () => {
    expect(portfolioInput.safeParse(form({ images: JSON.stringify(["https://exemplo.com/x.jpg"]) })).success).toBe(false);
    expect(portfolioInput.safeParse(form({ images: "não é json" })).success).toBe(false);
    const ok = portfolioInput.safeParse(form({ images: JSON.stringify([img(1)]) }));
    expect(ok.success && ok.data.images).toEqual([img(1)]);
  });

  it("tipo desconhecido é recusado; serviço vazio vira null", () => {
    expect(portfolioInput.safeParse(form({ kind: "VIDEO" })).success).toBe(false);
    const ok = portfolioInput.safeParse(form());
    expect(ok.success && ok.data.productId).toBeNull();
    const linked = portfolioInput.safeParse(form({ productId: "p1" }));
    expect(linked.success && linked.data.productId).toBe("p1");
  });
});

describe("isHealthStore", () => {
  it("ramo health ou categoria (principal ou extra) saude", () => {
    expect(isHealthStore({ serviceKind: "health", categorySlug: "servicos" })).toBe(true);
    expect(isHealthStore({ serviceKind: null, categorySlug: "saude" })).toBe(true);
    expect(isHealthStore({ serviceKind: null, categorySlug: "beleza", extraCategorySlug: "saude" })).toBe(true);
    expect(isHealthStore({ serviceKind: "beauty", categorySlug: "beleza", extraCategorySlug: null })).toBe(false);
  });
});

describe("visiblePortfolio", () => {
  const rows = [
    { id: "a", kind: "GALLERY", title: "Galeria", details: "", description: "", images: imgs(2), productId: "p1" },
    { id: "b", kind: "BEFORE_AFTER", title: "Polimento", details: "", description: "", images: imgs(2), productId: null },
    { id: "c", kind: "GALLERY", title: "Quebrada", details: "", description: "", images: ["https://exemplo.com/x.jpg"], productId: null },
  ];
  const products = new Map([["p1", { id: "p1", name: "Lavagem completa" }]]);

  it("saúde: esconde o antes e depois", () => {
    const out = visiblePortfolio(rows, { health: true, products });
    expect(out.map((i) => i.id)).toEqual(["a"]);
  });

  it("serviço indisponível ou apagado: sem botão; item sem foto válida some", () => {
    const out = visiblePortfolio(rows, { health: false, products: new Map() });
    expect(out.map((i) => i.id)).toEqual(["a", "b"]);
    expect(out[0].product).toBeNull();
    const linked = visiblePortfolio(rows, { health: false, products });
    expect(linked[0].product).toEqual({ id: "p1", name: "Lavagem completa" });
  });

  it("antes e depois com uma foto inválida some (precisa das duas)", () => {
    const bad = [{ ...rows[1], images: [img(1), "https://exemplo.com/x.jpg"] }];
    expect(visiblePortfolio(bad, { health: false, products })).toEqual([]);
  });
});

describe("portfolioSectionTitle", () => {
  it("serviço → Trabalhos realizados; outras → Galeria", () => {
    expect(portfolioSectionTitle(true)).toBe("Trabalhos realizados");
    expect(portfolioSectionTitle(false)).toBe("Galeria");
  });
});
