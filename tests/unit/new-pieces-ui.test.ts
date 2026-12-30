/** Novas peças: o que cada parte da tela mostra. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }), unstable_rethrow() {}, unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/app/painel/produtos/pecas/actions", () => ({ publishPieces: vi.fn() }));
import { CommonCard } from "@/components/painel/pecas/common-card";
import { Done } from "@/components/painel/pecas/done";
import { PieceRow } from "@/components/painel/pecas/piece-row";
import { NewPieces } from "@/components/painel/pecas/new-pieces";
import { blankCommon, blockedText, newPiece, type Common, type Field } from "@/components/painel/pecas/work";
import { presetSizes } from "@/lib/variants";

const common: Common = { ...blankCommon(), section: "Vestidos", sizes: [presetSizes[0].sizes[1]] };
const url = "/api/uploads/00000000-0000-4000-8000-000000000001.webp";
const row = (piece = {}, photo = {}, c = common, partly: Field[] = []) => renderToStaticMarkup(h(PieceRow, { piece: { ...newPiece(), url, ...piece }, common: c, photo, partly: new Set(partly), onOpen() {}, onRetry() {} }));

describe("linha da peça", () => {
  it("nome, tamanhos e preço; o que falta só aparece quando falta em algumas", () => {
    expect(row({ price: "89,9" })).toMatch(/Vestido.*>P<.*89,90/);
    expect(row()).not.toMatch(/preço/i);
    expect(row({}, {}, common, ["price"])).toContain("Sem preço");
    expect(row({ price: "89,90", promo: "79,90" })).toMatch(/79,90/);
    expect(row({ price: "50" }, {}, { ...common, sizes: [] }, ["sizes"])).toContain("Sem tamanho");
    expect(row({ price: "50" }, {}, { ...common, sizes: [] })).not.toContain("tamanho");
    expect(row({ price: "50", promo: "60" })).toContain("Promoção maior que o preço");
  });
  it("foto que não subiu tem como tentar de novo; subindo, não é problema", () => {
    const failed = row({ url: null, price: "50" }, { error: "Sem internet." });
    expect(failed).toContain("Sem internet.");
    expect(failed).toContain("Tentar de novo");
    expect(row({ url: null, price: "50" }, { busy: true })).not.toMatch(/não subiu|Tentar/);
    // voltou do rascunho sem o arquivo
    expect(row({ url: null, price: "50" })).toContain("Pôr foto");
  });
});

describe("envio barrado para todas", () => {
  const why = "Muitos envios seguidos. Tente de novo em 54 minutos.";
  it("a linha não repete o motivo; ele aparece uma vez junto do botão", () => {
    const html = row({ url: null, price: "50" }, { error: why, blocked: true });
    expect(html).toContain("A foto não subiu.");
    expect(html).not.toContain("Muitos envios");
    const [a, b] = [newPiece(), newPiece()];
    expect(blockedText([a, b], { [b.key]: { error: why, blocked: true } })).toBe(why);
    // já subiu, ou falhou só ela: nada a dizer
    expect(blockedText([{ ...b, url }], { [b.key]: { error: why, blocked: true } })).toBeNull();
    expect(blockedText([a], { [a.key]: { error: "Sem internet." } })).toBeNull();
  });
});

describe("resto da tela", () => {
  it("Igual para todas: seção, preço e os tamanhos da numeração certa", () => {
    const html = renderToStaticMarkup(h(CommonCard, { common, sections: ["Vestidos", "Calçados"], categorySlug: "moda", onChange() {} }));
    expect(html).toContain("Igual para todas");
    expect(html).toMatch(/aria-pressed="true"[^>]*><span[^>]*>P</);
    expect(html).toMatch(/aria-pressed="false"[^>]*><span[^>]*>GG</);
    expect(html).not.toMatch(/>38</);
  });
  it("começa com uma ação só, e no plano cheio diz por quê", () => {
    const base = { storeSlug: "x", categorySlug: "moda", sections: [], href: "/loja/x", status: "ACTIVE", planHref: "/painel/plano" };
    const open = renderToStaticMarkup(h(NewPieces, { ...base, room: null, full: "" }));
    expect(open).toContain("Escolher fotos");
    expect(open).not.toContain("Igual para todas");
    const full = renderToStaticMarkup(h(NewPieces, { ...base, room: 0, full: "Seu plano permite até 15 produtos." }));
    expect(full).toContain("Seu plano permite até 15 produtos.");
    expect(full).not.toContain("Escolher fotos");
  });
  it("no fim: quantas entraram, ver a loja e pôr mais; em análise, sem link para página que não existe", () => {
    const live = renderToStaticMarkup(h(Done, { count: 12, href: "/loja/x", onMore() {} }));
    expect(live).toMatch(/12 peças no ar.*Ver minha loja.*Pôr mais/);
    const waiting = renderToStaticMarkup(h(Done, { count: 1, href: null, onMore() {} }));
    expect(waiting).toMatch(/1 peça guardada/);
    expect(waiting).not.toContain("Ver minha loja");
  });
});
