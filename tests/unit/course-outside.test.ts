/** Curso fora da página da escola: busca, Início, dados para o Google e os textos da página de quem só tem cursos. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { listPrice } from "@/lib/list-price";
import { storeJsonLd, type SeoStore } from "@/lib/seo";
import { storeTag } from "@/components/site/store/store-tag";

const page = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => page.value }));

const { Price } = await import("@/components/site/bits");
const { ProductRow } = await import("@/components/site/discovery/product-row");
const { PhotoTile } = await import("@/components/site/home/photo-product");
const { ClosedNotice, InfoPills } = await import("@/components/site/store/header-controls");

const nbsp = (s: string) => s.replace(/\u00a0/g, " ");
const text = (html: string) => nbsp(html).replace(/<[^>]+>/g, "");
const course = { price: 25000, course: { format: "CLASS" } };
const store = { id: "s1", slug: "escola", name: "Escola Exemplo", logoUrl: null, brandColor: "#123456", open: true, openLabel: "Aberto até 18:00", paused: false, deliveryAvailable: false, deliveryTimeMin: null, deliveryTimeMax: null, category: { slug: "servicos", name: "Serviços", color: "#111111", icon: "Wrench" } };

describe("preço do curso nas listas", () => {
  it("busca: R$ 250/mês, sem centavos zerados nem Grátis quando falta o valor", () => {
    expect(text(renderToStaticMarkup(createElement(Price, listPrice(course))))).toBe("R$ 250/mês");
    expect(text(renderToStaticMarkup(createElement(Price, listPrice({ ...course, price: 24990 }))))).toBe("R$ 249,90/mês");
    expect(text(renderToStaticMarkup(createElement(Price, listPrice({ ...course, price: 0 }))))).toBe("A combinar");
  });
  it("não tem botão de adicionar na busca nem no Início", () => {
    const shown = listPrice(course);
    const row = renderToStaticMarkup(createElement(ProductRow, { product: { ...shown, id: "c1", name: "Inglês", parts: [{ text: "Inglês", hit: false }], section: "Cursos", description: "", tags: "", imageUrl: null, store } as never }));
    expect(row).not.toContain("Adicionar");
    const tile = renderToStaticMarkup(createElement(PhotoTile, { item: { ...shown, id: "c1", name: "Inglês", section: "Cursos", tags: "", imageUrl: "/x.png", offPct: 0, orders: 0, featured: false, off: null, store } as never, art: "h-10" }));
    expect(tile).not.toContain("Adicionar");
    expect(text(tile)).toContain("R$ 250/mês");
    // produto comum continua com o botão
    const plain = renderToStaticMarkup(createElement(ProductRow, { product: { ...listPrice({ price: 1000 }), id: "p1", name: "Bolo", parts: [{ text: "Bolo", hit: false }], section: "", description: "", tags: "", imageUrl: null, store } as never }));
    expect(plain).toContain("Adicionar Bolo");
  });
});

describe("dados para o Google", () => {
  const seo = {
    slug: "escola", name: "Escola Exemplo", tagline: "", description: "", logoUrl: null, coverUrl: null, phone: null, whatsapp: null, address: "", neighborhood: "Centro", city: "Cidade", state: "SP", openingHours: "", priceLevel: 1, ratingAvg: 0, ratingCount: 0, latitude: null, longitude: null, category: { slug: "servicos", name: "Serviços" },
    products: [{ id: "c1", name: "Inglês", description: "", price: 25000, promoPrice: null, imageUrl: null, section: "Cursos", requiresPrescription: false, course: { format: "CLASS" } }],
  } satisfies SeoStore;
  it("curso com a escola e o valor por mês, nunca como preço de compra única", () => {
    const d = storeJsonLd(seo, "https://x.app") as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    const offer = d.hasOfferCatalog.itemListElement[0].itemListElement[0];
    expect(offer.price).toBeUndefined();
    expect(offer.priceSpecification).toMatchObject({ "@type": "UnitPriceSpecification", price: "250.00", priceCurrency: "BRL", referenceQuantity: { value: 1, unitCode: "MON" } });
    expect(offer.itemOffered).toMatchObject({ "@type": "Course", name: "Inglês", provider: { "@type": "Organization", name: "Escola Exemplo", url: "https://x.app/loja/escola" } });
  });
  it("sem valor cadastrado não anuncia preço zero", () => {
    const d = JSON.stringify(storeJsonLd({ ...seo, products: [{ ...seo.products[0], price: 0 }] }, "https://x.app"));
    expect(d).not.toContain('"0.00"');
    expect(d).toContain("Inglês");
  });
});

describe("página de quem só tem cursos", () => {
  const basics = { ...store, school: true, kind: "service", neighborhood: "Centro", acceptingOrders: true, pickupAvailable: true, deliveryZones: [], quoteRequest: false };
  it("fala de aula e matrícula, não de pedido, entrega ou taxa", () => {
    page.value = { store: { ...basics, open: false, openLabel: "Abre amanhã às 08:00" }, openInfo: () => {}, productsById: new Map([["c1", {}]]), modes: ["PICKUP"], mode: "PICKUP", setMode: () => {}, neighborhood: "", deliveryServed: true, quoteFee: null, feeRange: null };
    const html = text(renderToStaticMarkup(createElement(ClosedNotice))) + text(renderToStaticMarkup(createElement(InfoPills)));
    expect(html).toContain("Fechada, mas recebe matrícula");
    expect(html).toContain("veja os cursos");
    expect(html).toContain("Aulas na escola • Centro");
    for (const t of ["taxa", "No local", "catálogo", "orçamento", "agendar"]) expect(html).not.toContain(t);
  });
  it("aulas a domicílio aparecem, sem o seletor da sacola", () => {
    page.value = { ...page.value, store: { ...basics, deliveryAvailable: true }, modes: ["DELIVERY", "PICKUP"], mode: "DELIVERY" };
    const html = renderToStaticMarkup(createElement(InfoPills));
    expect(text(html)).toContain("Aulas na escola ou a domicílio • Centro");
    expect(html).not.toContain("Como você quer receber");
  });
  it("etiqueta sobre a foto do curso diz onde são as aulas", () => {
    const facts = (s: object) => storeTag({ ...basics, open: true, ...s } as never, { pickup: true, zoned: false, neighborhood: "", served: true, fee: null, range: { min: null, max: null } as never }).facts.map((f) => f.text);
    expect(facts({})).toEqual(["Aulas na escola"]);
    expect(facts({ deliveryAvailable: true, pickupAvailable: false })).toEqual(["Aulas a domicílio"]);
    expect(facts({ school: false })).toContain("No local");
  });
});

describe("importar planilha", () => {
  it("a prévia sabe que o item é curso: o preço dele não muda por ali", () => {
    // sem `course` na consulta, a tela dizia que ia trocar a mensalidade (e o servidor não trocava)
    expect(readFileSync("src/app/painel/produtos/importar/page.tsx", "utf8")).toMatch(/select: \{[^}]*course: true/);
  });
});
