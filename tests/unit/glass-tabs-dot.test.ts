/** Abas de vidro: o ponto de "precisa de resposta" aparece sem número, e só onde alguém pediu. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GlassTabs } from "@/components/ui/glass";
import { Segmented } from "@/components/painel/surface";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/" }));
const DOT = "precisa de resposta";

describe("ponto na aba", () => {
  const tabs = (more: object) => renderToStaticMarkup(createElement(GlassTabs, { label: "Motoboy", value: "a", items: [{ key: "a", label: "Vagas", href: "/a" }, { key: "b", label: "Combinados", href: "/b", ...more }] }));
  it("alerta sem número mostra o ponto, também para quem usa leitor de tela", () => {
    expect(tabs({ alert: true })).toContain(DOT);
    expect(tabs({ alert: false })).not.toContain(DOT);
    expect(tabs({})).not.toContain(DOT);
  });
  it("com número, vale o número: zero não acende nada", () => {
    expect(tabs({ alert: true, count: 2 })).toContain(">2<");
    expect(tabs({ alert: true, count: 2 })).not.toContain(DOT);
    expect(tabs({ alert: true, count: 0 })).not.toContain(DOT);
  });
  it("abas do painel sem nada esperando continuam sem ponto", () => {
    const html = renderToStaticMarkup(createElement(Segmented, { label: "Pedidos", items: [{ label: "Ao vivo", href: "/x", active: true, count: undefined, alert: true }] } as never));
    expect(html).toContain("Ao vivo");
    expect(html).not.toContain(DOT);
  });
});
