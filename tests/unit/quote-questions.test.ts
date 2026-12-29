import { describe, expect, it } from "vitest";
import { QUOTE_NOTE, askedQuestions, questionExample, quotePresets, startQuestions } from "@/lib/quote-questions";
import type { ServiceQuestion } from "@/lib/service-questions";

const labels = (...a: Parameters<typeof quotePresets>) => quotePresets(...a).map((q) => q.label);
const q = (id: string, label: string, required = false, kind: ServiceQuestion["kind"] = "text"): ServiceQuestion => ({ id, label, kind, required });

describe("perguntas prontas do orçamento pelo nome do item", () => {
  it("tema só em personalizado ou festa", () => {
    for (const name of ["Mesa de festa", "Bolo decorado", "Topo de bolo personalizado", "Lembrancinha de batizado", "Docinhos para casamento"]) expect(labels("sweets", name), name).toContain("Qual é o tema?");
    for (const name of ["Fatias de bolo", "Brigadeiros", "Bolo no pote", "Torta salgada", ""]) expect(labels("sweets", name), name).not.toContain("Qual é o tema?");
    expect(labels("retail", "Caneca personalizada")).toContain("Qual é o tema?");
    expect(labels("retail", "Compra grande")).toEqual(["Conte o que você precisa", "Para que dia?"]);
  });
  it("quantas pessoas só no que se serve para um grupo", () => {
    expect(labels("sweets", "Mesa de festa")).toEqual(["Qual é o tema?", "Quantas pessoas?", "Para que dia?"]);
    expect(labels("food", "Almoço de empresa")).toEqual(["Quantas pessoas?", "Para que dia?"]);
    expect(labels("sweets", "Bolo de aniversário")).toContain("Quantas pessoas?");
    expect(labels("sweets", "Fatias de bolo")).toEqual(["Para que dia?"]);
    expect(labels("sweets", "Bolo no pote")).toEqual(["Para que dia?"]);
    // sem nome ainda: o que serve para quase todo orçamento de comida
    expect(labels("food")).toEqual(["Quantas pessoas?", "Para que dia?"]);
  });
  it("moda pergunta os tamanhos", () => {
    expect(labels("fashion", "Uniforme")).toEqual(["Quais tamanhos?", "Para que dia?"]);
    expect(labels("fashion", "Camiseta personalizada")).toEqual(["Quais tamanhos?", "Qual é o tema?", "Para que dia?"]);
  });
  it("quantas unidades nunca: a ficha já tem o contador", () => {
    for (const t of ["sweets", "food", "fashion", "retail"] as const) for (const n of ["", "Mesa de festa", "Brigadeiros"]) expect(labels(t, n)).not.toContain("Quantas unidades?");
  });
  it("serviço segue com as perguntas do ramo, com qualquer nome", () => {
    expect(quotePresets("photo", "Festa")).toEqual(quotePresets("photo"));
  });
  it("os ids continuam fixos", () => {
    expect(startQuestions("sweets", "Mesa de festa").map((x) => x.id)).toEqual(["cb_p1", "cb_p2", "cb_p3"]);
  });
});

describe("o que a ficha pergunta ao cliente", () => {
  const saved = [q("a", "Qual é o tema?"), q("b", "Quantas unidades?"), q("c", "Para que dia?", true)];
  it("obrigatórias primeiro; com contador, a quantidade não se repete", () => {
    const r = askedQuestions(saved, { counter: true });
    expect(r.first.map((x) => x.id)).toEqual(["c"]);
    expect(r.later.map((x) => x.id)).toEqual(["a"]);
  });
  it("sem contador (serviço), a pergunta fica", () => {
    expect(askedQuestions(saved, { counter: false }).later.map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("a loja marcou como obrigatória, mudou o texto ou o tipo: é pergunta dela, fica", () => {
    expect(askedQuestions([q("b", "Quantas unidades?", true)], { counter: true }).first).toHaveLength(1);
    expect(askedQuestions([q("b", "Quantas unidades por caixa?")], { counter: true }).later).toHaveLength(1);
    expect(askedQuestions([{ ...q("b", "Quantas unidades?", false, "choice"), choices: ["50", "100"] }], { counter: true }).later).toHaveLength(1);
  });
  it("sacola antiga que já respondeu: a resposta continua à vista para mudar", () => {
    expect(askedQuestions(saved, { counter: true, answers: { b: "30" } }).later.map((x) => x.id)).toEqual(["a", "b"]);
    expect(askedQuestions(saved, { counter: true, answers: { b: " " } }).later.map((x) => x.id)).toEqual(["a"]);
  });
  it("exemplo nas perguntas prontas; nas da loja, nenhum palpite", () => {
    expect(questionExample("Para que dia?")).toMatch(/^Ex\.: /);
    expect(questionExample("Quantas pessoas?")).toMatch(/^Ex\.: /);
    expect(questionExample("Qual a voltagem?")).toBe("Sua resposta");
    expect(QUOTE_NOTE).toMatch(/unidades/);
  });
});
