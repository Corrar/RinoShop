import { describe, expect, it } from "vitest";
import { doubtTopics } from "@/lib/store-guide/doubt";
import { topicById } from "@/lib/store-guide/topics";

const CLOTHES = { service: false, vehicles: false, food: false, fashion: true };

describe("o Assistente conhece o ajudante das peças", () => {
  it.each([
    ["como junto as fotos da mesma peça?", "roupa-rapido"],
    ["ele lê o preço da etiqueta?", "roupa-rapido"],
    ["posso escrever a venda na busca?", "vendi-na-loja"],
    ["como baixo o preço das peças paradas?", "so-novidades"],
    ["roupa encalhada, o que eu faço?", "so-novidades"],
    ["dá para baixar o preço sozinho?", "so-novidades"],
    ["como coloco mais fotos na peça?", "tamanho-e-cor"],
    ["onde ponho a foto das costas?", "tamanho-e-cor"],
    // o que já existia continua certo
    ["como mudo o preço de uma peça?", "mudar-item"],
    ["como faço promoção?", "promocao"],
    ["a impressora não imprime a etiqueta", "impressora"],
  ])("%s → %s", (question, id) => expect(doubtTopics(question, CLOTHES)[0]).toBe(id));

  it("diz o que existe: a frase na busca, a etiqueta, o desconto e o automático", () => {
    const say = (id: string) => topicById(id)!.answer;
    expect(say("vendi-na-loja")).toContain("vendi a blusa preta M");
    expect(say("acabou-tamanho")).toContain("chegou 3 M");
    expect(say("roupa-rapido")).toMatch(/se juntam.*etiqueta/);
    expect(say("so-novidades")).toMatch(/45 dias.*“Baixar o preço”.*“Fazer isso sozinho toda semana”.*uma semana depois.*45 dias de vendas marcadas.*desfazer/);
  });
});
