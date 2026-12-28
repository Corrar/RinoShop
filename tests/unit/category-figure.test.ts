import { existsSync, statSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { CategoryFigure } from "@/components/brand/category-figure";
import { CATEGORY_FIGURES, categoryFigure } from "@/lib/category-figures";

describe("figura 3D da categoria", () => {
  it.each([...CATEGORY_FIGURES])("%s tem arte leve de 264 px, com fundo transparente", async (slug) => {
    const file = `public${categoryFigure(slug)!.split("?")[0]}`;
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeLessThan(30_000);
    expect(await sharp(file).metadata()).toMatchObject({ width: 264, height: 264, hasAlpha: true });
  });

  it("categoria conhecida mostra a figura própria", () => {
    const html = renderToStaticMarkup(createElement(CategoryFigure, { category: { slug: "lanches", icon: "Pizza" } }));
    expect(html).toContain(`src="${categoryFigure("lanches")}"`);
    expect(html).toContain('alt=""');
  });

  it("categoria criada depois fica com o emoji do ícone escolhido", () => {
    expect(categoryFigure("floricultura")).toBeNull();
    // nome que existe em todo objeto não pode virar arte
    expect(categoryFigure("constructor")).toBeNull();
    expect(renderToStaticMarkup(createElement(CategoryFigure, { category: { slug: "floricultura", icon: "Flower2" } }))).toContain("/emoji/1f490.webp");
  });
});
