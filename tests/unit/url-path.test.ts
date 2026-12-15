import { describe, expect, it } from "vitest";
import { normalizeBackslashes } from "@/lib/url-path";

describe("normalizeBackslashes", () => {
  it("ignora caminhos normais", () => {
    expect(normalizeBackslashes("/buscar")).toBeNull();
    expect(normalizeBackslashes("/loja/acai-do-ze")).toBeNull();
    expect(normalizeBackslashes("/")).toBeNull();
  });
  it("tira a barra invertida do fim (crua ou codificada, qualquer caixa)", () => {
    expect(normalizeBackslashes("/buscar%5C")).toBe("/buscar");
    expect(normalizeBackslashes("/cupons%5c")).toBe("/cupons");
    expect(normalizeBackslashes("/termos\\")).toBe("/termos");
    expect(normalizeBackslashes("/termos%5C%5C")).toBe("/termos");
  });
  it("troca a do meio por barra normal", () => {
    expect(normalizeBackslashes("/loja%5Cacai")).toBe("/loja/acai");
    expect(normalizeBackslashes("/loja/%5Cacai")).toBe("/loja/acai");
  });
  it("só barra invertida vira a raiz", () => {
    expect(normalizeBackslashes("/%5C")).toBe("/");
    expect(normalizeBackslashes("%5C")).toBe("/");
  });
});
