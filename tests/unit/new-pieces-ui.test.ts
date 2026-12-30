/** Novas peças: o que cada parte da tela mostra. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }), unstable_rethrow() {}, unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/app/painel/produtos/pecas/actions", () => ({ publishPieces: vi.fn() }));
import { CommonCard } from "@/components/painel/pecas/common-card";
import { Done } from "@/components/painel/pecas/done";
import { PhotoStrip } from "@/components/painel/pecas/photo-strip";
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

describe("o que o ajudante fez", () => {
  const more = [{ key: "x", url, joined: true as const }, { key: "y", url }];
  it("a linha: selo com o número de fotos e o preço que veio da etiqueta", () => {
    expect(row({ more, price: "50" })).toContain("3 fotos");
    expect(row({ price: "50" })).not.toMatch(/fotos/);
    expect(row({ ai: { price: 8990 } })).toMatch(/Preço da etiqueta.*89,90/);
    expect(row({ ai: { price: 8990 }, price: "50" })).not.toContain("etiqueta");
    // uma das outras não subiu
    expect(row({ price: "50", more: [{ key: "x", url: null }] }, { error: "Sem internet." })).toMatch(/Sem internet.*Tentar de novo/);
  });
  const strip = (piece = {}, picked: string | null = null) => renderToStaticMarkup(h(PhotoStrip, { piece: { ...newPiece(), key: "a", url, ...piece }, photos: {}, picked, onPick() {}, onMain() {}, onDrop() {}, onPhotos() {}, onRetry() {}, onSeparate() {} }));
  it("as fotos da peça: uma só é um botão; os botões de cada foto aparecem ao tocar nela", () => {
    expect(strip()).toMatch(/Pôr foto/);
    expect(strip()).not.toMatch(/principal|Separar|Tirar/);
    expect(strip({ more })).toMatch(/Separar/);
    expect(strip({ more })).not.toMatch(/Usar como principal|Tirar/);
    expect(strip({ more: [more[1]] })).not.toContain("Separar");
    expect(strip({ more }, "x")).toMatch(/Usar como principal.*Tirar foto/);
    expect(strip({ more }, "a")).not.toContain("Usar como principal");
    expect(strip({ more: Array.from({ length: 5 }, (_, i) => ({ key: `k${i}`, url })) })).not.toContain("Pôr foto");
    expect(strip({ more: [{ key: "x", url: null }] })).toContain("Enviar de novo");
  });
  it("tamanhos de costume: um botão, só com seção que tem costume e sem tamanhos", () => {
    const [p, m, g] = presetSizes[0].sizes.slice(1, 4);
    const usual = [{ section: "Vestidos", sizes: [p, m, g] }, { section: "Bolsas", sizes: [presetSizes[presetSizes.length - 1].sizes[0]] }];
    const card = (over: Partial<Common>) => renderToStaticMarkup(h(CommonCard, { common: { ...common, sizes: [], ...over }, sections: ["Vestidos", "Bolsas"], usual, categorySlug: "moda", onChange() {} }));
    expect(card({})).toContain("Usar P, M e G");
    expect(card({ section: "Bolsas" })).toContain("Usar tamanho único");
    for (const c of [{ section: "" }, { section: "Saias" }, { sizes: [p] }]) expect(card(c)).not.toContain("Usar ");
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
  it("com a leitura ligada, a tela vazia chama as fotos da mesma peça; desligada, o texto de sempre", () => {
    const text = (over: object) => renderToStaticMarkup(h(NewPieces, { storeSlug: "x", categorySlug: "moda", sections: [], href: null, status: "ACTIVE", planHref: null, room: null, full: "", ...over }));
    expect(text({ reads: true })).toContain("Pode mandar frente, costas e etiqueta. Eu junto as da mesma peça. Até 30 por vez.");
    expect(text({ reads: true, status: "PENDING" })).toMatch(/Eu junto as da mesma peça\. Com a loja em análise, dá para enviar até 8 fotos\./);
    expect(text({})).toContain("Cada foto vira uma peça. Até 30 por vez.");
  });
  it("seção de todas vazia: \"Já preenchida\" quando cada peça já tem a dela", () => {
    const card = (placed?: boolean) => renderToStaticMarkup(h(CommonCard, { common: blankCommon(), sections: ["Vestidos"], placed, categorySlug: "moda", onChange() {} }));
    expect(card(true)).toMatch(/Já preenchida/);
    expect(card(true)).not.toMatch(/>Escolher</);
    expect(card()).toMatch(/>Escolher</);
  });
  it("no fim: quantas entraram, ver a loja e pôr mais; em análise, sem link para página que não existe", () => {
    const live = renderToStaticMarkup(h(Done, { count: 12, href: "/loja/x", onMore() {} }));
    expect(live).toMatch(/12 peças no ar.*Ver minha loja.*Pôr mais/);
    const waiting = renderToStaticMarkup(h(Done, { count: 1, href: null, onMore() {} }));
    expect(waiting).toMatch(/1 peça guardada/);
    expect(waiting).not.toContain("Ver minha loja");
  });
});
