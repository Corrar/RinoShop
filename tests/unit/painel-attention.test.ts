import { describe, expect, it } from "vitest";
import { attentionItems, type AttentionInput } from "@/lib/painel-attention";

const calm: AttentionInput = {
  pixToCheck: 0, pixOrderId: null, newQuotes: 0, quoteId: null, unanswered: 0, soldOut: 0, noPhoto: 0, pendingPayments: 0, inApp: false,
};
const keys = (over: Partial<AttentionInput>) => attentionItems({ ...calm, ...over }).map((i) => i.key);

describe("Para resolver (início do painel)", () => {
  it("nada pendente: lista vazia", () => expect(keys({})).toEqual([]));

  it("o que faz perder venda vem primeiro", () => {
    expect(keys({ noPhoto: 3, unanswered: 1, pixToCheck: 1, soldOut: 1, pendingPayments: 1, newQuotes: 2 })).toEqual([
      "pix", "orcamento", "avaliacoes", "esgotados", "pagamento", "fotos",
    ]);
  });

  it("textos no singular e no plural, com destino certo", () => {
    expect(attentionItems({ ...calm, pixToCheck: 1, pixOrderId: "abc" })[0]).toMatchObject({ label: "1 Pix para conferir", href: "/painel/pedidos?pedido=abc", urgent: true });
    expect(attentionItems({ ...calm, unanswered: 1 })[0].label).toBe("1 avaliação sem resposta");
    expect(attentionItems({ ...calm, unanswered: 3 })[0].label).toBe("3 avaliações sem resposta");
    expect(attentionItems({ ...calm, stuck: 16 })[0]).toMatchObject({ label: "16 itens não podem ser pedidos", href: "/painel/produtos?filtro=parados", urgent: true });
    expect(attentionItems({ ...calm, soldOut: 2 })[0]).toMatchObject({ label: "2 itens esgotados", href: "/painel/produtos?filtro=repor" });
  });

  it("loja de roupa: peça que vendeu inteira não é pendência", () => {
    expect(keys({ soldOut: 3, fashion: true, noPhoto: 1 })).toEqual(["fotos"]);
  });

  it("orçamento sem resposta: com um só, abre direto nele; com mais, a lista", () => {
    expect(attentionItems({ ...calm, newQuotes: 1, quoteId: "q1" })[0]).toMatchObject({ label: "Responder 1 orçamento", href: "/painel/pedidos/orcamentos?orcamento=q1", urgent: true });
    expect(attentionItems({ ...calm, newQuotes: 3, quoteId: "q1" })[0]).toMatchObject({ label: "Responder 3 orçamentos", href: "/painel/pedidos/orcamentos" });
  });

  it("matrícula sem resposta: com uma só, abre direto nela", () => {
    expect(attentionItems({ ...calm, newEnrollments: 1, enrollmentId: "m1" })[0]).toMatchObject({ label: "Responder 1 pedido de aluno", href: "/painel/pedidos/matriculas?matricula=m1", urgent: true });
    expect(attentionItems({ ...calm, newEnrollments: 2, enrollmentId: "m1" })[0]).toMatchObject({ label: "Responder 2 pedidos de alunos", href: "/painel/pedidos/matriculas" });
  });

  it("loja no ar sem nenhum produto: leva ao cadastro, com a palavra do tipo de loja", () => {
    expect(attentionItems({ ...calm, noItems: "produtos" })).toEqual([
      { key: "vazia", label: "Cadastre seus primeiros produtos", hint: "Sua loja ainda não tem nenhum produto para o cliente ver.", href: "/painel/produtos", urgent: true },
    ]);
    expect(attentionItems({ ...calm, noItems: "serviços" })[0]).toMatchObject({
      label: "Cadastre seus primeiros serviços",
      hint: "Sua loja ainda não tem nenhum serviço para o cliente ver.",
    });
    expect(keys({ noItems: null })).toEqual([]);
    // cliente esperando resposta continua na frente
    expect(keys({ noItems: "produtos", pixToCheck: 1, newQuotes: 1, unanswered: 1 })).toEqual(["pix", "orcamento", "vazia", "avaliacoes"]);
  });

  it("“sob consulta” ligado com o cardápio pronto: leva à revisão da loja, sem pressa", () => {
    expect(attentionItems({ ...calm, onRequest: 34 })).toEqual([
      { key: "consulta", label: "“Sob consulta” ligado com 34 itens", hint: "Já cadastrou tudo o que vende? Então dá para desligar.", href: "/painel/assistente" },
    ]);
    expect(keys({ onRequest: 0 })).toEqual([]);
    expect(keys({ onRequest: 12, stuck: 1, soldOut: 1, noPhoto: 1 })).toEqual(["parados", "consulta", "esgotados", "fotos"]);
  });

  it("app da Play Store: nada de pagamento pendente", () => expect(keys({ inApp: true, pendingPayments: 2 })).toEqual([]));
});
