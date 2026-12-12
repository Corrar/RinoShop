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

  it("não deixa fechar a tag <script>", () => {
    const txt = jsonLdText(storeJsonLd(base, "https://x.app"));
    expect(txt).not.toContain("<");
    expect(JSON.parse(txt).name).toBe("Burguer </script><b>");
  });
});
