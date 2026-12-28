import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GlassCard } from "@/components/motoboy/glass-card";
import { hasGpu, liquidAllowed } from "@/components/motoboy/liquid-rules";

const DIR = "src/components/liquid-glass";
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
const fine = { webgl2: true, saveData: false, matches: () => false };

describe("vidro do cartão do motoboy", () => {
  it("só liga o motor num aparelho que pode com ele", () => {
    expect(liquidAllowed(fine)).toBe(true);
    expect(liquidAllowed({ ...fine, webgl2: false })).toBe(false);
    expect(liquidAllowed({ ...fine, saveData: true })).toBe(false);
    for (const q of ["(prefers-reduced-transparency: reduce)", "(prefers-contrast: more)", "(forced-colors: active)"]) expect(liquidAllowed({ ...fine, matches: (m) => m === q }), q).toBe(false);
  });

  it("antes do motor já tem o vidro de sempre e o conteúdo inteiro", () => {
    const html = renderToStaticMarkup(h(GlassCard, { tone: "ok", label: "Teste", children: h("p", null, "Conteúdo") }));
    expect(html).toContain("Conteúdo");
    expect(html).toMatch(/class="[^"]*\bglass\b/);
    expect(html).not.toContain("<canvas");
  });

  it("o motor não lê o que está escrito no cartão", () => {
    const html = renderToStaticMarkup(h(GlassCard, { tone: "ok", label: "Teste", children: h("p", null, "042719") }));
    expect(html).toMatch(/<div[^>]*data-glass-skip[^>]*><p>042719/);
  });

  it("nenhuma foto de documento fica ao alcance do motor", () => {
    for (const f of files("src/components/motoboy").filter((f) => f.endsWith(".tsx"))) {
      const code = readFileSync(f, "utf8");
      for (const img of code.match(/<img[^>]*>/g) ?? []) expect(img, f).toContain("data-glass-skip");
    }
  });

  it("o motor só chega depois, e por um lugar só", () => {
    const uses = files("src").filter((f) => /\.tsx?$/.test(f) && !f.startsWith(DIR) && readFileSync(f, "utf8").includes("components/liquid-glass"));
    expect(uses).toEqual(["src/components/motoboy/glass-card.tsx"]);
    const code = readFileSync(uses[0], "utf8");
    expect(code).toMatch(/import\("@\/components\/liquid-glass\/glass-card"\)/);
    expect(code).not.toMatch(/^import (?!type).*liquid-glass/m);
  });

  it("vídeo por software não liga o motor: a primeira pintura travaria a tela por segundos", () => {
    const asked: unknown[] = [];
    const canvas = (gl: object | null) => ({ getContext: (...a: unknown[]) => (asked.push(a), gl) }) as unknown as HTMLCanvasElement;
    expect(hasGpu(canvas(null))).toBe(false);
    expect(asked).toEqual([["webgl2", { failIfMajorPerformanceCaveat: true }]]);
    const card = (name: string) => canvas({ RENDERER: 1, getParameter: (p: number) => (p === 2 ? name : "WebKit WebGL"), getExtension: (e: string) => (e === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: 2 } : null) });
    for (const name of ["Adreno (TM) 610", "Mali-G52", "Apple GPU"]) expect(hasGpu(card(name)), name).toBe(true);
    // nem todo navegador recusa: o nome da placa entrega
    for (const name of ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)", "llvmpipe (LLVM 15)", "Microsoft Basic Render Driver"]) expect(hasGpu(card(name)), name).toBe(false);
  });

  it("fica na tela da verificação; o cadastro, que rola numa caixa e tem campo de digitar, usa a placa em CSS", () => {
    expect(readFileSync("src/components/motoboy/verification.tsx", "utf8")).toMatch(/<GlassCard liquid /);
    expect(readFileSync("src/components/motoboy/signup-review.tsx", "utf8")).not.toMatch(/<GlassCard[^>]*\bliquid\b/);
  });

  it("a cópia traz licença e origem, e nenhum pacote novo", () => {
    expect(readFileSync(join(DIR, "LICENSE"), "utf8")).toContain("Bilal Abdullah Gürşen");
    expect(existsSync(join(DIR, "ORIGEM.txt"))).toBe(true);
    for (const f of files(DIR).filter((f) => /\.tsx?$/.test(f))) for (const [, from] of readFileSync(f, "utf8").matchAll(/^(?:import .*|\} )from ['"]([^'"]+)['"]/gm)) expect(["react", "."].some((p) => from === p || from.startsWith("./")), `${f}: ${from}`).toBe(true);
  });
});
