/** Tela de erro: "Ir para o início" na própria página que falhou recarrega; de outra página, segue o link. */
import { describe, expect, it } from "vitest";
import { alreadyThere } from "@/components/brand/error-state";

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
