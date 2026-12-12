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

  it("sem regra, usa a categoria", () => {
    expect(productEmoji({ name: "Item misterioso" }, { slug: "pet" })).toBe("🐶");
  });
});
