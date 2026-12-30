import { describe, expect, it } from "vitest";
import { GUIDE_SYSTEM, guideText, guideTool } from "@/lib/store-guide/agent";
import { cleanPlan } from "@/lib/store-guide/clean";
import { MAX_REPLY } from "@/lib/store-guide/limits";
import { GUIDE_TOPICS, topicById } from "@/lib/store-guide/topics";
import type { GuideReply, GuideStore, GuideTalk } from "@/lib/store-guide/types";

const store = (over: Partial<GuideStore> = {}): GuideStore => ({ trade: "food", category: "Lanches", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [], ...over });
const ask = (story: string): GuideTalk => ({ story, turns: [] });
const raw = (over: Record<string, unknown> = {}) => ({ possible: true, message: "", kind: "duvida", reply: "", topics: [], support: false, heard: "", lead: "items", advice: "", service: "", asks: [], items: [], works: [], steps: [], ...over });
const run = (r: Record<string, unknown>, story = "Como coloco meio a meio?", s = store()): GuideReply | null => cleanPlan(ask(story), s, raw(r));
const answer = (id: string) => topicById(id)!.answer;

describe("dúvida respondida pela IA", () => {
  it("resposta boa passa, com o assunto do botão", () => {
    const reply = "Crie em Adicionais o grupo Sabor com “Escolhe vários”, no mínimo 1 e no máximo 2. O cliente escolhe os dois sabores na hora do pedido.";
    expect(run({ reply, topics: ["meio-a-meio", "sabores"] })).toEqual({ answer: reply, topics: ["meio-a-meio", "sabores"], support: false, source: "ai" });
  });

  it("assunto que não existe, repetido ou que não serve para a loja sai", () => {
    expect(run({ reply: "Crie o grupo Sabor em Adicionais.", topics: ["nada", "meio-a-meio", "meio-a-meio", "agenda", 5, "sabores", "adicionais", "tamanhos"] })).toMatchObject({ topics: ["meio-a-meio", "sabores", "adicionais"] });
    // loja de roupa não faz meio a meio: fica o que as palavras acharem
    const fashion = run({ reply: "Use o meio a meio.", topics: ["meio-a-meio"] }, "como coloco os tamanhos?", store({ trade: "fashion" }));
    expect(fashion).toMatchObject({ answer: "", topics: ["tamanho-e-cor"], support: false });
  });

  it.each([
    ["valor", "Crie o grupo Sabor e cobre R$ 45,00 na pizza."],
    ["valor sem cifrão", "Crie o grupo Sabor e cobre uns 45 na pizza."],
    ["valor por extenso", "Crie o grupo Sabor. A pizza sai por quarenta reais."],
    ["número que não está no assunto", "Dá para colocar até 87 sabores no grupo."],
    ["telefone", "Crie o grupo Sabor ou ligue no (18) 99999-1234."],
    ["link", "Veja em www.exemplo.com.br como cria o grupo."],
    ["e-mail", "Escreva para ajuda@exemplo.com e peça o grupo."],
    ["promessa", "Crie o grupo Sabor e você vai vender muito mais."],
    ["garantia", "Crie o grupo Sabor. Garantimos mais clientes."],
    ["já fiz", "Pronto, já criei o grupo Sabor para você."],
    ["botão inventado", "Toque em “Meio a meio automático” e pronto."],
    ["quem é a IA", "Sou um modelo de linguagem. Crie o grupo Sabor."],
    ["vazia", ""],
  ])("%s: vale a resposta escrita do assunto", (_why, reply) => {
    expect(run({ reply, topics: ["meio-a-meio"] })).toEqual({ answer: answer("meio-a-meio"), topics: ["meio-a-meio"], support: false, source: "ai" });
  });

  it("número que a pessoa perguntou ou que está no assunto pode", () => {
    const reply = "Escolha “Escolhe vários”, no mínimo 1 e no máximo 2.";
    expect(run({ reply, topics: ["meio-a-meio"] })).toMatchObject({ answer: reply });
  });

  it("comprida demais é cortada no fim de uma frase, sem travessão", () => {
    const r = run({ reply: `${"Crie o grupo Sabor em Adicionais e salve. ".repeat(20)}`, topics: ["meio-a-meio"] });
    expect(r).toMatchObject({ answer: expect.stringMatching(/salve\.$/) });
    expect((r as { answer: string }).answer.length).toBeLessThanOrEqual(MAX_REPLY);
    expect(run({ reply: "Crie o grupo Sabor — em Adicionais.", topics: ["meio-a-meio"] })).toMatchObject({ answer: "Crie o grupo Sabor, em Adicionais." });
  });

  it("sem assunto que sirva não inventa: oferece o suporte", () => {
    expect(run({ reply: "Você pode emitir nota fiscal em Ajustes.", topics: [] }, "como emito nota fiscal?")).toEqual({ answer: "", topics: [], support: true, source: "ai" });
  });

  it("problema pede o suporte junto", () => {
    expect(run({ reply: "Confira se ela está ligada e com papel.", topics: ["impressora"], support: true }, "a impressora não imprime")).toMatchObject({ support: true, topics: ["impressora"] });
  });

  it("pergunta com história e itens continua virando sugestão", () => {
    const item = { name: "Coxinha", description: "", section: "", why: "", mode: "fixed", unit: "", price: "6", packs: [], choices: null, minutes: 0, leadDays: 0 };
    const r = run({ kind: "duvida", reply: "Crie um cupom.", topics: ["cupom"], heard: "Você vende coxinha.", advice: "Comece pela coxinha.", items: [item] }, "Vendo coxinha a 6. Como faço cupom?");
    expect(r).toMatchObject({ source: "ai", items: [{ name: "Coxinha", fix: { mode: "fixed", price: 600 } }] });
  });

  it("resposta de antes, sem os campos novos, continua sendo sugestão", () => {
    const { kind: _k, reply: _r, topics: _t, support: _s, ...old } = raw({ heard: "Você faz bolos.", works: [{ title: "Bolo", before_after: false, tip: "" }] });
    expect(cleanPlan(ask("Faço bolo"), store(), old)).toMatchObject({ heard: "Você faz bolos.", source: "ai" });
  });
});

describe("o que a IA recebe para responder", () => {
  it("todos os assuntos estão nas instruções, iguais para toda loja", () => {
    for (const t of GUIDE_TOPICS) {
      expect(GUIDE_SYSTEM).toContain(`- ${t.id}:`);
      expect(GUIDE_SYSTEM).toContain(t.answer);
    }
  });
  it("a ferramenta só aceita assunto que existe", () => {
    const p = (guideTool.input_schema as unknown as { properties: Record<string, { enum?: string[]; items?: { enum?: string[] } }> }).properties;
    expect(p.kind.enum).toEqual(["sugestao", "duvida"]);
    expect(p.topics.items!.enum).toEqual(GUIDE_TOPICS.map((t) => t.id));
  });
  it("o pedido diz quais assuntos não servem para esta loja", () => {
    const text = guideText(ask("como coloco meio a meio?"), store({ trade: "fashion" }));
    const data = JSON.parse(text.slice(text.indexOf("<caso>") + 6, text.indexOf("</caso>")));
    expect(data.assuntos_que_nao_servem).toEqual(expect.arrayContaining(["meio-a-meio", "agenda", "curso", "veiculos"]));
    // a loja de roupa tem a resposta dela para tamanho
    expect(data.assuntos_que_nao_servem).toContain("tamanhos");
    expect(data.assuntos_que_nao_servem).not.toContain("tamanho-e-cor");
  });
});
