/** Cadastro do motoboy: peças da tela que mudam o que a pessoa entende ou faz. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelfieGuide } from "@/components/motoboy/doc-art";
import { FoldPart, Part } from "@/components/motoboy/signup-kit";
import { bannedIn, LAW, NO_EAR, refusedText, screenOne } from "@/lib/courier/rules";

const ok = { birth: "1990-05-10", catA: true, twoYears: true, ear: true, expires: "2030-05-10", citySlug: "rinopolis" };
const now = new Date("2026-12-27T15:00:00Z");

describe("o porquê do Não, na tela e no servidor", () => {
  it("é a mesma frase nos dois", () => {
    expect(screenOne(ok, now).ok).toBe(true);
    expect(screenOne({ ...ok, catA: false }, now)).toMatchObject({ ok: false, message: LAW });
    expect(screenOne({ ...ok, twoYears: false }, now)).toMatchObject({ ok: false, message: LAW });
    expect(screenOne({ ...ok, ear: false }, now)).toMatchObject({ ok: false, message: NO_EAR });
    expect([...bannedIn(LAW), ...bannedIn(NO_EAR)]).toEqual([]);
  });
});

describe("quem já tem cadastro guardado", () => {
  it("não lê que nada foi guardado", () => {
    expect(refusedText(LAW, false)).toBe(LAW);
    expect(refusedText(LAW, true)).toContain("Seu cadastro ficou como estava.");
    expect(refusedText(LAW, true)).not.toContain("Não guardamos");
    expect(refusedText(NO_EAR, true)).toBe(NO_EAR);
  });
});

describe("selfie com o papel", () => {
  it("o código aparece no desenho e escrito fora dele, para quem usa leitor de tela", () => {
    const html = renderToStaticMarkup(h(SelfieGuide, { code: "4821" }));
    expect(html.match(/4821/g)).toHaveLength(2);
    expect(html.replace(/<svg[\s\S]*?<\/svg>/g, "")).toContain("4821");
  });
});

describe("parte opcional do cadastro", () => {
  const fold = (start: boolean, force: boolean) => renderToStaticMarkup(h(FoldPart, { title: "Valores", text: "Opcional", icon: null, start, force, children: "dentro" }));
  it("começa fechada; abre com o que já foi preenchido ou com erro", () => {
    expect(fold(false, false)).toMatch(/aria-expanded="false"[\s\S]*hidden=""/);
    expect(fold(true, false)).toMatch(/aria-expanded="true"/);
    expect(fold(false, true)).toMatch(/aria-expanded="true"/);
    expect(fold(false, true)).not.toContain('hidden=""');
  });
  it("dentro de outro cartão, a parte não vira cartão", () => {
    expect(renderToStaticMarkup(h(Part, { title: "Sua moto", flat: true, children: null }))).not.toContain("shadow-float");
  });
});
