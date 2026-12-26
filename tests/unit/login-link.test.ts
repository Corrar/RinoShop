import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* "Entrar" do cabeçalho e da barra lateral: a pessoa volta para a tela em que estava, com o segredo do link */

type LinkProps = { href: string; children: ReactNode; className?: string; onNavigate?: (e: { preventDefault: () => void }) => void };
const ctx = vi.hoisted(() => ({ pathname: "/", pushed: [] as string[], links: [] as unknown[] }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), usePathname: () => ctx.pathname, useRouter: () => ({ push: (to: string) => ctx.pushed.push(to) }) }));
vi.mock("next/link", () => ({
  default: (p: LinkProps) => {
    ctx.links.push(p);
    return createElement("a", { href: p.href }, p.children);
  },
}));
vi.mock("@/app/(auth)/actions", () => ({ logout: async () => {} }));

const { UserMenu } = await import("@/components/site/user-menu");
const { SiteSidebar } = await import("@/components/site/site-sidebar");

/** toca em "Entrar": para onde a pessoa vai */
const tap = (search: string) => {
  const link = (ctx.links as LinkProps[]).filter((l) => l.href.startsWith("/entrar")).at(-1)!;
  vi.stubGlobal("window", { location: { pathname: ctx.pathname, search } });
  let kept = true;
  link.onNavigate?.({ preventDefault: () => (kept = false) });
  return kept ? link.href : ctx.pushed.at(-1);
};

beforeEach(() => {
  ctx.pushed.length = ctx.links.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe.each([
  ["cabeçalho", () => createElement(UserMenu, { user: null })],
  ["barra lateral", () => createElement(SiteSidebar, { user: null, categories: [] })],
])("Entrar: %s", (_, view) => {
  it("na tela de um pedido feito sem conta, leva o segredo do link", () => {
    ctx.pathname = "/pedido/a";
    renderToStaticMarkup(view());
    expect(tap("?t=1")).toBe("/entrar?next=%2Fpedido%2Fa%3Ft%3D1");
  });
  it("sem nada depois do ?, segue o link que já estava pronto", () => {
    ctx.pathname = "/pedidos";
    renderToStaticMarkup(view());
    expect(tap("")).toBe("/entrar?next=%2Fpedidos");
    ctx.pathname = "/";
    renderToStaticMarkup(view());
    expect(tap("")).toBe("/entrar");
  });
});
