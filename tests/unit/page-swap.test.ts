import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("troca de página", () => {
  it("não usa View Transitions: o navegador desenha a página nova por cima da barra de abas e do topo", () => {
    const uses = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(tsx?|css)$/.test(f))
      .filter((f) => /<ViewTransition|startViewTransition|::view-transition|view-transition-name/.test(readFileSync(`src/${f}`, "utf8")));
    expect(uses).toEqual([]);
  });
});
