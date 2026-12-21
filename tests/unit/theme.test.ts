import { describe, expect, it } from "vitest";
import { THEME_BAR, THEME_KEY, parseTheme, resolveTheme, themeScript } from "@/lib/theme";

describe("tema do app", () => {
  it("o padrão é claro, mesmo com o celular no escuro", () => {
    expect(parseTheme(null)).toBe("claro");
    expect(resolveTheme(parseTheme(null), true)).toBe("light");
  });

  it("valor desconhecido salvo no aparelho volta para claro", () => {
    expect(parseTheme("roxo")).toBe("claro");
    expect(parseTheme("")).toBe("claro");
  });

  it("escuro é escuro em qualquer celular", () => {
    expect(resolveTheme("escuro", false)).toBe("dark");
    expect(resolveTheme("escuro", true)).toBe("dark");
  });

  it("'do celular' segue o tema do aparelho", () => {
    expect(resolveTheme("sistema", true)).toBe("dark");
    expect(resolveTheme("sistema", false)).toBe("light");
  });

  it("o script de abertura lê a mesma chave e pinta a barra do sistema", () => {
    const s = themeScript();
    expect(s).toContain(THEME_KEY);
    expect(s).toContain(THEME_BAR.dark);
    expect(s).toContain('"escuro"');
    expect(s).toContain('"sistema"');
  });
});
