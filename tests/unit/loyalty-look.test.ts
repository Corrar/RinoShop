import { describe, expect, it } from "vitest";
import { DARK_BG, INK, LIGHT_BG, WHITE, contrastRatio, initialOnWhite, isHexColor, resolveLook, stampBox, trayLook, type LookInput } from "@/lib/loyalty-look";
import { darkGlow, walletLook, walletStampGrid } from "@/lib/loyalty-look";

const s = (o: Partial<LookInput> = {}): LookInput => ({
  loyaltyCardStyle: null,
  loyaltyCardColor: null,
  loyaltyStampIcon: null,
  loyaltyCardName: null,
  brandColor: "#EE5641",
  coverUrl: null,
  logoUrl: null,
  ...o,
});

describe("resolveLook: padrões e quedas", () => {
  it("padrão: visual cor, cor da marca, check sem logo, nome padrão", () =>
    expect(resolveLook(s())).toMatchObject({ style: "color", color: "#EE5641", icon: "check", title: "Cartão fidelidade" }));
  it("cartão com o mesmo nome da loja vira o nome padrão (o nome não aparece duas vezes)", () => {
    expect(resolveLook(s({ name: "LUMAÊH", loyaltyCardName: "Lumaeh " })).title).toBe("Cartão fidelidade");
    expect(resolveLook(s({ name: "LUMAÊH", loyaltyCardName: "Clube Lumaêh" })).title).toBe("Clube Lumaêh");
  });
  it("logo vira padrão quando a loja tem logo", () => expect(resolveLook(s({ logoUrl: "/x.webp" })).icon).toBe("logo"));
  it("ícone logo sem logo cai em check", () => expect(resolveLook(s({ loyaltyStampIcon: "logo" })).icon).toBe("check"));
  it("valores desconhecidos caem no padrão", () =>
    expect(resolveLook(s({ loyaltyCardStyle: "neon", loyaltyStampIcon: "rocket", loyaltyCardColor: "vermelho" }))).toMatchObject({
      style: "color",
      icon: "check",
      color: "#EE5641",
    }));
  it("cor da marca inválida cai no vermelho padrão", () => expect(resolveLook(s({ brandColor: "azul" })).color).toBe("#EE5641"));
  it("foto sem capa vira cor; com capa fica foto", () => {
    expect(resolveLook(s({ loyaltyCardStyle: "photo" })).style).toBe("color");
    expect(resolveLook(s({ loyaltyCardStyle: "photo", coverUrl: "/c.webp" })).style).toBe("photo");
  });
  it("cor escolhida vale sobre a cor da marca", () => expect(resolveLook(s({ loyaltyCardColor: "#1E8E3E" })).color).toBe("#1E8E3E"));
  it("nome do cartão aparado em 30 e sem quebra", () =>
    expect(resolveLook(s({ loyaltyCardName: "  Clube\nda Doceria da Ana e Família Feliz  " })).title).toBe("Clube da Doceria da Ana e Famí"));
  it("nome só com espaços vira o padrão", () => expect(resolveLook(s({ loyaltyCardName: "   " })).title).toBe("Cartão fidelidade"));
});

describe("resolveLook: contraste", () => {
  it("vermelho padrão: título branco, texto pequeno tinta, selo branco", () =>
    expect(resolveLook(s())).toMatchObject({ background: "#EE5641", text: "#FFFFFF", subtext: INK, stampFill: "#FFFFFF", stampGlyph: "#EE5641" }));
  it("cor clara: tudo em tinta", () => expect(resolveLook(s({ loyaltyCardColor: "#F6E05E" }))).toMatchObject({ text: INK, subtext: INK, stampFill: INK }));
  it("branco no visual cor não avisa (tinta dá 18:1)", () => expect(resolveLook(s({ loyaltyCardColor: "#FFFFFF" })).lowContrast).toBe(false));
  it("cinza médio avisa pouco contraste", () => expect(resolveLook(s({ loyaltyCardColor: "#777777" })).lowContrast).toBe(true));
  it("claro: selo amarelo escurecido até 2:1 com o branco", () => {
    const l = resolveLook(s({ loyaltyCardStyle: "light", loyaltyCardColor: "#F6E05E" }));
    expect(l.background).toBe(LIGHT_BG);
    expect(contrastRatio(l.stampFill, LIGHT_BG)).toBeGreaterThanOrEqual(2);
    expect(l.text).toBe(INK);
  });
  it("claro: cor que já contrasta fica igual", () =>
    expect(resolveLook(s({ loyaltyCardStyle: "light", loyaltyCardColor: "#1E8E3E" })).stampFill.toUpperCase()).toBe("#1E8E3E"));
  it("escuro: azul-marinho clareado até 2:1 com o fundo", () => {
    const l = resolveLook(s({ loyaltyCardStyle: "dark", loyaltyCardColor: "#1F3A5F" }));
    expect(l.background).toBe(DARK_BG);
    expect(contrastRatio(l.stampFill, DARK_BG)).toBeGreaterThanOrEqual(2);
  });
  it("o ícone dentro do selo contrasta com o selo", () => {
    for (const c of ["#F6E05E", "#1F3A5F", "#EE5641", "#FFFFFF", "#000000"])
      for (const style of ["color", "light", "dark"]) {
        const l = resolveLook(s({ loyaltyCardStyle: style, loyaltyCardColor: c }));
        expect(contrastRatio(l.stampGlyph, l.stampFill), `${style} ${c}`).toBeGreaterThanOrEqual(2);
      }
  });
});

describe("helpers", () => {
  it("isHexColor", () => {
    expect(isHexColor("#a1B2c3")).toBe(true);
    expect(isHexColor("#abc")).toBe(false);
    expect(isHexColor("red")).toBe(false);
    expect(isHexColor(null)).toBe(false);
  });
  it("contrastRatio branco × preto = 21", () => expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5));
});

describe("linhas de selos", () => {
  it.each([
    [3, "color", 1, 3],
    [8, "color", 1, 8],
    [10, "color", 2, 5],
    [12, "color", 2, 6],
    [20, "color", 2, 10],
    [30, "color", 3, 10],
    [5, "photo", 1, 5],
    [10, "photo", 2, 5],
    [20, "photo", 3, 7],
  ] as const)("%i selos, visual %s", (goal, style, rows, perRow) => expect(stampBox(goal, style)).toMatchObject({ rows, perRow }));
});

describe("bandeja dos selos no cartão", () => {
  it("de 3 a 30 selos, em todo visual: cabe na largura e na altura do cartão", () => {
    for (const style of ["color", "photo", "dark", "light"] as const)
      for (let g = 3; g <= 30; g++) {
        const { size, gap, rowGap, pad, width, perRow, rows } = stampBox(g, style);
        expect(perRow * size + (perRow - 1) * gap + 2 * pad, `${g} ${style}`).toBeLessThanOrEqual(width + 0.01);
        expect(rows * size + (rows - 1) * rowGap + 2 * pad, `${g} ${style}`).toBeLessThanOrEqual(164.01);
        expect(size, `${g} ${style}`).toBeGreaterThanOrEqual(24);
      }
  });
  it("poucos selos: grandes, para ver de longe", () => expect(stampBox(10, "color").size).toBeGreaterThanOrEqual(50));
  it("na bandeja, o número dos selos passa AA e o selo cheio aparece (3:1)", () => {
    for (const c of ["#6CC4FF", "#1F3A5F", "#EE5641", "#EF4444", "#7A7A7A", "#FFFFFF", "#FFF6DC", "#F6E05E", "#2F855A"])
      for (const style of ["color", "dark", "light"]) {
        const l = resolveLook(s({ loyaltyCardStyle: style, loyaltyCardColor: c }));
        const { tint, ink } = trayLook(l);
        const [r, g, b, a] = tint.match(/[\d.]+/g)!.map(Number);
        const bg = `#${[1, 3, 5].map((i, n) => Math.round(parseInt(l.background.slice(i, i + 2), 16) * (1 - a) + [r, g, b][n] * a).toString(16).padStart(2, "0")).join("")}`;
        expect(contrastRatio(ink, bg), `${style} ${c}`).toBeGreaterThanOrEqual(4.5);
        if (style === "color") expect(contrastRatio(l.stampFill, bg), `${style} ${c}`).toBeGreaterThanOrEqual(3);
      }
  });
  it("loja sem logo: a inicial se lê no círculo branco em qualquer cor", () => {
    for (const c of ["#6CC4FF", "#F6AD55", "#FFFFFF", "#EE5641"]) expect(contrastRatio(initialOnWhite(c), WHITE), c).toBeGreaterThanOrEqual(4.5);
  });
});

describe("darkGlow (círculo do visual Escuro)", () => {
  it("cor clara no Escuro: o círculo não apaga o texto nem o número de selos", () => {
    for (const color of ["#FFFFFF", "#F6E05E", "#E8EAED", "#1F3A5F", "#EE5641"]) {
      const look = resolveLook({ loyaltyCardStyle: "dark", loyaltyCardColor: color, loyaltyStampIcon: null, loyaltyCardName: null, brandColor: "#EE5641", coverUrl: null, logoUrl: null });
      const glow = darkGlow(look);
      expect(contrastRatio(glow, look.text)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(glow, look.stampEmpty)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("cores na Carteira do Google", () => {
  const wallet = (color: string, style = "color") => walletLook(resolveLook(s({ loyaltyCardStyle: style, loyaltyCardColor: color, coverUrl: "/c.webp" })));
  it("cor média ou clara desce no mesmo tom até o texto branco do Google ficar legível", () => {
    for (const c of ["#6CC4FF", "#C9B8FF", "#FFD23F", "#FF8FB1", "#FF7A45", "#2F855A"])
      for (const style of ["color", "photo"]) {
        const l = wallet(c, style);
        expect(contrastRatio("#FFFFFF", l.background), `${c} ${style}`).toBeGreaterThanOrEqual(4.5);
        expect(l.text).toBe("#FFFFFF");
      }
  });
  it("cor que já é escura não muda; branco, creme e cinza claro ficam, com selo escuro", () => {
    expect(wallet("#0B1B45").background).toBe("#0B1B45");
    for (const c of ["#FFFFFF", "#F1F1EF", "#FAF7F2", "#FFFAF0", "#F5F0E6", "#FFF5F7", "#EBF4FF", "#F8FAFC", "#FFFEFE"]) expect(wallet(c)).toMatchObject({ background: c, text: INK, stampFill: INK });
  });
  it("visuais claro e escuro seguem como no app", () => {
    for (const style of ["light", "dark"]) {
      const l = resolveLook(s({ loyaltyCardStyle: style }));
      expect(walletLook(l)).toEqual(l);
    }
  });
  it("a grade da faixa cabe todos os selos, de 3 a 30", () => {
    for (let g = 3; g <= 30; g++) {
      const { rows, perRow } = walletStampGrid(g);
      expect(rows * perRow).toBeGreaterThanOrEqual(g);
      expect((rows - 1) * perRow).toBeLessThan(g);
    }
    expect(walletStampGrid(10)).toEqual({ rows: 2, perRow: 5 });
  });
});
