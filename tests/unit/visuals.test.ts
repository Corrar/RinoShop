import { describe, expect, it } from "vitest";
import { productEmoji } from "@/lib/visuals";

describe("productEmoji", () => {
  it("não confunde bolonhesa com bolo", () => {
    expect(productEmoji({ name: "Lasanha à Bolonhesa" })).toBe("🍝");
    expect(productEmoji({ name: "Bolo de cenoura" })).toBe("🎂");
    expect(productEmoji({ name: "Bolos caseiros" })).toBe("🎂");
  });

  it("o nome do produto vale mais que a seção", () => {
    expect(productEmoji({ name: "Lasanha", section: "Pizzas" })).toBe("🍝");
    expect(productEmoji({ name: "Especial da casa", section: "Pizzas" })).toBe("🍕");
  });

  it("ração é palavra inteira: coloração e decoração não viram osso", () => {
    expect(productEmoji({ name: "Ração para cães 10 kg" })).toBe("🦴");
    expect(productEmoji({ name: "Rações e petiscos" })).toBe("🦴");
    expect(productEmoji({ name: "Coloração" }, { slug: "beleza" })).toBe("💇‍♀️");
    expect(productEmoji({ name: "Decoração de festa" }, { slug: "servicos" })).toBe("🎉");
  });

  it("sem regra, usa a categoria", () => {
    expect(productEmoji({ name: "Item misterioso" }, { slug: "pet" })).toBe("🐶");
  });

  it("bebida não vira hambúrguer numa lanchonete", () => {
    const lanches = { slug: "lanches" };
    for (const name of ["Água mineral", "Água c/ gás", "Água s/ gás", "Água", "H2O", "Coca-Cola lata", "Guaraná 2L", "Schweppes lata", "Tônica lata"])
      expect(productEmoji({ name }, lanches), name).toBe("🥤");
    // sem palavra conhecida no nome, a seção diz que é bebida
    expect(productEmoji({ name: "Caçulinha 200 ml", section: "Bebidas" }, lanches)).toBe("🥤");
    // o que já tinha desenho continua igual
    expect(productEmoji({ name: "Cerveja lata", section: "Bebidas" }, lanches)).toBe("🍺");
    expect(productEmoji({ name: "Suco de laranja", section: "Bebidas" }, lanches)).toBe("🧃");
  });

  it("decoração não é ração", () => {
    for (const name of ["Decoração de mesa", "Decoração", "Decorações para festa"]) expect(productEmoji({ name }, { slug: "presentes" }), name).toBe("🎉");
    expect(productEmoji({ name: "Bolo com decoração" })).toBe("🎂");
    // seção de loja de móveis e presentes: fica o desenho da loja
    expect(productEmoji({ name: "Vaso grande", section: "Decoração" }, { slug: "casa-e-construcao" })).toBe("🔨");
    expect(productEmoji({ name: "Ração para cães 10 kg" })).toBe("🦴");
    expect(productEmoji({ name: "Rações premium" })).toBe("🦴");
    expect(productEmoji({ name: "Ração gado leiteiro" })).toBe("🐄");
  });

  it("água que não é de beber e cocada não viram copo", () => {
    expect(productEmoji({ name: "Água oxigenada 10 volumes" }, { slug: "farmacias" })).toBe("💊");
    expect(productEmoji({ name: "Água sanitária 1L" }, { slug: "mercados" })).toBe("🛒");
    expect(productEmoji({ name: "Água micelar" }, { slug: "beleza" })).toBe("💇‍♀️");
    expect(productEmoji({ name: "Cocada branca" }, { slug: "acai-e-doces" })).toBe("🍨");
  });
});

it("limpeza só é dente no dentista", () => {
  const of = (name: string, slug = "servicos", kind?: string) => productEmoji({ name }, { slug }, kind);
  expect(of("Limpeza de ar-condicionado")).toBe("🧽");
  expect(of("Limpeza de sofá")).toBe("🧽");
  expect(of("Limpeza de pele", "beleza")).toBe("✨");
  expect(of("Limpeza", "saude")).toBe("🦷");
  expect(of("Limpeza", "servicos", "health")).toBe("🦷");
  expect(of("Limpeza dental")).toBe("🦷");
  expect(of("Limpeza de pele", "saude")).toBe("✨");
  expect(of("Clareamento")).toBe("🦷");
});
