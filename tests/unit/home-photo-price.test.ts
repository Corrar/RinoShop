import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { photoToBanner } from "@/components/site/home/photo-hero";
import { PhotoCard, PhotoTile } from "@/components/site/home/photo-product";
import type { PhotoTile as Item } from "@/lib/queries/public";

/* O preço embaixo da foto, no Início, fala igual à busca e à página da loja */

const item = (over: Partial<Item> = {}): Item => ({
  id: "p1",
  name: "Avaliação",
  section: "Consultas",
  tags: "",
  imageUrl: "/f/p1.webp",
  price: 0,
  promoPrice: null,
  priceType: "FIXED",
  offPct: 0,
  orders: 0,
  featured: false,
  off: null,
  store: {
    id: "l1",
    slug: "clinica",
    name: "Clínica",
    logoUrl: null,
    brandColor: "#000000",
    open: true,
    openLabel: "Aberto até 18:00",
    paused: false,
    deliveryAvailable: false,
    deliveryTimeMin: null,
    deliveryTimeMax: null,
    category: { slug: "saude", name: "Saúde", color: "#000000", icon: "x" },
  },
  ...over,
});

const hero = (over?: Partial<Item>) => photoToBanner(item(over)).photo!.price.replace(/\u00a0/g, " ");
const html = (over?: Partial<Item>) => renderToStaticMarkup(createElement(PhotoTile, { item: item(over), art: "h-40", showStore: false })).replace(/\u00a0/g, " ");
const tile = (over?: Partial<Item>) => html(over).replace(/<[^>]+>/g, "");

describe("produto de graça", () => {
  it("na foto grande do topo", () => {
    expect(hero()).toBe("Grátis");
    expect(hero({ name: "Avaliação - unidade" })).toBe("Grátis");
  });

  it("no cartão da prateleira, em verde e sem a quantidade", () => {
    expect(tile()).toBe("AvaliaçãoGrátis");
    expect(tile({ name: "Avaliação - unidade" })).toBe("AvaliaçãoGrátis");
    expect(html()).toMatch(/text-mint[^>]*>Grátis/);
  });
});

describe("os outros preços seguem iguais", () => {
  it("preço fechado, com quantidade, a partir de e promoção", () => {
    expect(hero({ price: 990 })).toBe("R$ 9,90");
    expect(hero({ price: 990, name: "Beijinho - meio cento" })).toBe("R$ 9,90 meio cento");
    expect(hero({ price: 990, priceType: "FROM" })).toBe("desde R$ 9,90");
    expect(hero({ price: 990, promoPrice: 790 })).toBe("R$ 7,90");
    expect(tile({ price: 990, promoPrice: 790 })).toBe("AvaliaçãoR$ 7,90R$ 9,90");
  });

  it("por kg e por quantidade: diz de quanto é o preço", () => {
    expect(hero({ price: 6000, unit: "kg" })).toBe("R$ 60,00 o kg");
    expect(hero({ price: 6000, max: 9000, unit: "kg" })).toBe("desde R$ 60,00 o kg");
    expect(tile({ price: 6000, unit: "kg" })).toBe("AvaliaçãoR$ 60,00o kg");
    expect(tile({ price: 6000, max: 9000, unit: "kg" })).toBe("AvaliaçãoR$ 60,00a R$ 90,00o kg");
    expect(tile({ price: 7500, priceType: "FROM", pack: "o meio cento" })).toBe("Avaliaçãoa partir deR$ 75,00o meio cento");
    // a quantidade do cadastro vale mais que a do nome, sem dizer duas vezes
    expect(tile({ name: "Beijinho - cento", price: 7500, priceType: "FROM", pack: "o meio cento" })).toBe("Beijinhoa partir deR$ 75,00o meio cento");
    expect(tile({ name: "Bolo - grande", price: 6000, unit: "kg" })).toBe("Bolo - grandeR$ 60,00o kg");
  });

  it("sob orçamento é guardado com preço zero e não é de graça", () => {
    expect(hero({ priceType: "QUOTE" })).toBe("Sob orçamento");
    expect(tile({ priceType: "QUOTE" })).toBe("AvaliaçãoSob orçamento");
  });
});

describe("cartão grande da fileira", () => {
  const big = (over?: Partial<Item>) => renderToStaticMarkup(createElement(PhotoCard, { item: item(over) })).replace(/\u00a0/g, " ").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  it("nome, loja e preço", () => {
    expect(big({ price: 990 })).toBe("|Avaliação|Clínica|R$ 9,90|");
    expect(big({ price: 7500, name: "Beijinho - meio cento" })).toBe("|Beijinho|Clínica|R$ 75,00|meio cento|");
  });
  it("preço que varia diz que é o menor; promoção mostra o preço de antes", () => {
    expect(big({ price: 990, priceType: "FROM" })).toBe("|Avaliação|Clínica|desde|R$ 9,90|");
    expect(big({ price: 6000, max: 9000, unit: "kg" })).toBe("|Avaliação|Clínica|desde|R$ 60,00|o kg|");
    expect(big({ price: 990, promoPrice: 790 })).toBe("|Avaliação|Clínica|de |R$ 9,90| por |R$ 7,90|");
  });
  it("de graça e sob orçamento", () => {
    expect(big()).toBe("|Avaliação|Clínica|Grátis|");
    expect(big({ priceType: "QUOTE" })).toBe("|Avaliação|Clínica|Sob orçamento|");
  });
  it("loja fechada avisa", () => {
    expect(big({ price: 990, store: { ...item().store, open: false, openLabel: "Abre hoje às 18:00" } })).toContain("fechada");
  });
});
