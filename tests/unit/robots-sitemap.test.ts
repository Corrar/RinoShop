/** Página pública de cadastro da loja: o buscador pode ler, e as outras telas de conta continuam fechadas. */
import { describe, expect, it, vi } from "vitest";

// sem banco: o sitemap entrega só as páginas fixas
vi.mock("@/lib/db", () => ({ db: {} }));

const { default: robots } = await import("@/app/robots");
const { default: sitemap } = await import("@/app/sitemap");

/** a regra do buscador: vale a mais longa que combina com o começo do endereço; no empate, a que libera */
function canRead(path: string) {
  const rules = robots().rules as { allow: string | string[]; disallow: string[] };
  const longest = (list: string[]) => Math.max(-1, ...list.filter((r) => path.startsWith(r)).map((r) => r.length));
  return longest([rules.allow].flat()) >= longest(rules.disallow);
}

describe("robots.txt", () => {
  it("libera a página “Cadastre sua empresa”", () => {
    expect(canRead("/cadastro/empresa")).toBe(true);
    expect(canRead("/")).toBe(true);
    expect(canRead("/motoboys")).toBe(true);
  });

  it("o resto do cadastro e as telas de conta seguem fechados", () => {
    for (const p of ["/cadastro", "/cadastro?next=/pedidos", "/entrar", "/painel", "/admin/buscas", "/api/search", "/motoboys/cadastro"]) expect(canRead(p), p).toBe(false);
  });
});

describe("sitemap", () => {
  it("traz a página “Cadastre sua empresa” uma vez só", async () => {
    const urls = (await sitemap()).map((u) => u.url);
    expect(urls.filter((u) => u.endsWith("/cadastro/empresa"))).toHaveLength(1);
    expect(urls.some((u) => u.endsWith("/cadastro"))).toBe(false);
  });
});
