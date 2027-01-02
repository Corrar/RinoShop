/** Ordens novas: horário sem dizer os dias, exceção num dia, tudo em % e desfaz. Lojas e gente inventadas. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), unstable_rethrow: () => {}, unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/app/painel/assistente/deed-actions", () => ({ doDeeds: vi.fn(), undoDeeds: vi.fn(), doReady: vi.fn() }));

import { DeedCard, entriesOf, titleOf } from "@/components/painel/guide/deed-card";
import { MAX_ALL, MAX_DEEDS, parseDeeds } from "@/lib/store-guide/deeds/check";
import { readDeeds } from "@/lib/store-guide/deeds/read";
import type { DeedPlace } from "@/lib/store-guide/deeds/types";
import { STORE_BUSY } from "@/lib/store-busy";
import { NO_UNDO, dropUndo, isUndo, undoSpent } from "@/lib/store-guide/deeds/undo";
import { answerDoubt, placeOf, readDoubt } from "@/lib/store-guide/doubt";
import { localReply } from "@/lib/store-guide/local";
import type { GuideStore } from "@/lib/store-guide/types";
import { barbeiro, brief, doces, item, nutri, place, short } from "./deeds-kit";

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ");
const ask = (said: string, at: DeedPlace) => {
  const r = readDeeds(said, at)!;
  expect(r.deeds, said).toEqual([]);
  expect(r.asks, said).toHaveLength(1);
  return r.asks[0];
};

describe("meu horário é das 9 às 18", () => {
  it.each(["meu horário é das 9 às 18", "Meu horário de atendimento é das 9h às 18h", "nosso horário agora é das 9 às 18", "atendo das 9 às 18", "abro das 9h às 18h", "o horário é 9 às 18", "funciono das 9 às 18"])("%s: quem para no almoço decide se mantém, nos dias que já abre", (said) => {
    const a = ask(said, nutri);
    expect(a.question).toBe("Manter o intervalo das 12h às 14h?");
    expect(a.why).toBe("Vale de segunda a sexta. Os outros dias ficam como estão.");
    expect(a.options.map((o) => o.label)).toEqual(["Sim, manter", "Não, direto", "Escolher os dias", "Deixar como está"]);
    expect(a.options[0].deeds!.map((d) => short(d, nutri))).toEqual(["seg", "ter", "qua", "qui", "sex"].map((d) => `${d} 09:00-12:00+14:00-18:00`));
    expect(a.options[1].deeds!.map((d) => short(d, nutri))).toEqual(["seg", "ter", "qua", "qui", "sex"].map((d) => `${d} 09:00-18:00`));
  });
  it("os dias que ela já abre vêm como são", () => {
    const a = ask("meu horário é das 9 às 18", barbeiro);
    expect(a.why).toBe("Hoje você abre de terça a sábado. Os outros dias ficam como estão.");
    expect(a.options.map((o) => o.label)).toEqual(["Nos dias que já abro", "De segunda a sexta", "De segunda a sábado", "Escolher os dias", "Deixar como está"]);
  });
  it("loja sem horário não ouve falar dos dias que já abre", () => {
    const a = ask("meu horário é das 9 às 18", place([], { hours: {} }));
    expect(a.why).toBe("Os dias que faltarem ficam fechados para o cliente.");
    expect(a.options.map((o) => o.label)).toEqual(["De segunda a sexta", "De segunda a sábado", "Todos os dias", "Escolher os dias", "Deixar como está"]);
  });
  it("com intervalo no meio", () => expect(ask("meu horário é das 8 às 12 e das 14 às 18", barbeiro).options[0].deeds!.map((d) => short(d, barbeiro))[0]).toBe("ter 08:00-12:00+14:00-18:00"));
  it("já é assim: diz, e não pergunta", () => {
    const at = place([], { hours: { "1": [["09:00", "18:00"]] } });
    const a = ask("meu horário é das 9 às 18", at);
    expect(a.why).toContain("Você já abre assim segunda.");
    expect(a.options.map((o) => o.label)).not.toContain("Nos dias que já abro");
  });
  it("quem disse os dias não é perguntado de novo", () => {
    expect(brief(readDeeds("meu horário é de segunda a sexta das 9 às 18", nutri), nutri)).toBe("?Sim, manter|Não, direto|Deixar como está");
    expect(brief(readDeeds("meu horário é de segunda a sexta das 9 às 18", nutri), nutri)).not.toContain("Escolher os dias");
  });
  it("a história de quem está contando o que faz continua história", () => {
    for (const said of ["Sou barbeiro, atendo das 9 às 18, corte 40", "qual é meu horário?", "meu horário é ruim", "o horário da consulta da Joana é das 9 às 10"]) expect(brief(readDeeds(said, nutri), nutri) ?? "", said).not.toContain("Nos dias");
  });
});

describe("abre exceção na sexta", () => {
  it("dia que já abre: diz o horário e leva à agenda", () => {
    const a = ask("abre exceção na sexta", nutri);
    expect(a.question).toBe("Sexta, 1 de janeiro: sua loja já abre das 8h às 12h e 14h às 18h.");
    expect(a.options.map((o) => [o.label, o.href])).toEqual([["Abrir a agenda", "/painel/agenda"], ["Abrir os horários", expect.any(String)]]);
  });
  it.each(["abre exceção no sábado", "quero abrir uma exceção no sábado", "faz uma exceção sábado", "abre uma excessão no sábado"])("%s: dia fechado, sem inventar", (said) => {
    const a = ask(said, nutri);
    expect(a.question).toBe("Sua loja fica fechada no sábado.");
    expect(a.why).toMatch(/um dia só/);
    expect(a.options.every((o) => o.href)).toBe(true);
  });
  it("com a hora, o toque abre toda semana, e diz isso", () => {
    const a = ask("abre exceção no sábado das 9 às 12", nutri);
    expect(a.options[0].label).toBe("Todo sábado, das 9h às 12h");
    expect(a.options[0].deeds!.map((d) => short(d, nutri))).toEqual(["sab 09:00-12:00"]);
  });
  it("sem dia, pergunta o dia", () => expect(ask("abre uma exceção", nutri).question).toBe("Exceção em qual dia?"));
  it("quem não usa agenda não é mandado para lá", () => expect(JSON.stringify(ask("abre exceção na sexta", doces))).not.toContain("/painel/agenda"));
  it("“com exceção de sexta” é outra coisa", () => expect(JSON.stringify(readDeeds("abro todo dia das 9 às 18 com exceção de sexta", nutri) ?? "")).not.toContain("Exceção em"));
});

describe("aumenta tudo 10%", () => {
  const lines = (said: string, at: DeedPlace) => ask(said, at).lines!.map((l) => `${l.title}: ${l.before} > ${l.after}`.replaceAll("\u00a0", " "));
  it("nada é feito antes do toque; o antes e o depois de cada item estão na pergunta", () => {
    const a = ask("aumenta tudo 10%", barbeiro);
    expect(a.question).toBe("Aumentar 10% em 5 itens?");
    expect(lines("aumenta tudo 10%", barbeiro)).toEqual(["Corte: R$ 35,00 > R$ 38,50", "Barba: R$ 25,00 > R$ 27,50", "Corte e barba: R$ 55,00 > R$ 60,50", "Sobrancelha: R$ 15,00 > R$ 16,50", "Pigmentação: a partir de R$ 40,00 > a partir de R$ 44,00"]);
    expect(a.options.map((o) => o.label)).toEqual(["Aumentar os 5 itens", "Deixar como está"]);
    expect(a.options[0].deeds).toHaveLength(5);
    expect(parseDeeds(a.options[0].deeds)).toHaveLength(5);
  });
  it.each<[string, string]>([
    ["sobe 10% em tudo", "Aumentar 10% em 5 itens?"],
    ["aumenta todos os preços em 10%", "Aumentar 10% em 5 itens?"],
    ["pode aumentar 10 por cento em tudo?", "Aumentar 10% em 5 itens?"],
    ["baixa tudo 5%", "Baixar 5% em 5 itens?"],
    ["aumenta tudo em 2 reais", "Aumentar R$ 2,00 em 5 itens?"],
    ["aumenta 7,5% todos os serviços", "Aumentar 7,5% em 5 itens?"],
  ])("%s", (said, question) => expect(ask(said, barbeiro).question.replaceAll("\u00a0", " ")).toBe(question));
  it("o item que não muda por aqui é dito, e não some", () => {
    const a = ask("aumenta tudo 10%", nutri);
    expect(a.options[0].deeds!.map((d) => short(d, nutri))).not.toContain("Acompanhamento=550");
    expect(a.why).toBe("Acompanhamento e Palestra ficam como estão. O preço deles se muda na tela do item.");
    expect(a.lines!.find((l) => l.title === "Bioimpedância")?.note).toBe("Está escondido do cliente.");
  });
  it("menos a consulta", () => {
    const a = ask("aumenta tudo 10% menos o corte e barba", barbeiro);
    expect(a.lines!.map((l) => l.title)).toEqual(["Corte", "Barba", "Sobrancelha", "Pigmentação"]);
    expect(a.why).toContain("Corte e barba");
    expect(readDeeds("aumenta tudo 10% menos a escova", barbeiro)).toBeNull();
  });
  it("sem saber o que fazer, não faz", () => {
    for (const said of ["aumenta tudo para 50", "aumenta tudo", "aumenta tudo 10% ou 15%", "baixa tudo 100%", "aumentei tudo 10%, o que acha?", "como aumento tudo 10%?", "aumenta tudo do salão 10%"]) {
      const r = readDeeds(said, barbeiro);
      expect(r?.deeds ?? [], said).toEqual([]);
      expect(JSON.stringify(r?.asks ?? []), said).not.toContain("os 5 itens");
    }
  });
  it("sem o valor, pergunta quanto; com data, avisa que muda na hora", () => {
    for (const said of ["aumenta tudo", "aumenta tudo 10% ou 15%"]) expect(ask(said, barbeiro)).toMatchObject({ question: "Aumentar quanto?", why: "Escreva um valor só, assim: aumenta tudo 10%." });
    expect(ask("aumenta tudo 10% em janeiro", barbeiro).why).toMatch(/^Eu mudo na hora, não numa data\./);
    expect(ask("reajusta todos os preços em 8%", barbeiro).question).toBe("Aumentar 8% em 5 itens?");
  });
  it("nenhum preço fica zerado", () => {
    const a = ask("baixa tudo 20 reais", barbeiro);
    expect(a.lines!.map((l) => l.title)).not.toContain("Sobrancelha");
    expect(a.why).toContain("Sobrancelha");
  });
  it("loja grande cabe num toque só, e acima do limite ele diz", () => {
    const many = (n: number) => place(Array.from({ length: n }, (_, i) => item(`Serviço ${"abcdefghij"[i % 10]}${"abcdefghijklm"[Math.floor(i / 10)]}`, 20 + i)));
    const a = ask("aumenta tudo 10%", many(40));
    expect(40).toBeGreaterThan(MAX_DEEDS);
    expect(parseDeeds(a.options[0].deeds)).toHaveLength(40);
    const big = ask("aumenta tudo 10%", many(MAX_ALL + 1));
    expect(big.options.every((o) => o.href)).toBe(true);
    // lista comprida é só de preço
    expect(parseDeeds(Array.from({ length: 40 }, () => ({ kind: "show", id: "x", from: true, to: false })))).toBeNull();
    expect(parseDeeds(Array.from({ length: MAX_ALL + 1 }, () => a.options[0].deeds![0]))).toBeNull();
  });
  it("na tela: a lista aparece, o resto abre num toque, e os botões têm 44 px", () => {
    const at = place(Array.from({ length: 12 }, (_, i) => item(`Serviço ${"abcdefghijkl"[i]}`, 20 + i)));
    const html = renderToStaticMarkup(createElement(DeedCard, { reply: { done: null, asks: readDeeds("aumenta tudo 10%", at)!.asks, problems: [] } }));
    expect(text(html)).toContain("R$ 22,00");
    expect(text(html)).toContain("Serviço l");
    expect(html).toMatch(/<summary[^>]*min-h-11[^>]*>[^<]*Ver mais 6/);
    expect(html).not.toMatch(/—|–/);
  });
});

describe("desfaz", () => {
  it.each(["desfaz", "desfaz tudo", "volta tudo como estava", "você pode desfazer?", "Desfaz!", "desfaz isso", "desfaça", "pode desfazer", "desfaz a última", "desfaz a última mudança", "volta como estava", "opa, desfaz", "quero desfazer"])("%s é ordem de desfazer", (said) => expect(isUndo(said)).toBe(true));
  it.each(["como desfaço uma mudança?", "desfaz a consulta", "tem como desfazer?", "dá para desfazer um item apagado?", "volta a consulta como estava", "desfaz e coloca 200", "desfaz tudo do mês", ""])("%s não é", (said) => expect(isUndo(said)).toBe(false));
  it("a dúvida continua com a resposta dela", () => {
    const store: GuideStore = { trade: "health", category: "Saúde", service: true, health: true, sellsVehicles: false, existing: [], existingIds: [], sections: [] };
    const doubt = readDoubt("como desfaço uma mudança?", placeOf(store));
    expect(doubt && answerDoubt(doubt, placeOf(store)).topics[0]).toBe("apagar-item");
  });
  it("tira da pilha só o que já foi desfeito pelo botão", () => {
    const [a, b] = [[{ kind: "price" as const, id: "a", from: 2, to: 1 }], [{ kind: "price" as const, id: "b", from: 4, to: 3 }]];
    expect(dropUndo([a, b], a)).toEqual([b]);
    expect(dropUndo([a, b], structuredClone(b))).toEqual([a]);
    expect(dropUndo([], a)).toEqual([]);
    // com a loja ocupada nada voltou: a ordem fica na pilha para tentar de novo
    expect(undoSpent({ done: null, problems: [STORE_BUSY] })).toBe(false);
    expect(undoSpent({ done: null, problems: ["Mudou depois"] })).toBe(true);
  });
  it("o cartão mostra o que voltou", () => {
    const done = { lines: [{ title: "Consulta", what: "Preço", before: "R$ 200,00", after: "R$ 180,00" }], undo: [{ kind: "price" as const, id: "c", from: 18_000, to: 20_000 }] };
    const t = text(renderToStaticMarkup(createElement(DeedCard, { reply: { done, asks: [], problems: [] }, undone: true })));
    for (const x of ["Desfeito", "Consulta", "R$ 180,00"]) expect(t).toContain(x);
    expect(t).not.toContain("|Desfazer|");
    expect(titleOf(entriesOf({ done: null, asks: [], problems: [NO_UNDO] }))).toBe("Nada mudou");
  });
});

describe("se o “desfaz” chegar na leitura", () =>
  it("não vira item", () => {
    const store: GuideStore = { trade: "health", category: "Saúde", service: true, health: true, sellsVehicles: false, existing: ["Consulta"], existingIds: ["c"], sections: [] };
    for (const story of ["desfaz", "desfaz isso por favor"]) {
      const r = localReply({ story, turns: [] }, store);
      expect("items" in r ? r.items.map((i) => i.name) : [], story).toEqual([]);
    }
  }));
