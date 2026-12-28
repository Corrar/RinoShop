import { describe, expect, it } from "vitest";
import { adTemplates } from "@/lib/ad-templates";
import { money } from "@/lib/format";

const store = { name: "Doceria da Ana", tagline: "Doces caseiros feitos todo dia" };
const p = (o: Partial<Parameters<typeof adTemplates>[1][number]> = {}) => ({
  id: "p1",
  name: "Bolo de pote",
  price: 1400,
  promoPrice: null,
  imageUrl: "/b.webp",
  priceType: "FIXED",
  ...o,
});

describe("adTemplates: modelos prontos para o anúncio", () => {
  it("produto vira anúncio com nome e preço, foto e botão de pedir", () => {
    const [t] = adTemplates(store, [p()], []);
    expect(t).toMatchObject({
      kind: "product",
      label: "Bolo de pote",
      title: `Bolo de pote por ${money(1400)}`,
      subtitle: "Doces caseiros feitos todo dia",
      ctaLabel: "Pedir agora",
      imageUrl: "/b.webp",
      couponId: null,
    });
  });

  it("produto em promoção mostra o preço de antes no subtítulo", () => {
    const [t] = adTemplates(store, [p({ promoPrice: 1100 })], []);
    expect(t.title).toBe(`Bolo de pote por ${money(1100)}`);
    expect(t.subtitle).toBe(`De ${money(1400)} por ${money(1100)}`);
  });

  it("promoção com preço por sabor compara a faixa com a faixa", () => {
    const measure = { unit: "kg", min: 1000, step: 500, weigh: true };
    const options = [{ id: "s", name: "Sabor", role: "flavor", choices: [{ id: "a", name: "A", price: 0, per: true }, { id: "b", name: "B", price: 3000, per: true }] }];
    const [t] = adTemplates(store, [p({ name: "Bolo", price: 6000, promoPrice: 5000, measure, options })], []);
    expect(t.title).toBe(`Bolo ${money(5000)} a ${money(8000)} o kg`);
    expect(t.subtitle).toBe(`Em promoção: antes ${money(6000)} a ${money(9000)} o kg`);
  });

  it("preço a partir de e sob orçamento", () => {
    expect(adTemplates(store, [p({ priceType: "FROM" })], [])[0].title).toBe(`Bolo de pote a partir de ${money(1400)}`);
    const q = adTemplates(store, [p({ priceType: "QUOTE", price: 0 })], [])[0];
    expect(q.title).toBe("Bolo de pote");
    expect(q.ctaLabel).toBe("Ver loja");
  });

  it("zero com tamanho pago mostra o tamanho mais barato; zero de verdade é grátis", () => {
    const options = [{ id: "t", name: "Tamanho", min: 1, max: 1, choices: [{ id: "g", name: "Grande", price: 1500 }, { id: "p", name: "Pequeno", price: 900 }] }];
    expect(adTemplates(store, [p({ price: 0, options })], [])[0].title).toBe(`Bolo de pote a partir de ${money(900)}`);
    expect(adTemplates(store, [p({ price: 0 })], [])[0].title).toBe("Bolo de pote grátis");
  });

  it("por kg e por quantidade: o anúncio diz de quanto é o preço", () => {
    const measure = { unit: "kg", min: 1000, step: 500, weigh: true };
    const packs = [{ id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "m", name: "Meio cento", price: 0 }, { id: "c", name: "Cento", price: 5500 }] }];
    const first = (o: Parameters<typeof p>[0]) => adTemplates(store, [p(o)], [])[0];
    expect(first({ name: "Bolo", price: 6000, measure }).title).toBe(`Bolo por ${money(6000)} o kg`);
    expect(first({ name: "Bolo", price: 6000, promoPrice: 5000, measure }).subtitle).toBe(`De ${money(6000)} por ${money(5000)} o kg`);
    // sem lugar para "o kg", o preço sai: sozinho pareceria o do bolo inteiro
    expect(first({ name: "Bolo decorado com frutas vermelhas", price: 6000, measure }).title).toBe("Bolo decorado com frutas vermelhas");
    expect(first({ name: "Coxinha", price: 7500, options: packs }).title).toBe(`Coxinha a partir de ${money(7500)}`);
    expect(first({ name: "Doce", price: 7500, options: [{ ...packs[0], choices: [{ id: "d", name: "Dúzia", price: 0 }] }] }).title).toBe(`Doce por ${money(7500)} a dúzia`);
  });

  it("curso: a mensalidade nunca aparece como preço único, e o botão não fala em pedir", () => {
    const course = { format: "CLASS" };
    const first = (name: string, price = 25000) => adTemplates(store, [p({ name, price, course })], [])[0];
    expect(first("Inglês")).toMatchObject({ title: "Inglês por R$\u00a0250/mês", ctaLabel: "Ver loja" });
    // nome comprido: o "/mês" não pode ser o que fica de fora
    expect(first("Inglês para adolescentes").title).toBe("Inglês para adolescentes por R$\u00a0250/mês");
    expect(first("Inglês para adolescentes e adultos").title).toBe("Inglês para adolescentes e adultos");
    expect(first("Inglês", 0).title).toBe("Inglês");
  });

  it("sob orçamento com valor de referência não vira preço no anúncio", () => {
    const [t] = adTemplates(store, [p({ priceType: "QUOTE", price: 400, promoPrice: 300 })], []);
    expect(t).toMatchObject({ title: "Bolo de pote", subtitle: "Doces caseiros feitos todo dia", ctaLabel: "Ver loja" });
  });

  it("nome longo: título cabe em 40 letras (sem preço se precisar)", () => {
    const [t] = adTemplates(store, [p({ name: "Torta holandesa de chocolate belga grande" })], []);
    expect(t.title.length).toBeLessThanOrEqual(40);
    expect(t.title.startsWith("Torta holandesa")).toBe(true);
  });

  it("produtos em promoção e com foto vêm primeiro, no máximo 6", () => {
    const list = [
      p({ id: "a", name: "Sem foto", imageUrl: null }),
      p({ id: "b", name: "Com foto" }),
      p({ id: "c", name: "Promo", promoPrice: 900 }),
      ...Array.from({ length: 8 }, (_, i) => p({ id: `x${i}`, name: `Item ${i}` })),
    ];
    const ts = adTemplates(store, list, []).filter((t) => t.kind === "product");
    expect(ts).toHaveLength(6);
    expect(ts[0].label).toBe("Promo");
    expect(ts.map((t) => t.label)).not.toContain("Sem foto");
  });

  it("produto sem foto também vira modelo (texto com o preço)", () => {
    const [t] = adTemplates(store, [p({ imageUrl: null })], []);
    expect(t).toMatchObject({ kind: "product", label: "Bolo de pote", imageUrl: null });
  });

  it("cupom vira anúncio ligado ao cupom; o código não vai escrito no texto, que não muda se o cupom for pausado ou trocar de código", () => {
    const t = adTemplates(store, [], [{ id: "c1", code: "BEMVINDO", title: "10% no primeiro pedido" }]).find((x) => x.kind === "coupon");
    expect(t).toMatchObject({
      label: "Cupom BEMVINDO",
      title: "10% no primeiro pedido",
      subtitle: "Doces caseiros feitos todo dia",
      ctaLabel: "Pegar cupom",
      couponId: "c1",
      imageUrl: null,
    });
  });

  it("sempre há modelos de texto, mesmo sem produtos nem cupons", () => {
    const ts = adTemplates(store, [], []);
    expect(ts.map((t) => t.label)).toEqual(["Novidade", "Promoção da semana"]);
    expect(ts[0].title).toBe("Doceria da Ana tem novidade");
    for (const t of ts) {
      expect(t.title.length).toBeGreaterThanOrEqual(3);
      expect(t.title.length).toBeLessThanOrEqual(40);
      expect(t.subtitle.length).toBeLessThanOrEqual(70);
    }
  });
});
