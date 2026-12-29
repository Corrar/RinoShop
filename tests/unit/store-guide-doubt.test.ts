import { describe, expect, it } from "vitest";
import type { ChargeTrade } from "@/lib/charge-mode";
import { localReply } from "@/lib/store-guide/local";
import { topicById } from "@/lib/store-guide/topics";
import { isAnswer, type GuideAnswer, type GuideStore, type GuideTurn } from "@/lib/store-guide/types";

const GOODS = ["sweets", "food", "fashion", "retail"];
const store = (trade: ChargeTrade = "food", over: Partial<GuideStore> = {}): GuideStore => ({ trade, category: "Loja", service: !GOODS.includes(trade), health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], ...over });
const reply = (story: string, trade: ChargeTrade = "food", ...turns: GuideTurn[]) => localReply({ story, turns }, store(trade));
const asked = (story: string, trade: ChargeTrade = "food"): GuideAnswer => {
  const r = reply(story, trade);
  if (!isAnswer(r)) throw new Error(`virou sugestão: ${JSON.stringify(r)}`);
  return r;
};

describe("só dúvida: resposta com a tela certa", () => {
  it.each([
    ["como coloco meio a meio?", "meio-a-meio"],
    ["Oi, bom dia! Como faço pra colocar a taxa de entrega por bairro?", "entrega"],
    ["quero saber como coloca adicional de bacon", "adicionais"],
    ["onde fica o cupom", "cupom"],
    ["nao sei como mudar o horario", "horario"],
    ["tenho uma pizzaria, como coloco meio a meio?", "meio-a-meio"],
    ["quero mudar meu horario de funcionamento", "horario"],
    ["preciso cancelar um pedido", "apagar-pedido"],
    ["cartão fidelidade", "fidelidade"],
    ["taxa de entrega", "entrega"],
    ["quero fazer promoção do dia", "promocao"],
    ["da pra importar planilha", "cardapio-inteiro"],
    ["Qual é o link da minha loja", "link"],
    ["COMO ORGANIZO AS SEÇÕES DO CARDÁPIO", "secoes"],
  ])("%s → %s", (story, id) => {
    const r = asked(story);
    expect(r).toMatchObject({ answer: topicById(id)!.answer, support: false, source: "rules" });
    expect(r.topics[0]).toBe(id);
  });

  it.each([
    ["a foto não vai", "foto-nao-vai"],
    ["não consigo colocar a foto do produto", "foto-nao-vai"],
    ["minha impressora não imprime", "impressora"],
    ["nao recebo aviso de pedido no celular", "avisos"],
    ["por que minha loja não aparece", "loja-nao-aparece"],
    ["minha loja sumiu da busca", "loja-nao-aparece"],
  ])("problema também oferece o suporte: %s", (story, id) => {
    expect(asked(story)).toMatchObject({ answer: topicById(id)!.answer, support: true });
  });

  it("prestador: agenda, folga e matrícula", () => {
    expect(asked("vou viajar, como fecho a agenda?", "beauty").topics[0]).toBe("folga");
    expect(asked("como funciona a agenda?", "beauty").topics[0]).toBe("agenda");
    expect(asked("como uso a agenda?", "food").topics[0]).toBe("ligar-servico");
  });

  it("pouca certeza: não responde, mostra até três para tocar", () => {
    for (const [story, id] of [["como dou desconto no cartão de fidelidade com cupom?", "cupom"], ["o cliente quer mudar o pedido com desconto, como faz?", "promocao"]]) {
      const r = asked(story);
      expect([r.answer, r.topics.includes(id), r.topics.length <= 3]).toEqual(["", true, true]);
    }
  });

  it("pedido de ajuda que não monta item nenhum vira a resposta da tela", () => {
    expect(asked("vou fazer promoção de bolo de pote a 10").topics[0]).toBe("promocao");
    expect(asked("quero montar combo de lanche com refri por 30").topics[0]).toBe("combo");
    expect(asked("a foto do bolo não fica boa")).toMatchObject({ topics: ["foto-ajustar", "foto-nao-vai"], support: true });
    expect(asked("cadê meus pedidos").topics[0]).toBe("aceitar-pedido");
    for (const story of ["quero falar com alguém", "me passa pro atendente", "quero excluir minha conta", "como cancelo minha loja?"]) expect(asked(story), story).toMatchObject({ answer: "", support: true });
  });

  it("nada serve: oferece o suporte, sem inventar", () => {
    for (const story of ["como emito nota fiscal?", "quanto tenho a receber?", "Qual o CNPJ de vocês?"]) expect(asked(story)).toEqual({ answer: "", topics: [], support: true, source: "rules" });
  });

  it("quanto cobrar: quem decide é a pessoa, e o assistente ajuda no jeito", () => {
    const r = asked("quanto devo cobrar?");
    expect(r.answer).toMatch(/quem decide/);
    expect(r.answer).not.toMatch(/R\$|\d/);
    expect(r.support).toBe(false);
  });

  it("pergunta feita na tela da sugestão também tem resposta", () => {
    const r = reply("Faço bolo de pote a 12", "sweets", { question: "", answer: "como coloco a foto?" });
    expect(isAnswer(r) || r).toBe(true);
  });
});

describe("história continua virando sugestão, mesmo com pergunta no meio", () => {
  it.each<[string, ChargeTrade, string]>([
    ["Vendo coxinha a 6 e pastel a 8. Como coloco cupom?", "food", "Coxinha"],
    ["Quanto devo cobrar no meu bolo de pote?", "sweets", "Bolo de pote"],
    ["Como faço para vender meus bolos de pote?", "sweets", "Bolos de pote"],
    ["Como cadastro coxinha a 6 reais?", "food", "Coxinha"],
    ["Faço bolo de festa por encomenda, dá pra colocar o prazo?", "sweets", "Bolo de festa"],
    ["Faço móveis planejados e não consigo dar preço sem ver o lugar", "install", "Móveis planejados"],
    ["Vendo marmita a 18, entrego no bairro centro", "food", "Marmita"],
    ["Faço unha em gel por 80 e pé por 40, com hora marcada", "beauty", "Unha em gel"],
    ["Vendo pastel de feira. O cliente escolhe o sabor", "food", "Pastel de feira"],
    ["Meu produto é bolo caseiro, só no sábado, a 35", "sweets", "Bolo caseiro"],
    ["Conserto de celular, troca de tela e bateria. Como sou sozinho, atendo só à tarde", "auto", "Conserto de celular"],
    ["Alugo mesa e cadeira para festa, 5 reais cada. Não faço entrega", "retail", "Aluguel de mesa"],
  ])("%s", (story, trade, first) => {
    const r = reply(story, trade);
    expect("items" in r && r.items.map((i) => i.name)).toContain(first);
  });

  it("conversa sem assunto nenhum continua perguntando por onde começar", () => {
    for (const story of ["Oi, tudo bem?", "quero vender mais", "Não sei como começar, me ajuda?", "Aceito pix, cartão e dinheiro."]) expect(reply(story)).toMatchObject({ asks: [{ id: "ask-comeco" }] });
  });
});
