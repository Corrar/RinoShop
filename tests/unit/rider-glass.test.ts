/** O acabamento de vidro do Vitraa Entrega: só dentro do app, leve no celular e sólido para quem pede. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (o) => ({ ...(await o<object>()), usePathname: () => "/motoboy/ganhos" }));
import { Pick } from "@/components/motoboy/sheets";
import { card, inkButton, softButton } from "@/components/motoboy/ui";
import { GlassRoom } from "@/components/motoboy-app/shell/glass-room";
import { list } from "@/components/motoboy-app/profile/rows";

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
const css = readFileSync("src/app/globals.css", "utf8");
const part = css.slice(css.indexOf("/* vidro do Vitraa Entrega */"), css.indexOf("/* fim do vidro do Vitraa Entrega */"));

describe("vidro do app do entregador", () => {
  it("as peças comuns usam o mesmo vidro", () => {
    for (const c of [card, list]) expect(c).toMatch(/\bvd\b/);
    expect(inkButton).toContain("vd-tinta");
    expect(softButton).toContain("vd-leve");
  });

  it("a sala do app tem o fundo colorido atrás de tudo, sem pegar toque nem leitor de tela", () => {
    const html = renderToStaticMarkup(h(GlassRoom, null, h("p", null, "conteúdo")));
    expect(html).toContain('data-app="entrega"');
    expect(html).toMatch(/<span[^>]*aria-hidden="true"[^>]*data-glass-skip[^>]*class="vd-fundo[^"]*pointer-events-none/);
    expect(html).toContain("conteúdo");
  });

  it("fora do app nada muda: o vidro só vale dentro da sala ou numa janela aberta por ela", () => {
    expect(part.length).toBeGreaterThan(500);
    const rules = part.replace(/\/\*[\s\S]*?\*\//g, "").match(/[^{}]+(?=\{)/g)!.map((s) => s.trim()).filter((s) => !/^(@|from|to)/.test(s));
    const loose = rules.filter((s) => !s.includes('[data-app="entrega"]'));
    // fora dela, .vd é o cartão de sempre
    expect(loose).toEqual([".vd"]);
  });

  it("cartão de lista não desfoca: são muitos por tela, e o celular simples pagaria por isso", () => {
    const blurred = [...part.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /backdrop-filter:\s*(?!none)/.test(body)).map(([, s]) => s.trim().split(" ").at(-1));
    expect([...new Set(blurred)].sort()).toEqual([".vd-janela", ".vd-pe"]);
  });

  it("quem pede menos transparência ou mais contraste recebe tudo sólido", () => {
    for (const q of ["prefers-reduced-transparency: reduce", "prefers-contrast: more"]) expect(part).toContain(q);
  });

  it("no máximo um vidro líquido por tela do app", () => {
    for (const f of files("src/components/motoboy-app").filter((f) => f.endsWith(".tsx"))) expect([f, (readFileSync(f, "utf8").match(/<GlassCard\b/g) ?? []).length <= 1]).toEqual([f, true]);
  });

  it("a navegação na rua fica sólida: precisa ser lida no sol", () => {
    expect(readFileSync("src/components/motoboy-app/nav/nav-map.tsx", "utf8")).not.toMatch(/\bglass\b|\bvd\b/);
  });

  it("a opção escolhida continua marcada para quem não vê a cor", () => {
    const html = renderToStaticMarkup(h(Pick, { name: "x", label: "Bag?", value: "yes", options: [{ key: "yes", label: "Sim" }, { key: "no", label: "Não" }], onChange: () => {} }));
    expect(html).toMatch(/checked="" value="yes"/);
  });
});
