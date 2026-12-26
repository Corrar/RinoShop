import { describe, expect, it } from "vitest";
import { jsonLdText, storeJsonLd, type SeoStore } from "@/lib/seo";

const base: SeoStore = {
  slug: "burguer",
  name: "Burguer </script><b>",
  tagline: "Lanches",
  description: "",
  logoUrl: "/api/uploads/x.png",
  coverUrl: null,
  phone: "(18) 99100-0000",
  whatsapp: null,
  address: "Rua A, 1",
  neighborhood: "Centro",
  city: "Rinópolis",
  state: "SP",
  openingHours: '{"1":[["18:00","23:00"]]}',
  priceLevel: 2,
  ratingAvg: 4.66,
  ratingCount: 3,
  latitude: -21.7,
  longitude: -50.7,
  category: { slug: "lanches", name: "Lanches" },
  products: [
    { id: "p1", name: "X-Burguer", description: "", price: 2500, promoPrice: 1990, imageUrl: null, section: "Burgers", requiresPrescription: false },
    { id: "p2", name: "Losartana", description: "", price: 1000, promoPrice: null, imageUrl: null, section: "Remédios", requiresPrescription: true },
  ],
};

describe("storeJsonLd", () => {
  it("monta Restaurant com cardápio, oferta e horários", () => {
    const d = storeJsonLd(base, "https://x.app") as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(d["@type"]).toBe("Restaurant");
    expect(d.telephone).toBe("+5518991000000");
    expect(d.logo).toBe("https://x.app/api/uploads/x.png");
    expect(d.aggregateRating.ratingValue).toBe("4.7");
    expect(d.openingHoursSpecification).toEqual([
      { "@type": "OpeningHoursSpecification", dayOfWeek: "Monday", opens: "18:00", closes: "23:00" },
    ]);
    const sections = d.hasMenu.hasMenuSection;
    expect(sections).toHaveLength(1);
    expect(sections[0].hasMenuItem[0].offers.price).toBe("19.90");
  });

  it("deixa remédio de receita fora e usa Pharmacy", () => {
    const d = storeJsonLd({ ...base, category: { slug: "farmacias", name: "Farmácias" } }, "https://x.app") as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(d["@type"]).toBe("Pharmacy");
    expect(JSON.stringify(d)).not.toContain("Losartana");
  });

  it("catálogo de serviços: sob orçamento vira Offer sem preço e 'a partir de' usa preço mínimo", () => {
    const d = storeJsonLd(
      {
        ...base,
        category: { slug: "servicos", name: "Serviços" },
        products: [
          { id: "q1", name: "Pintura", description: "", price: 0, promoPrice: null, priceType: "QUOTE", imageUrl: null, section: "Serviços", requiresPrescription: false },
          { id: "f1", name: "Corte", description: "", price: 3000, promoPrice: null, priceType: "FROM", imageUrl: null, section: "Serviços", requiresPrescription: false },
          { id: "x1", name: "Escova", description: "", price: 4000, promoPrice: null, priceType: "FIXED", imageUrl: null, section: "Serviços", requiresPrescription: false },
        ],
      },
      "https://x.app",
    ) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    const [quote, from, fixed] = d.hasOfferCatalog.itemListElement[0].itemListElement;
    // todo item da lista é uma Offer com o produto dentro
    expect(quote["@type"]).toBe("Offer");
    expect(quote.price).toBeUndefined();
    expect(quote.itemOffered).toEqual({ "@type": "Product", name: "Pintura" });
    // "a partir de R$ 30": não anuncia R$ 30 como preço fechado
    expect(from["@type"]).toBe("Offer");
    expect(from.price).toBeUndefined();
    expect(from.priceSpecification).toEqual({ "@type": "PriceSpecification", minPrice: "30.00", priceCurrency: "BRL" });
    expect(from.itemOffered.name).toBe("Corte");
    expect(fixed.price).toBe("40.00");
  });

  it("loja 24 horas: abre 00:00 e fecha 23:59 (horas iguais o Google lê como fechada)", () => {
    for (const slot of ['["00:00","00:00"]', '["18:00","18:00"]']) {
      const d = storeJsonLd({ ...base, openingHours: `{"1":[${slot}]}` }, "https://x.app");
      expect(d.openingHoursSpecification).toEqual([{ "@type": "OpeningHoursSpecification", dayOfWeek: "Monday", opens: "00:00", closes: "23:59" }]);
    }
  });

  it("preço zero com tamanho pago vai como preço mínimo, não como de graça", () => {
    const options = [{ id: "tam", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "Pequena", price: 2500 }, { id: "g", name: "Grande", price: 4000 }] }];
    const d = storeJsonLd({ ...base, products: [{ ...base.products[0], price: 0, promoPrice: null, options }] }, "https://x.app") as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    const { offers } = d.hasMenu.hasMenuSection[0].hasMenuItem[0];
    expect(offers.price).toBeUndefined();
    expect(offers.priceSpecification.minPrice).toBe("25.00");
  });

  it("por kg vai com a unidade do preço (UnitPriceSpecification), nunca como preço do item", () => {
    const measure = { unit: "kg", min: 1000, step: 500, weigh: true };
    const flavor = [{ id: "s", name: "Sabor", role: "flavor", min: 1, max: 1, choices: [{ id: "n", name: "Ninho", price: 0, per: true }, { id: "p", name: "Pistache", price: 3000, per: true }] }];
    const packs = [{ id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "m", name: "Meio cento", price: 0 }, { id: "c", name: "Cento", price: 5500 }] }];
    const offer = (over: object) => {
      const d = storeJsonLd({ ...base, products: [{ ...base.products[0], price: 6000, promoPrice: null, ...over }] }, "https://x.app") as any; // eslint-disable-line @typescript-eslint/no-explicit-any
      return d.hasMenu.hasMenuSection[0].hasMenuItem[0].offers;
    };
    const kg = { "@type": "QuantitativeValue", value: 1, unitCode: "KGM" };
    expect(offer({ measure }).price).toBeUndefined();
    expect(offer({ measure }).priceSpecification).toEqual({ "@type": "UnitPriceSpecification", price: "60.00", priceCurrency: "BRL", referenceQuantity: kg });
    expect(offer({ measure, options: flavor }).priceSpecification).toEqual({ "@type": "UnitPriceSpecification", minPrice: "60.00", maxPrice: "90.00", priceCurrency: "BRL", referenceQuantity: kg });
    expect(offer({ measure: { ...measure, unit: "100g" } }).priceSpecification.referenceQuantity).toEqual({ ...kg, value: 100, unitCode: "GRM" });
    expect(offer({ options: packs }).priceSpecification).toEqual({ "@type": "PriceSpecification", minPrice: "60.00", priceCurrency: "BRL" });
    // valor de referência do sob orçamento não é oferta
    expect(offer({ priceType: "QUOTE" })).toBeUndefined();
  });

  it("descrição cortada não parte um emoji ao meio", () => {
    const long = `${"a".repeat(299)}🍔 bom`;
    const d = storeJsonLd({ ...base, tagline: long, products: [{ ...base.products[0], description: long }] }, "https://x.app") as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(d.description).toBe("a".repeat(299));
    expect(d.hasMenu.hasMenuSection[0].hasMenuItem[0].description).toBe("a".repeat(299));
  });

  it("não deixa fechar a tag <script>", () => {
    const txt = jsonLdText(storeJsonLd(base, "https://x.app"));
    expect(txt).not.toContain("<");
    expect(JSON.parse(txt).name).toBe("Burguer </script><b>");
  });
});
