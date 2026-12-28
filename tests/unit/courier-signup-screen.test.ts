/** Cadastro do motoboy: peças da tela que mudam o que a pessoa entende ou faz. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SelfieGuide } from "@/components/motoboy/doc-art";
import { FoldPart, Part } from "@/components/motoboy/signup-kit";
import { Signup } from "@/components/motoboy/signup";
import { DutyStep } from "@/components/motoboy/signup-review";
import { COURIER_DUTY_TEXT, DUTY_ACCEPT, DUTY_TITLE } from "@/lib/legal";
import type { SignupView } from "@/lib/courier/profile";
import { bannedIn, LAW, NO_EAR, refusedText, screenOne } from "@/lib/courier/rules";

vi.mock("@/app/(site)/motoboys/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/" }));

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

describe("quem responde pelo quê", () => {
  it("o aviso inteiro à vista, e a caixa nunca vem marcada", () => {
    const html = renderToStaticMarkup(h(DutyStep, { id: "x", checked: false, onChange: () => {} }));
    for (const t of [DUTY_TITLE, ...COURIER_DUTY_TEXT, DUTY_ACCEPT]) expect(html).toContain(t);
    expect(html).not.toMatch(/checked|<details|hidden=""/);
  });
});

describe("topo do cadastro", () => {
  it.each(["app", "site"] as const)("no %s: sair, Ajuda e a barra de passos, sem marca nenhuma", (at) => {
    const view = { mode: "OPEN", cities: ["rinopolis"], emailConfirmed: true, closed: null, profile: null } as unknown as SignupView;
    const html = renderToStaticMarkup(h(Signup, { at, account: "ivo", base: "", view, first: 1, asked: false, name: "Ivo Prado", email: "ivo@exemplo.invalid", cities: [], openCities: [], store: null, supportPhone: "18900000000", docsText: "" }));
    const top = html.match(/<header[\s\S]*?<\/header>/)![0];
    expect(top).toContain("Sair do cadastro");
    expect(top).toContain("Ajuda");
    expect(top).toContain('role="progressbar"');
    expect(top.replace(/href="[^"]*"/g, "")).not.toMatch(/vitraa|beta|entrega/i);
  });
});
