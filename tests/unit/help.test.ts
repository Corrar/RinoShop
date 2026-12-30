import { describe, expect, it } from "vitest";
import { helpFaq, helpFaqJsonLd, type HelpOptions } from "@/lib/help";

const base: HelpOptions = { platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true };
const all = (o: HelpOptions) => helpFaq(o).flatMap((s) => s.items);
const answer = (o: HelpOptions, q: RegExp) => all(o).find((i) => q.test(i.q))?.a ?? "";

describe("página de ajuda: perguntas frequentes", () => {
  it("tem as seções de cliente e de lojista, sem pergunta repetida", () => {
    const titles = helpFaq(base).map((s) => s.title);
    expect(titles).toEqual(["Pedidos", "Pagamento e entrega", "Cupons e cartão fidelidade", "Sua conta", "Para lojistas", "Para quem atende pacientes", "Para quem entrega"]);
    const qs = all(base).map((i) => i.q);
    expect(new Set(qs).size).toBe(qs.length);
  });

  it("segue as regras do app: cancelar só antes de a loja aceitar, pagamento direto para a loja", () => {
    expect(answer(base, /cancelar/i)).toMatch(/ainda não aceitou/);
    expect(answer(base, /cancelar/i)).toMatch(/Cancelar pedido/);
    expect(answer(base, /Como pago/i)).toMatch(/direto para a loja/i);
    expect(answer(base, /Em quais cidades/i)).toMatch(/Rinópolis.*Martinópolis/);
  });

  it("lançamento grátis x planos pagos conforme a cobrança", () => {
    expect(answer(base, /Quanto custa/i)).toMatch(/gratuito/);
    expect(answer({ ...base, billingEnabled: true }, /Quanto custa/i)).toMatch(/plano Grátis/);
    expect(answer({ ...base, billingEnabled: true }, /Quanto custa/i)).not.toMatch(/gratuito para as lojas/);
  });

  it("Carteira do Google só aparece quando o recurso está ligado", () => {
    expect(all(base).some((i) => /Carteira do Google/.test(i.q))).toBe(false);
    expect(answer({ ...base, walletEnabled: true }, /Carteira do Google/)).toMatch(/Android/);
  });

  it("senha: link por e-mail, ou pelo WhatsApp do suporte quando o e-mail está desligado", () => {
    expect(answer(base, /Esqueci/i)).toMatch(/e-mail/);
    expect(answer({ ...base, emailEnabled: false }, /Esqueci/i)).toMatch(/WhatsApp/);
  });

  it("orçamento: não promete para todo prestador e cita quem fica de fora", () => {
    for (const q of [/Como peço um orçamento/, /Como respondo um pedido de orçamento/]) {
      expect(answer(base, q)).toMatch(/[Ss]aúde e farmácia/);
      expect(answer(base, q)).toMatch(/preço fixo/);
      expect(answer(base, q)).toMatch(/sob consulta/);
    }
    expect(answer(base, /Como peço um orçamento/)).toMatch(/boa parte/);
  });

  it("promoção do dia: explica ao lojista que o desconto entra sozinho e não soma com cupom", () => {
    expect(answer(base, /promoção só na segunda/)).toMatch(/entra sozinho/);
    expect(answer(base, /promoção só na segunda/)).toMatch(/não soma com cupom/);
    expect(all(base).find((i) => /promoção só na segunda/.test(i.q))?.link?.href).toBe("/painel/promocoes");
  });

  it("diz ao lojista tudo o que dá para fazer, com exemplo, e o que não soma", () => {
    const a = answer(base, /Que promoções consigo fazer/);
    for (const t of [/R\$ 5 OFF/, /leve 3 e pague 2/i, /na compra de um hambúrguer, leve um suco por R\$ 2,99/, /brinde/, /2º item/, /quanto mais/i, /entrega grátis/i, /Pix/, /retirada/, /desconto máximo/, /uma promoção por pedido/]) expect(a).toMatch(t);
    expect(a).not.toMatch(/[—–]/);
    expect(all(base).find((i) => /Que promoções consigo fazer/.test(i.q))?.link?.href).toBe("/painel/promocoes/novo");
  });

  it("cadastro: vários sabores num item só e quando usar sob orçamento", () => {
    expect(answer(base, /item com vários sabores/)).toMatch(/Opções e adicionais/);
    expect(answer(base, /item com vários sabores/)).toMatch(/O preço muda pelo sabor/);
    expect(answer(base, /Quando usar sob orçamento/)).toMatch(/preço fixo/i);
    expect(all(base).find((i) => /Quando usar sob orçamento/.test(i.q))?.link?.href).toBe("/painel/produtos");
  });

  it("usa o nome da plataforma das configurações", () => {
    expect(answer({ ...base, platformName: "Rino" }, /Como pago/i)).toMatch(/O Rino não/);
  });
});

describe("página de ajuda: dados estruturados (FAQPage)", () => {
  it("cada pergunta vira Question com a resposta em texto", () => {
    const ld = helpFaqJsonLd(helpFaq(base)) as { "@type": string; mainEntity: { "@type": string; name: string; acceptedAnswer: { "@type": string; text: string } }[] };
    expect(ld["@type"]).toBe("FAQPage");
    expect(ld.mainEntity).toHaveLength(all(base).length);
    expect(ld.mainEntity[0]).toMatchObject({ "@type": "Question", acceptedAnswer: { "@type": "Answer" } });
    expect(ld.mainEntity[0].acceptedAnswer.text.length).toBeGreaterThan(20);
  });
});
