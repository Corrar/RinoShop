/** Link de produto compartilhado: a folha abre sozinha, e o foco num botão mostraria o anel preto de quem usa teclado. */
import { describe, expect, it } from "vitest";
import { openedByItself } from "@/components/site/store/sheet";

describe("openedByItself", () => {
  it("a página acabou de abrir e ninguém tocou nela", () => {
    expect(openedByItself({ userActivation: { hasBeenActive: false } })).toBe(true);
  });
  it("a pessoa já tocou ou usou o teclado na página: foi ela que abriu", () => {
    expect(openedByItself({ userActivation: { hasBeenActive: true } })).toBe(false);
  });
  it("navegador que não informa: o foco vai para o botão, como sempre foi", () => {
    expect(openedByItself({})).toBe(false);
  });
});
