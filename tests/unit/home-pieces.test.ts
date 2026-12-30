/** Início da loja de roupa: os cartões do ajudante viram miniaturas, e o toque abre a folha certa em Peças. */
import { describe, expect, it } from "vitest";
import { openFrom } from "@/components/painel/pieces/helper/view";
import type { PieceRow } from "@/components/painel/pieces/list";
import { pieceTiles } from "@/lib/home/pieces-lead";
import { STALE_HREF, restockHref } from "@/lib/piece-agent/links";
import type { NextStep } from "@/lib/piece-agent/types";

const step = (over: Partial<NextStep>): NextStep => ({ key: "size", mark: Math.random().toString(), title: "Blusa preta", text: "Saíram 3 no M em 30 dias. Acabou.", button: "Repor", images: ["/a.jpg"], go: { open: "restock", id: "a" }, ...over });
const stale = step({ key: "stale", title: "4 peças paradas", button: "Baixar o preço", go: { open: "stale", ids: ["x"] } });
const news = step({ key: "news", title: "Sem peça nova há 20 dias", button: "Novas peças", images: [], go: { href: "/painel/produtos/pecas" } });
const filtro = (href: string) => new URL(href, "https://x.teste").searchParams.get("filtro");

describe("as miniaturas", () => {
  it("cada uma leva ao lugar certo", () => {
    expect(pieceTiles([step({}), stale, news]).map((t) => t.href)).toEqual([restockHref("a"), STALE_HREF, "/painel/produtos/pecas"]);
    expect(pieceTiles([step({ key: "waiting", button: "Abrir", go: { href: "/painel/produtos/b" } })])[0].href).toBe("/painel/produtos/b");
  });
  it("no máximo quatro para repor; paradas e novidades sempre cabem", () => {
    expect(pieceTiles([...Array.from({ length: 7 }, () => step({})), stale, news]).map((t) => t.button)).toEqual([...Array(4).fill("Repor"), "Baixar o preço", "Novas peças"]);
  });
  it("contar e o aviso do automático ficam na tela de peças", () => {
    expect(pieceTiles([step({ key: "count", go: { open: "count" } }), step({ key: "auto", go: { open: "auto" } })])).toEqual([]);
  });
});

describe("o endereço que abre a folha", () => {
  const row = (id: string, over: Partial<PieceRow> = {}) => ({ id, kind: "single", available: true, stock: 1, ...over }) as PieceRow;
  const rows = [row("a", { stock: 0, available: false }), row("b"), row("c", { kind: "none" })];
  it("repor abre a peça, na aba em que ela está", () => {
    expect(openFrom(filtro(restockHref("a")), rows, [])).toEqual({ open: { kind: "restock", id: "a" }, tab: "vendidas" });
    expect(openFrom(filtro(restockHref("b")), rows, [])).toEqual({ open: { kind: "restock", id: "b" }, tab: "venda" });
  });
  it("peça que não existe ou não conta quantidade, e paradas que acabaram: só a lista", () => {
    for (const f of [filtro(restockHref("z")), filtro(restockHref("c")), filtro(STALE_HREF), "vendidas", undefined, ["repor:a"]]) expect(openFrom(f, rows, [])).toBeNull();
    expect(openFrom(filtro(STALE_HREF), rows, [{ id: "b", days: 50, price: 100 }])).toEqual({ open: { kind: "stale" }, tab: "venda" });
  });
});
