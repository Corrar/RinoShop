import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_BAR, THEME_KEY, followPhone, keepTheme, parseTheme, resolveTheme, themeScript, type ThemeChoice } from "@/lib/theme";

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

describe("celular troca de claro para escuro com o app aberto", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** aparelho de mentira, com o tema salvo e o jeito de trocar o modo do celular */
  function phone(saved: ThemeChoice) {
    const heard = new Set<() => void>();
    const q = { matches: false, addEventListener: (_: string, l: () => void) => heard.add(l), removeEventListener: (_: string, l: () => void) => heard.delete(l) };
    const html = { theme: saved === "escuro" ? "dark" : null as string | null, setAttribute: (_: string, v: string) => void (html.theme = v), removeAttribute: () => void (html.theme = null) };
    const store: Record<string, string> = { [THEME_KEY]: saved };
    vi.stubGlobal("window", { matchMedia: () => q });
    vi.stubGlobal("document", { documentElement: html });
    vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null });
    return { html, choose: (c: ThemeChoice) => void (store[THEME_KEY] = c), turn: (dark: boolean) => ((q.matches = dark), heard.forEach((l) => l())) };
  }

  it("'do celular' acompanha em qualquer tela, também quando foi escolhido depois de abrir o app", () => {
    const p = phone("claro");
    const stop = followPhone();
    p.choose("sistema");
    p.turn(true);
    expect(p.html.theme).toBe("dark");
    p.turn(false);
    expect(p.html.theme).toBeNull();
    stop();
    p.turn(true);
    expect(p.html.theme).toBeNull();
  });

  it("página montada só no navegador (loja que não existe, erro do servidor): o tema salvo volta", () => {
    const dark = phone("escuro");
    dark.html.theme = null;
    keepTheme();
    expect(dark.html.theme).toBe("dark");
    const auto = phone("sistema");
    auto.turn(true);
    keepTheme();
    expect(auto.html.theme).toBe("dark");
    const light = phone("claro");
    light.turn(true);
    keepTheme();
    expect(light.html.theme).toBeNull();
  });

  it("claro e escuro escolhidos não mudam com o celular", () => {
    const light = phone("claro");
    followPhone();
    light.turn(true);
    expect(light.html.theme).toBeNull();
    const dark = phone("escuro");
    followPhone();
    dark.turn(false);
    expect(dark.html.theme).toBe("dark");
  });
});
