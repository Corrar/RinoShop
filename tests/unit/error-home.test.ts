/** Tela de erro: "Ir para o início" na própria página que falhou recarrega; de outra página, segue o link. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { alreadyThere, ErrorState } from "@/components/brand/error-state";

describe("alreadyThere", () => {
  it("o erro é na página para onde o botão leva: o link não trocaria nada", () => {
    expect(alreadyThere("/", "/")).toBe(true);
    expect(alreadyThere("/painel", "/painel")).toBe(true);
  });
  it("outra página: o link leva para lá", () => {
    expect(alreadyThere("/", "/buscar")).toBe(false);
    expect(alreadyThere("/painel", "/painel/pedidos")).toBe(false);
  });
});

describe("texto da tela", () => {
  it("fala em frases curtas, sem travessão", () => {
    const h = renderToStaticMarkup(createElement(ErrorState, { error: new Error("x"), retry: () => {} }));
    expect(h).toContain("Já registramos o problema. Tente de novo: quase sempre resolve na hora.");
    expect(h).not.toContain("\u2014");
  });
});
