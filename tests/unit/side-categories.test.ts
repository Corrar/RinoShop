import { describe, expect, it } from "vitest";
import { moreCategories } from "@/components/site/site-sidebar";

describe("barra lateral: quantas categorias ficaram fora da lista", () => {
  it("uma só fica no singular", () => {
    expect(moreCategories(1)).toBe("Mais 1 categoria");
    expect(moreCategories(2)).toBe("Mais 2 categorias");
  });
});
