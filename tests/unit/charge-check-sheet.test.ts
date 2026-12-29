/** Tela "O que você vende?" e os quadros do antes e depois. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));
import { LookCard } from "@/components/painel/item-check/look";
import { ChargeQuestion } from "@/components/painel/charge/question";
import { Asks } from "@/components/painel/item-check/asks";
import { checkRules } from "@/lib/item-check/rules";
import { suggestMode } from "@/lib/item-check/suggest";
import { draftOf, type ItemWrong } from "@/lib/item-check/types";

const none = () => {};
const ask = (over: object = {}) => renderToStaticMarkup(createElement(ChargeQuestion, { trade: "sweets", value: null, suggested: null, help: null, onPick: none, onHelp: none, onAnswer: none, onContinue: none, item: { name: "Fatias de bolo", onName: none, onDone: none, example: "Brownie" }, ...over }));
const names = (html: string) => [...html.matchAll(/leading-tight text-ink">([^<]+)<\/span>/g)].map((m) => m[1]);

describe("o nome vem primeiro", () => {
  it("item novo pergunta o que vende; trocar de jeito em item salvo, não", () => {
    expect(ask()).toMatch(/<h1[^>]*>O que você vende\?<\/h1>.*<h2[^>]*>Como você cobra\?<\/h2>/);
    expect(ask({ item: undefined })).not.toContain("O que você vende?");
  });
  it("o jeito indicado sobe com o motivo; o que a ajuda achou vale mais", () => {
    const hint = suggestMode("Mesa de festa", "sweets");
    expect(names(ask({ hint }))[0]).toBe("Sob orçamento");
    expect(ask({ hint })).toContain("Indicado.");
    expect(names(ask({ hint, suggested: "fixed" }))[0]).toBe("Preço fixo");
    expect(ask({ hint, suggested: "fixed" })).not.toContain("Indicado.");
  });
  it("orçamento em algo de preço certo: aviso com o botão no lugar da ajuda", () => {
    const html = ask({ hint: suggestMode("Fatias de bolo", "sweets"), warn: true, value: "quote" });
    expect(html).toContain("Usar Preço fixo");
    expect(html).toContain("Continuar sob orçamento");
    expect(html).not.toContain("me ajude a escolher");
    expect(ask()).toContain("Não sei, me ajude a escolher");
  });
});

describe("antes e depois como o cliente vê", () => {
  const look = { how: "Preço fixo", price: "", packs: [], choices: [{ title: "Sabor", names: [], max: 3 }], questions: [] };
  const card = (l: object, now = true) => renderToStaticMarkup(createElement(LookCard, { title: "Como fica", name: "Fatia", look: { ...look, ...l }, now }));
  it("o que falta aparece como falta", () => {
    for (const t of ["Falta o preço", "Falta a lista", "(até 3)", "Adicionar"]) expect(card({})).toContain(t);
  });
  it("sob orçamento separa a referência, e lista comprida encurta", () => {
    const html = card({ how: "Sob orçamento", price: "Sob orçamento · a partir de R$ 23,00", choices: [{ title: "Sabor", names: ["a", "b", "c", "d", "e", "f", "g"], max: 1 }] });
    for (const t of [">Sob orçamento<", ">a partir de R$ 23,00<", "Pedir orçamento", "+2"]) expect(html).toContain(t);
  });
});

describe("folha Antes de salvar e o cartão de Conferir perguntam do mesmo jeito", () => {
  const verdict = checkRules(draftOf({ name: "Brigadeiros", description: "No cento, você escolhe até 3 sabores\nPedido mínimo de 25 unidades", price: 0, priceType: "QUOTE", options: [] }, "sweets")).verdict as ItemWrong;
  const html = renderToStaticMarkup(createElement(Asks, { verdict, answers: { "pack:25": "30" }, errors: { "pack:100": "Coloque o preço." }, onChange: none, idOf: (k: string) => `x-${k}` }));
  it("as quantidades ficam debaixo de um título só, e o leitor de tela ouve a pergunta inteira", () => {
    expect(html.match(/<p[^>]*>Quanto custa cada quantidade\?<\/p>/g)).toHaveLength(1);
    for (const t of ["Qual é o preço de 25 unidades?", ">Cento<", "(opcional)", "Coloque o preço.", 'value="30"']) expect(html).toContain(t);
    // 25 e o cento a loja escreveu: só o meio cento pode ficar em branco
    expect(html).not.toContain("Deixe em branco");
    expect(html).toMatch(/for="x-pack:100"/);
    expect(html).toMatch(/id="x-pack:100"/);
  });
});
