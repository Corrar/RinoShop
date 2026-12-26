import { describe, expect, it } from "vitest";
import { addLine, lineStillSold, removedLinesText, resolveLines, type CartProduct } from "@/lib/cart";
import { rxContactText, rxOrderable } from "@/lib/rx";

describe("remédio com receita só por consulta", () => {
  it("não vai para a sacola, mesmo com a loja recebendo pedidos", () => {
    expect(rxOrderable({ requiresPrescription: true }, true)).toBe(false);
    expect(rxOrderable({ requiresPrescription: false }, true)).toBe(true);
    expect(rxOrderable({ requiresPrescription: false }, false)).toBe(false);
  });

  it("mensagem pronta para o WhatsApp da farmácia cita o remédio e o Vitraa", () => {
    expect(rxContactText("Losartana 50 mg", "Drogaria Central")).toBe(
      "Olá, Drogaria Central! Vi no Vitraa: Losartana 50 mg. Tenho a receita: vocês têm? Qual o valor?",
    );
  });
});

describe("remédio que passou a exigir receita com ele já na sacola", () => {
  const med: CartProduct = { id: "losartana", name: "Losartana 50 mg", price: 990, promoPrice: null, available: true };
  const rx: CartProduct = { ...med, requiresPrescription: true };
  const lines = addLine(addLine([], "losartana", 1), "sabonete", 2);
  const catalog = (m: CartProduct) => new Map([[m.id, m]]);

  it("a linha sai da sacola mesmo com o produto à venda (é o que a tela já esconde)", () => {
    expect(lineStillSold(lines[0], med)).toBe(true);
    expect(lineStillSold(lines[0], rx)).toBe(false);
    expect(resolveLines(lines, catalog(rx))).toEqual([]);
    expect(lineStillSold(lines[0], { ...med, available: false })).toBe(false);
    expect(lineStillSold(lines[1], undefined)).toBe(false);
  });

  it("o aviso diz o motivo e manda falar com a farmácia", () => {
    expect(removedLinesText([lines[0]], catalog(rx))).toBe("Losartana 50 mg saiu da sacola porque agora precisa de receita. Fale com a farmácia pelo WhatsApp.");
    const two = new Map([...catalog(rx), ["sabonete", { ...rx, id: "sabonete", name: "Clonazepam" }] as const]);
    expect(removedLinesText(lines, two)).toBe("2 remédios saíram da sacola porque agora precisam de receita. Fale com a farmácia pelo WhatsApp.");
  });

  it("item comum que saiu continua com o aviso dele; os dois juntos dizem os dois motivos", () => {
    expect(removedLinesText([lines[1]], catalog(rx))).toBe("1 item saiu da sacola porque não está mais disponível como antes.");
    expect(removedLinesText([lines[1], { ...lines[1], key: "b" }], catalog(rx))).toBe("2 itens saíram da sacola porque não estão mais disponíveis como antes.");
    expect(removedLinesText(lines, catalog(rx))).toBe(
      "1 item saiu da sacola porque não está mais disponível como antes. Losartana 50 mg saiu da sacola porque agora precisa de receita. Fale com a farmácia pelo WhatsApp.",
    );
  });
});
