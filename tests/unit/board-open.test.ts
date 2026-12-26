import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { openNotice, OpenNotice, titleOnLeave } from "@/components/painel/board-open";

describe("aviso ou e-mail de um pedido que não está mais no quadro", () => {
  const gone = { status: "COMPLETED" };
  it("diz o que aconteceu com ele", () => {
    expect(openNotice({ inList: true, found: null })).toBeNull();
    expect(openNotice({ inList: false, found: gone })).toBe("left");
    expect(openNotice({ inList: false, found: null })).toBe("missing");
    // acabou de chegar: a próxima consulta do quadro traz
    expect(openNotice({ inList: false, found: { status: "NEW" } })).toBeNull();
  });
  it("leva o dono ao Histórico; a equipe não tem Histórico", () => {
    const html = (history: boolean) => renderToStaticMarkup(createElement(OpenNotice, { kind: "left", number: 12, history }));
    expect(html(true)).toContain("O pedido #0012 já saiu do quadro.");
    expect(html(true)).toContain('href="/painel/pedidos/historico?q=12"');
    expect(html(false)).not.toContain("href");
    expect(renderToStaticMarkup(createElement(OpenNotice, { kind: "missing", number: null, history: true }))).toContain("Pedido não encontrado.");
  });
});

describe("título da aba ao sair do quadro", () => {
  const base = "Pedidos · Painel Vitraa";
  it("só desfaz o que o quadro escreveu: a tela nova já pode ter posto o dela", () => {
    expect(titleOnLeave("(2) Novo pedido! · Loja", "(2) Novo pedido! · Loja", base)).toBe(base);
    expect(titleOnLeave("Produtos · Painel Vitraa", base, base)).toBe("Produtos · Painel Vitraa");
  });
});
