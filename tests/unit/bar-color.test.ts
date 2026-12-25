import { describe, expect, it } from "vitest";
import { SPLASH_BAR, THEME_BAR, barColor, themeScript } from "@/lib/theme";

const base = { splash: false, loading: false, dark: false, cover: null, page: null };
const cover = (visible: boolean) => ({ color: "#a88087", visible });

describe("cor da barra do sistema", () => {
  it("sem capa nem cor da página: o fundo do app no tema atual", () => {
    expect(barColor(base)).toBe(THEME_BAR.light);
    expect(barColor({ ...base, dark: true })).toBe(THEME_BAR.dark);
    // o Next sempre pede o fundo claro; no tema escuro ele vira o escuro
    expect(barColor({ ...base, dark: true, page: "#f4f4f2" })).toBe(THEME_BAR.dark);
  });

  it("capa na tela: a cor dela, nos dois temas; fora da tela: o fundo", () => {
    for (const dark of [false, true]) {
      const page = "#a88087";
      expect(barColor({ ...base, dark, page, cover: cover(true) })).toBe("#a88087");
      expect(barColor({ ...base, dark, page, cover: cover(false) })).toBe(dark ? THEME_BAR.dark : THEME_BAR.light);
    }
  });

  it("página com cor própria (Entrar) fica com a dela", () => {
    expect(barColor({ ...base, dark: true, page: "#EB3B25" })).toBe("#EB3B25");
  });

  it("tela Carregando por cima da loja: o fundo do app, não a cor da capa", () => {
    expect(barColor({ ...base, loading: true, page: "#a88087", cover: cover(true) })).toBe(THEME_BAR.light);
    expect(barColor({ ...base, loading: true, dark: true, cover: cover(true) })).toBe(THEME_BAR.dark);
  });

  it("a abertura vermelha manda em tudo", () => {
    expect(barColor({ splash: true, loading: true, dark: true, cover: cover(true), page: "#a88087" })).toBe(SPLASH_BAR);
  });
});

/** meta de mentira: só o que o script usa */
function meta(attrs: Record<string, string>) {
  return {
    attrs,
    hasAttribute: (n: string) => n in attrs,
    getAttribute: (n: string) => attrs[n] ?? null,
    setAttribute: (n: string, v: string) => void (attrs[n] = v),
  };
}

function runScript(metas: ReturnType<typeof meta>[], win: Record<string, unknown> = {}) {
  const html = { theme: null as string | null, setAttribute: (_: string, v: string) => void (html.theme = v), removeAttribute: () => void (html.theme = null) };
  new Function("localStorage", "matchMedia", "document", "window", themeScript())(
    { getItem: () => "escuro" },
    () => ({ matches: false }),
    { documentElement: html, querySelectorAll: () => metas },
    win,
  );
  return html;
}

describe("script do tema antes da pintura", () => {
  it("escurece só o fundo do app; a cor da capa e a de Entrar ficam", () => {
    const capa = meta({ content: "#a88087" });
    const fundo = meta({ content: "#F4F4F2" });
    const guardada = meta({ content: SPLASH_BAR, "data-c": "#F4F4F2" });
    expect(runScript([capa, fundo, guardada]).theme).toBe("dark");
    expect(capa.attrs.content).toBe("#a88087");
    expect(fundo.attrs.content).toBe(THEME_BAR.dark);
    expect(guardada.attrs).toEqual({ content: SPLASH_BAR, "data-c": THEME_BAR.dark });
  });

  it("com o app carregado, não mexe na barra", () => {
    const fundo = meta({ content: "#F4F4F2" });
    expect(runScript([fundo], { __vitraaBarra: {} }).theme).toBe("dark");
    expect(fundo.attrs.content).toBe("#F4F4F2");
  });
});
