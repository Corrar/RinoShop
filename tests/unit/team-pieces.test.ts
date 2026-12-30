/** Página da equipe em loja de roupa: o que aparece, a busca e o botão de cada peça. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/app/painel/produtos/piece-actions", () => ({ restockPiece: vi.fn() }));

import { pieceRow, type PieceSource } from "@/components/painel/pieces/list";
import { TeamPieces } from "@/components/equipe/team-pieces";
import { teamAction, teamPieces } from "@/components/equipe/team-rows";
import { axisGroup, presetSizes, type Variant } from "@/lib/variants";

const SHOP = { categorySlug: "moda", offersServices: false };
const SIZE = axisGroup("size", presetSizes[0].sizes.slice(1, 4));
const grid = (...q: number[]): Variant[] => SIZE.choices.map((c, i) => ({ s: c.id, c: "", q: q[i] }));
const piece = (id: string, name: string, over: Partial<PieceSource> = {}, v: Variant[] | null = null) =>
  pieceRow({ id, name, section: "Vestidos", tags: "", imageUrl: null, available: true, stock: null, price: 8990, promoPrice: null, priceType: "FIXED", measure: null, course: null, comboItems: [], leadTimeDays: null, options: [], ...over }, v, SHOP, "👗");

const dress = piece("a", "Vestido floral", { options: [SIZE], stock: 3 }, grid(1, 2, 0));
const bag = piece("b", "Bolsa", { stock: 1, section: "Bolsas" });
const order = piece("c", "Vestido sob medida", { leadTimeDays: 5 });
const uncounted = piece("d", "Camisa social", { options: [SIZE] });
const gone = piece("e", "Jaqueta jeans", { stock: 0, available: false });
const paused = piece("f", "Saia midi", { stock: 2, available: false });
const all = [dress, bag, order, uncounted, gone, paused];
const html = (pieces = all) => renderToStaticMarkup(createElement(TeamPieces, { pieces, sell: vi.fn(), undo: vi.fn(), toggle: vi.fn() } as never));

describe("o que aparece", () => {
  it("à venda e as pausadas; vendida só na busca", () => {
    expect(teamPieces(all, "").map((p) => p.id)).toEqual(["a", "b", "c", "d", "f"]);
    expect(teamPieces(all, "jaqueta").map((p) => p.id)).toEqual(["e"]);
    expect(teamPieces(all, "VESTIDO medida").map((p) => p.id)).toEqual(["c"]);
    expect(teamPieces(all, "  ")).toHaveLength(5);
  });
  it("o botão certo de cada uma", () => {
    expect(all.map(teamAction)).toEqual(["sell", "sell", "switch", "switch", "sold", "switch"]);
  });
});

describe("a tela", () => {
  it("mostra tamanhos com quantidade, o Vendi e nada de repor nem editar", () => {
    const h = html();
    expect(h).toContain("P · M (2)");
    expect(h).toContain("1 unidade");
    expect(h.match(/aria-label="Vendi: /g)).toHaveLength(2);
    expect(h).toContain("Fora de venda");
    expect(h).not.toMatch(/Repor|\/painel\//);
    expect(h).not.toContain("Jaqueta jeans");
  });
  it("o atendente só busca: nada de frases, sugestão nem preço", () => {
    const h = html();
    expect(h).toContain('placeholder="Buscar peça"');
    expect(h).not.toMatch(/dizer|Agora não|Baixar|Confirmar/);
  });
  it("sem peça, e tudo vendido", () => {
    expect(html([])).toContain("A loja ainda não cadastrou peças.");
    expect(html([gone])).toContain("Nenhuma peça à venda agora.");
  });
});
